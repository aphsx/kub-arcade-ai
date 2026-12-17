import { ALL_SAGA_QUESTS, MAIN_SAGA_QUESTS } from '@/game/data/quests'
import { FRONTIER_ENEMY_SPAWNS, WAYSTONES, ZONES } from '@/game/data/zones'
import { getSunhavenLandmark } from '@/game/world/town/sunhavenLandmarks'
import type {
  ActiveHuntContract,
  ActiveQuestProgress,
  EnemyType,
  GameState,
  ItemInstance,
  MaterialKey,
  QuestBannerEvent,
  QuestObjective,
  QuestSystemState,
  Rarity,
  RequisitionOrder,
  SagaQuestDef,
} from '@/game/types'

const RARITY_RANK: Record<Rarity, number> = {
  common: 0,
  uncommon: 1,
  rare: 2,
  epic: 3,
  mythic: 4,
}

let reqSeq = 1
function nextReqId(): string {
  reqSeq += 1
  return `req_${Date.now().toString(36)}_${reqSeq}`
}

export function getQuestDef(id: string): SagaQuestDef | undefined {
  return ALL_SAGA_QUESTS.find((q) => q.id === id)
}

export function createInitialQuestSystem(playerLevel = 1, rng: () => number = Math.random): QuestSystemState {
  const quests: Record<string, ActiveQuestProgress> = {}
  for (const def of ALL_SAGA_QUESTS) {
    quests[def.id] = {
      id: def.id,
      objectives: def.objectives.map((o) => ({ ...o, progress: 0 })),
      completed: false,
      claimed: false,
    }
  }
  const state: QuestSystemState = {
    quests,
    pinnedIds: ['main_act1_warlord', 'side_first_forge'],
    requisitions: [],
    activeContract: null,
    requisitionsCompleted: 0,
    contractsCompleted: 0,
    compassEnabled: true,
    lastBanner: null,
  }
  state.requisitions = generateRequisitionBoard(playerLevel, rng)
  return state
}

/** Safely hydrates legacy saves lacking questSystem or newly added quests. */
export function ensureQuestSystem(state: GameState, rng: () => number = Math.random): QuestSystemState {
  if (!state.questSystem) {
    state.questSystem = createInitialQuestSystem(state.level || 1, rng)
    return state.questSystem
  }
  const qs = state.questSystem
  if (!qs.quests) qs.quests = {}
  for (const def of ALL_SAGA_QUESTS) {
    if (!qs.quests[def.id]) {
      qs.quests[def.id] = {
        id: def.id,
        objectives: def.objectives.map((o) => ({ ...o, progress: 0 })),
        completed: false,
        claimed: false,
      }
    }
  }
  if (!Array.isArray(qs.requisitions) || qs.requisitions.length < 4) {
    qs.requisitions = generateRequisitionBoard(state.level || 1, rng)
  }
  if (!Array.isArray(qs.pinnedIds)) {
    qs.pinnedIds = ['main_act1_warlord']
  }
  if (typeof qs.compassEnabled !== 'boolean') qs.compassEnabled = true
  return qs
}

export function isQuestUnlocked(qs: QuestSystemState, def: SagaQuestDef): boolean {
  if (!def.prerequisiteId) return true
  return Boolean(qs.quests[def.prerequisiteId]?.claimed)
}

export function getActiveMainAct(qs: QuestSystemState): SagaQuestDef | null {
  for (const act of MAIN_SAGA_QUESTS) {
    if (!qs.quests[act.id]?.claimed) return act
  }
  return null
}

/** Generates 4 on-demand anti-inflation Frontier Requisitions scaled to player level bracket. */
export function generateRequisitionBoard(
  level: number,
  rng: () => number = Math.random,
): RequisitionOrder[] {
  const orders: RequisitionOrder[] = []
  orders.push(buildSingleRequisition(level, 'material_burn', rng))
  orders.push(buildSingleRequisition(level, 'gear_burn', rng))
  orders.push(buildSingleRequisition(level, 'card_dust_burn', rng))
  orders.push(buildSingleRequisition(level, 'hybrid_trophy', rng))
  return orders
}

