import type { WeaponKind } from '@/game/combat/weaponProfiles'

/** How the slash trail follows one blow of a combo. */
export type SwingTrail = 'forehand' | 'backhand' | 'overhead' | 'thrust'

/** One blow: seconds at normal speed, matching scripts/riftborn-weapon-clips.mjs. */
export interface Swing {
  clip: number
  /** When the weapon meets the target: trail and damage land here */
  hit: number
  lock: number
  trail: SwingTrail
}

export interface WeaponStance {
  /** Engine animation name -> clip, laid over the hero's own clips */
  clips: Record<string, string>
  combo?: readonly [Swing, Swing, Swing]
}

const stance = (set: string, extra: Record<string, string> = {}): Record<string, string> => ({
  idle: `${set}_Idle`,
  idle_2h: `${set}_Idle`,
  idle_bow: `${set}_Idle`,
  ...extra,
})
const gaits = (set: string) => ({ walk: `${set}_Walk`, sprint: `${set}_Run` })
const combo = (set: string) => ({ melee_combo1: `${set}_1`, melee_combo2: `${set}_2`, melee_combo3: `${set}_3` })

/** The Assassin's skills are cast with daggers or claws only, so both carry his clips */
const ASSASSIN = { skill_fang: 'Dagger_Fang', shadow_seal: 'Dagger_Seal', skill_vanish: 'Dagger_Seal', skill_sheathe: 'Dagger_Sheathe' }

/** The Mage's skills, whichever of her two weapons she holds */
const MAGE = { skill_lance: 'Staff_Lance', skill_mirror: 'Staff_Mirror', skill_star: 'Staff_Star' }
/** The Ranger's skills. The arrow of Stormwing leaves at 0.25s; the others leave on the key press */
const RANGER = { skill_gale: 'Bow_Gale', skill_vault: 'Bow_Vault', skill_storm: 'Bow_Storm' }
/** Three casts in turn; `shoot_magic` alone is still the first */
const volley = (set: string) => ({ shoot_magic: `${set}_Shoot`, shoot_magic1: `${set}_Shoot`, shoot_magic2: `${set}_Shoot2`, shoot_magic3: `${set}_Shoot3`, cast_shoot: `${set}_Shoot` })

const HEAVY: WeaponStance = {
  clips: stance('Heavy', { ...gaits('Heavy'), ...combo('Heavy'), melee_axe: 'Heavy_3' }),
  combo: [
    { clip: 0.7, hit: 0.24, lock: 0.46, trail: 'forehand' },
    { clip: 0.7, hit: 0.24, lock: 0.46, trail: 'backhand' },
    { clip: 0.8, hit: 0.28, lock: 0.52, trail: 'overhead' },
  ],
}
const FIST: WeaponStance = {
  clips: stance('Fist', { ...combo('Fist'), melee_unarmed: 'Fist_2', ...ASSASSIN }),
  combo: [
    { clip: 0.3, hit: 0.07, lock: 0.18, trail: 'thrust' },
    { clip: 0.32, hit: 0.08, lock: 0.2, trail: 'thrust' },
    { clip: 0.44, hit: 0.12, lock: 0.28, trail: 'overhead' },
  ],
}

/**
 * How a hero on the Riftborn rig holds and swings each weapon. KayKit heroes have no such clips
 * and keep the single attack of their weapon profile.
 */
export const WEAPON_STANCES: Record<WeaponKind, WeaponStance> = {
  // the hero files carry the sword set themselves
  blade: {
    clips: {},
    combo: [
      { clip: 0.5, hit: 0.17, lock: 0.32, trail: 'forehand' },
      { clip: 0.5, hit: 0.17, lock: 0.32, trail: 'backhand' },
      { clip: 0.62, hit: 0.25, lock: 0.44, trail: 'overhead' },
    ],
  },
  axe: HEAVY,
  hammer: HEAVY,
  polearm: {
    clips: stance('Pole', { ...gaits('Pole'), ...combo('Pole'), melee_axe: 'Pole_3', melee_stab: 'Pole_1' }),
    combo: [
      { clip: 0.54, hit: 0.18, lock: 0.36, trail: 'thrust' },
      { clip: 0.56, hit: 0.19, lock: 0.38, trail: 'forehand' },
      { clip: 0.68, hit: 0.24, lock: 0.46, trail: 'overhead' },
    ],
  },
  dagger: {
    clips: stance('Dagger', { sprint: 'Dagger_Run', ...combo('Dagger'), melee_stab: 'Dagger_1', ...ASSASSIN }),
    combo: [
      { clip: 0.36, hit: 0.09, lock: 0.22, trail: 'thrust' },
      { clip: 0.36, hit: 0.1, lock: 0.22, trail: 'backhand' },
      { clip: 0.5, hit: 0.11, lock: 0.32, trail: 'forehand' },
    ],
  },
  fist: FIST,
  unarmed: FIST,
  bow: {
    clips: stance('Bow', {
      ...gaits('Bow'), shoot: 'Bow_Shoot', shoot_bow: 'Bow_Shoot', shoot_bow1: 'Bow_Shoot', shoot_bow2: 'Bow_Shoot2', shoot_bow3: 'Bow_Shoot3',
      ...RANGER,
    }),
  },
  staff: { clips: stance('Staff', { ...gaits('Staff'), ...volley('Staff'), ...MAGE, cast_raise: 'Staff_Raise' }) },
  wand: { clips: stance('Wand', { ...volley('Wand'), ...MAGE, cast_raise: 'Staff_Raise' }) },
}
