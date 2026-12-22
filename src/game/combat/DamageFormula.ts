import type { ClassId, EnemyType, ItemInstance, PlayerStats, WeaponModelKey } from '@/game/types'

/**
 * Pure, deterministic combat & progression math for Riftborn.
 * Replaces legacy flat DEF, STR-only ATK, and capped Lv.1 AGI formulas.
 */

export const MAX_PLAYER_LEVEL = 50

export const BASE_WEAPON_APS: Record<WeaponModelKey | 'unarmed', number> = {
  bow: 1.55,
  staff: 1.3,
  wand: 1.75,
  axe: 1.05,
  hammer: 0.98,
  polearm: 1.22,
  blade: 1.4,
  dagger: 2.0,
  fist: 2.25,
  unarmed: 1.6,
}

export interface WeaponArchetypeMeta {
  label: string
  thLabel: string
  styleTag: string
  masteryClasses: ClassId[]
}

export const WEAPON_ARCHETYPE_META: Record<WeaponModelKey, WeaponArchetypeMeta> = {
  blade: { label: 'Sword', thLabel: 'ดาบ', styleTag: 'Melee Cleave', masteryClasses: ['knight'] },
  axe: { label: 'Battleaxe', thLabel: 'ขวานศึก', styleTag: 'Heavy Cleave', masteryClasses: ['barbarian'] },
  hammer: { label: 'Warhammer', thLabel: 'ค้อน/กระบอง', styleTag: 'Poise Breaker', masteryClasses: ['barbarian', 'knight'] },
  polearm: { label: 'Polearm', thLabel: 'หอก/ง้าว', styleTag: 'Long Reach', masteryClasses: ['knight', 'barbarian'] },
  bow: { label: 'Bow', thLabel: 'ธนู', styleTag: 'Long Ranged', masteryClasses: ['ranger'] },
  staff: { label: 'Staff', thLabel: 'คทาเวท', styleTag: 'Arcane Burst', masteryClasses: ['mage', 'summoner'] },
  wand: { label: 'Wand', thLabel: 'ไม้กายสิทธิ์', styleTag: 'Rapid Arcane', masteryClasses: ['mage', 'summoner'] },
  dagger: { label: 'Dagger', thLabel: 'มีดสั้น', styleTag: 'High Crit', masteryClasses: ['rogue'] },
  fist: { label: 'Fist Claws', thLabel: 'สนับมือ/กรงเล็บ', styleTag: 'Ultra-Fast Flurry', masteryClasses: ['rogue'] },
}

export function isDaggerItem(item: Pick<ItemInstance, 'weaponModel' | 'templateId' | 'name' | 'weaponScale'> | null | undefined): boolean {
  if (!item) return false
  if (item.weaponModel === 'dagger') return true
  const scale = item.weaponScale ?? 1
  return (
    (item.weaponModel === 'blade' && scale <= 0.75) ||
    /dagger|knife|fang|kris|\bsai\b/i.test(`${item.templateId || ''} ${item.name || ''}`)
  )
}

/**
 * Class Weapon Mastery: equipping a class-matched weapon grants +25% weapon stat effectiveness
 * and unlocks that class's Q / E / R active skills.
 */
export function hasClassWeaponMastery(
  classId: ClassId,
  weapon: Pick<ItemInstance, 'weaponModel' | 'templateId' | 'name' | 'weaponScale'> | null | undefined,
): boolean {
  if (!weapon || !weapon.weaponModel) return false
  const dagger = isDaggerItem(weapon)
  switch (classId) {
    case 'knight':
      return (weapon.weaponModel === 'blade' && !dagger) || weapon.weaponModel === 'polearm' || weapon.weaponModel === 'hammer'
    case 'barbarian':
      return weapon.weaponModel === 'axe' || weapon.weaponModel === 'hammer' || weapon.weaponModel === 'polearm'
    case 'mage':
    case 'summoner':
      return weapon.weaponModel === 'staff' || weapon.weaponModel === 'wand'
    case 'ranger':
      return weapon.weaponModel === 'bow'
    case 'rogue':
      return weapon.weaponModel === 'dagger' || weapon.weaponModel === 'fist' || (weapon.weaponModel === 'blade' && dagger)
    default:
      return false
  }
}

/**
 * Soft diminishing returns on primary stat contribution past 40 so Lv.1-25 feels snappy
 * while Lv.45+ endgame scaling stays bounded (preventing 55x DPS collapse).
 */
function softScaleStat(raw: number): number {
  const s = Math.max(0, raw - 1)
  return s <= 40 ? s : 40 + (s - 40) * 0.52
}

/**
 * Primary stat contribution to ATK based on equipped weapon archetype.
 * - Melee (sword/axe/unarmed): STR * 1.45 (soft-capped past 40)
 * - Ranged physical / agile (bow/dagger): AGI * 1.35 (soft-capped past 40)
 * - Arcane (staff): INT * 1.6 (soft-capped past 40)
 */
