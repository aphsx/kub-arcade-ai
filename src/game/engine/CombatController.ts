import { ITEM_TEMPLATES } from '@/game/data/catalog'
import type { ItemInstance, WeaponModelKey } from '@/game/types'

export interface WeaponCombatProfile {
  mode: 'melee' | 'ranged'
  range: number
  minDot: number
  maxTargets: number
  dmgMul: number
  cdMult: number
  attack: string
  attackLock: number
  idle: string
  arcAngle: number
}

/**
 * Resolves weapon-driven combat feel (range, cleave arc, speed, animations)
 * keyed off equipped weaponModel rather than class alone.
 */
export function resolveWeaponCombatProfile(
  model: WeaponModelKey | null,
  weapon: ItemInstance | null | undefined,
): WeaponCombatProfile {
  if (model === 'bow') {
    return {
      mode: 'ranged',
      range: 25,
      minDot: -1,
      maxTargets: 1,
      dmgMul: 1.0,
      cdMult: 0.96,
      attack: 'shoot_bow',
      attackLock: 0.34,
      idle: 'idle_bow',
      arcAngle: 0,
    }
  }
  if (model === 'staff') {
    return {
      mode: 'ranged',
      range: 17,
      minDot: -1,
      maxTargets: 1,
      dmgMul: 1.12,
      cdMult: 1.08,
      attack: 'shoot_magic',
      attackLock: 0.42,
      idle: 'idle',
      arcAngle: 0,
    }
  }
  if (model === 'axe') {
    return {
      mode: 'melee',
      range: 3.35,
      minDot: 0.05,
      maxTargets: 5,
      dmgMul: 1.38,
      cdMult: 1.28,
      attack: 'melee_axe',
      attackLock: 0.5,
      idle: 'idle_2h',
      arcAngle: Math.PI * 1.05,
    }
  }
  if (model === 'blade') {
    const tpl = weapon ? ITEM_TEMPLATES[weapon.templateId] : undefined
    const isDagger = Boolean(
      (weapon?.name ?? tpl?.name ?? '').toLowerCase().match(/fang|dagger|claw/),
    )
    if (isDagger) {
      return {
        mode: 'melee',
        range: 2.55,
        minDot: 0.32,
        maxTargets: 2,
        dmgMul: 0.86,
        cdMult: 0.72,
        attack: 'melee',
        attackLock: 0.24,
        idle: 'idle',
        arcAngle: Math.PI * 0.55,
      }
    }
    return {
      mode: 'melee',
      range: 3.1,
      minDot: 0.22,
      maxTargets: 3,
      dmgMul: 1.16,
      cdMult: 0.98,
      attack: 'melee',
      attackLock: 0.36,
      idle: 'idle',
      arcAngle: Math.PI * 0.78,
    }
  }
  return {
    mode: 'melee',
    range: 2.6,
    minDot: 0.3,
    maxTargets: 2,
    dmgMul: 0.85,
    cdMult: 0.85,
    attack: 'melee',
    attackLock: 0.3,
    idle: 'idle',
    arcAngle: Math.PI * 0.6,
  }
}

export function getComboStepParams(comboStep: 0 | 1 | 2): {
  dmgMul: number
  reachMul: number
  arcMul: number
  poiseDmg: number
  isFinisher: boolean
} {
  if (comboStep === 2) {
    return { dmgMul: 1.45, reachMul: 1.25, arcMul: 1.2, poiseDmg: 35, isFinisher: true }
  }
  if (comboStep === 1) {
    return { dmgMul: 1.08, reachMul: 1.0, arcMul: 1.15, poiseDmg: 15, isFinisher: false }
  }
  return { dmgMul: 0.95, reachMul: 1.0, arcMul: 1.0, poiseDmg: 14, isFinisher: false }
}
