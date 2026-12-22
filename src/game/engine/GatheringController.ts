import * as THREE from 'three'
import { nodeSound } from '@/game/audio/cues'
import { applyIconUrlToItem } from '@/game/assets/itemIconBaker'
import { createItemInstance } from '@/game/data/catalog'
import { BAND_GRADE_ODDS, getHarvestSite, getSiteSlots, type HarvestBand } from '@/game/data/harvestSites'
import { getCamp, getZoneAt, ZONES } from '@/game/data/zones'
import { applyNodeGradeVisual } from '@/game/engine/entities'
import type { VfxManager } from '@/game/rendering/vfx/VfxManager'
import type { AudioSynth } from '@/game/systems/audio'
import { recordQuestEvent } from '@/game/systems/QuestManager'
import type {
  EnemyType,
  GameState,
  ItemInstance,
  NearbyNodeTargetInfo,
  OreGrade,
  QuestCounts,
  ResourceKind,
  ResourceNode,
  WorldObstacle,
} from '@/game/types'
import { getTerrainHeight } from '@/game/world/Heightmap'
import type { SpatialHashGrid } from '@/game/world/SpatialHashGrid'

export interface GatheringHost {
  state: GameState
  scene: THREE.Scene
  playerGroup: THREE.Group
  resourceNodes: ResourceNode[]
  spatialGrid: SpatialHashGrid<WorldObstacle>
  audio: AudioSynth
  vfxManager: VfxManager
  facingDotToward: (x: number, z: number) => number
  spawnParticles: (x: number, y: number, z: number, colorHex: number, count?: number) => void
  spawnFloatingText: (x: number, y: number, z: number, text: string, colorClass?: string) => void
  triggerCamShake: (intensity: number) => void
  setHitStop: (seconds: number) => void
  alertEnemiesNear: (x: number, z: number, radius: number) => void
  gainXp: (amount: number) => void
  advanceQuest: (key: keyof QuestCounts, amount?: number) => void
  pushFeed: (msg: string, colorClass?: string) => void
  addItemToPlayerPack: (item: ItemInstance, silent?: boolean) => { ok: boolean }
  spawnWorldDrop: (opts: {
    kind: 'gold' | 'hp_orb' | 'item'
    x: number
    z: number
    amount?: number
    item?: ItemInstance
    spread?: number
  }) => void
  spawnEnemy: (
    type: EnemyType,
    x: number,
    z: number,
    homeX: number,
    homeZ: number,
    isEvent?: boolean,
  ) => unknown
  spawnSurgeNode: (kind: ResourceKind, x: number, z: number) => ResourceNode
  persistWalletProfile: () => void
  emit: () => void
  emitHud: () => void
  nextRng: () => number
}

export interface ProspectorBonuses {
  doubleYieldChance: number
  hasProspectorRing: boolean
  highlightRareNodes: boolean
}

const NODE_LABELS: Record<ResourceKind, string> = {
  wood: 'Verdant Timber',
  herb: 'Wild Herb',
  coral: 'Sea Coral',
  rune: 'Runestone Vein',
  sunstone: 'Sunstone Vein',
  iron: 'Iron Ore Vein',
  mythril: 'Mythril Vein',
  frostcrystal: 'Frostcrystal Spire',
  astralOre: 'Astral Fissure',
  cardExtractor: 'Relic Vein',
}

const KIND_DROP_MAP: Record<
  string,
  {
    tplId: string
    baseQty: number
    xp: number
    label: string
    color: string
    quest?: { key: keyof QuestCounts; matKey: string; zoneId: number }
  }
> = {
  wood: { tplId: 'mat_wood', baseQty: 2, xp: 16, label: 'Wood', color: 'text-emerald-300' },
  iron: { tplId: 'mat_iron', baseQty: 2, xp: 24, label: 'Iron Ore', color: 'text-stone-200' },
  rune: {
    tplId: 'mat_rune',
    baseQty: 2,
    xp: 30,
    label: 'Runestone',
    color: 'text-cyan-300',
    quest: { key: 'runesMined', matKey: 'rune', zoneId: 3 },
  },
  mythril: {
    tplId: 'mat_mythril',
    baseQty: 2,
    xp: 45,
    label: 'Mythril Ore',
    color: 'text-sky-300',
    quest: { key: 'mythrilMined', matKey: 'mythril', zoneId: 5 },
  },
  astralOre: {
    tplId: 'mat_astral_ore',
    baseQty: 1,
    xp: 95,
    label: 'Astral Ore',
    color: 'text-purple-300 font-bold',
  },
  herb: { tplId: 'mat_herb', baseQty: 2, xp: 18, label: 'Wild Herb', color: 'text-emerald-300' },
  coral: { tplId: 'mat_coral', baseQty: 2, xp: 26, label: 'Sea Coral', color: 'text-rose-300' },
  sunstone: { tplId: 'mat_sunstone', baseQty: 2, xp: 38, label: 'Sunstone', color: 'text-amber-300' },
  frostcrystal: { tplId: 'mat_frostcrystal', baseQty: 2, xp: 55, label: 'Frostcrystal', color: 'text-sky-200' },
}