export function buildSingleRequisition(
  level: number,
  kind: RequisitionOrder['kind'],
  rng: () => number = Math.random,
): RequisitionOrder {
  const tier: 1 | 2 | 3 = level >= 33 ? 3 : level >= 16 ? 2 : 1

  if (kind === 'material_burn') {
    if (tier === 1) {
      return {
        id: nextReqId(),
        title: 'ส่งเสบียงป่าและสมุนไพร',
        tier,
        kind,
        zoneId: 1,
        matCosts: { wood: 12, herb: 6 },
        rewards: { xp: 420, frontierScrip: 14, mats: { riftKey: 1, stabilizer: 1 } },
      }
    }
    if (tier === 2) {
      const alt = rng() < 0.5
      return {
        id: nextReqId(),
        title: alt ? 'ส่งผลึกรูนโบราณ' : 'ส่งแร่เหล็กและมิธริล',
        tier,
        kind,
        zoneId: alt ? 3 : 5,
        matCosts: alt ? { rune: 8 } : { iron: 10, mythril: 4 },
        rewards: { xp: 1450, frontierScrip: 24, mats: { reforgeShards: 3, blessedStabilizer: 1 } },
      }
    }
    return {
      id: nextReqId(),
      title: 'ส่งแร่ Astral Ore จาก Zone 8',
      tier,
      kind,
      zoneId: 8,
      matCosts: { astralOre: 3, frostcrystal: 3 },
      rewards: { xp: 4200, frontierScrip: 42, mats: { corruptionOrb: 1, dragonwardShard: 2 } },
    }
  }

  if (kind === 'gear_burn') {
    if (tier === 1) {
      return {
        id: nextReqId(),
        title: 'เผาอุปกรณ์ Rare+ เข้าคลังกองทัพ',
        tier,
        kind,
        zoneId: 0,
        gearBurn: { count: 2, minRarity: 'rare' },
        rewards: { xp: 520, frontierScrip: 18, mats: { reforgeShards: 2, huntContract: 1 } },
      }
    }
    if (tier === 2) {
      return {
        id: nextReqId(),
        title: 'ส่งมอบอุปกรณ์ Epic (ปลดล็อกแล้ว)',
        tier,
        kind,
        zoneId: 0,
        gearBurn: { count: 1, minRarity: 'epic' },
        rewards: { xp: 1750, frontierScrip: 28, mats: { blessedStabilizer: 1, riftKey: 1, dragonwardShard: 1 } },
      }
    }
    return {
      id: nextReqId(),
      title: 'ส่งมอบอาวุธ/เกราะตีบวก +5 ขึ้นไป',
      tier,
      kind,
      zoneId: 0,
      gearBurn: { count: 1, minRarity: 'rare', minPlus: 5 },
      rewards: { xp: 4800, frontierScrip: 48, mats: { corruptionOrb: 1, dragonwardShard: 2, cardExtractor: 1 } },
    }
  }

  if (kind === 'card_dust_burn') {
    return {
      id: nextReqId(),
      title: 'ส่งมอบการ์ดวิญญาณ + Arcane Dust',
      tier,
      kind,
      zoneId: 0,
      cardBurnCount: 1,
      matCosts: { arcaneDust: tier === 3 ? 20 : tier === 2 ? 15 : 12 },
      rewards: {
        xp: tier === 3 ? 4000 : tier === 2 ? 1600 : 600,
        frontierScrip: tier === 3 ? 40 : tier === 2 ? 26 : 16,
        mats:
          tier === 3
            ? { corruptionOrb: 1, riftKey: 1 }
            : tier === 2
              ? { cardExtractor: 1, reforgeShards: 3 }
              : { huntContract: 1, reforgeShards: 2 },
      },
    }
  }

  // hybrid_trophy
  if (tier === 1) {
    return {
      id: nextReqId(),
      title: 'ล่ามอนสเตอร์ป่า + ส่งแร่เหล็ก',
      tier,
      kind,
      zoneId: 1,
      matCosts: { iron: 4 },
      killTarget: { zoneId: 1, label: 'กำจัดมอนสเตอร์โซน 1–2', target: 6, progress: 0 },
      rewards: { xp: 680, frontierScrip: 20, mats: { huntContract: 1, stabilizer: 1 } },
    }
  }
  if (tier === 2) {
    return {
      id: nextReqId(),
      title: 'ล่า Elite / บอส + ส่งผลึกรูน',
      tier,
      kind,
      zoneId: 4,
      matCosts: { rune: 4 },
      killTarget: { eliteOnly: true, label: 'กำจัด Elite ใดก็ได้', target: 2, progress: 0 },
      rewards: { xp: 2100, frontierScrip: 32, mats: { huntContract: 1, dragonwardShard: 1, reforgeShards: 3 } },
    }
  }
  return {
    id: nextReqId(),
    title: 'ปราบบอสระดับสูง + ส่งหินภูเขาไฟ/น้ำแข็ง',
    tier,
    kind,
    zoneId: 6,
    matCosts: { frostcrystal: 4 },
    killTarget: { eliteOnly: true, label: 'กำจัด Elite/Boss โซน 6–8', target: 3, progress: 0 },
    rewards: { xp: 5600, frontierScrip: 52, mats: { corruptionOrb: 1, dragonwardShard: 2, huntContract: 1 } },
  }
}

