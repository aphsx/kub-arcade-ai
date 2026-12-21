import type { ActiveRiftState } from '@/game/types'
import { RIFT_ISLE } from '@/game/world/worldLayout'

export const RIFT_ARENA_CENTER = { x: RIFT_ISLE.x, z: RIFT_ISLE.z } as const
export const RIFT_ARENA_RADIUS = RIFT_ISLE.r

export const RIFT_MUTATORS = [
  {
    id: 'blood_moon',
    label: 'Blood Moon (+30% DMG, +50% Drops)',
    dmgMult: 1.3,
    defMult: 1,
    mfBonus: 0.5,
    goldBonus: 0,
    dustMult: 1,
  },
  {
    id: 'volatile_dead',
    label: 'Volatile Dead (Mobs explode on death)',
    dmgMult: 1.1,
    defMult: 1,
    mfBonus: 0.25,
    goldBonus: 0.2,
    dustMult: 1.15,
  },
  {
    id: 'armored',
    label: 'Armored (+40% DEF, +40% Dust/Shards)',
    dmgMult: 1,
    defMult: 1.4,
    mfBonus: 0.15,
    goldBonus: 0,
    dustMult: 1.4,
  },
  {
    id: 'treasure_surge',
    label: 'Treasure Surge (+100% Gold & Bonus Mythic)',
    dmgMult: 1.08,
    defMult: 1.08,
    mfBonus: 0.5,
    goldBonus: 1.0,
    dustMult: 1.2,
  },
  {
    id: 'meteor_hazard',
    label: 'Meteor Hazard (Meteors every 10s)',
    dmgMult: 1.12,
    defMult: 1,
    mfBonus: 0.35,
    goldBonus: 0.25,
    dustMult: 1.25,
  },
] as const

export function rollRiftModifiers(tier: number, rng: () => number = Math.random): string[] {
  const safeTier = Math.max(1, Math.min(50, Math.floor(tier)))
  const mutatorCount = safeTier >= 10 ? 3 : safeTier >= 4 ? 2 : 1
  const pool = [...RIFT_MUTATORS]
  const picked: string[] = []
  for (let i = 0; i < mutatorCount && pool.length > 0; i++) {
    const idx = Math.floor(rng() * pool.length)
    picked.push(pool.splice(idx, 1)[0].label)
  }
  return picked
}

export function createAbyssalRift(
  tier: number,
  rng: () => number = Math.random,
  opts?: { mutators?: string[]; juiced?: boolean; pushedDeeper?: boolean },
): ActiveRiftState {
  const safeTier = Math.max(1, Math.min(50, Math.floor(tier)))
  const picked =
    opts?.mutators && opts.mutators.length > 0 ? [...opts.mutators] : rollRiftModifiers(safeTier, rng)

  return {
    tier: safeTier,
    timeLeft: 480, // 8-minute timer
    maxTime: 480,
    mutators: picked,
    kills: 0,
    targetKills: 12 + Math.min(16, safeTier),
    guardianSpawned: false,
    completed: false,
    juiced: Boolean(opts?.juiced),
    pushedDeeper: Boolean(opts?.pushedDeeper),
    waveTimer: 1.5,
    meteorTimer: 9.0,
    arenaX: RIFT_ARENA_CENTER.x,
    arenaZ: RIFT_ARENA_CENTER.z,
    arenaRadius: RIFT_ARENA_RADIUS,
    portalsSpawned: false,
    unbankedGold: 0,
    unbankedDust: 0,
    unbankedShards: 0,
    unbankedItems: [],
  }
}

export function getRiftEnemyMultipliers(
  tier: number,
  mutators: string[],
  juiced = false,
  pushedDeeper = false,
): {
  hpMult: number
  defMult: number
  dmgMult: number
  mfBonus: number
  goldMult: number
  dustMult: number
} {
  let defMult = 1 + (tier - 1) * 0.12
  let dmgMult = 1 + (tier - 1) * 0.14
  let mfBonus = tier * 0.14 + (juiced ? 0.65 : 0) + (pushedDeeper ? 1.0 : 0)
  let goldMult = 1 + (tier - 1) * 0.15 + (juiced ? 0.5 : 0) + (pushedDeeper ? 1.0 : 0)
  let dustMult = 1 + (juiced ? 0.4 : 0) + (pushedDeeper ? 1.0 : 0)
  for (const m of RIFT_MUTATORS) {
    if (mutators.includes(m.label)) {
      defMult *= m.defMult
      dmgMult *= m.dmgMult
      mfBonus += m.mfBonus
      goldMult += m.goldBonus
      dustMult *= m.dustMult
    }
  }
  return {
    hpMult: 1 + (tier - 1) * 0.26,
    defMult,
    dmgMult,
    mfBonus,
    goldMult,
    dustMult,
  }
}