const SURGE_DEEP_POCKETS: Record<number, Array<{ kind: ResourceKind; x: number; z: number }>> = {
  1: [
    { kind: 'wood', x: 188, z: 132 },
    { kind: 'herb', x: 212, z: 168 },
  ],
  2: [
    { kind: 'coral', x: -56, z: 332 },
    { kind: 'coral', x: 24, z: 352 },
  ],
  3: [
    { kind: 'rune', x: -196, z: 108 },
    { kind: 'rune', x: -162, z: 134 },
  ],
  4: [
    { kind: 'sunstone', x: 304, z: 192 },
    { kind: 'sunstone', x: 342, z: 218 },
  ],
  5: [
    { kind: 'mythril', x: 232, z: -164 },
    { kind: 'iron', x: 186, z: -124 },
  ],
  6: [
    { kind: 'frostcrystal', x: 312, z: -292 },
    { kind: 'frostcrystal', x: 354, z: -324 },
  ],
  7: [
    { kind: 'sunstone', x: -24, z: -182 },
    { kind: 'mythril', x: 28, z: -214 },
  ],
}

export function isForageKind(kind: ResourceKind): boolean {
  return kind === 'wood' || kind === 'herb' || kind === 'coral'
}

export function isStandardOreKind(kind: ResourceKind): boolean {
  return (
    kind === 'iron' ||
    kind === 'rune' ||
    kind === 'sunstone' ||
    kind === 'mythril' ||
    kind === 'frostcrystal'
  )
}

export function getProspectorBonuses(state: GameState): ProspectorBonuses {
  let doubleYieldChance = 0
  let hasProspectorRing = false
  let highlightRareNodes = false

  for (const item of Object.values(state.equipment)) {
    if (!item) continue
    if (item.templateId === 'acc_prospector_ring') {
      doubleYieldChance += 0.2
      hasProspectorRing = true
    }
    if (item.socketedCards) {
      for (const cid of item.socketedCards) {
        if (cid === 'card_goblin_miner') {
          doubleYieldChance += 0.25
          highlightRareNodes = true
        }
      }
    }
  }

  return {
    doubleYieldChance: Math.min(0.85, doubleYieldChance),
    hasProspectorRing,
    highlightRareNodes,
  }
}

export function rollNodeGrade(
  x: number,
  z: number,
  rng: () => number,
  forcedGrade?: OreGrade,
  opts?: {
    isStarterNode?: boolean
    streakBonus?: number
    inSurgeZone?: boolean
    band?: HarvestBand
    maxGrade?: OreGrade
  },
): OreGrade {
  const g = rollNodeGradeRaw(x, z, rng, forcedGrade, opts)
  return opts?.maxGrade === 'pure' && g === 'pristine' ? 'pure' : g
}

function rollNodeGradeRaw(
  x: number,
  z: number,
  rng: () => number,
  forcedGrade?: OreGrade,
  opts?: {
    isStarterNode?: boolean
    streakBonus?: number
    inSurgeZone?: boolean
    band?: HarvestBand
  },
): OreGrade {
  if (forcedGrade) return forcedGrade
  if (opts?.band === 'starter') return rng() < 0.05 ? 'pure' : 'normal'
  if (opts?.band) {
    // Harvest-site bands: deeper = better. Outer never rolls Pristine.
    const odds = BAND_GRADE_ODDS[opts.band]
    const mult = opts.inSurgeZone ? 2.0 : 1.0
    const st = opts.streakBonus ?? 0
    const pristine = odds.pristine > 0 ? Math.min(0.32, odds.pristine * mult + st * 0.4) : 0
    const pure = Math.min(0.45, odds.pure * mult + st * 0.6)
    const rr = rng()
    if (rr < pristine) return 'pristine'
    return rr < pristine + pure ? 'pure' : 'normal'
  }
  // Starter Gate Anti-Camping Cap: 95% Normal / 5% Pure / 0% Pristine
  if (opts?.isStarterNode) {
    return rng() < 0.05 ? 'pure' : 'normal'
  }
  const zone = getZoneAt(x, z)
  const highZone = zone.id >= 4
  const surgeMult = opts?.inSurgeZone ? 2.0 : 1.0
  const streak = opts?.streakBonus ?? 0
  const pristineOdds = Math.min(0.32, (highZone ? 0.1 : 0.05) * surgeMult + streak * 0.4)
  const pureOdds = Math.min(0.45, (highZone ? 0.25 : 0.19) * surgeMult + streak * 0.6)
  const r = rng()
  if (r < pristineOdds) return 'pristine'
  if (r < pristineOdds + pureOdds) return 'pure'
  return 'normal'
}

