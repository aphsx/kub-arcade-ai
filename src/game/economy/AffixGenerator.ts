import type {
  ArmorSetId,
  EnemyType,
  ItemAffix,
  ItemInstance,
  MonsterCardId,
  Rarity,
} from '@/game/types'

export interface MonsterCardSpec {
  id: MonsterCardId
  name: string
  thName: string
  slotHint: string
  rarity: Rarity
  desc: string
  bonuses: {
    moveSpdPct?: number
    critPct?: number
    normalMobDmgPct?: number
    maxHpPct?: number
    hpRegenPct?: number
    defPct?: number
    kbResistPct?: number
    armorPenPct?: number
    poiseBreakPct?: number
    bossDmgPct?: number
    inflictBurn?: boolean
  }
}

export const MONSTER_CARDS: Record<MonsterCardId, MonsterCardSpec> = {
  card_goblin_scout: {
    id: 'card_goblin_scout',
    name: 'Goblin Scout Soul Card',
    thName: 'การ์ดวิญญาณ Goblin Scout',
    slotHint: 'Cloak / Weapon',
    rarity: 'rare',
    desc: '+8% Move Speed, +5% Crit Chance',
    bonuses: { moveSpdPct: 0.08, critPct: 0.05 },
  },
  card_goblin_chieftain: {
    id: 'card_goblin_chieftain',
    name: 'Goblin Chieftain Soul Card',
    thName: 'การ์ดวิญญาณ Goblin Chieftain',
    slotHint: 'Weapon',
    rarity: 'rare',
    desc: '+15% Damage to Normal Monsters',
    bonuses: { normalMobDmgPct: 0.15 },
  },
  card_moss_golem: {
    id: 'card_moss_golem',
    name: 'Moss Golem Soul Card',
    thName: 'การ์ดวิญญาณ Moss Golem',
    slotHint: 'Body',
    rarity: 'epic',
    desc: '+15% Max HP, Regenerate 1.5% Max HP/sec',
    bonuses: { maxHpPct: 0.15, hpRegenPct: 0.015 },
  },
  card_ironcrag_golem: {
    id: 'card_ironcrag_golem',
    name: 'Ironcrag Golem Soul Card',
    thName: 'การ์ดวิญญาณ Ironcrag Golem',
    slotHint: 'Head / Offhand',
    rarity: 'epic',
    desc: '+20% DEF, +50% Knockback Resistance',
    bonuses: { defPct: 0.2, kbResistPct: 0.5 },
  },
  card_obsidian_colossus: {
    id: 'card_obsidian_colossus',
    name: 'Obsidian Colossus Soul Card',
    thName: 'การ์ดวิญญาณ Obsidian Colossus',
    slotHint: 'Offhand',
    rarity: 'epic',
    desc: '+15% Armor Penetration, +10% Poise Break',
    bonuses: { armorPenPct: 0.15, poiseBreakPct: 0.1 },
  },
  card_elder_wyvern: {
    id: 'card_elder_wyvern',
    name: 'Elder Wyvern Soul Card',
    thName: 'การ์ดวิญญาณ Elder Wyvern',
    slotHint: 'Weapon',
    rarity: 'mythic',
    desc: 'Attacks inflict Burn (3s) + +20% Boss Damage',
    bonuses: { inflictBurn: true, bossDmgPct: 0.2 },
  },
  card_dreadtide: {
    id: 'card_dreadtide',
    name: 'Captain Dreadtide Soul Card',
    thName: 'การ์ดวิญญาณ Captain Dreadtide',
    slotHint: 'Weapon / Offhand',
    rarity: 'rare',
    desc: '+10% Move Speed, +12% Normal Mob DMG',
    bonuses: { moveSpdPct: 0.1, normalMobDmgPct: 0.12 },
  },
  card_pharaoh_colossus: {
    id: 'card_pharaoh_colossus',
    name: 'Pharaoh Colossus Soul Card',
    thName: 'การ์ดวิญญาณ Pharaoh Colossus',
    slotHint: 'Body / Head',
    rarity: 'epic',
    desc: '+18% DEF, +12% Max HP, +40% KB Resist',
    bonuses: { defPct: 0.18, maxHpPct: 0.12, kbResistPct: 0.4 },
  },
  card_frostpeak_sovereign: {
    id: 'card_frostpeak_sovereign',
    name: 'Frostpeak Sovereign Soul Card',
    thName: 'การ์ดวิญญาณ Frostpeak Sovereign',
    slotHint: 'Weapon / Cloak',
    rarity: 'epic',
    desc: '+12% Crit Chance, +14% Poise Break',
    bonuses: { critPct: 0.12, poiseBreakPct: 0.14 },
  },
  card_ash_templar: {
    id: 'card_ash_templar',
    name: 'Ash Templar Soul Card',
    thName: 'การ์ดวิญญาณ Ash Templar',
    slotHint: 'Body / Offhand',
    rarity: 'epic',
    desc: '+14% Armor Pen, Regenerate 1.5% Max HP/sec',
    bonuses: { armorPenPct: 0.14, hpRegenPct: 0.015 },
  },
  card_abyssal_stalker: {
    id: 'card_abyssal_stalker',
    name: 'Abyssal Stalker Soul Card',
    thName: 'การ์ดวิญญาณ Abyssal Stalker',
    slotHint: 'Weapon / Accessory',
    rarity: 'mythic',
    desc: '+18% Armor Pen, +18% Boss DMG, +15% Poise Break',
    bonuses: { armorPenPct: 0.18, bossDmgPct: 0.18, poiseBreakPct: 0.15 },
  },
  card_goblin_miner: {
    id: 'card_goblin_miner',
    name: 'Goblin Miner Soul Card',
    thName: 'การ์ดวิญญาณนักขุดก็อบลิน',
    slotHint: 'Accessory / Head',
    rarity: 'rare',
    desc: '+25% Double-Yield Mining, Highlights Pure & Pristine Veins on Minimap, +6% Move Speed',
    bonuses: { moveSpdPct: 0.06, critPct: 0.04 },
  },
}

