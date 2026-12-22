import type * as THREE from 'three'
import type { WalletPlayerSave } from '@/config/economy'
import { pruneHuntStock } from '@/game/economy/huntStock'
import type { GameAdapters } from '@/game/adapters'
import { getZoneAt } from '@/game/data/zones'
import type { CombatVfxManager } from '@/game/rendering/combatVfx'
import type { AudioSynth } from '@/game/systems/audio'
import {
  migrateLegacyPhysicalMats,
  syncPhysicalMatsMirror,
} from '@/game/systems/materialLedger'
import { ensureQuestSystem, recordQuestEvent } from '@/game/systems/QuestManager'
import { computePlayerStats, getPlayerMaxHp } from '@/game/systems/stats'
import { STORAGE_TIERS } from '@/game/systems/tetris'
import type {
  AffixEssence,
  CameraMode,
  DevCheatFlags,
  EquipmentState,
  FeedEntry,
  GameState,
  GameUISnapshot,
  ItemInstance,
  ModalId,
} from '@/game/types'

export function buildGameUISnapshot(ctx: {
  state: GameState
  playerGroup: THREE.Group
  adapters: GameAdapters
  previewReady: boolean
  assetsReady: boolean
  assetStatusText: string
  activeModal: ModalId
  comboStep: 0 | 1 | 2
  perfectDodgeBuff: number
  discoveredWaystones: Set<string>
  roadSprintActive: boolean
  isNearHome: () => boolean
  feed: FeedEntry[]
  devCheats: DevCheatFlags
  cameraMode?: CameraMode
  revision: number
}): GameUISnapshot {
  const pos = ctx.playerGroup.position
  const currentZone = getZoneAt(pos.x, pos.z)
  const s = ctx.state
  return {
    started: s.started,
    paused: s.paused,
    previewReady: ctx.previewReady,
    assetsReady: ctx.assetsReady,
    assetStatusText: ctx.assetStatusText,
    activeModal: ctx.activeModal,
    classId: s.classId,
    playerName: s.playerName,
    level: s.level,
    masteryLevel: s.masteryLevel,
    xp: s.xp,
    xpNext: s.xpNext,
    statPts: s.statPts,
    stats: { ...s.stats },
    computedStats: computePlayerStats(s),
    hp: s.hp,
    maxHp: s.maxHp,
    resource: Math.round(s.resource),
    maxResource: s.maxResource,
    resourceType: s.resourceType,
    comboPoints: s.comboPoints,
    skillRecast: s.skillRecast,
    summonCount: s.summonCount,
    howlTime: s.warCryTime,
    berserkTime: s.berserkTime,
    skillCds: [...s.skillCds] as [number, number, number],
    skillMaxCds: [...s.skillMaxCds] as [number, number, number],
    shieldHp: Math.round(s.shieldHp),
    foodBuffTime: s.foodBuffTime,
    foodBuffType: s.foodBuffType,
    oilBuffTime: s.oilBuffTime ?? 0,
    oilBuffType: s.oilBuffType ?? null,
    potionCd: s.potionCd ?? 0,
    potionMaxCd: s.potionMaxCd ?? 3,
    rmbHeavyCd: s.rmbHeavyCd ?? 0,
    rmbHeavyMaxCd: s.rmbHeavyMaxCd ?? 2.2,
    comboStep: ctx.comboStep,
    perfectDodgeBuff: ctx.perfectDodgeBuff,
    masteryPerks: { ...(s.masteryPerks ?? {}) },
    masteryPerkPoints: s.masteryPerkPoints ?? 0,
    shrineBuffTime: s.shrineBuffTime,
    shrineBuffType: s.shrineBuffType,
    activeRift: s.activeRift ? { ...s.activeRift } : null,
    riftBestTier: s.riftBestTier,
    defeatedBosses: [...s.defeatedBosses],
    discoveredWaystones: Array.from(ctx.discoveredWaystones),
    roadSprintActive: ctx.roadSprintActive,
    gold: s.gold,
    walletAddress: s.walletAddress,
    autoFire: s.autoFire,
    soundEnabled: s.soundEnabled,
    mats: { ...s.mats },
    equipment: { ...s.equipment },
    equipped: { ...s.equipped },
    gridItems: s.gridItems.map((it) => ({ ...it })),
    storageItems: s.storageItems.map((it) => ({ ...it })),
    storageLevel: s.storageLevel,
    vaultGold: s.vaultGold,
    nearHome: ctx.isNearHome(),
    restBuffTime: s.restBuffTime,
    homeRecallCd: s.homeRecallCd,
    homeRecallMaxCd: s.homeRecallMaxCd,
    recallChannelTime: s.recallChannelTime,
    recallChannelMax: s.recallChannelMax,
    marketTab: s.marketTab,
    marketFocusUid: s.marketFocusUid,
    marketFilter: { ...s.marketFilter },
    marketListings: s.marketListings.slice(),
    buyOrders: s.buyOrders.slice(),
    marketHistory: s.marketHistory.slice(),
    questIndex: s.questIndex,
    questCounts: { ...s.questCounts },
    questSystem: ensureQuestSystem(s, () => ctx.adapters.rng.nextFloat()),
    relicArchive: (s.relicArchive ?? []).slice(),
    affixEssences: (s.affixEssences ?? []).slice(),
    forgeMastery: s.forgeMastery ? { ...s.forgeMastery } : undefined,
    prospectorBuffTime: s.prospectorBuffTime ?? 0,
    gatherStreak: s.gatherStreak ?? 0,
    gatherStreakTime: s.gatherStreakTime ?? 0,
    veinSurge: s.veinSurge ? { ...s.veinSurge } : null,
    nearbyNodeTarget: s.nearbyNodeTarget ? { ...s.nearbyNodeTarget } : null,
    atlasPingPos: s.atlasPingPos ?? null,
    playerX: pos.x,
    playerZ: pos.z,
    currentZone,
    activeEvent: s.activeEvent
      ? {
          zoneId: s.activeEvent.zoneId,
          name: s.activeEvent.name,
          x: s.activeEvent.x,
          z: s.activeEvent.z,
          timeLeft: s.activeEvent.timeLeft,
        }
      : null,
    bossInfo: s.bossActive
      ? {
          name: s.bossActive.name,
          hp: Math.max(0, Math.round(s.bossActive.hp)),
          maxHp: s.bossActive.maxHp,
          poise: Math.max(0, Math.round(s.bossActive.poiseCurrent)),
          maxPoise: s.bossActive.maxPoise,
          poiseBroken: s.bossActive.poiseBrokenTimer > 0,
        }
      : null,
    feed: ctx.feed.slice(),
    devCheats: { ...ctx.devCheats },
    cameraMode: ctx.cameraMode ?? 'third_person',
    revision: ctx.revision,
  }
}