export function tryMeleeHitResourceNode(
  host: GatheringHost,
  reach: number,
  minDot: number,
  hits = 1,
  isHeavy = false,
): boolean {
  const px = host.playerGroup.position.x
  const pz = host.playerGroup.position.z
  for (const n of host.resourceNodes) {
    if (!n.alive) continue
    const d = Math.hypot(px - n.x, pz - n.z)
    if (d > reach) continue
    if (d > 1.75 && host.facingDotToward(n.x, n.z) < minDot) continue
    hitResourceNode(host, n, hits, isHeavy)
    return true
  }
  return false
}

function spawnLooseMaterialDrop(
  host: GatheringHost,
  n: ResourceNode,
  tplId: string,
  qty: number,
  spread = 2.6,
  isAstral = false,
): void {
  const item = createItemInstance(tplId, {
    tradable: true,
    origin: 'farm',
    qty,
    oreGrade: n.grade,
    unextractedZone5: isAstral ? true : undefined,
  })
  if (item) {
    applyIconUrlToItem(item)
    host.spawnWorldDrop({ kind: 'item', x: n.x, z: n.z, item, spread })
  }
}

export function hitResourceNode(
  host: GatheringHost,
  n: ResourceNode,
  hits = 1,
  isHeavy = false,
): void {
  if (!n.alive) return

  let effectiveHits = hits
  let critShatter = false

  // Weak-Spot Sweetspot Mechanic on Standard Ore Veins
  if (isStandardOreKind(n.kind) && n.weakSpotTimer > 0) {
    critShatter = true
    effectiveHits += 1 // +1 bonus hit (instant break on Normal!)
    n.weakSpotTimer = 0
    host.setHitStop(0.035) // 35ms crisp hit-stop
    host.triggerCamShake(0.22)
    host.spawnParticles(n.x, 1.35, n.z, 0xfbbf24, 18)
    host.audio.play('gather_weak', { x: n.x, z: n.z })
    host.spawnFloatingText(n.x, 2.35, n.z, 'CRIT SHATTER! +1 Ore', 'text-amber-300 font-extrabold')
    const spec = KIND_DROP_MAP[n.kind]
    if (spec) {
      spawnLooseMaterialDrop(host, n, spec.tplId, 1, 2.9, false)
    }
  }

  n.hitCount += 1
  // Guarded sites: the first strike on a node wakes the camp that watches over it
  const guard = n.hitCount === 1 && n.siteId ? getHarvestSite(n.siteId)?.guardCampId : undefined
  const guardCamp = guard ? getCamp(guard) : null
  if (guardCamp) {
    host.alertEnemiesNear(guardCamp.x, guardCamp.z, 12)
    host.spawnFloatingText(n.x, 2.7, n.z, 'ค่ายได้ยินเสียง!', 'text-red-300 font-bold')
  }
  n.hitsLeft = Math.max(0, n.hitsLeft - effectiveHits)
  n.hp = Math.round((n.hitsLeft / Math.max(1, n.hitsRequired)) * n.maxHp)
  n.wobbleTimer = isHeavy || critShatter ? 0.25 : 0.16

  // Open 1.25s Weak-Spot window after Hit 1 on Standard Ore Veins
  if (!critShatter && isStandardOreKind(n.kind) && n.hitCount === 1 && n.hitsLeft > 0) {
    n.weakSpotTimer = 1.25
    host.spawnFloatingText(n.x, 2.25, n.z, 'CRACK! RMB HEAVY', 'text-yellow-300 font-bold')
  }

  // Unstable Astral Fissure (Z8): every 2nd hit emits violet Void ripple & aggros enemies within 18u
  if (n.kind === 'astralOre' && n.hitCount % 2 === 0 && n.hitsLeft > 0) {
    host.spawnParticles(n.x, 1.3, n.z, 0xa855f7, 16)
    host.alertEnemiesNear(n.x, n.z, 18)
    host.spawnFloatingText(n.x, 2.3, n.z, 'VOID RIPPLE!', 'text-purple-300 font-bold')
  }

  // Pristine Rich Motherlode Multi-Stage Burst at 50% progress
  if (
    n.grade === 'pristine' &&
    !n.midBurstDone &&
    n.hitsLeft > 0 &&
    n.hitsLeft <= Math.ceil(n.hitsRequired * 0.5)
  ) {
    n.midBurstDone = true
    const spec = KIND_DROP_MAP[n.kind]
    if (spec) {
      const burstQty = host.nextRng() < 0.5 ? 2 : 1
      spawnLooseMaterialDrop(host, n, spec.tplId, burstQty, 3.0, n.kind === 'astralOre')
    }
    triggerPristineAmbush(host, n)
  }

  const sparkColor =
    critShatter || n.grade === 'pristine'
      ? 0xfbbf24
      : n.grade === 'pure'
        ? 0x22d3ee
        : n.kind === 'mythril'
          ? 0x38bdf8
          : n.kind === 'astralOre'
            ? 0xd8b4fe
            : 0xd6d3d1

  if (!critShatter) {
    host.spawnParticles(n.x, 1.05, n.z, sparkColor, isHeavy ? 14 : 6)
    host.audio.play(nodeSound(n.kind), { x: n.x, z: n.z, rate: isHeavy ? 0.82 : 1, gain: isHeavy ? 1.25 : 1 })
  }

  if (isHeavy || critShatter) {
    host.vfxManager.spawnHitImpact(
      new THREE.Vector3(n.x, getTerrainHeight(n.x, n.z) + 1.0, n.z),
      { heavy: true, color: sparkColor },
    )
    if (!critShatter) host.triggerCamShake(0.14)
  }

  const hitsDone = n.hitsRequired - n.hitsLeft
  const gradeTag = n.grade === 'pristine' ? 'PRISTINE ' : n.grade === 'pure' ? 'PURE ' : ''
  host.spawnFloatingText(
    n.x,
    1.75,
    n.z,
    `${isHeavy ? 'HEAVY ' : ''}${gradeTag}${hitsDone}/${n.hitsRequired}`,
    n.grade === 'pristine'
      ? 'text-amber-300 font-bold'
      : n.grade === 'pure'
        ? 'text-cyan-300 font-semibold'
        : 'text-stone-200',
  )

  if (n.hitsLeft <= 0) {
    harvestResourceNode(host, n)
  } else {
    updateNearbyNodeTarget(host, n)
  }
}