export interface ArmorSetSpec {
  id: ArmorSetId
  name: string
  twoPieceDesc: string
  fourPieceDesc: string
}

export const ARMOR_SETS: Record<ArmorSetId, ArmorSetSpec> = {
  ironcrag_sentinel: {
    id: 'ironcrag_sentinel',
    name: 'Ironcrag Sentinel',
    twoPieceDesc: '+15% DEF',
    fourPieceDesc: 'Reflect 20% melee damage taken',
  },
  whispering_arcanist: {
    id: 'whispering_arcanist',
    name: 'Whispering Arcanist',
    twoPieceDesc: '-12% Skill Cooldown',
    fourPieceDesc: '+50% Mana Regen & +15% Skill DMG',
  },
  shadowstalker: {
    id: 'shadowstalker',
    name: 'Shadowstalker',
    twoPieceDesc: '+12% Move & Attack Speed',
    fourPieceDesc: 'Kills reset Dash cooldown',
  },
  dragonforged_sovereign: {
    id: 'dragonforged_sovereign',
    name: 'Dragonforged Sovereign',
    twoPieceDesc: '+15% Boss DMG',
    fourPieceDesc: '15% chance on hit to unleash Dragon Flame Wave',
  },
}

const AFFIX_POOL: Array<{
  stat: ItemAffix['stat']
  label: string
  ranges: Record<1 | 2 | 3, [number, number]>
}> = [
  { stat: 'atkPct', label: 'ATK', ranges: { 1: [12, 18], 2: [7, 11], 3: [3, 6] } },
  { stat: 'aspdPct', label: 'Attack Speed', ranges: { 1: [12, 18], 2: [7, 11], 3: [3, 6] } },
  { stat: 'critPct', label: 'Crit Chance', ranges: { 1: [8, 12], 2: [5, 7], 3: [2, 4] } },
  { stat: 'critDmgPct', label: 'Crit DMG', ranges: { 1: [22, 35], 2: [13, 21], 3: [6, 12] } },
  { stat: 'lifeLeechPct', label: 'Life Leech', ranges: { 1: [5, 8], 2: [3, 4], 3: [1, 2] } },
  { stat: 'armorPenPct', label: 'Armor Pen', ranges: { 1: [12, 18], 2: [7, 11], 3: [3, 6] } },
  { stat: 'bossDmgPct', label: 'Boss DMG', ranges: { 1: [14, 22], 2: [8, 13], 3: [4, 7] } },
  { stat: 'moveSpdPct', label: 'Move Speed', ranges: { 1: [10, 15], 2: [6, 9], 3: [3, 5] } },
  { stat: 'magicFindPct', label: 'Magic Find', ranges: { 1: [15, 25], 2: [8, 14], 3: [4, 7] } },
  { stat: 'cdrPct', label: 'Skill CDR', ranges: { 1: [9, 14], 2: [5, 8], 3: [2, 4] } },
  { stat: 'vitFlat', label: 'VIT', ranges: { 1: [7, 12], 2: [4, 6], 3: [2, 3] } },
  { stat: 'strFlat', label: 'STR', ranges: { 1: [7, 12], 2: [4, 6], 3: [2, 3] } },
  { stat: 'agiFlat', label: 'AGI', ranges: { 1: [7, 12], 2: [4, 6], 3: [2, 3] } },
  { stat: 'intFlat', label: 'INT', ranges: { 1: [7, 12], 2: [4, 6], 3: [2, 3] } },
]

