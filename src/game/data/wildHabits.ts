import type { EnemyType } from '@/game/types'

/**
 * How each wild monster lives (docs/world/biome-placement.md 5). The planner
 * (scripts/plan-wild-packs.mjs) uses the first half to lay a hunting ground out, the AI uses the
 * second half to move it. One ground holds one kind of monster: only goblins mix, being one tribe.
 */
export interface WildHabit {
  /** Company it keeps: sizes of the groups in a ground, repeated until the ground is full */
  groups: number[]
  /** Monsters in one ground */
  count: number
  /** Room between two groups */
  gap: number
  /** How far a group wanders from its home */
  roam: number
  /** How loosely mates keep to their leader */
  spread: number
  /** Seconds it stands still between two walks */
  rest: [number, number]
  /** Share of its full speed when it strolls */
  pace: number
}

const PACK_HUNTER: WildHabit = { groups: [3, 1, 2, 3, 2], count: 12, gap: 16, roam: 12, spread: 4.5, rest: [2, 7], pace: 0.42 }
const LONER: WildHabit = { groups: [1, 1, 2, 1], count: 10, gap: 12, roam: 6, spread: 3.2, rest: [3, 10], pace: 0.36 }
const GUARD: WildHabit = { groups: [2, 1, 2, 3], count: 11, gap: 15, roam: 9, spread: 3, rest: [2, 6], pace: 0.4 }
const GIANT: WildHabit = { groups: [1], count: 8, gap: 14, roam: 7, spread: 4, rest: [4, 12], pace: 0.36 }

const HABITS: Partial<Record<EnemyType, WildHabit>> = {
  goblin: { ...GUARD, groups: [2, 3, 1, 2], count: 12, roam: 8, spread: 3.6 },
  forest_wolf: PACK_HUNTER,
  frostfang_wolf: { ...PACK_HUNTER, groups: [3, 2, 4, 1] },
  crystal_stalker: { ...PACK_HUNTER, groups: [2, 1, 3, 1], count: 11 },
  tideclaw_crab: { ...LONER, count: 11, roam: 4.5 },
  jungle_spider: { ...LONER, count: 11 },
  dune_scorpion: LONER,
  rootwoken_skeleton: { ...LONER, groups: [1, 2, 1, 3], count: 11 },
  sunscarred_mummy: LONER,
  smuggler_marauder: GUARD,
  ash_templar: { ...GUARD, groups: [2, 3, 1], count: 10 },
  blighted_knight: { ...GUARD, groups: [1, 2, 1], count: 9 },
  moss_golem: GIANT,
  stone_golem: GIANT,
  glacial_yeti: { ...GIANT, groups: [1, 1, 2] },
  flame_drake: { ...LONER, groups: [1, 2, 1], count: 9, roam: 11 },
  void_wraith: { ...LONER, roam: 9 },
}

export const wildHabit = (type: EnemyType): WildHabit => HABITS[type] ?? LONER