function getRespawnDuration(
  kind: ResourceKind,
  grade: OreGrade,
  isEvent: boolean,
  isSurgeNode: boolean,
  rng: () => number,
): number {
  if (isEvent || isSurgeNode) return 999
  if (kind === 'astralOre') return 65 + rng() * 25 // 65..90s
  if (grade === 'pristine') return 75 + rng() * 35 // 75..110s
  if (isForageKind(kind)) return 25 + rng() * 10 // 25..35s
  return 40 + rng() * 20 // 40..60s (Standard Ore Veins)
}

function triggerPristineAmbush(host: GatheringHost, n: ResourceNode): void {
  const zone = getZoneAt(n.x, n.z)
  if (zone.id < 3) return
  const guardianType: EnemyType =
    zone.id >= 8
      ? 'void_wraith'
      : zone.id >= 5
        ? 'stone_golem'
        : zone.id >= 4
          ? 'chieftain'
          : 'moss_golem'

  const count = zone.id >= 5 ? 2 : 1
  for (let i = 0; i < count; i++) {
    const ang = host.nextRng() * Math.PI * 2
    const sx = n.x + Math.cos(ang) * 3.4
    const sz = n.z + Math.sin(ang) * 3.4
    host.spawnEnemy(guardianType, sx, sz, n.x, n.z, true)
  }
  host.pushFeed(
    `Living Node Ambush! เหมือง Pristine ปลุกผู้พิทักษ์ ${count} ตัวออกมาปกป้องแร่!`,
    'text-amber-300 font-bold',
  )
  host.audio.play('gather_ambush', { x: n.x, z: n.z })
}

