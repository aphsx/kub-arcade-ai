import {
  calcAttackSpeed,
  calcPrimaryStatAtk,
  getDurabilityMultiplier,
  hasClassWeaponMastery,
} from '@/game/combat/DamageFormula'
import { isBerserk } from '@/game/combat/rage'
import { CLASS_KITS } from '@/game/combat/SkillSystem'
import { SKILL_TUNING } from '@/game/combat/skillTuning'
import { ARMOR_SETS, MONSTER_CARDS } from '@/game/economy/AffixGenerator'
import { computeArchiveBonuses, getAwakeningMultiplier } from '@/game/economy/ItemUtilitySystem'
import type {
  ArmorSetId,
  ComputedStats,
  EquipmentSlotId,
  ExtractedItemStats,
  GameState,
  ItemInstance,
} from '@/game/types'

/** Flat main stat gained per enhancement level. */
const PLUS_ATK_PER_LEVEL = 3.5
const PLUS_DEF_PER_LEVEL = 2.2

type NumericEquipKey = 'baseAtk' | 'baseDef' | 'baseHp' | 'baseCrit' | 'baseSpd'

export interface AggregatedEquipmentBonuses {
  atk: number
  def: number
  hp: number
  crit: number
  spd: number
  atkPct: number
  aspdPct: number
  critDmgPct: number
  lifeLeechPct: number
  armorPenPct: number
  bossDmgPct: number
  moveSpdPct: number
  magicFindPct: number
  cdrPct: number
  defPct: number
  maxHpPct: number
  hpRegenPct: number
  manaRegenPct: number
  normalMobDmgPct: number
  kbResistPct: number
  poiseBreakPct: number
  skillDmgPct: number
  strFlat: number
  agiFlat: number
  intFlat: number
  vitFlat: number
  activeSetBonuses: string[]
  setCounts: Partial<Record<ArmorSetId, number>>
}

