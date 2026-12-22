import type * as THREE from 'three'
import type { WalletPlayerSave } from '@/config/economy'
import { pruneHuntStock } from '@/game/economy/huntStock'
import type { GameAdapters } from '@/game/adapters'
import { ensureQuestSystem } from '@/game/systems/QuestManager'
import type { EquipmentState, GameState, ItemInstance } from '@/game/types'

export interface PersistenceHost {
  state: GameState
  playerGroup: THREE.Group
  adapters: GameAdapters
}

const SAVE_DEBOUNCE_MS = 1_500

/**
 * Debounced save controller wrapping `PersistenceAdapter` (`SAVE_SCHEMA_VERSION = 2`).
 * Coalesces frequent combat/loot mutations into a 1.5s debounced idle write
 * and flushes immediately on critical boundaries (unload, tab hidden, Forge/Vault/Market, wallet switch).
 */
/** Only timers that are still running are worth saving. */
function pruneBossTimers(timers: Record<string, number> | undefined): Record<string, number> | undefined {
  if (!timers) return undefined
  const now = Date.now()
  const out: Record<string, number> = {}
  let any = false
  for (const [k, v] of Object.entries(timers)) {
    if (typeof v === 'number' && v > now) {
      out[k] = v
      any = true
    }
  }
  return any ? out : undefined
}

export class PersistenceController {
  private readonly host: PersistenceHost
  private debounceTimer: number | null = null
  private idleHandle: number | null = null
  private dirty = false
  private lastSavedAt = 0
  private disposed = false

  constructor(host: PersistenceHost) {
    this.host = host
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange)
    }
    if (typeof window !== 'undefined') {
      // iOS Safari can drop a tab without beforeunload; pagehide is the reliable last chance
      window.addEventListener('pagehide', this.onPageHide)
    }
  }

  private readonly onPageHide = (): void => {
    if (this.dirty) this.flushSave()
  }

  private readonly onVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.hidden && this.dirty) {
      this.flushSave()
    }
  }

  public buildWalletSavePayload(): WalletPlayerSave {
    const { state, playerGroup, adapters } = this.host
    this.lastSavedAt = Date.now()
    const equipmentCopy = {} as EquipmentState
    for (const [slot, item] of Object.entries(state.equipment) as Array<
      [keyof EquipmentState, ItemInstance | null]
    >) {
      equipmentCopy[slot] = item ? { ...item } : null
    }
    return {
      classId: state.classId,
      playerName: state.playerName,
      level: state.level,
      xp: state.xp,
      xpNext: state.xpNext,
      statPts: state.statPts,
      stats: { ...state.stats },
      gold: state.gold,
      mats: { ...state.mats },
      equipment: equipmentCopy,
      gridItems: state.gridItems.map((it) => ({ ...it })),
      storageItems: state.storageItems.map((it) => ({ ...it })),
      storageLevel: state.storageLevel,
      vaultGold: state.vaultGold,
      questIndex: state.questIndex,
      questCounts: { ...state.questCounts },
      questSystem: ensureQuestSystem(state, () => adapters.rng.nextFloat()),
      relicArchive: (state.relicArchive ?? []).slice(),
      affixEssences: (state.affixEssences ?? []).slice(),
      forgeMastery: state.forgeMastery ? { ...state.forgeMastery } : undefined,
      atlasPingPos: state.atlasPingPos ?? null,
      bossRespawnAt: pruneBossTimers(state.bossRespawnAt),
      huntStock: pruneHuntStock(state.huntStock),
      playerX: playerGroup.position.x,
      playerZ: playerGroup.position.z,
      marketHistory: state.marketHistory.slice(0, 60).map((h) => ({ ...h })),
      updatedAt: this.lastSavedAt,
    }
  }

  /**
   * Schedules a 1,500ms debounced save inside `requestIdleCallback` (with `setTimeout` fallback)
   * so active combat and rapid loot pickups never stutter on synchronous `localStorage` writes.
   */
  public scheduleSave(): void {
    if (this.disposed) return
    const { state } = this.host
    if (!state.started || !state.walletAddress) return

    this.dirty = true
    if (this.debounceTimer !== null || typeof window === 'undefined') return

    this.debounceTimer = window.setTimeout(() => {
      this.debounceTimer = null
      if (this.disposed || !this.dirty) return
      if ('requestIdleCallback' in window) {
        this.idleHandle = (
          window as unknown as {
            requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number
          }
        ).requestIdleCallback(
          () => {
            this.idleHandle = null
            if (!this.disposed && this.dirty) this.flushSave()
          },
          { timeout: 1000 },
        )
      } else {
        this.flushSave()
      }
    }, SAVE_DEBOUNCE_MS)
  }

  /** Immediately writes wallet profile & shared vault to storage. */
  public flushSave(): void {
    this.cancelPendingTimers()
    const { state, adapters } = this.host
    const addr = state.walletAddress
    if (!addr || !state.started) {
      this.dirty = false
      return
    }
    this.dirty = false
    const payload = this.buildWalletSavePayload()
    void adapters.persistence.saveProfile(addr, payload)

    // Shared Account Vault across all classes for this wallet
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(
          `vr:shared-vault:v1:${addr.toLowerCase()}`,
          JSON.stringify({
            storageItems: payload.storageItems,
            storageLevel: payload.storageLevel,
            vaultGold: payload.vaultGold,
            relicArchive: payload.relicArchive ?? [],
            affixEssences: payload.affixEssences ?? [],
          }),
        )
      } catch {
        // Ignore storage quota errors
      }
    }
  }

  private cancelPendingTimers(): void {
    if (this.debounceTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }
    if (this.idleHandle !== null && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
      ;(window as unknown as { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(
        this.idleHandle,
      )
      this.idleHandle = null
    }
  }

  public dispose(): void {
    if (this.disposed) return
    this.flushSave()
    this.disposed = true
    this.cancelPendingTimers()
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange)
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', this.onPageHide)
    }
  }
}
