import type { GameUISnapshot } from '@/game/types'

export type StoreListener = () => void

/**
 * High-frequency HUD metrics channel (throttled <= 12 Hz / 83ms with shallow equality).
 * Combat ticks, HP/mana regen, cooldowns, and boss bars update ONLY this channel
 * so GameShell and open modals never re-render during combat.
 */
export interface HudSnapshot {
  hp: number
  maxHp: number
  resource: number
  maxResource: number
  comboPoints: number
  shieldHp: number
  skillCd0: number
  skillCd1: number
  skillCd2: number
  skillMaxCd0: number
  skillMaxCd1: number
  skillMaxCd2: number
  potionCd: number
  potionMaxCd: number
  rmbHeavyCd: number
  rmbHeavyMaxCd: number
  comboStep: 0 | 1 | 2
  perfectDodgeBuff: number
  foodBuffTime: number
  oilBuffTime: number
  shrineBuffTime: number
  restBuffTime: number
  homeRecallCd: number
  recallChannelTime: number
  xp: number
  xpNext: number
  level: number
  gold: number
  playerX: number
  playerZ: number
  currentZoneId: number
  roadSprintActive: boolean
  nearHome: boolean
  assetStatusText: string
  bossActive: boolean
  bossHp: number
  bossMaxHp: number
  riftTimeLeft: number
  riftKills: number
  hudRev: number
}

const HUD_THROTTLE_MS = 83 // <= 12 Hz

export function extractHudSnapshot(snap: GameUISnapshot, prevRev: number): HudSnapshot {
  return {
    hp: Math.round(snap.hp),
    maxHp: Math.round(snap.maxHp),
    resource: Math.round(snap.resource),
    maxResource: Math.round(snap.maxResource),
    comboPoints: snap.comboPoints,
    shieldHp: Math.round(snap.shieldHp),
    skillCd0: Math.round(snap.skillCds[0] * 10),
    skillCd1: Math.round(snap.skillCds[1] * 10),
    skillCd2: Math.round(snap.skillCds[2] * 10),
    skillMaxCd0: snap.skillMaxCds[0],
    skillMaxCd1: snap.skillMaxCds[1],
    skillMaxCd2: snap.skillMaxCds[2],
    potionCd: Math.round(snap.potionCd * 10),
    potionMaxCd: snap.potionMaxCd,
    rmbHeavyCd: Math.round(snap.rmbHeavyCd * 10),
    rmbHeavyMaxCd: snap.rmbHeavyMaxCd,
    comboStep: snap.comboStep,
    perfectDodgeBuff: Math.round(snap.perfectDodgeBuff * 10),
    foodBuffTime: Math.round(snap.foodBuffTime),
    oilBuffTime: Math.round(snap.oilBuffTime),
    shrineBuffTime: Math.round(snap.shrineBuffTime),
    restBuffTime: Math.round(snap.restBuffTime),
    homeRecallCd: Math.round(snap.homeRecallCd),
    recallChannelTime: Math.round(snap.recallChannelTime * 10),
    xp: Math.round(snap.xp),
    xpNext: Math.round(snap.xpNext),
    level: snap.level,
    gold: Math.round(snap.gold),
    playerX: Math.round(snap.playerX ?? 0),
    playerZ: Math.round(snap.playerZ ?? 0),
    currentZoneId: snap.currentZone.id,
    roadSprintActive: snap.roadSprintActive,
    nearHome: snap.nearHome,
    assetStatusText: snap.assetStatusText,
    bossActive: Boolean(snap.bossInfo),
    bossHp: Math.round(snap.bossInfo?.hp ?? 0),
    bossMaxHp: Math.round(snap.bossInfo?.maxHp ?? 0),
    riftTimeLeft: Math.round(snap.activeRift?.timeLeft ?? 0),
    riftKills: snap.activeRift?.kills ?? 0,
    hudRev: prevRev,
  }
}

function hudShallowEqual(a: HudSnapshot, b: HudSnapshot): boolean {
  return (
    a.hp === b.hp &&
    a.maxHp === b.maxHp &&
    a.resource === b.resource &&
    a.maxResource === b.maxResource &&
    a.comboPoints === b.comboPoints &&
    a.shieldHp === b.shieldHp &&
    a.skillCd0 === b.skillCd0 &&
    a.skillCd1 === b.skillCd1 &&
    a.skillCd2 === b.skillCd2 &&
    a.potionCd === b.potionCd &&
    a.rmbHeavyCd === b.rmbHeavyCd &&
    a.comboStep === b.comboStep &&
    a.perfectDodgeBuff === b.perfectDodgeBuff &&
    a.foodBuffTime === b.foodBuffTime &&
    a.oilBuffTime === b.oilBuffTime &&
    a.shrineBuffTime === b.shrineBuffTime &&
    a.restBuffTime === b.restBuffTime &&
    a.homeRecallCd === b.homeRecallCd &&
    a.recallChannelTime === b.recallChannelTime &&
    a.xp === b.xp &&
    a.xpNext === b.xpNext &&
    a.level === b.level &&
    a.gold === b.gold &&
    // playerX/playerZ deliberately not compared: walking changed them every ~80 ms and re-rendered
    // the whole HUD at 12 Hz; the only consumer (quest distance) subscribes to the pos channel.
    a.currentZoneId === b.currentZoneId &&
    a.roadSprintActive === b.roadSprintActive &&
    a.nearHome === b.nearHome &&
    a.assetStatusText === b.assetStatusText &&
    a.bossActive === b.bossActive &&
    a.bossHp === b.bossHp &&
    a.bossMaxHp === b.bossMaxHp &&
    a.riftTimeLeft === b.riftTimeLeft &&
    a.riftKills === b.riftKills
  )
}