export function applyWalletSaveToState(
  ctx: {
    state: GameState
    adapters: GameAdapters
    hydrateSavedItem: (item: ItemInstance) => ItemInstance
    syncAllItemIconUrls: () => void
  },
  saved: WalletPlayerSave,
  restoreEquipment = true,
): void {
  const s = ctx.state
  s.playerName = saved.playerName || s.playerName
  s.level = saved.level || 1
  s.xp = saved.xp || 0
  s.xpNext = saved.xpNext || 100
  s.statPts = saved.statPts || 0
  if (saved.stats) {
    s.stats = { ...s.stats, ...saved.stats }
  }
  s.gold = saved.gold
  s.mats = { ...s.mats, ...saved.mats }
  if (restoreEquipment && saved.equipment) {
    const nextEq = { ...s.equipment }
    for (const [slot, item] of Object.entries(saved.equipment) as Array<
      [keyof EquipmentState, ItemInstance | null]
    >) {
      nextEq[slot] = item ? ctx.hydrateSavedItem(item) : null
    }
    s.equipment = nextEq
    s.equipped = nextEq.weapon || s.equipped
  }
  s.gridItems = saved.gridItems.map((it) => ctx.hydrateSavedItem(it))
  s.storageItems = Array.isArray(saved.storageItems)
    ? saved.storageItems.map((it) => ctx.hydrateSavedItem(it))
    : []
  s.storageLevel =
    typeof saved.storageLevel === 'number'
      ? Math.max(1, Math.min(STORAGE_TIERS.length, saved.storageLevel))
      : 1
  s.vaultGold = typeof saved.vaultGold === 'number' ? Math.max(0, saved.vaultGold) : 0
  if (typeof window !== 'undefined' && s.walletAddress) {
    try {
      const rawVault = window.localStorage.getItem(`vr:shared-vault:v1:${s.walletAddress.toLowerCase()}`)
      if (rawVault) {
        const parsed = JSON.parse(rawVault) as {
          storageItems?: ItemInstance[]
          storageLevel?: number
          vaultGold?: number
          relicArchive?: string[]
          affixEssences?: AffixEssence[]
        }
        if (Array.isArray(parsed.storageItems)) {
          s.storageItems = parsed.storageItems.map((it) => ctx.hydrateSavedItem(it))
        }
        if (typeof parsed.storageLevel === 'number') {
          s.storageLevel = Math.max(1, Math.min(STORAGE_TIERS.length, parsed.storageLevel))
        }
        if (typeof parsed.vaultGold === 'number') {
          s.vaultGold = Math.max(0, parsed.vaultGold)
        }
        if (Array.isArray(parsed.relicArchive)) {
          s.relicArchive = Array.from(new Set(parsed.relicArchive))
        }
        if (Array.isArray(parsed.affixEssences)) {
          s.affixEssences = parsed.affixEssences.slice()
        }
      }
    } catch {
      // ignore malformed shared vault
    }
  }
  if (typeof saved.questIndex === 'number') {
    s.questIndex = saved.questIndex
  }
  if (saved.questCounts) {
    s.questCounts = { ...s.questCounts, ...saved.questCounts }
  }
  if (saved.questSystem) {
    s.questSystem = saved.questSystem
  }
  if (Array.isArray(saved.relicArchive) && !(s.relicArchive?.length)) {
    s.relicArchive = Array.from(new Set(saved.relicArchive))
  }
  if (Array.isArray(saved.affixEssences) && !(s.affixEssences?.length)) {
    s.affixEssences = saved.affixEssences.slice()
  }
  if (saved.forgeMastery) {
    s.forgeMastery = { ...s.forgeMastery, ...saved.forgeMastery }
  }
  if (saved.bossRespawnAt && typeof saved.bossRespawnAt === 'object') {
    // Keep the later deadline per lair (a kill this session may be newer than the save)
    const merged: Record<string, number> = { ...(s.bossRespawnAt ?? {}) }
    for (const [k, v] of Object.entries(saved.bossRespawnAt)) {
      if (typeof v === 'number' && Number.isFinite(v)) merged[k] = Math.max(merged[k] ?? 0, v)
    }
    s.bossRespawnAt = merged
  }
  // The later touch per ground wins, so loading an old save never refills one
  for (const [k, v] of Object.entries(pruneHuntStock(saved.huntStock) ?? {})) {
    s.huntStock = s.huntStock ?? {}
    if ((s.huntStock[k]?.at ?? 0) < v.at) s.huntStock[k] = v
  }
  ensureQuestSystem(s, () => ctx.adapters.rng.nextFloat())
  if (Array.isArray(saved.marketHistory)) {
    s.marketHistory = saved.marketHistory.map((h) => ({ ...h }))
  }
  ctx.syncAllItemIconUrls()
  migrateLegacyPhysicalMats(s)
  s.maxHp = getPlayerMaxHp(s)
  s.hp = Math.min(s.hp, s.maxHp) || s.maxHp
}