export function isItemEligibleForRequisition(
  item: ItemInstance,
  order: RequisitionOrder,
): boolean {
  if (item.locked || item.unextractedZone5) return false
  if (order.gearBurn) {
    if (!item.slot) return false
    if ((RARITY_RANK[item.rarity] ?? 0) < (RARITY_RANK[order.gearBurn.minRarity] ?? 0)) return false
    if (order.gearBurn.minPlus && (item.plus || 0) < order.gearBurn.minPlus) return false
    return true
  }
  if (order.cardBurnCount && order.cardBurnCount > 0) {
    return Boolean(item.cardId)
  }
  return false
}

export function canFulfillRequisition(
  state: GameState,
  order: RequisitionOrder,
  selectedItemUids: string[] = [],
): boolean {
  if (order.killTarget && order.killTarget.progress < order.killTarget.target) return false
  if (order.matCosts) {
    for (const [k, need] of Object.entries(order.matCosts) as Array<[MaterialKey, number]>) {
      if ((state.mats[k] ?? 0) < need) return false
    }
  }
  if (order.gearBurn) {
    const eligible = state.gridItems.filter((it) => isItemEligibleForRequisition(it, order))
    if (selectedItemUids.length > 0) {
      const picked = selectedItemUids
        .map((uid) => eligible.find((it) => it.uid === uid))
        .filter(Boolean)
      return picked.length >= order.gearBurn.count
    }
    return eligible.length >= order.gearBurn.count
  }
  if (order.cardBurnCount && order.cardBurnCount > 0) {
    const eligible = state.gridItems.filter((it) => isItemEligibleForRequisition(it, order))
    if (selectedItemUids.length > 0) {
      const picked = selectedItemUids
        .map((uid) => eligible.find((it) => it.uid === uid))
        .filter(Boolean)
      return picked.length >= order.cardBurnCount
    }
    return eligible.length >= order.cardBurnCount
  }
  return true
}

