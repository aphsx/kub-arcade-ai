import type { ActiveRiftState } from '@/game/types'

export const RIFT_MUTATORS = [
  { id: 'bloodlust', label: 'Bloodlust (+30% Mob DMG)', dmgMult: 1.3, defMult: 1, mfBonus: 0.15 },
  { id: 'armored', label: 'Armored (+40% Mob DEF)', dmgMult: 1, defMult: 1.4, mfBonus: 0.15 },
  { id: 'explosive', label: 'Explosive Deaths', dmgMult: 1.1, defMult: 1, mfBonus: 0.2 },
  { id: 'treasure_surge', label: 'Treasure Surge (+50% Magic Find)', dmgMult: 1.05, defMult: 1.05, mfBonus: 0.5 },
] as const

export function createAbyssalRift(tier: number, rng: () => number = Math.random): ActiveRiftState {
  const safeTier = Math.max(1, Math.min(50, Math.floor(tier)))
  const mutatorCount = safeTier >= 10 ? 3 : safeTier >= 5 ? 2 : 1
  const pool = [...RIFT_MUTATORS]
  const picked: string[] = []
  for (let i = 0; i < mutatorCount && pool.length > 0; i++) {
    const idx = Math.floor(rng() * pool.length)
    picked.push(pool.splice(idx, 1)[0].label)
  }

  return {
    tier: safeTier,
    timeLeft: 480, // 8-minute timer
    maxTime: 480,
    mutators: picked,
    kills: 0,
    targetKills: 10 + Math.min(12, safeTier),
    guardianSpawned: false,
    completed: false,
  }
}

export function getRiftEnemyMultipliers(tier: number, mutators: string[]): {
  hpMult: number
  defMult: number
  dmgMult: number
  mfBonus: number
} {
  let defMult = 1 + (tier - 1) * 0.12
  let dmgMult = 1 + (tier - 1) * 0.15
  let mfBonus = tier * 0.12
  for (const m of RIFT_MUTATORS) {
    if (mutators.includes(m.label)) {
      defMult *= m.defMult
      dmgMult *= m.dmgMult
      mfBonus += m.mfBonus
    }
  }
  return {
    hpMult: 1 + (tier - 1) * 0.28,
    defMult,
    dmgMult,
    mfBonus,
  }
}