export function extractZone5Loot(ctx: {
  state: GameState
  playerGroup: THREE.Group
  audio: AudioSynth
  combatVfx: CombatVfxManager
  spawnParticles: (x: number, y: number, z: number, colorHex: number, count?: number) => void
  pushFeed: (msg: string, colorClass?: string) => void
  persistWalletProfile: () => void
  emit: () => void
}): void {
  let extracted = 0
  let astralOreExtracted = 0
  for (let i = ctx.state.gridItems.length - 1; i >= 0; i--) {
    const it = ctx.state.gridItems[i]
    if (it.unextractedZone5) {
      const qty = it.qty || 1
      extracted += qty
      if (it.matKey === 'astralOre' || it.templateId === 'mat_astral_ore') {
        astralOreExtracted += qty
      }
      it.unextractedZone5 = false
    }
  }
  syncPhysicalMatsMirror(ctx.state)
  if (extracted <= 0) {
    ctx.pushFeed('แท่น Extraction พร้อมใช้งาน — ไม่มีไอเทม Zone 8 ค้างในกระเป๋า', 'text-[#94a3b8]')
    return
  }
  ctx.audio.play('levelup')
  ctx.combatVfx.spawnShockwave(
    ctx.playerGroup.position.x,
    ctx.playerGroup.position.z,
    5.0,
    0x2dd4bf,
    0.6,
  )
  ctx.combatVfx.spawnPillar(
    ctx.playerGroup.position.x,
    ctx.playerGroup.position.z,
    0x5eead4,
    1.3,
    7.0,
  )
  ctx.spawnParticles(ctx.playerGroup.position.x, ctx.playerGroup.position.y + 1.6, ctx.playerGroup.position.z, 0x2dd4bf, 24)
  ctx.pushFeed(
    `Extract สำเร็จ! เก็บไอเทม Zone 8 (${extracted} ชิ้น${astralOreExtracted > 0 ? ` · +${astralOreExtracted} Astral Ore เข้าคลัง` : ''}) ปลอดภัย 100%`,
    'text-purple-300 font-bold',
  )
  if (astralOreExtracted > 0) {
    recordQuestEvent(ctx.state, { kind: 'extract_astral', zoneId: 8, amount: astralOreExtracted })
  }
  ctx.persistWalletProfile()
  ctx.emit()
}