export function harvestResourceNode(host: GatheringHost, n: ResourceNode): void {
  n.alive = false
  n.mesh.visible = false
  n.weakSpotTimer = 0
  n.respawn = getRespawnDuration(n.kind, n.grade, n.isEvent, Boolean(n.isSurgeNode), host.nextRng)

  // Gathering Momentum Streak (1..5, 30s)
  host.state.gatherStreak = Math.min(5, (host.state.gatherStreak ?? 0) + 1)
  host.state.gatherStreakTime = 30

  const burstColor =
    n.grade === 'pristine'
      ? 0xfbbf24
      : n.grade === 'pure'
        ? 0x22d3ee
        : n.kind === 'mythril'
          ? 0x38bdf8
          : n.kind === 'rune'
            ? 0x22d3ee
            : 0xa16207
  host.spawnParticles(n.x, 1.0, n.z, burstColor, n.grade === 'pristine' ? 22 : 14)
  host.audio.play('loot')

  const prospector = getProspectorBonuses(host.state)
  const doubled = prospector.doubleYieldChance > 0 && host.nextRng() < prospector.doubleYieldChance
  const mult = doubled ? 2 : 1

  if (prospector.hasProspectorRing) {
    host.state.prospectorBuffTime = 6.0
  }

  const spec = KIND_DROP_MAP[n.kind]
  if (spec) {
    const isAstral = n.kind === 'astralOre'
    const rawBase = isForageKind(n.kind)
      ? host.nextRng() < 0.45
        ? 3
        : 2
      : isAstral
        ? host.nextRng() < 0.45
          ? 2
          : 1
        : spec.baseQty
    const qty = rawBase * mult
    spawnLooseMaterialDrop(host, n, spec.tplId, qty, 2.6, isAstral)
    host.gainXp(spec.xp)
    if (spec.quest) {
      host.advanceQuest(spec.quest.key, qty)
      recordQuestEvent(host.state, {
        kind: 'harvest_mat',
        targetKey: spec.quest.matKey,
        zoneId: spec.quest.zoneId,
        amount: qty,
      })
    }
    host.spawnFloatingText(
      n.x,
      1.95,
      n.z,
      `${spec.label} ×${qty}${doubled ? ' (PROSPECTOR x2!)' : ''}`,
      spec.color,
    )
    if (isAstral) {
      host.pushFeed(
        'ขุดได้ Astral Ore ดรอปบนพื้น! เก็บแล้วเดินไปที่ Extraction Shrine (ห้ามใช้ [H] วาร์ป)',
        'text-purple-300 font-semibold',
      )
    }
  }

  // 3-Grade catalyst ground drops
  if (n.grade === 'pure') {
    spawnLooseMaterialDrop(host, n, 'mat_pure_ore', 1, 3.1, false)
    host.spawnFloatingText(n.x, 2.45, n.z, 'PURE ORE DROP!', 'text-cyan-300 font-bold')
  } else if (n.grade === 'pristine') {
    spawnLooseMaterialDrop(host, n, 'mat_pristine_ore', 1, 3.3, false)
    host.spawnFloatingText(n.x, 2.55, n.z, 'PRISTINE ORE DROP!', 'text-amber-300 font-bold')
    if (!n.midBurstDone) triggerPristineAmbush(host, n)
    // 12% Prospector gear jackpot from Pristine veins
    if (host.nextRng() < 0.12) {
      const tpl = host.nextRng() < 0.5 ? 'card_goblin_miner' : 'acc_prospector_ring'
      const bonusItem = createItemInstance(tpl, {
        tradable: true,
        origin: 'farm',
        oreGrade: 'pristine',
      })
      if (bonusItem) {
        applyIconUrlToItem(bonusItem)
        host.spawnWorldDrop({ kind: 'item', x: n.x, z: n.z, item: bonusItem, spread: 2.8 })
        host.pushFeed(`Pristine Jackpot! ดรอป ${bonusItem.name} บนพื้น!`, 'text-amber-300 font-bold')
      }
    }
  }

  host.state.nearbyNodeTarget = null
  // host.emit() schedules the debounced idle-time save (no synchronous profile write per node)
  host.emit()
}

function findJitteredRespawnPos(
  host: GatheringHost,
  anchorX: number,
  anchorZ: number,
): { x: number; z: number } {
  for (let attempt = 0; attempt < 8; attempt++) {
    const ang = host.nextRng() * Math.PI * 2
    const dist = 1.0 + host.nextRng() * 3.5
    const nx = anchorX + Math.cos(ang) * dist
    const nz = anchorZ + Math.sin(ang) * dist
    const h = getTerrainHeight(nx, nz)
    if (h < 0.25) continue
    const nearby = host.spatialGrid.queryRadius(nx, nz, 1.8)
    let blocked = false
    for (const obs of nearby) {
      if (Math.hypot(nx - obs.x, nz - obs.z) < obs.r + 1.1) {
        blocked = true
        break
      }
    }
    if (!blocked) return { x: nx, z: nz }
  }
  return { x: anchorX, z: anchorZ }
}

