import { rollAffixesForItem } from '@/game/economy/AffixGenerator'
import type { AbyssalImplicit, ItemInstance, Rarity } from '@/game/types'

export const MAX_ENHANCE_LEVEL = 15

export interface EnhanceRule {
  nextLevel: number
  successRate: number
  goldCost: number
  ironCost: number
  dustCost: number
  penalty: 'safe' | 'downgrade_1' | 'downgrade_2' | 'destroy'
  protectionMat: null | 'stabilizer' | 'blessedStabilizer' | 'dragonwardScroll'
  protectionLabel: string
}

/**
 * +1..+15 risk-tiered enhancement curve (Weapons & Armor).
 * - +1..+4: 100% -> 85% (Safe)
 * - +5..+7: 70% -> 50% (Downgrade -1, preventable with Stabilizer Stone)
 * - +8..+10: 40% -> 25% (Downgrade -2, preventable with Blessed Stabilizer)
 * - +11..+15: 20% -> 8% (Destroy unless protected by Dragonward Scroll)
 */
export function getEnhanceRule(currentPlus: number): EnhanceRule | null {
  if (currentPlus >= MAX_ENHANCE_LEVEL) return null
  const next = currentPlus + 1

  const rates: Record<number, number> = {
    1: 1.0,
    2: 0.95,
    3: 0.9,
    4: 0.85,
    5: 0.7,
    6: 0.6,
    7: 0.5,
    8: 0.4,
    9: 0.32,
    10: 0.25,
    11: 0.2,
    12: 0.16,
    13: 0.13,
    14: 0.1,
    15: 0.08,
  }

  let penalty: EnhanceRule['penalty'] = 'safe'
  let protectionMat: EnhanceRule['protectionMat'] = null
  let protectionLabel = 'Safe Tier'

  if (next >= 5 && next <= 7) {
    penalty = 'downgrade_1'
    protectionMat = 'stabilizer'
    protectionLabel = 'Stabilizer Stone'
  } else if (next >= 8 && next <= 10) {
    penalty = 'downgrade_2'
    protectionMat = 'blessedStabilizer'
    protectionLabel = 'Blessed Stabilizer'
  } else if (next >= 11) {
    penalty = 'destroy'
    protectionMat = 'dragonwardScroll'
    protectionLabel = 'Dragonward Scroll'
  }

  return {
    nextLevel: next,
    successRate: rates[next] ?? 0.08,
    goldCost: Math.round(45 + currentPlus * 40 + Math.pow(currentPlus, 1.55) * 18),
    ironCost: 2 + Math.floor(currentPlus * 0.8),
    dustCost: next >= 5 ? Math.floor((next - 3) * 2) : 0,
    penalty,
    protectionMat,
    protectionLabel,
  }
}

export interface EnhanceOutcome {
  success: boolean
  destroyed: boolean
  downgradedBy: number
  newPlus: number
  protectedUsed: boolean
  milestoneUnlocked?: string
}

export function resolveEnhancement(
  item: ItemInstance,
  roll: number,
  useProtection: boolean,
): EnhanceOutcome {
  const rule = getEnhanceRule(item.plus || 0)
  if (!rule) {
    return {
      success: false,
      destroyed: false,
      downgradedBy: 0,
      newPlus: item.plus || 0,
      protectedUsed: false,
    }
  }

  if (roll <= rule.successRate) {
    const newPlus = (item.plus || 0) + 1
    item.plus = newPlus
    let milestoneUnlocked: string | undefined
    if (newPlus === 10) {
      milestoneUnlocked = '+10 Milestone: +10% Armor Penetration!'
    } else if (newPlus === 12) {
      item.sockets = Math.min(2, (item.sockets || 0) + 1)
      milestoneUnlocked = '+12 Milestone: +1 Bonus Socket Unlocked!'
    }
    return {
      success: true,
      destroyed: false,
      downgradedBy: 0,
      newPlus,
      protectedUsed: useProtection && rule.protectionMat !== null,
      milestoneUnlocked,
    }
  }

  // Failed
  if (useProtection && rule.protectionMat !== null) {
    return {
      success: false,
      destroyed: false,
      downgradedBy: 0,
      newPlus: item.plus || 0,
      protectedUsed: true,
    }
  }

  if (rule.penalty === 'destroy') {
    return {
      success: false,
      destroyed: true,
      downgradedBy: 0,
      newPlus: 0,
      protectedUsed: false,
    }
  }

  const drop = rule.penalty === 'downgrade_2' ? 2 : rule.penalty === 'downgrade_1' ? 1 : 0
  const newPlus = Math.max(0, (item.plus || 0) - drop)
  item.plus = newPlus
  return {
    success: false,
    destroyed: false,
    downgradedBy: drop,
    newPlus,
    protectedUsed: false,
  }
}

/**
 * 3D Prestige Glow Aura color hex based on enhancement tier.
 * +7 Blue, +10 Gold, +12 Crimson, +15 Prismatic
 */
export function getEnhanceAuraColor(plus: number): number | null {
  if (plus >= 15) return 0xf472b6 // Prismatic animated in renderer
  if (plus >= 12) return 0xef4444 // Crimson
  if (plus >= 10) return 0xfbbf24 // Gold
  if (plus >= 7) return 0x38bdf8 // Blue
  return null
}

/**
 * Salvage / Dismantle rewards: creates a value floor for unwanted drops.
 */