export function aggregateEquipmentBonuses(state: GameState): AggregatedEquipmentBonuses {
  const out: AggregatedEquipmentBonuses = {
    atk: 0,
    def: 0,
    hp: 0,
    crit: 0,
    spd: 0,
    atkPct: 0,
    aspdPct: 0,
    critDmgPct: 0,
    lifeLeechPct: 0,
    armorPenPct: 0,
    bossDmgPct: 0,
    moveSpdPct: 0,
    magicFindPct: 0,
    cdrPct: 0,
    defPct: 0,
    maxHpPct: 0,
    hpRegenPct: 0,
    manaRegenPct: 0,
    normalMobDmgPct: 0,
    kbResistPct: 0,
    poiseBreakPct: 0,
    skillDmgPct: 0,
    strFlat: 0,
    agiFlat: 0,
    intFlat: 0,
    vitFlat: 0,
    activeSetBonuses: [],
    setCounts: {},
  }

  const eq = state.equipment
  const slots = Object.keys(eq) as EquipmentSlotId[]
  const mastery = hasClassWeaponMastery(state.classId, eq.weapon)

  for (const s of slots) {
    const it = eq[s]
    if (!it) continue
    const qualMult = (it.quality ?? 100) / 100
    const durMult = getDurabilityMultiplier(it.durability)
    const awakenMult = getAwakeningMultiplier(it.awakeningStars || 0)
    const weaponMasteryMult = s === 'weapon' && mastery ? 1.25 : 1.0
    const mult = qualMult * durMult * awakenMult * weaponMasteryMult
    const plus = it.plus || 0

    if (it.baseAtk) out.atk += (it.baseAtk + (s === 'weapon' ? plus * PLUS_ATK_PER_LEVEL : 0)) * mult
    if (it.baseDef) out.def += (it.baseDef + (s !== 'weapon' ? plus * PLUS_DEF_PER_LEVEL : 0)) * mult
    if (it.baseHp) out.hp += it.baseHp * mult
    if (it.baseCrit) {
      const raw = it.baseCrit > 1 ? it.baseCrit / 100 : it.baseCrit
      out.crit += raw * durMult
    }
    if (it.baseSpd) out.spd += it.baseSpd * durMult

    // Crisp Enhancement milestones: +7 Crit, +10 Armor Pen, +12 Socket, +15 Boss DMG
    if (plus >= 7) {
      out.crit += 0.04
    }
    if (plus >= 10) {
      out.armorPenPct += 0.1
    }
    if (plus >= 15) {
      out.bossDmgPct += 0.1
    }

    // Abyssal Corruption Implicit bonuses
    if (it.abyssalImplicit) {
      if (it.abyssalImplicit.id === 'all_dmg') out.atkPct += it.abyssalImplicit.value
      else if (it.abyssalImplicit.id === 'life_leech') out.lifeLeechPct += it.abyssalImplicit.value
      else if (it.abyssalImplicit.id === 'cdr') out.cdrPct += it.abyssalImplicit.value
      else if (it.abyssalImplicit.id === 'boss_dmg') out.bossDmgPct += it.abyssalImplicit.value
    }

    // Artisan Modular Forging 2.0: Zone/Boss Core Implicits
    if (it.craftedImplicit) {
      const ck = it.craftedImplicit.coreKey
      if (ck === 'coral') {
        out.aspdPct += 0.1
        out.moveSpdPct += 0.06
      } else if (ck === 'frostcrystal') {
        out.armorPenPct += 0.1
      } else if (ck === 'core') {
        out.bossDmgPct += 0.14
      } else if (ck === 'astralOre') {
        out.lifeLeechPct += 0.06
        out.cdrPct += 0.08
      }
    }

    // Procedural Affixes
    if (it.affixes) {
      for (const af of it.affixes) {
        switch (af.stat) {
          case 'atkPct':
            out.atkPct += af.value
            break
          case 'aspdPct':
            out.aspdPct += af.value
            break
          case 'critPct':
            out.crit += af.value
            break
          case 'critDmgPct':
            out.critDmgPct += af.value
            break
          case 'lifeLeechPct':
            out.lifeLeechPct += af.value
            break
          case 'armorPenPct':
            out.armorPenPct += af.value
            break
          case 'bossDmgPct':
            out.bossDmgPct += af.value
            break
          case 'moveSpdPct':
            out.moveSpdPct += af.value
            break
          case 'magicFindPct':
            out.magicFindPct += af.value
            break
          case 'cdrPct':
            out.cdrPct += af.value
            break
          case 'vitFlat':
            out.vitFlat += af.value
            break
          case 'strFlat':
            out.strFlat += af.value
            break
          case 'agiFlat':
            out.agiFlat += af.value
            break
          case 'intFlat':
            out.intFlat += af.value
            break
        }
      }
    }

    // Socketed Monster Soul Cards
    if (it.socketedCards) {
      for (const cid of it.socketedCards) {
        const card = MONSTER_CARDS[cid]
        if (!card) continue
        if (card.bonuses.moveSpdPct) out.moveSpdPct += card.bonuses.moveSpdPct
        if (card.bonuses.critPct) out.crit += card.bonuses.critPct
        if (card.bonuses.maxHpPct) out.maxHpPct += card.bonuses.maxHpPct
        if (card.bonuses.hpRegenPct) out.hpRegenPct += card.bonuses.hpRegenPct
        if (card.bonuses.defPct) out.defPct += card.bonuses.defPct
        if (card.bonuses.armorPenPct) out.armorPenPct += card.bonuses.armorPenPct
        if (card.bonuses.bossDmgPct) out.bossDmgPct += card.bonuses.bossDmgPct
        if (card.bonuses.normalMobDmgPct) out.normalMobDmgPct += card.bonuses.normalMobDmgPct
        if (card.bonuses.kbResistPct) out.kbResistPct += card.bonuses.kbResistPct
        if (card.bonuses.poiseBreakPct) out.poiseBreakPct += card.bonuses.poiseBreakPct
      }
    }

    if (it.setId) {
      out.setCounts[it.setId] = (out.setCounts[it.setId] || 0) + 1
    }
  }

  // Apply Armor Set 2pc / 4pc Bonuses
  for (const [setId, count] of Object.entries(out.setCounts) as Array<[ArmorSetId, number]>) {
    const spec = ARMOR_SETS[setId]
    if (!spec || !count) continue
    if (count >= 2) {
      out.activeSetBonuses.push(`${spec.name} (2pc): ${spec.twoPieceDesc}`)
      if (setId === 'ironcrag_sentinel') out.defPct += 0.15
      if (setId === 'whispering_arcanist') out.cdrPct += 0.12
      if (setId === 'shadowstalker') {
        out.moveSpdPct += 0.12
        out.aspdPct += 0.12
      }
      if (setId === 'dragonforged_sovereign') out.bossDmgPct += 0.15
    }
    if (count >= 4) {
      out.activeSetBonuses.push(`${spec.name} (4pc): ${spec.fourPieceDesc}`)
      if (setId === 'whispering_arcanist') {
        out.manaRegenPct += 0.5
        out.skillDmgPct += 0.15
      }
    }
  }

  // Apply Permanent Account-Wide Relic Archive Bonuses
  const archive = computeArchiveBonuses(state.relicArchive)
  out.atkPct += archive.atkPct
  out.crit += archive.critPct
  out.moveSpdPct += archive.moveSpdPct
  out.armorPenPct += archive.armorPenPct
  out.hp += archive.maxHpFlat
  out.cdrPct += archive.cdrPct
  out.aspdPct += archive.aspdPct
  out.bossDmgPct += archive.bossDmgPct
  out.magicFindPct += archive.magicFindPct

  // Prospector's Signet haste buff (+12% Move Speed for 6s after harvesting)
  if ((state.prospectorBuffTime ?? 0) > 0) {
    out.moveSpdPct += 0.12
  }

  // Active Gathering 2.5: Gathering Momentum (+4% Move Speed per stack, max +20%)
  if ((state.gatherStreakTime ?? 0) > 0 && (state.gatherStreak ?? 0) > 0) {
    out.moveSpdPct += Math.min(5, state.gatherStreak ?? 0) * 0.04
  }

  // Evergreen Pure Whetstone Weapon Buff (+12% ATK & +10% Crit DMG for 15 min)
  if ((state.oilBuffTime ?? 0) > 0 && state.oilBuffType === 'whetstone') {
    out.atkPct += 0.12
    out.critDmgPct += 0.1
  }

  return out
}

