import type { CharAssetKey } from '@/game/assets/assetManifest'

/**
 * The project's own monsters (scripts/build-monsters.mjs). Each brings its own skeleton and
 * clips, so this table says which clip plays for which engine action, when a blow lands in it,
 * and how fast its feet really move.
 */
export interface MonsterRig {
  /** Engine action -> clip names, first match wins. */
  clips: Record<string, string[]>
  /** Seconds into the clip when the blow lands (or the arrow leaves), per engine action. */
  contact: Record<string, number>
  /** Ground speed of the walk and run clips at scale 1, in units per second. */
  stride: { walk: number; sprint: number }
  /** Weapon model in the right hand instead of the stock one for `weaponKey: 'blade'`. */
  blade?: CharAssetKey
  /** Length of the death clip: it is fitted into the time a body stays in the world. */
  deathLen: number
}

const WOLF_RIG: MonsterRig = {
  clips: {
    idle: ['Idle'],
    walk: ['Walk'],
    sprint: ['Run'],
    melee: ['Attack_Bite'],
    melee_axe: ['Attack_Pounce'],
    shoot_magic: ['Howl'],
    pounce: ['Attack_Pounce'],
    hit: ['Hit'],
    death: ['Death'],
  },
  contact: { melee: 0.62, melee_axe: 0.87, pounce: 0.87 },
  stride: { walk: 0.738, sprint: 5.594 },
  deathLen: 2.0,
}

export const MONSTER_RIGS: Partial<Record<CharAssetKey, MonsterRig>> = {
  monster_goblin: {
    clips: {
      idle: ['Idle'],
      walk: ['Walk'],
      sprint: ['Run'],
      melee: ['Attack_Slash'],
      melee_axe: ['Attack_Leap'],
      shoot_magic: ['Shoot_Bow'],
      hit: ['Hit'],
      death: ['Death'],
    },
    contact: { melee: 0.42, melee_axe: 0.85, shoot_magic: 0.4 },
    stride: { walk: 0.453, sprint: 1.765 },
    blade: 'wpn_dagger_b',
    deathLen: 1.9,
  },
  monster_undead_knight: {
    clips: {
      idle: ['Idle'],
      walk: ['Walk'],
      sprint: ['Run'],
      melee: ['Attack_Swing'],
      melee_axe: ['Attack_Smash'],
      shoot_magic: ['Attack_Swing'],
      hit: ['Hit'],
      death: ['Death'],
    },
    contact: { melee: 0.5, melee_axe: 0.75, shoot_magic: 0.5 },
    stride: { walk: 0.529, sprint: 1.67 },
    deathLen: 2.4,
  },
  monster_crystal_wolf: WOLF_RIG,
  monster_forest_wolf: WOLF_RIG,
  monster_frost_wolf: WOLF_RIG,
}

/** Legs never cycle faster than this: a short-legged goblin at full run slides a little instead of blurring. */
const MAX_STRIDE_RATE = 2.1

/** Playback speed that keeps the feet on the ground at `speed`, or `fallback` for other rigs. */
export function strideRate(
  rig: MonsterRig | undefined,
  scale: number,
  gait: 'walk' | 'sprint',
  speed: number,
  fallback: number,
): number {
  if (!rig) return fallback
  return Math.min(MAX_STRIDE_RATE, Math.max(0.5, speed / (rig.stride[gait] * scale)))
}

/** Playback speed that lands the blow after `seconds`, or 1 when the clip has no known contact. */
export function strikeRate(rig: MonsterRig | undefined, action: string, seconds: number): number {
  const contact = rig?.contact[action]
  return contact ? contact / Math.max(0.05, seconds) : 1
}