function computeUiSignature(s: GameUISnapshot): string {
  const eq = s.equipment
  const eqSig = Object.values(eq)
    .map((it) =>
      it
        ? `${it.uid}:${it.plus ?? 0}:${it.locked ? 1 : 0}:${it.awakeningStars ?? 0}:${it.socketedCards?.length ?? 0}`
        : '',
    )
    .join(',')
  const gridSig = s.gridItems
    .map(
      (it) =>
        `${it.uid}:${it.gx},${it.gy},${it.rotated ? 1 : 0}:${it.qty ?? 1}:${it.plus ?? 0}:${it.locked ? 1 : 0}`,
    )
    .join(';')
  const storageSig = s.storageItems
    .map(
      (it) =>
        `${it.uid}:${it.gx},${it.gy},${it.rotated ? 1 : 0}:${it.qty ?? 1}:${it.plus ?? 0}:${it.locked ? 1 : 0}`,
    )
    .join(';')
  const matsSig = `${s.mats.wood},${s.mats.iron},${s.mats.rune},${s.mats.mythril},${s.mats.core},${s.mats.seal}`
  const feedTop = s.feed[0]?.id ?? ''
  const riftSig = s.activeRift
    ? `${s.activeRift.tier}:${s.activeRift.kills}:${s.activeRift.completed}`
    : '0'
  const questSig = `${s.questIndex}:${s.questSystem?.lastBanner?.id ?? ''}:${s.questSystem?.activeContract?.id ?? ''}:${s.questSystem?.activeContract?.slainTargets ?? 0}`
  return [
    s.started ? 1 : 0,
    s.paused ? 1 : 0,
    s.previewReady ? 1 : 0,
    s.assetsReady ? 1 : 0,
    s.activeModal ?? '',
    s.classId,
    s.playerName,
    s.level,
    s.masteryLevel,
    s.statPts,
    s.masteryPerkPoints,
    s.walletAddress ?? '',
    s.soundEnabled ? 1 : 0,
    s.autoFire ? 1 : 0,
    s.storageLevel,
    s.vaultGold,
    gridSig,
    storageSig,
    eqSig,
    matsSig,
    s.marketTab,
    s.marketFocusUid ?? '',
    s.marketListings.length,
    s.buyOrders.length,
    s.marketHistory.length,
    questSig,
    s.relicArchive?.length ?? 0,
    s.affixEssences?.length ?? 0,
    s.discoveredWaystones.length,
    s.defeatedBosses.length,
    s.atlasPingPos ? `${s.atlasPingPos.x},${s.atlasPingPos.z}` : '',
    s.activeEvent ? `${s.activeEvent.zoneId}:${s.activeEvent.name}` : '',
    riftSig,
    feedTop,
    JSON.stringify(s.devCheats),
  ].join('|')
}

/**
 * Two-channel useSyncExternalStore-compatible state hub:
 * - `uiChannel`: event-driven structural UI state (GameShell & modals subscribe here)
 * - `hudChannel`: <= 12 Hz throttled gameplay metrics with shallow equality (GameHud subscribes here)
 */
export class SnapshotStore {
  private uiSnapshot: GameUISnapshot
  private uiSignature: string
  private hudSnapshot: HudSnapshot
  private latestFullSnapshot: GameUISnapshot
  private lastHudNotifyAt = 0
  private pendingHudTimer: number | null = null

  private readonly uiListeners = new Set<StoreListener>()
  private readonly hudListeners = new Set<StoreListener>()
  // Player position channel: notifies (<= 12 Hz) only when the rounded position changes
  private posSnapshot: { x: number; z: number }
  private lastPosNotifyAt = 0
  private pendingPosTimer: number | null = null
  private readonly posListeners = new Set<StoreListener>()

  constructor(initial: GameUISnapshot) {
    this.uiSnapshot = initial
    this.latestFullSnapshot = initial
    this.uiSignature = computeUiSignature(initial)
    this.hudSnapshot = extractHudSnapshot(initial, 0)
    this.posSnapshot = { x: initial.playerX ?? 0, z: initial.playerZ ?? 0 }
  }