/** Respawn inside the node's harvest site: a free slot away from the player, not on an obstacle. */
function pickSiteRespawnPos(host: GatheringHost, n: ResourceNode): { x: number; z: number } {
  const site = n.siteId ? getHarvestSite(n.siteId) : undefined
  if (!site) return findJitteredRespawnPos(host, n.anchorX, n.anchorZ)
  const slots = getSiteSlots(site)
  const taken = new Set<number>()
  for (const o of host.resourceNodes) if (o !== n && o.siteId === n.siteId && o.slotIndex !== undefined) taken.add(o.slotIndex)
  const pp = host.playerGroup.position
  const free: number[] = []
  for (let i = 0; i < slots.length; i++) {
    if (taken.has(i) || i === n.slotIndex) continue
    const s = slots[i]
    if (Math.hypot(s.x - pp.x, s.z - pp.z) < 8) continue
    const blocked = host.spatialGrid.queryRadius(s.x, s.z, 3).some((o) => Math.hypot(s.x - o.x, s.z - o.z) < o.r + 1.1)
    if (!blocked) free.push(i)
  }
  if (free.length === 0) return { x: n.x, z: n.z }
  const pick = free[Math.floor(host.nextRng() * free.length)]
  n.slotIndex = pick
  return slots[pick]
}

function startZoneVeinSurge(host: GatheringHost): void {
  const zoneId = 1 + Math.floor(host.nextRng() * 7) // Z1..Z7
  const zoneDef = ZONES[zoneId]
  const zoneName = zoneDef?.name ?? `Zone ${zoneId}`
  host.state.veinSurge = { zoneId, zoneName, timeLeft: 300 } // 5 min surge
  host.state.veinSurgeCooldown = 480 // 8 min rotation

  const spots = SURGE_DEEP_POCKETS[zoneId] ?? []
  for (const spot of spots) {
    host.spawnSurgeNode(spot.kind, spot.x, spot.z)
  }

  host.pushFeed(
    `Zone Vein Surge! แร่ใน ${zoneName} (Z${zoneId}) ทวีคูณโอกาส Pure/Pristine ×2 + เกิด Motherlode พิเศษ 2 จุด นาน 5 นาที!`,
    'text-amber-300 font-bold',
  )
  host.audio.play('levelup')
  host.emitHud()
}

function clearZoneVeinSurge(host: GatheringHost): void {
  host.state.veinSurge = null
  for (let i = host.resourceNodes.length - 1; i >= 0; i--) {
    const n = host.resourceNodes[i]
    if (n.isSurgeNode) {
      n.mesh.parent?.remove(n.mesh)
      host.resourceNodes.splice(i, 1)
    }
  }
  host.emitHud()
}

function updateNearbyNodeTarget(host: GatheringHost, forced?: ResourceNode | null): void {
  let best: ResourceNode | null = forced && forced.alive ? forced : null
  if (!best) {
    const px = host.playerGroup.position.x
    const pz = host.playerGroup.position.z
    let bestDistSq = 4.5 * 4.5
    for (let i = 0; i < host.resourceNodes.length; i++) {
      const n = host.resourceNodes[i]
      if (!n.alive) continue
      const dx = px - n.x
      const dz = pz - n.z
      const dSq = dx * dx + dz * dz
      if (dSq <= bestDistSq) {
        bestDistSq = dSq
        best = n
      }
    }
  }

  const prev = host.state.nearbyNodeTarget
  if (!best) {
    if (prev) {
      host.state.nearbyNodeTarget = null
      host.emitHud()
    }
    return
  }

  const hitsDone = best.hitsRequired - best.hitsLeft
  const weakSpotActive = best.weakSpotTimer > 0
  if (
    prev &&
    prev.id === best.id &&
    prev.hitsDone === hitsDone &&
    prev.hitsRequired === best.hitsRequired &&
    prev.weakSpotActive === weakSpotActive
  ) {
    return
  }

  const next: NearbyNodeTargetInfo = {
    id: best.id,
    kind: best.kind,
    label: NODE_LABELS[best.kind] ?? best.kind,
    grade: best.grade,
    hitsDone,
    hitsRequired: best.hitsRequired,
    weakSpotActive,
  }
  host.state.nearbyNodeTarget = next
  host.emitHud()
}