export function getActiveSetBonuses(
  equipment: GameState['equipment'],
): Array<{ setId: ArmorSetId; count: number }> {
  const counts: Partial<Record<ArmorSetId, number>> = {}
  for (const it of Object.values(equipment)) {
    if (it?.setId) {
      counts[it.setId] = (counts[it.setId] || 0) + 1
    }
  }
  return (Object.entries(counts) as Array<[ArmorSetId, number]>).map(([setId, count]) => ({
    setId,
    count,
  }))
}

export function sumEquipStat(state: GameState, key: NumericEquipKey): number {
  const agg = aggregateEquipmentBonuses(state)
  if (key === 'baseAtk') return agg.atk
  if (key === 'baseDef') return agg.def
  if (key === 'baseHp') return agg.hp
  if (key === 'baseCrit') return agg.crit
  return agg.spd
}

export function getEffectiveStats(state: GameState) {
  const agg = aggregateEquipmentBonuses(state)
  return {
    str: state.stats.str + agg.strFlat,
    agi: state.stats.agi + agg.agiFlat,
    int: (state.stats.int ?? 10) + agg.intFlat,
    vit: (state.stats.vit ?? 10) + agg.vitFlat,
    luk: state.stats.luk,
    agg,
  }
}

export function getPlayerMaxHp(state: GameState): number {
  const { vit, agg } = getEffectiveStats(state)
  let base = state.baseMaxHp + (state.level - 1) * 16 + (vit - 1) * 14 + agg.hp
  base *= 1 + agg.maxHpPct
  if (state.foodBuffTime > 0 && state.foodBuffType === 'hp') base *= 1.2
  return Math.max(60, Math.round(base))
}