  public readonly subscribePos = (listener: StoreListener): (() => void) => {
    this.posListeners.add(listener)
    return () => {
      this.posListeners.delete(listener)
    }
  }

  /** Exact player position, refreshed when its rounded value changes (same trigger the HUD used). */
  public readonly getPosSnapshot = (): { x: number; z: number } => this.posSnapshot

  private posChanged(): boolean {
    const s = this.latestFullSnapshot
    return (
      Math.round(s.playerX ?? 0) !== Math.round(this.posSnapshot.x) ||
      Math.round(s.playerZ ?? 0) !== Math.round(this.posSnapshot.z)
    )
  }

  private schedulePosPublish(): void {
    if (!this.posChanged()) return
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const elapsed = now - this.lastPosNotifyAt
    if (elapsed >= HUD_THROTTLE_MS) {
      this.commitPos(now)
      return
    }
    if (this.pendingPosTimer === null && typeof window !== 'undefined') {
      this.pendingPosTimer = window.setTimeout(() => {
        this.pendingPosTimer = null
        if (this.posChanged()) this.commitPos(performance.now())
      }, Math.max(8, HUD_THROTTLE_MS - elapsed))
    }
  }

  private commitPos(now: number): void {
    const s = this.latestFullSnapshot
    this.posSnapshot = { x: s.playerX ?? 0, z: s.playerZ ?? 0 }
    this.lastPosNotifyAt = now
    for (const l of this.posListeners) l()
  }

  public readonly subscribeUi = (listener: StoreListener): (() => void) => {
    this.uiListeners.add(listener)
    return () => {
      this.uiListeners.delete(listener)
    }
  }

  public readonly getUiSnapshot = (): GameUISnapshot => this.uiSnapshot

  public readonly subscribeHud = (listener: StoreListener): (() => void) => {
    this.hudListeners.add(listener)
    return () => {
      this.hudListeners.delete(listener)
    }
  }

  public readonly getHudSnapshot = (): HudSnapshot => this.hudSnapshot

  public readonly getLatestFullSnapshot = (): GameUISnapshot => this.latestFullSnapshot

  /**
   * Zero-clone fast path for high-frequency HUD/regen/cooldown ticks:
   * updates ONLY scalar HUD fields on `latestFullSnapshot` and schedules a <=12 Hz
   * `hudChannel` notification without calling `buildGameUISnapshot()` or cloning arrays.
   */
  public publishHudFast(patch: Partial<GameUISnapshot>): void {
    const cur = this.latestFullSnapshot
    const merged: GameUISnapshot = { ...cur, ...patch }
    this.latestFullSnapshot = merged
    this.scheduleHudPublish(merged)
  }

  /**
   * Publishes a freshly built snapshot into the 2 channels:
   * - Always checks `hudChannel` (throttled <= 12 Hz, skipped if shallow-equal).
   * - Notifies `uiChannel` ONLY when structural UI signature changed (or `forceUi` is true).
   */
  public publish(next: GameUISnapshot, options?: { hudOnly?: boolean; forceUi?: boolean }): void {
    this.latestFullSnapshot = next

    const hudOnly = options?.hudOnly ?? false
    const forceUi = options?.forceUi ?? false

    if (!hudOnly) {
      const nextSig = computeUiSignature(next)
      if (forceUi || nextSig !== this.uiSignature) {
        this.uiSignature = nextSig
        this.uiSnapshot = next
        for (const l of this.uiListeners) l()
      }
    }

    this.scheduleHudPublish(next)
  }

  private scheduleHudPublish(next: GameUISnapshot): void {
    this.schedulePosPublish()
    const candidate = extractHudSnapshot(next, this.hudSnapshot.hudRev + 1)
    if (hudShallowEqual(this.hudSnapshot, candidate)) {
      return
    }

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const elapsed = now - this.lastHudNotifyAt
    if (elapsed >= HUD_THROTTLE_MS) {
      this.commitHud(candidate, now)
      return
    }

    if (this.pendingHudTimer === null && typeof window !== 'undefined') {
      const wait = Math.max(8, HUD_THROTTLE_MS - elapsed)
      this.pendingHudTimer = window.setTimeout(() => {
        this.pendingHudTimer = null
        const latest = extractHudSnapshot(this.latestFullSnapshot, this.hudSnapshot.hudRev + 1)
        if (!hudShallowEqual(this.hudSnapshot, latest)) {
          this.commitHud(latest, performance.now())
        }
      }, wait)
    }
  }

  private commitHud(nextHud: HudSnapshot, now: number): void {
    this.lastHudNotifyAt = now
    this.hudSnapshot = nextHud
    for (const l of this.hudListeners) l()
  }

  public dispose(): void {
    if (this.pendingHudTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.pendingHudTimer)
      this.pendingHudTimer = null
    }
    if (this.pendingPosTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.pendingPosTimer)
      this.pendingPosTimer = null
    }
    this.posListeners.clear()
    this.uiListeners.clear()
    this.hudListeners.clear()
  }
}