export function stepResourceNodes(host: GatheringHost, dt: number, tSec: number): void {
  // Prospector ring haste timer
  if ((host.state.prospectorBuffTime ?? 0) > 0) {
    host.state.prospectorBuffTime = Math.max(0, (host.state.prospectorBuffTime ?? 0) - dt)
  }

  // Gathering Momentum decay (30s)
  if ((host.state.gatherStreakTime ?? 0) > 0) {
    host.state.gatherStreakTime = Math.max(0, (host.state.gatherStreakTime ?? 0) - dt)
    if (host.state.gatherStreakTime === 0 && (host.state.gatherStreak ?? 0) > 0) {
      host.state.gatherStreak = 0
      host.emitHud()
    }
  }

  // Dynamic Zone Vein Surge timer (first at 90s, 5m duration, 8m rotation)
  if (host.state.started) {
    if (host.state.veinSurge) {
      host.state.veinSurge.timeLeft -= dt
      if (host.state.veinSurge.timeLeft <= 0) {
        clearZoneVeinSurge(host)
      }
    } else {
      const cd = host.state.veinSurgeCooldown ?? 90
      const nextCd = cd - dt
      host.state.veinSurgeCooldown = nextCd
      if (nextCd <= 0) {
        startZoneVeinSurge(host)
      }
    }
  }

  const surgeZoneId = host.state.veinSurge?.zoneId ?? -1
  const streakBonus = (host.state.gatherStreak ?? 0) * 0.03
  const px = host.playerGroup.position.x
  const pz = host.playerGroup.position.z
  const targetId = host.state.nearbyNodeTarget?.id ?? null

  for (let i = 0; i < host.resourceNodes.length; i++) {
    const n = host.resourceNodes[i]
    if (n.alive) {
      const dist = Math.hypot(px - n.x, pz - n.z)
      const isFocused = dist <= 4.5 || n.id === targetId
      const proximityFocus = isFocused ? 1 : dist < 8.0 ? Math.max(0, 1 - (dist - 4.5) / 3.5) : 0

      if (n.weakSpotTimer > 0) {
        n.weakSpotTimer = Math.max(0, n.weakSpotTimer - dt)
      }
      if (n.wobbleTimer > 0) {
        n.wobbleTimer = Math.max(0, n.wobbleTimer - dt)
        const p = Math.sin((n.wobbleTimer / 0.25) * Math.PI) * 0.16
        n.mesh.scale.set(1 + p, Math.max(0.78, 1 - p * 0.7), 1 + p)
        if (n.wobbleTimer === 0) n.mesh.scale.set(1, 1, 1)
      }
      if (n.auraMesh) {
        n.auraMesh.rotation.y = tSec * (n.grade === 'pristine' ? 1.15 : n.grade === 'pure' ? 0.8 : 0.5)
        for (let c = 0; c < n.auraMesh.children.length; c++) {
          const ch = n.auraMesh.children[c]
          const baseY = ch.userData.baseY as number | undefined
          if (baseY !== undefined) {
            const ph = (ch.userData.phase as number | undefined) ?? 0
            const twinkle = 0.55 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(tSec * 4.2 + ph), 3)
            ch.position.y = baseY + Math.sin(tSec * 2.4 + ph) * 0.22
            const baseScale = ch.userData.baseScale as number | undefined
            if (baseScale !== undefined && (ch as THREE.Sprite).isSprite) {
              const spr = ch as THREE.Sprite
              ch.scale.set(baseScale * 0.85 * twinkle, baseScale * 1.7 * twinkle, 1)
              const sm = spr.material as THREE.SpriteMaterial
              const baseOpacity = (ch.userData.baseOpacity as number | undefined) ?? 0.82
              sm.opacity = baseOpacity * (0.35 + 0.65 * twinkle)
              sm.rotation = ph + tSec * 0.35
            } else {
              ch.scale.set(0.65 * twinkle, 1.85 * twinkle, 0.65 * twinkle)
            }
          }
        }
      }
      // Specular glint wave + proximity rim focus + bright fracture flash when Weak-Spot is active
      const phase = (n.x * 0.13 + n.z * 0.17) % (Math.PI * 2)
      const glint = Math.pow(0.5 + 0.5 * Math.sin(tSec * 2.5 + phase), 5)
      const weakPulse = n.weakSpotTimer > 0 ? 0.45 + 0.35 * Math.sin(tSec * 24) : 0
      const boost = n.grade === 'pristine' ? 0.22 : n.grade === 'pure' ? 0.16 : 0.12
      const sheenBoost = weakPulse > 0 ? 1.8 : 1 + proximityFocus * 0.35
      const rootSheen = n.mesh.userData?.sheenUniforms as
        | { uSheenTime?: { value: number }; uSheenBoost?: { value: number }; uSheenFocus?: { value: number } }
        | undefined
      if (rootSheen) {
        if (rootSheen.uSheenTime) rootSheen.uSheenTime.value = tSec
        if (rootSheen.uSheenBoost) rootSheen.uSheenBoost.value = sheenBoost
        if (rootSheen.uSheenFocus) rootSheen.uSheenFocus.value = proximityFocus
      }
      // Pulse opaque silhouette outline tightly on proximity / Weak-Spot (supports solid & alpha-cutout herb meshes)
      const outlineMats = n.mesh.userData?.outlineMaterials as THREE.MeshBasicMaterial[] | undefined
      if (outlineMats && outlineMats.length > 0) {
        const brighten =
          weakPulse > 0
            ? 0.45 + 0.35 * Math.sin(tSec * 24)
            : proximityFocus * (0.2 + 0.12 * Math.sin(tSec * 5.2))
        for (let mIdx = 0; mIdx < outlineMats.length; mIdx++) {
          const om = outlineMats[mIdx]
          const baseCol = om.userData.baseColor as THREE.Color | undefined
          if (baseCol) {
            om.color.copy(baseCol).multiplyScalar(1 + brighten)
          }
        }
        const baseOutlineScale = (n.mesh.userData?.outlineBaseScale as number | undefined) ?? 1.04
        const extraScale = weakPulse > 0 ? 0.025 : proximityFocus * 0.015
        const entries = n.mesh.userData?.outlineEntries as
          | Array<{ mesh: THREE.Mesh; center: THREE.Vector3; baseScaleOffset?: number }>
          | undefined
        if (entries) {
          for (let e = 0; e < entries.length; e++) {
            const entry = entries[e]
            const nextScale = baseOutlineScale + (entry.baseScaleOffset ?? 0) + extraScale
            entry.mesh.position.copy(entry.center).multiplyScalar(1 - nextScale)
            entry.mesh.scale.setScalar(nextScale)
          }
        }
      }
      n.mesh.traverse((obj) => {
        if (obj.name === '__node_outline') return
        const mesh = obj as THREE.Mesh
        if (!mesh.isMesh) return
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        for (const rawMat of mats) {
          const mat = rawMat as THREE.MeshStandardMaterial | undefined
          if (!mat) continue
          if (!rootSheen) {
            const sheen = mat.userData?.sheenUniforms as
              | { uSheenTime?: { value: number }; uSheenBoost?: { value: number }; uSheenFocus?: { value: number } }
              | undefined
            if (sheen?.uSheenTime) sheen.uSheenTime.value = tSec
            if (sheen?.uSheenBoost) sheen.uSheenBoost.value = sheenBoost
            if (sheen?.uSheenFocus) sheen.uSheenFocus.value = proximityFocus
          }
          if (typeof mat.userData?.baseEmissiveIntensity === 'number') {
            if (weakPulse > 0) {
              mat.emissiveIntensity = mat.userData.baseEmissiveIntensity + weakPulse
            } else if (mat.userData.baseEmissiveIntensity > 0) {
              mat.emissiveIntensity =
                mat.userData.baseEmissiveIntensity + glint * boost + proximityFocus * 0.18
            }
          }
        }
      })
    } else if (!n.isEvent && !n.isSurgeNode) {
      n.respawn -= dt
      if (n.respawn <= 0) {
        const pos = n.siteId ? pickSiteRespawnPos(host, n) : findJitteredRespawnPos(host, n.anchorX, n.anchorZ)
        n.x = pos.x
        n.z = pos.z
        const respawnY = getTerrainHeight(pos.x, pos.z)
        n.mesh.position.set(pos.x, respawnY, pos.z)
        // Every respawn looks a little different: random facing + 90-118% size
        n.mesh.rotation.y = host.nextRng() * Math.PI * 2
        n.mesh.scale.setScalar(0.9 + host.nextRng() * 0.28)
        const sheen = n.mesh.userData.sheenUniforms as
          | { uSheenOrigin?: { value: THREE.Vector3 } }
          | undefined
        sheen?.uSheenOrigin?.value.set(pos.x, respawnY, pos.z)
        const nodeZone = getZoneAt(pos.x, pos.z).id
        const nextGrade = rollNodeGrade(pos.x, pos.z, host.nextRng, undefined, {
          isStarterNode: n.isStarterNode,
          band: n.siteBand,
          maxGrade: n.siteId ? getHarvestSite(n.siteId)?.maxGrade : undefined,
          streakBonus,
          inSurgeZone: nodeZone === surgeZoneId,
        })
        applyNodeGradeVisual(n, nextGrade)
        n.hp = n.maxHp
        n.alive = true
        n.mesh.visible = true
      }
    }
  }

  updateNearbyNodeTarget(host)
}