const MYTHIC_PASSIVES: string[] = [
  'Burning enemies explode on death for 40% ATK AoE',
  'Dash leaves a shadow clone dealing 65% ATK',
  'Crits have 20% chance to trigger Armor Break (-25% DEF)',
  'Every 5th hit unleashes a piercing Dragon Flame Wave',
]

function randInt(min: number, max: number, rng: () => number): number {
  return min + Math.floor(rng() * (max - min + 1))
}

export function rollAffixesForItem(
  item: ItemInstance,
  tierBias = 1,
  rng: () => number = Math.random,
  lockedAffixIndex?: number,
): ItemInstance {
  if (!item.slot) return item

  const lockedAffix =
    typeof lockedAffixIndex === 'number' &&
    item.affixes &&
    lockedAffixIndex >= 0 &&
    lockedAffixIndex < item.affixes.length
      ? item.affixes[lockedAffixIndex]
      : null

  // Preserve quality on Locked Reforge; otherwise roll 85..115%
  const quality = lockedAffix && item.quality ? item.quality : randInt(85, 115, rng)
  item.quality = quality
  item.durability = item.durability ?? 100
  item.maxDurability = item.maxDurability ?? 100

  const affixCountByRarity: Record<Rarity, number> = {
    common: 0,
    uncommon: 1,
    rare: 2,
    epic: 3,
    mythic: 4,
  }
  const count = affixCountByRarity[item.rarity] ?? 0
  const used = new Set<string>()
  const affixes: ItemAffix[] = []
  if (lockedAffix) {
    used.add(lockedAffix.stat)
    affixes.push({ ...lockedAffix })
  }

  for (let i = affixes.length; i < count; i++) {
    const candidates = AFFIX_POOL.filter((a) => !used.has(a.stat))
    if (candidates.length === 0) break
    const pick = candidates[Math.floor(rng() * candidates.length)]
    used.add(pick.stat)

    const tRoll = rng()
    const t1Chance = Math.min(0.45, 0.1 + tierBias * 0.06)
    const t2Chance = Math.min(0.45, 0.35 + tierBias * 0.05)
    const tier: 1 | 2 | 3 = tRoll < t1Chance ? 1 : tRoll < t1Chance + t2Chance ? 2 : 3
    const [lo, hi] = pick.ranges[tier]
    const value = randInt(lo, hi, rng)
    const isFlat = pick.stat.endsWith('Flat')

    affixes.push({
      id: `${pick.stat}_t${tier}`,
      label: isFlat ? `+${value} ${pick.label}` : `+${value}% ${pick.label}`,
      tier,
      stat: pick.stat,
      value: isFlat ? value : value / 100,
    })
  }
  item.affixes = affixes

  // Sockets by rarity
  if (item.rarity === 'mythic') {
    item.sockets = rng() < 0.45 ? 2 : 1
    item.mythicPassive = MYTHIC_PASSIVES[Math.floor(rng() * MYTHIC_PASSIVES.length)]
  } else if (item.rarity === 'epic') {
    item.sockets = 1
  } else if (item.rarity === 'rare') {
    item.sockets = rng() < 0.45 ? 1 : 0
  } else {
    item.sockets = 0
  }
  item.socketedCards = item.socketedCards ?? []

  // Disciplined Fine/Masterwork naming (~15% combined instead of 67%)
  if (quality >= 112 && rng() < 0.45) {
    if (!item.name.includes('[')) item.name = `${item.name} [Masterwork]`
  } else if (quality >= 107 && rng() < 0.4) {
    if (!item.name.includes('[')) item.name = `${item.name} [Fine]`
  }

  return item
}