export function calcPrimaryStatAtk(
  classId: ClassId,
  weapon: Pick<ItemInstance, 'weaponModel' | 'templateId' | 'name' | 'weaponScale'> | null | undefined,
  stats: PlayerStats,
): number {
  const model = weapon?.weaponModel ?? null
  if (model === 'staff' || model === 'wand' || (!model && (classId === 'mage' || classId === 'summoner'))) {
    return softScaleStat(stats.int) * 1.6
  }
  if (
    model === 'bow' ||
    model === 'dagger' ||
    model === 'fist' ||
    (model === 'blade' && isDaggerItem(weapon)) ||
    (!model && (classId === 'ranger' || classId === 'rogue'))
  ) {
    return softScaleStat(stats.agi) * 1.35
  }
  return softScaleStat(stats.str) * 1.45
}

/**
 * Per-projectile multiplier for multishot weapons:
 * multishot >= 2 deals 0.62x per projectile (max 1.24x point-blank + wide AoE, not free 2.0x DPS).
 */
export function getMultishotPerProjectileMul(multishot: number): number {
  return multishot >= 2 ? 0.62 : 1.0
}

/**
 * Diminishing-returns defense mitigation.
 * 100 DEF = 50% reduction, 200 DEF = 66.7%, 300 DEF = 75%.
 * Never allows 100% invincibility against bosses.
 */
export function calcDefenseMitigation(rawDmg: number, def: number, eleRes = 0): number {
  const safeDef = Math.max(0, def)
  const clampedRes = Math.max(-0.5, Math.min(0.75, eleRes))
  const mitigated = rawDmg * (100 / (100 + safeDef)) * (1 - clampedRes)
  return Math.max(1, Math.round(mitigated))
}

/**
 * Damage dealt to an enemy factoring in enemy DEF and player Armor Penetration (0..0.85).
 */
export function calcDamageToEnemy(
  rawAtk: number,
  skillMul: number,
  isCrit: boolean,
  critDmgMult: number,
  enemyDef: number,
  armorPen = 0,
  bonusDmgMult = 1,
): number {
  const variance = 0.94 + Math.random() * 0.12
  const raw = rawAtk * skillMul * (isCrit ? critDmgMult : 1) * bonusDmgMult * variance
  const effectiveDef = Math.max(0, enemyDef * (1 - Math.min(0.85, Math.max(0, armorPen))))
  return calcDefenseMitigation(raw, effectiveDef, 0)
}

/**
 * Smooth asymptotic Attack Speed (Attacks Per Second).
 * AGI 15 = +36%, AGI 60 = +90%, AGI 120 = +120%. Never hard-caps at Lv.1.
 */
export function calcAttackSpeed(
  weapon: Pick<ItemInstance, 'weaponModel' | 'templateId' | 'name' | 'weaponScale'> | null | undefined,
  agi: number,
  equipAspdPct = 0,
): number {
  let key: keyof typeof BASE_WEAPON_APS = 'unarmed'
  if (weapon?.weaponModel === 'blade') {
    key = isDaggerItem(weapon) ? 'dagger' : 'blade'
  } else if (weapon?.weaponModel && weapon.weaponModel in BASE_WEAPON_APS) {
    key = weapon.weaponModel
  }

  const baseAps = BASE_WEAPON_APS[key]
  const safeAgi = Math.max(0, agi)
  const agiScale = (safeAgi * 1.25) / (safeAgi + 70)
  return Math.max(0.5, baseAps * (1 + agiScale + equipAspdPct))
}

/**
 * Smooth polynomial XP curve for Lv.1..50, followed by Mastery Levels.
 * xpNext(L) = round(100 * L^1.85 + 50 * L)
 */
export function calcXpNext(level: number): number {
  const l = Math.max(1, Math.floor(level))
  return Math.round(100 * Math.pow(l, 1.85) + 50 * l)
}

/**
 * Base enemy DEF by enemy archetype when not explicitly overridden.
 */
export function getDefaultEnemyDef(type: EnemyType): number {
  switch (type) {
    case 'goblin':
    case 'goblin_archer':
      return 10
    case 'forest_wolf':
      return 12
    case 'smuggler_marauder':
      return 18
    case 'chieftain':
      return 20
    case 'jungle_spider':
      return 22
    case 'moss_golem':
      return 25
    case 'rootwoken_skeleton':
      return 26
    case 'rootwoken_warden':
      return 48
    case 'tideclaw_crab':
      return 26
    case 'warlord':
      return 35
    case 'dune_scorpion':
      return 36
    case 'captain_dreadtide':
    case 'sunscarred_mummy':
      return 42
    case 'crystal_stalker':
      return 46
    case 'stone_golem':
      return 50
    case 'pharaoh_colossus':
    case 'frostfang_wolf':
      return 58
    case 'colossus':
      return 70
    case 'glacial_yeti':
      return 72
    case 'flame_drake':
      return 76
    case 'frostpeak_sovereign':
      return 84
    case 'wyvern':
      return 90
    case 'ash_templar':
      return 92
    case 'void_wraith':
      return 130
    case 'blighted_knight':
      return 140
    case 'abyssal_stalker':
      return 145
    default:
      return 15
  }
}

/**
 * Durability penalty multiplier: at 0 durability, item stats halve until repaired at Sunhaven Forge.
 */
export function getDurabilityMultiplier(durability?: number): number {
  if (durability === undefined) return 1
  return durability <= 0 ? 0.5 : 1
}
