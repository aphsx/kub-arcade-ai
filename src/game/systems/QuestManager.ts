import { ALL_SAGA_QUESTS, MAIN_SAGA_QUESTS } from '@/game/data/quests'
import { FRONTIER_ENEMY_SPAWNS, WAYSTONES, ZONES } from '@/game/data/zones'
import { getSunhavenLandmark } from '@/game/world/town/sunhavenLandmarks'
import type {
  ActiveHuntContract,
  ActiveQuestProgress,
  EnemyType,
  GameState,
  HuntContractOffer,
  MaterialKey,
  QuestBannerEvent,
  QuestObjective,
  QuestSystemState,
  SagaQuestDef,
} from '@/game/types'

let offerSeq = 1
function nextOfferId(): string {
  offerSeq += 1
  return `hco_${Date.now().toString(36)}_${offerSeq}`
}

export function getQuestDef(id: string): SagaQuestDef | undefined {
  return ALL_SAGA_QUESTS.find((q) => q.id === id)
}

interface HuntTemplate {
  minLv: number
  zoneId: number
  title: string
  spawnTypes: EnemyType[]
  targetNames: string
  juiceMat: MaterialKey
  juiceQty: number
  juiceLabel: string
  rewardsPreview: string
}

const HUNT_TEMPLATES: HuntTemplate[] = [
  {
    minLv: 1,
    zoneId: 1,
    title: 'ล่าฝูงขุนพลป่า Emerald Deepwood',
    spawnTypes: ['chieftain', 'forest_wolf', 'goblin_archer'],
    targetNames: 'Empowered Chieftain & Pack',
    juiceMat: 'wood',
    juiceQty: 4,
    juiceLabel: 'Wood ×4',
    rewardsPreview: 'Reforge Shards · Stabilizer · โอกาสการ์ด Z1',
  },
  {
    minLv: 8,
    zoneId: 2,
    title: 'ซุ่มโจมตีโจรสลัด Blood-Tide (Z2)',
    spawnTypes: ['smuggler_marauder', 'smuggler_marauder', 'tideclaw_crab'],
    targetNames: 'Blood-Tide Raiders (Elite)',
    juiceMat: 'iron',
    juiceQty: 4,
    juiceLabel: 'Iron ×4',
    rewardsPreview: 'Reforge Shards · Rift Key · อุปกรณ์ Rare+',
  },
  {
    minLv: 12,
    zoneId: 3,
    title: 'ปราบผู้พิทักษ์วิหารจมน้ำ (Z3)',
    spawnTypes: ['moss_golem', 'jungle_spider', 'jungle_spider'],
    targetNames: 'Corrupted Moss Golem & Brood',
    juiceMat: 'rune',
    juiceQty: 3,
    juiceLabel: 'Runestone ×3',
    rewardsPreview: 'Reforge Shards · Rift Key · โอกาสการ์ด Z3',
  },
  {
    minLv: 18,
    zoneId: 4,
    title: 'ล่าฝูงมัมมี่คำสาปผาแดง (Z4)',
    spawnTypes: ['sunscarred_mummy', 'dune_scorpion', 'dune_scorpion'],
    targetNames: 'Twin Corrupted Badlands Elites',
    juiceMat: 'sunstone',
    juiceQty: 3,
    juiceLabel: 'Sunstone ×3',
    rewardsPreview: 'Reforge Shards · Blessed Stabilizer · อุปกรณ์ Rare–Epic',
  },
  {
    minLv: 24,
    zoneId: 5,
    title: 'สกัดฝูงยักษ์ศิลาเหมืองมิธริล (Z5)',
    spawnTypes: ['stone_golem', 'crystal_stalker', 'crystal_stalker'],
    targetNames: 'Rampaging Ironcrag Elites',
    juiceMat: 'mythril',
    juiceQty: 3,
    juiceLabel: 'Mythril ×3',
    rewardsPreview: 'Reforge Shards · Dragonward Shard · โอกาส Corruption Orb',
  },
  {
    minLv: 32,
    zoneId: 6,
    title: 'ล่าราชันย์หิมะ Frostpeak (Z6)',
    spawnTypes: ['glacial_yeti', 'frostfang_wolf', 'frostfang_wolf'],
    targetNames: 'Glacial Apex Yeti & Pack',
    juiceMat: 'frostcrystal',
    juiceQty: 3,
    juiceLabel: 'Frostcrystal ×3',
    rewardsPreview: 'Reforge Shards · Dragonward Shard · อุปกรณ์ Epic T3',
  },
  {
    minLv: 40,
    zoneId: 7,
    title: 'ล่าอัศวินเถ้าถ่าน Caldera (Z7)',
    spawnTypes: ['ash_templar', 'flame_drake', 'flame_drake'],
    targetNames: 'Ashen Templar & Flame Drakes',
    juiceMat: 'arcaneDust',
    juiceQty: 8,
    juiceLabel: 'Arcane Dust ×8',
    rewardsPreview: 'Dragonward Shards · Corruption Orb · โอกาสการ์ดบอส',
  },
  {
    minLv: 46,
    zoneId: 8,
    title: 'ล่าอัศวินห้วงออบซิเดียน (Z8)',
    spawnTypes: ['blighted_knight', 'void_wraith', 'void_wraith'],
    targetNames: 'Blighted Knight & Void Wraiths',
    juiceMat: 'arcaneDust',
    juiceQty: 12,
    juiceLabel: 'Arcane Dust ×12',
    rewardsPreview: 'Dragonward Shards · Corruption Orb · อุปกรณ์ Epic–Mythic',
  },
]

