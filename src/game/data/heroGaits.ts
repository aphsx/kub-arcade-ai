import type { WeaponKind } from '@/game/combat/weaponProfiles'

/** Class model key -> its set of clips in Hero_Gaits_vN.glb (HERO_GAITS in scripts/riftborn-gaits.mjs) */
export const HERO_GAIT_SET: Record<string, string> = {
  knight: 'Knight',
  barbarian: 'Berserker',
  mage: 'Mage',
  ranger: 'Ranger',
  rogue: 'Assassin',
  summoner: 'Summoner',
}

/** Weapon -> `Arms_<set>_Walk / Run` clips (gaitArms in scripts/riftborn-weapon-clips.mjs) */
export const WEAPON_ARM_SET: Record<WeaponKind, string> = {
  blade: 'Blade',
  axe: 'Heavy',
  hammer: 'Heavy',
  polearm: 'Pole',
  dagger: 'Dagger',
  fist: 'Fist',
  unarmed: 'Fist',
  bow: 'Bow',
  staff: 'Staff',
  wand: 'Wand',
}