/** Progress hook called from GameEngine whenever a gameplay event occurs. Returns newly completed quest titles. */
export function recordQuestEvent(
  state: GameState,
  evt: {
    kind: QuestObjective['kind']
    targetKey?: string
    zoneId?: number
    amount?: number
    isElite?: boolean
    isBoss?: boolean
  },
): { completedTitles: string[]; banner: QuestBannerEvent | null } {
  const qs = ensureQuestSystem(state)
  const amt = evt.amount ?? 1
  const completedTitles: string[] = []
  let banner: QuestBannerEvent | null = null

  // 1) Update unlocked Layer 1 quests (Main Acts & Mastery)
  for (const def of ALL_SAGA_QUESTS) {
    if (!isQuestUnlocked(qs, def)) continue
    const prog = qs.quests[def.id]
    if (!prog || prog.claimed) continue
    let changed = false
    for (const obj of prog.objectives) {
      if (obj.progress >= obj.target) continue
      if (obj.kind !== evt.kind) continue
      if (obj.kind === 'enhance_plus') {
        if (amt >= obj.target) {
          obj.progress = obj.target
          changed = true
        }
        continue
      }
      if (obj.targetKey && obj.targetKey !== evt.targetKey) continue
      if (
        obj.zoneId !== undefined &&
        obj.zoneId !== 0 &&
        evt.zoneId !== undefined &&
        obj.zoneId !== evt.zoneId &&
        obj.kind !== 'kill_enemy'
      ) {
        continue
      }
      obj.progress = Math.min(obj.target, obj.progress + amt)
      changed = true
    }
    if (changed && !prog.completed && prog.objectives.every((o) => o.progress >= o.target)) {
      prog.completed = true
      completedTitles.push(def.title)
      banner = {
        id: `bn_${Date.now()}`,
        badge: def.layer === 'main' ? `ACT ${def.actNumber} COMPLETE` : 'MASTERY COMPLETE',
        title: def.title,
        subtitle: 'กด [J] หรือปุ่มรับรางวัลที่ Tracker ด้านขวา',
        tone: def.layer === 'main' ? 'gold' : 'cyan',
      }
      qs.lastBanner = banner
    }
  }

  // 2) Update hybrid_trophy Requisition kill targets
  if (evt.kind === 'kill_zone_mobs' || evt.kind === 'kill_enemy') {
    for (const req of qs.requisitions) {
      if (!req.killTarget || req.killTarget.progress >= req.killTarget.target) continue
      const kt = req.killTarget
      if (kt.eliteOnly && !evt.isElite && !evt.isBoss) continue
      if (kt.enemyType && kt.enemyType !== evt.targetKey) continue
      if (kt.zoneId !== undefined && evt.zoneId !== undefined && Math.abs(evt.zoneId - kt.zoneId) > 1) continue
      kt.progress = Math.min(kt.target, kt.progress + amt)
    }
  }

  return { completedTitles, banner }
}

/** Builds a dynamic Hunt Contract targeting an off-road coordinate in a zone matching player level. */
export function createHuntContractForLevel(
  level: number,
  rng: () => number = Math.random,
): {
  contract: ActiveHuntContract
  spawnTypes: EnemyType[]
} {
  const templates: Array<{
    minLv: number
    zoneId: number
    title: string
    spawnTypes: EnemyType[]
    targetNames: string
  }> = [
    {
      minLv: 1,
      zoneId: 1,
      title: 'Deepwood Alpha Pack Hunt',
      spawnTypes: ['chieftain', 'forest_wolf', 'goblin_archer'],
      targetNames: 'Empowered Chieftain & Pack',
    },
    {
      minLv: 8,
      zoneId: 2,
      title: 'Blood-Tide Ambush in Z2',
      spawnTypes: ['smuggler_marauder', 'smuggler_marauder', 'tideclaw_crab'],
      targetNames: 'Blood-Tide Raiders (Elite)',
    },
    {
      minLv: 14,
      zoneId: 3,
      title: 'Overgrown Sentinel Hunt in Z3',
      spawnTypes: ['moss_golem', 'jungle_spider', 'jungle_spider'],
      targetNames: 'Corrupted Moss Golem & Brood',
    },
    {
      minLv: 20,
      zoneId: 4,
      title: 'Twin Corrupted Elites in Z4',
      spawnTypes: ['sunscarred_mummy', 'dune_scorpion', 'dune_scorpion'],
      targetNames: 'Twin Corrupted Badlands Elites',
    },
    {
      minLv: 26,
      zoneId: 5,
      title: 'Obsidian Rampage in Z5',
      spawnTypes: ['stone_golem', 'crystal_stalker', 'crystal_stalker'],
      targetNames: 'Rampaging Ironcrag Elites',
    },
    {
      minLv: 34,
      zoneId: 6,
      title: 'Glacial Apex Hunt in Z6',
      spawnTypes: ['glacial_yeti', 'frostfang_wolf', 'frostfang_wolf'],
      targetNames: 'Glacial Apex Yeti & Pack',
    },
    {
      minLv: 42,
      zoneId: 7,
      title: 'Caldera Apex Hunt in Z7',
      spawnTypes: ['ash_templar', 'flame_drake', 'flame_drake'],
      targetNames: 'Ashen Templar & Flame Drakes',
    },
    {
      minLv: 48,
      zoneId: 8,
      title: 'Void Sovereign Hunt in Z8',
      spawnTypes: ['blighted_knight', 'void_wraith', 'void_wraith'],
      targetNames: 'Blighted Knight & Void Wraiths',
    },
  ]

  const eligible = templates.filter((t) => level >= t.minLv)
  const pick =
    eligible.length >= 2
      ? eligible[eligible.length - 1 - (rng() < 0.35 ? 1 : 0)]
      : eligible[0] || templates[0]

  // Dynamic off-road coordinate resolved from ZONES + FRONTIER_ENEMY_SPAWNS (works at any WORLD_HALF)
  const zoneSpawns = FRONTIER_ENEMY_SPAWNS.filter((s) =>
    pick.spawnTypes.includes(s.type),
  )
  const base =
    zoneSpawns.length > 0
      ? zoneSpawns[Math.floor(rng() * zoneSpawns.length)]
      : ZONES[pick.zoneId]?.spawn || { x: 118, z: 128 }
  const ang = rng() * Math.PI * 2
  const targetX = Math.round(base.x + Math.cos(ang) * 8)
  const targetZ = Math.round(base.z + Math.sin(ang) * 8)

  return {
    contract: {
      id: `hc_${Date.now().toString(36)}`,
      title: pick.title,
      zoneId: pick.zoneId,
      targetX,
      targetZ,
      targetNames: pick.targetNames,
      totalTargets: pick.spawnTypes.length,
      slainTargets: 0,
      enemyIds: [],
      completed: false,
      claimed: false,
      tier: Math.max(1, Math.ceil(pick.zoneId / 2)),
    },
    spawnTypes: pick.spawnTypes,
  }
}