/**
 * Generates 4 on-demand Hunt Contract offers scaled to the player's level across Z1-Z8.
 * Zero daily timers, zero item-burning chores: players hunt real Elite packs and optionally Juice with zone mats.
 */
export function generateHuntContractBoard(
  level: number,
  rng: () => number = Math.random,
): HuntContractOffer[] {
  const eligible = HUNT_TEMPLATES.filter((t) => level >= t.minLv)
  const pool = eligible.length >= 4 ? eligible.slice(-5) : HUNT_TEMPLATES.slice(0, 4)
  const shuffled = [...pool].sort(() => rng() - 0.5)
  const picked = shuffled.slice(0, 4)
  while (picked.length < 4) {
    picked.push(HUNT_TEMPLATES[picked.length % HUNT_TEMPLATES.length])
  }
  return picked.map((tpl) => {
    const tier = Math.max(1, Math.ceil(tpl.zoneId / 2))
    return {
      id: nextOfferId(),
      title: tpl.title,
      zoneId: tpl.zoneId,
      recLevel: tpl.minLv,
      tier,
      spawnTypes: [...tpl.spawnTypes],
      targetNames: tpl.targetNames,
      goldFee: 60 + tpl.zoneId * 25,
      juiceMat: tpl.juiceMat,
      juiceQty: tpl.juiceQty,
      juiceLabel: tpl.juiceLabel,
      rewardsPreview: tpl.rewardsPreview,
    }
  })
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
  return {
    quests,
    pinnedIds: ['main_act1_warlord', 'side_first_forge'],
    contractBoard: generateHuntContractBoard(playerLevel, rng),
    activeContract: null,
    contractsCompleted: 0,
    discoveredLocations: [],
    compassEnabled: true,
    lastBanner: null,
  }
}

/** Safely hydrates legacy saves lacking questSystem or migrating off older quest schemas. */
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
  if (!Array.isArray(qs.contractBoard) || qs.contractBoard.length < 4) {
    qs.contractBoard = generateHuntContractBoard(state.level || 1, rng)
  }
  if (!Array.isArray(qs.pinnedIds)) {
    qs.pinnedIds = ['main_act1_warlord']
  }
  if (typeof qs.compassEnabled !== 'boolean') qs.compassEnabled = true
  if (!Array.isArray(qs.discoveredLocations)) qs.discoveredLocations = []
  return qs
}

export function isQuestUnlocked(qs: QuestSystemState, def: SagaQuestDef): boolean {
  if (def.layer === 'discovery') {
    const locObj = def.objectives.find((o) => o.kind === 'discover_location')
    if (!locObj?.targetKey) return true
    return Boolean(qs.discoveredLocations?.includes(locObj.targetKey))
  }
  if (!def.prerequisiteId) return true
  return Boolean(qs.quests[def.prerequisiteId]?.claimed)
}

export function getActiveMainAct(qs: QuestSystemState): SagaQuestDef | null {
  for (const act of MAIN_SAGA_QUESTS) {
    if (!qs.quests[act.id]?.claimed) return act
  }
  return null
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

  for (const def of ALL_SAGA_QUESTS) {
    if (evt.kind === 'discover_location' && evt.targetKey) {
      if (!qs.discoveredLocations) qs.discoveredLocations = []
      if (!qs.discoveredLocations.includes(evt.targetKey)) {
        qs.discoveredLocations.push(evt.targetKey)
      }
    }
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
        badge:
          def.layer === 'main'
            ? `ACT ${def.actNumber} COMPLETE`
            : def.layer === 'discovery'
              ? 'DISCOVERY COMPLETE'
              : 'MASTERY COMPLETE',
        title: def.title,
        subtitle: 'กด [J] หรือปุ่มรับรางวัลที่ Tracker ด้านขวา',
        tone: def.layer === 'main' ? 'gold' : def.layer === 'discovery' ? 'purple' : 'cyan',
      }
      qs.lastBanner = banner
    }
  }

  return { completedTitles, banner }
}

/** Builds an ActiveHuntContract from a board offer (or auto-picked for player level). */
export function createHuntContractFromOffer(
  offer: HuntContractOffer,
  juiced = false,
  rng: () => number = Math.random,
): {
  contract: ActiveHuntContract
  spawnTypes: EnemyType[]
} {
  const zoneSpawns = FRONTIER_ENEMY_SPAWNS.filter((s) => offer.spawnTypes.includes(s.type))
  const base =
    zoneSpawns.length > 0
      ? zoneSpawns[Math.floor(rng() * zoneSpawns.length)]
      : ZONES[offer.zoneId]?.spawn || { x: 118, z: 128 }
  const ang = rng() * Math.PI * 2
  const targetX = Math.round(base.x + Math.cos(ang) * 8)
  const targetZ = Math.round(base.z + Math.sin(ang) * 8)
  const spawnTypes = juiced ? [...offer.spawnTypes, offer.spawnTypes[0]] : [...offer.spawnTypes]

  return {
    contract: {
      id: `hc_${Date.now().toString(36)}`,
      title: juiced ? `${offer.title} [APEX JUICED]` : offer.title,
      zoneId: offer.zoneId,
      targetX,
      targetZ,
      targetNames: juiced ? `${offer.targetNames} + Apex Reinforcement` : offer.targetNames,
      totalTargets: spawnTypes.length,
      slainTargets: 0,
      enemyIds: [],
      completed: false,
      claimed: false,
      tier: offer.tier,
      juiced,
    },
    spawnTypes,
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
    const forge = getSunhavenLandmark('forge')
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