export function rollMonsterCardDrop(
  enemyType: EnemyType,
  magicFind = 0,
  riftTier = 0,
  rng: () => number = Math.random,
): MonsterCardId | null {
  const table: Partial<Record<EnemyType, { card: MonsterCardId; baseChance: number }>> = {
    goblin: { card: 'card_goblin_scout', baseChance: 0.0025 },
    goblin_archer: { card: 'card_goblin_scout', baseChance: 0.003 },
    forest_wolf: { card: 'card_goblin_scout', baseChance: 0.003 },
    chieftain: { card: 'card_goblin_chieftain', baseChance: 0.006 },
    warlord: { card: 'card_goblin_chieftain', baseChance: 0.025 },
    tideclaw_crab: { card: 'card_dreadtide', baseChance: 0.0035 },
    smuggler_marauder: { card: 'card_dreadtide', baseChance: 0.004 },
    captain_dreadtide: { card: 'card_dreadtide', baseChance: 0.03 },
    moss_golem: { card: 'card_moss_golem', baseChance: 0.004 },
    jungle_spider: { card: 'card_moss_golem', baseChance: 0.0035 },
    rootwoken_skeleton: { card: 'card_moss_golem', baseChance: 0.0045 },
    rootwoken_warden: { card: 'card_moss_golem', baseChance: 0.032 },
    dune_scorpion: { card: 'card_pharaoh_colossus', baseChance: 0.004 },
    sunscarred_mummy: { card: 'card_pharaoh_colossus', baseChance: 0.0045 },
    pharaoh_colossus: { card: 'card_pharaoh_colossus', baseChance: 0.03 },
    stone_golem: { card: 'card_ironcrag_golem', baseChance: 0.0045 },
    crystal_stalker: { card: 'card_ironcrag_golem', baseChance: 0.0045 },
    colossus: { card: 'card_obsidian_colossus', baseChance: 0.03 },
    frostfang_wolf: { card: 'card_frostpeak_sovereign', baseChance: 0.0045 },
    glacial_yeti: { card: 'card_frostpeak_sovereign', baseChance: 0.005 },
    frostpeak_sovereign: { card: 'card_frostpeak_sovereign', baseChance: 0.032 },
    flame_drake: { card: 'card_ash_templar', baseChance: 0.005 },
    ash_templar: { card: 'card_ash_templar', baseChance: 0.006 },
    wyvern: { card: 'card_elder_wyvern', baseChance: 0.04 },
    void_wraith: { card: 'card_abyssal_stalker', baseChance: 0.006 },
    blighted_knight: { card: 'card_abyssal_stalker', baseChance: 0.007 },
    abyssal_stalker: { card: 'card_abyssal_stalker', baseChance: 0.04 },
  }
  const entry = table[enemyType]
  if (!entry) return null
  const mult = 1 + Math.max(0, magicFind) + riftTier * 0.08
  if (rng() < Math.min(0.25, entry.baseChance * mult)) {
    return entry.card
  }
  return null
}

/**
 * Soul Card 3->1 Synthesis: burns 3 unlocked cards to forge 1 new card
 * biased toward higher-tier / Boss / unowned Soul Cards.
 */
export function synthesizeSoulCardResult(
  burnedCardIds: MonsterCardId[],
  rng: () => number = Math.random,
): MonsterCardId {
  const highTierPool: MonsterCardId[] = [
    'card_dreadtide',
    'card_pharaoh_colossus',
    'card_ironcrag_golem',
    'card_obsidian_colossus',
    'card_frostpeak_sovereign',
    'card_ash_templar',
    'card_elder_wyvern',
    'card_abyssal_stalker',
  ]
  const allIds = Object.keys(MONSTER_CARDS) as MonsterCardId[]
  const burnedSet = new Set(burnedCardIds)
  const freshHigh = highTierPool.filter((id) => !burnedSet.has(id))
  const pool =
    rng() < 0.72 && freshHigh.length > 0
      ? freshHigh
      : allIds.filter((id) => !burnedSet.has(id)).length > 0
        ? allIds.filter((id) => !burnedSet.has(id))
        : highTierPool
  return pool[Math.floor(rng() * pool.length)]
}

export function formatAffixSummary(item: ItemInstance | null | undefined): string[] {
  if (!item) return []
  const lines: string[] = []
  if (item.quality && item.quality !== 100) {
    lines.push(`Quality ${item.quality}%`)
  }
  if (item.affixes && item.affixes.length > 0) {
    for (const a of item.affixes) {
      lines.push(`[T${a.tier}] ${a.label}`)
    }
  }
  if (item.setId && ARMOR_SETS[item.setId]) {
    lines.push(`Set: ${ARMOR_SETS[item.setId].name}`)
  }
  if (item.mythicPassive) {
    lines.push(`★ ${item.mythicPassive}`)
  }
  if (item.socketedCards && item.socketedCards.length > 0) {
    for (const cid of item.socketedCards) {
      const card = MONSTER_CARDS[cid]
      if (card) lines.push(`🃏 ${card.name}: ${card.desc}`)
    }
  }
  return lines
}