export function getSalvageYield(rarity: Rarity, plus = 0): {
  gold: number
  arcaneDust: number
  reforgeShards: number
} {
  const table: Record<Rarity, { gold: number; dust: number; shards: number }> = {
    common: { gold: 15, dust: 1, shards: 0 },
    uncommon: { gold: 35, dust: 3, shards: 1 },
    rare: { gold: 75, dust: 7, shards: 2 },
    epic: { gold: 160, dust: 16, shards: 4 },
    mythic: { gold: 360, dust: 40, shards: 10 },
  }
  const base = table[rarity] || table.common
  const plusMult = 1 + plus * 0.25
  return {
    gold: Math.round(base.gold * plusMult),
    arcaneDust: Math.round(base.dust * plusMult),
    reforgeShards: Math.round(base.shards * (1 + plus * 0.15)),
  }
}

export function calcRepairAllCost(items: Array<ItemInstance | null>): number {
  let missing = 0
  for (const it of items) {
    if (!it || !it.slot) continue
    const maxD = it.maxDurability ?? 100
    const curD = it.durability ?? maxD
    missing += Math.max(0, maxD - curD)
  }
  return Math.ceil(missing * 1.4)
}

/**
 * Material-Backed High-Tier Repair:
 * - +0..+6: Gold only
 * - +7..+10: Gold + 1 Iron per worn item
 * - +11..+15: Gold + 1 Runestone + 2 Arcane Dust per worn item
 */
export function calcRepairRequirements(items: Array<ItemInstance | null>): {
  gold: number
  iron: number
  rune: number
  arcaneDust: number
} {
  let gold = 0
  let iron = 0
  let rune = 0
  let arcaneDust = 0
  for (const it of items) {
    if (!it || !it.slot) continue
    const maxD = it.maxDurability ?? 100
    const curD = it.durability ?? maxD
    const missing = Math.max(0, maxD - curD)
    if (missing <= 0) continue
    gold += Math.ceil(missing * 1.4)
    const plus = it.plus || 0
    if (plus >= 11) {
      rune += 1
      arcaneDust += 2
    } else if (plus >= 7) {
      iron += 1
    }
  }
  return { gold, iron, rune, arcaneDust }
}

const ABYSSAL_IMPLICITS: AbyssalImplicit[] = [
  { id: 'all_dmg', label: '+14% All DMG', value: 0.14 },
  { id: 'extra_socket', label: '+1 Extra Socket (Max 3)', value: 1 },
  { id: 'life_leech', label: '+10% Life Leech', value: 0.1 },
  { id: 'cdr', label: '-12% Skill CDR', value: 0.12 },
  { id: 'boss_dmg', label: '+18% Boss DMG', value: 0.18 },
]

export interface CorruptionOutcome {
  kind: 'implicit' | 'overcharge' | 'mutate' | 'brick'
  headline: string
  detail: string
}

/**
 * Abyssal Corruption (High-Risk Market-Grade Gear Sink):
 * Permanently marks item `corrupted = true` (locks from further Enhancement/Reforge)
 * and rolls 1 of 4 equal 25% outcomes.
 */
export function resolveAbyssalCorruption(
  item: ItemInstance,
  rng: () => number = Math.random,
): CorruptionOutcome {
  item.corrupted = true
  const roll = rng()
  if (roll < 0.25) {
    const pick = ABYSSAL_IMPLICITS[Math.floor(rng() * ABYSSAL_IMPLICITS.length)]
    item.abyssalImplicit = pick
    if (pick.id === 'extra_socket') {
      item.sockets = Math.min(3, (item.sockets ?? 0) + 1)
    }
    return {
      kind: 'implicit',
      headline: 'ABYSSAL IMPLICIT!',
      detail: `${item.name} ได้รับพลังมืด ${pick.label}`,
    }
  }
  if (roll < 0.5) {
    if ((item.plus || 0) < MAX_ENHANCE_LEVEL && rng() < 0.55) {
      item.plus = Math.min(MAX_ENHANCE_LEVEL, (item.plus || 0) + 2)
      return {
        kind: 'overcharge',
        headline: 'ABYSSAL OVERCHARGE!',
        detail: `${item.name} พุ่งทะยานเป็น +${item.plus}!`,
      }
    }
    item.quality = 125
    if (!item.name.includes('[Abyssal]')) {
      item.name = `${item.name.replace(/\s*\[(Fine|Masterwork)\]/g, '')} [Abyssal]`
    }
    return {
      kind: 'overcharge',
      headline: 'ABYSSAL QUALITY 125%!',
      detail: `${item.name} ยกระดับคุณภาพเป็น 125% [Abyssal]!`,
    }
  }
  if (roll < 0.75) {
    rollAffixesForItem(item, 3, rng)
    item.corrupted = true
    return {
      kind: 'mutate',
      headline: 'CHAOS MUTATE!',
      detail: `Affix ทั้งหมดของ ${item.name} ถูกกลายพันธุ์ใหม่!`,
    }
  }
  // 25% Brick / Crack — drains market supply!
  item.bricked = true
  item.sockets = 0
  item.socketedCards = []
  item.baseAtk = Math.round((item.baseAtk || 0) * 0.65)
  item.baseDef = Math.round((item.baseDef || 0) * 0.65)
  return {
    kind: 'brick',
    headline: 'ABYSSAL CRACK (BRICKED)!',
    detail: `${item.name} แตกร้าว! ATK/DEF -35% และสูญเสียช่อง Socket`,
  }
}