export function getPlayerAtk(state: GameState): number {
  const { str, agi, int, agg } = getEffectiveStats(state)
  const wAtk = state.equipment.weapon ? agg.atk : 8 + agg.atk
  const statAtk = calcPrimaryStatAtk(state.classId, state.equipment.weapon, {
    str,
    agi,
    int,
    vit: state.stats.vit ?? 10,
    luk: state.stats.luk,
  })
  const total = wAtk + statAtk + (state.level - 1) * 1.25
  // Diminishing returns on stacked %ATK past 35%
  const softAtkPct = agg.atkPct <= 0.35 ? agg.atkPct : 0.35 + (agg.atkPct - 0.35) * 0.5
  let mult = 1 + softAtkPct

  // Barbarian passive (unlocked at Lv.5): up to +35% ATK as HP drops
  if (state.classId === 'barbarian' && state.level >= 5) {
    const missingRatio = Math.max(0, 1 - state.hp / Math.max(1, state.maxHp))
    mult += missingRatio * 0.35
  }
  if (state.foodBuffTime > 0 && state.foodBuffType === 'atk') mult += 0.15
  if (state.shrineBuffTime > 0 && state.shrineBuffType === 'frenzy') mult += 0.22

  return Math.max(8, Math.round(total * mult))
}

export function getPlayerDef(state: GameState): number {
  const { vit, agg } = getEffectiveStats(state)
  // Keep endgame mitigation in 45-65% band (never invincible vs bosses)
  const rawTotal = (state.baseDef || 5) + (vit - 1) * 0.85 + agg.def * 0.72 + Math.floor((state.level - 1) * 0.55)
  const softDef = rawTotal <= 120 ? rawTotal : 120 + (rawTotal - 120) * 0.45
  let mult = 1 + agg.defPct
  if (state.shrineBuffTime > 0 && state.shrineBuffType === 'aegis') mult += 0.3
  return Math.max(1, Math.round(softDef * mult))
}

export function getPlayerCrit(state: GameState): number {
  const { luk, agg } = getEffectiveStats(state)
  const base = 0.05
  return Math.min(0.75, base + agg.crit + (luk - 1) * 0.01)
}

export function getPlayerCritDmg(state: GameState): number {
  const { luk, agg } = getEffectiveStats(state)
  const perkCrit = (state.masteryPerks?.critDmg ?? 0) * 0.03
  return 1.6 + (luk - 1) * 0.006 + agg.critDmgPct + perkCrit
}

export function getPlayerSpeed(state: GameState): number {
  const { agi, agg } = getEffectiveStats(state)
  let base = Math.max(10.0, 11.4 + (agi * 4.5) / (agi + 50) + agg.spd * 0.14)
  base *= 1 + agg.moveSpdPct
  if (state.restBuffTime > 0) base *= 1.1
  if (state.stealthTime > 0) base *= 1.4
  if (state.shrineBuffTime > 0 && state.shrineBuffType === 'frenzy') base *= 1.15
  if (isBerserk(state)) base *= 1 + SKILL_TUNING.berserker.rage.moveSpd
  return base
}

export function getPlayerAps(state: GameState): number {
  const { agi, agg } = getEffectiveStats(state)
  const frenzy = state.shrineBuffTime > 0 && state.shrineBuffType === 'frenzy' ? 0.2 : 0
  return calcAttackSpeed(state.equipment.weapon, agi, agg.aspdPct + frenzy + (isBerserk(state) ? SKILL_TUNING.berserker.rage.aspd : 0))
}

export function computePlayerStats(state: GameState): ComputedStats {
  const { int, agg } = getEffectiveStats(state)
  const kit = CLASS_KITS[state.classId]
  const maxResource = kit.resourceType === 'mana' ? Math.round(100 + int * 4) : 100
  const baseRegen = kit.resourceType === 'energy' ? 18 : kit.resourceType === 'mana' ? 6 + int * 0.25 : 0
  const resourceRegen = baseRegen * (1 + agg.manaRegenPct)
  const cdr = Math.min(0.45, agg.cdrPct + (int * 0.22) / (int + 80))

  let lifeLeech = agg.lifeLeechPct
  if (state.classId === 'barbarian' && state.level >= 5) {
    const missingRatio = Math.max(0, 1 - state.hp / Math.max(1, state.maxHp))
    lifeLeech += missingRatio * 0.12
  }

  const magicFind =
    agg.magicFindPct +
    (state.masteryLevel || 0) * 0.01 +
    (state.shrineBuffTime > 0 && state.shrineBuffType === 'fortune' ? 0.35 : 0)

  const bossDmg = agg.bossDmgPct + (state.masteryPerks?.bossDmg ?? 0) * 0.03

  return {
    atk: getPlayerAtk(state),
    def: getPlayerDef(state),
    maxHp: getPlayerMaxHp(state),
    crit: getPlayerCrit(state),
    critDmg: getPlayerCritDmg(state),
    spd: getPlayerSpeed(state),
    aps: getPlayerAps(state),
    armorPen: Math.min(0.85, agg.armorPenPct),
    lifeLeech,
    bossDmg,
    magicFind,
    cdr,
    maxResource,
    resourceRegen,
    hasWeaponMastery: hasClassWeaponMastery(state.classId, state.equipment.weapon),
    activeSetBonuses: agg.activeSetBonuses,
    normalMobDmg: agg.normalMobDmgPct,
    hpRegenPct: agg.hpRegenPct,
    kbResistPct: Math.min(0.85, agg.kbResistPct),
    poiseBreakPct: agg.poiseBreakPct,
    skillDmgPct: agg.skillDmgPct,
  }
}

