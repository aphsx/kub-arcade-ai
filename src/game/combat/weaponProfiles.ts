import { isDaggerItem } from '@/game/combat/DamageFormula'
import type { ItemInstance, WeaponModelKey } from '@/game/types'

/** The nine weapon types plus bare hands. Attack speed lives in BASE_WEAPON_APS (DamageFormula). */
export type WeaponKind = WeaponModelKey | 'unarmed'

export interface WeaponCombatProfile {
  kind: WeaponKind
  mode: 'melee' | 'ranged'
  range: number
  minDot: number
  maxTargets: number
  dmgMul: number
  /** Poise damage of a normal swing; the third swing deals 2.5x */
  poise: number
  attack: string
  attackLock: number
  /** Seconds from the start of a swing to contact, before attack speed */
  hitDelay: number
  idle: string
  arcAngle: number
  heavy: HeavyAttack
}

/** Right-click attack. Free, on its own cooldown, and usable by any class holding the weapon. */
export interface HeavyAttack {
  name: string
  desc: string
  cd: number
  mul: number
  poise: number
}

const melee = (p: Omit<WeaponCombatProfile, 'mode' | 'idle'> & { idle?: string }): WeaponCombatProfile => ({ mode: 'melee', idle: 'idle', ...p })
const ranged = (p: Pick<WeaponCombatProfile, 'kind' | 'range' | 'dmgMul' | 'attack' | 'attackLock' | 'idle' | 'heavy'>): WeaponCombatProfile => ({
  mode: 'ranged',
  minDot: -1,
  maxTargets: 1,
  poise: 10,
  hitDelay: 0,
  arcAngle: 0,
  ...p,
})

/**
 * How every weapon plays. Slow weapons hit wide and break poise, fast ones hit one or two foes,
 * ranged ones trade damage for safety; sustained damage per second stays within ~15% of each other.
 */
export const WEAPON_PROFILES: Record<WeaponKind, WeaponCombatProfile> = {
  blade: melee({
    kind: 'blade', range: 3.1, minDot: 0.22, maxTargets: 3, dmgMul: 1.16, poise: 18,
    attack: 'melee', attackLock: 0.36, hitDelay: 0.14, arcAngle: Math.PI * 0.78,
    heavy: { name: 'Lunge Slash', desc: 'พุ่งไปข้างหน้าแล้วฟันกว้าง 185%', cd: 2.2, mul: 1.85, poise: 46 },
  }),
  axe: melee({
    kind: 'axe', range: 3.35, minDot: 0.05, maxTargets: 5, dmgMul: 1.5, poise: 24,
    attack: 'melee_axe', attackLock: 0.5, hitDelay: 0.24, idle: 'idle_2h', arcAngle: Math.PI * 1.05,
    heavy: { name: 'Ground Cleave', desc: 'จามลงพื้น โดนทุกตัวรอบจุดตก 210%', cd: 2.8, mul: 2.1, poise: 58 },
  }),
  hammer: melee({
    kind: 'hammer', range: 3.25, minDot: 0.08, maxTargets: 4, dmgMul: 1.6, poise: 34,
    attack: 'melee_axe', attackLock: 0.52, hitDelay: 0.28, idle: 'idle_2h', arcAngle: Math.PI * 0.95,
    heavy: { name: 'Quake', desc: 'ทุบพื้นสะเทือน 190% สตั๊น 0.5 วิ ทำลาย Poise แรงที่สุด', cd: 3.2, mul: 1.9, poise: 95 },
  }),
  polearm: melee({
    kind: 'polearm', range: 4.35, minDot: 0.22, maxTargets: 4, dmgMul: 1.26, poise: 18,
    attack: 'melee_axe', attackLock: 0.42, hitDelay: 0.2, idle: 'idle_2h', arcAngle: Math.PI * 0.72,
    heavy: { name: 'Impale', desc: 'แทงทะลุเป็นเส้นตรง 6.5 เมตร 200% แล้วผลักถอย', cd: 2.4, mul: 2, poise: 44 },
  }),
  dagger: melee({
    kind: 'dagger', range: 2.55, minDot: 0.32, maxTargets: 2, dmgMul: 0.88, poise: 11,
    attack: 'melee_stab', attackLock: 0.24, hitDelay: 0.08, arcAngle: Math.PI * 0.55,
    heavy: { name: 'Twin Fang', desc: 'แทงไขว้ 2 ครั้ง ครั้งละ 85% ติดเลือดไหล 4 วิ', cd: 1.8, mul: 0.85, poise: 18 },
  }),
  fist: melee({
    kind: 'fist', range: 2.35, minDot: 0.35, maxTargets: 2, dmgMul: 0.82, poise: 10,
    attack: 'melee_unarmed', attackLock: 0.2, hitDelay: 0.07, arcAngle: Math.PI * 0.5,
    heavy: { name: 'Flurry', desc: 'ต่อยรัว 4 หมัด หมัดละ 45% หมัดท้ายผลักถอย', cd: 1.6, mul: 0.45, poise: 12 },
  }),
  unarmed: melee({
    kind: 'unarmed', range: 2.4, minDot: 0.3, maxTargets: 2, dmgMul: 0.85, poise: 9,
    attack: 'melee_unarmed', attackLock: 0.3, hitDelay: 0.1, arcAngle: Math.PI * 0.6,
    heavy: { name: 'Flurry', desc: 'ต่อยรัว 4 หมัด หมัดละ 35%', cd: 2, mul: 0.35, poise: 10 },
  }),
  bow: ranged({
    kind: 'bow', range: 25, dmgMul: 1, attack: 'shoot_bow', attackLock: 0.34, idle: 'idle_bow',
    heavy: { name: 'Power Shot', desc: 'ลูกธนูหนักยิงทะลุได้ 5 ตัว 195%', cd: 2.4, mul: 1.95, poise: 36 },
  }),
  staff: ranged({
    kind: 'staff', range: 17, dmgMul: 1.12, attack: 'shoot_magic', attackLock: 0.42, idle: 'idle',
    heavy: { name: 'Arcane Orb', desc: 'ลูกพลังใหญ่ระเบิดเป็นวง 185% ติดไฟ 3 วิ', cd: 2.6, mul: 1.85, poise: 34 },
  }),
  wand: ranged({
    kind: 'wand', range: 15, dmgMul: 0.92, attack: 'shoot_magic', attackLock: 0.28, idle: 'idle',
    heavy: { name: 'Triple Bolt', desc: 'ยิงเวท 3 นัดติดกัน นัดละ 62%', cd: 1.8, mul: 0.62, poise: 13 },
  }),
}

/** Small blades (fangs, knives) handle like daggers whatever their model key says. */
export function resolveWeaponCombatProfile(
  model: WeaponModelKey | null,
  weapon: ItemInstance | null | undefined,
): WeaponCombatProfile {
  if (!model) return WEAPON_PROFILES.unarmed
  if (model === 'blade' && isDaggerItem(weapon)) return WEAPON_PROFILES.dagger
  return WEAPON_PROFILES[model] ?? WEAPON_PROFILES.unarmed
}