/**
 * Dynamically resolves world XZ target for any Quest or Active Hunt Contract
 * from live ZONES, WAYSTONES, FRONTIER_ENEMY_SPAWNS, and SUNHAVEN_LANDMARKS.
 */
export function resolveQuestTargetCoords(
  qs: QuestSystemState,
  targetId?: string,
): { x: number; z: number; zoneId: number; label: string } | null {
  // Active Hunt Contract takes priority if targeted or if no specific quest given
  if (
    qs.activeContract &&
    !qs.activeContract.completed &&
    (!targetId || targetId === qs.activeContract.id || targetId === 'hunt_contract')
  ) {
    return {
      x: qs.activeContract.targetX,
      z: qs.activeContract.targetZ,
      zoneId: qs.activeContract.zoneId,
      label: qs.activeContract.title,
    }
  }

  const qId = targetId || qs.pinnedIds[0] || getActiveMainAct(qs)?.id
  if (!qId) return null
  const def = getQuestDef(qId)
  if (!def) return null
  const prog = qs.quests[def.id]
  const nextObj = prog?.objectives.find((o) => o.progress < o.target)

  if (def.zoneId === 0) {
    const forge = getSunhavenLandmark('forge_anvil')
    return { x: forge.x, z: forge.z, zoneId: 0, label: def.title }
  }

  if (nextObj?.kind === 'discover_waystone') {
    const ws = WAYSTONES.find((w) => w.zoneId === (nextObj.zoneId ?? def.zoneId))
    if (ws) return { x: ws.x, z: ws.z, zoneId: ws.zoneId, label: ws.name }
  }

  if (nextObj?.kind === 'kill_enemy' && nextObj.targetKey) {
    const bossSpawn = FRONTIER_ENEMY_SPAWNS.find((s) => s.type === nextObj.targetKey)
    if (bossSpawn) {
      return { x: bossSpawn.x, z: bossSpawn.z, zoneId: def.zoneId, label: nextObj.label }
    }
  }

  const zn = ZONES[def.zoneId]
  if (zn) {
    return { x: zn.spawn.x, z: zn.spawn.z, zoneId: zn.id, label: def.title }
  }
  return null
}