export function extractItemStats(item: ItemInstance | null | undefined): ExtractedItemStats {
  if (!item) {
    return { atk: 0, def: 0, maxHp: 0, crit: 0, spd: 0, multishot: 0, heal: 0 }
  }
  const plus = Number(item.plus) || 0
  const qual = (item.quality ?? 100) / 100
  const baseAtk = Number(item.baseAtk || 0)
  const atk = Math.round((baseAtk + (baseAtk > 0 ? plus * PLUS_ATK_PER_LEVEL : 0)) * qual)
  const baseDef = Number(item.baseDef || 0)
  const def = Math.round((baseDef + (baseDef > 0 && baseAtk === 0 ? plus * PLUS_DEF_PER_LEVEL : 0)) * qual)
  const maxHp = Math.round(Number(item.baseHp || 0) * qual)
  const rawCrit = Number(item.baseCrit || 0)
  const critPct = rawCrit > 0 && rawCrit <= 1 ? Math.round(rawCrit * 100) : Math.round(rawCrit)
  const spd = Number(item.baseSpd || 0)
  const multishot = Number(item.multishot || 0)
  const heal = Number(item.healAmount || 0)
  return { atk, def, maxHp, crit: critPct, spd, multishot, heal }
}

/**
 * The one stat that enhancing raises on this item (weapons ATK, everything else DEF), at any
 * plus / star level, so the forge can show before and after. Null when enhancing raises neither.
 */
export function getEnhanceStat(
  item: ItemInstance,
  plus = item.plus || 0,
  stars = item.awakeningStars || 0,
): { label: 'ATK' | 'DEF'; value: number } | null {
  const mult = ((item.quality ?? 100) / 100) * getAwakeningMultiplier(stars)
  if (item.slot === 'weapon') {
    return item.baseAtk ? { label: 'ATK', value: Math.round((item.baseAtk + plus * PLUS_ATK_PER_LEVEL) * mult) } : null
  }
  return item.baseDef ? { label: 'DEF', value: Math.round((item.baseDef + plus * PLUS_DEF_PER_LEVEL) * mult) } : null
}

export function formatItemSpecLine(it: ItemInstance | null | undefined): string {
  if (!it) return ''
  const s = extractItemStats(it)
  const parts: string[] = []
  if (s.atk) parts.push(`ATK ${s.atk}`)
  if (s.def) parts.push(`DEF ${s.def}`)
  if (s.maxHp) parts.push(`HP +${s.maxHp}`)
  if (s.crit) parts.push(`CRIT +${s.crit}%`)
  if (s.spd) parts.push(`SPD +${s.spd}`)
  if (s.multishot > 1) parts.push(`Multi ×${s.multishot}`)
  if (s.heal) parts.push(`Heal +${s.heal} HP`)
  if (it.quality && it.quality !== 100) parts.push(`Q${it.quality}%`)
  if (it.sockets) parts.push(`Sockets ${it.socketedCards?.length || 0}/${it.sockets}`)
  if (it.durability !== undefined && it.durability < 100) parts.push(`Dur ${it.durability}%`)
  if (it.w && it.h) parts.push(`Grid ${it.w}×${it.h}`)
  return parts.join(' · ') || it.desc || ''
}

export function isItemConsumable(item: ItemInstance | null | undefined): boolean {
  if (!item) return false
  return item.category === 'consumable' || item.healAmount > 0
}
