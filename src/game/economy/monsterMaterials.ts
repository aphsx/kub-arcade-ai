import type { PhysicalMaterialKey } from '@/game/systems/materialLedger'
import type { EnemyType } from '@/game/types'

/**
 * The material each monster carries, on top of loot. Neighbouring hunting grounds give different
 * things, so what you need decides where you hunt: iron, for one, comes from anything that wears
 * or forges it, in every zone from the goblins on.
 */
export interface MonsterMaterial {
  key: PhysicalMaterialKey | 'arcaneDust'
  chance: number
  qty: number
  tradable: boolean
}
const mat = (key: MonsterMaterial['key'], chance: number, qty = 1, tradable = false): MonsterMaterial => ({ key, chance, qty, tradable })

export const MONSTER_MATERIALS: Partial<Record<EnemyType, MonsterMaterial[]>> = {
  goblin: [mat('wood', 0.25), mat('iron', 0.2)],
  goblin_archer: [mat('wood', 0.35)],
  forest_wolf: [mat('herb', 0.25)],
  chieftain: [mat('wood', 1, 2), mat('iron', 1)],
  tideclaw_crab: [mat('coral', 0.35, 1, true)],
  smuggler_marauder: [mat('iron', 0.25), mat('coral', 0.1, 1, true)],
  rootwoken_skeleton: [mat('iron', 0.25)],
  jungle_spider: [mat('herb', 0.3)],
  moss_golem: [mat('rune', 1)],
  dune_scorpion: [mat('sunstone', 0.3, 1, true)],
  sunscarred_mummy: [mat('rune', 0.35), mat('iron', 0.25)],
  stone_golem: [mat('iron', 1, 2), mat('mythril', 0.35, 1, true)],
  crystal_stalker: [mat('rune', 0.3)],
  frostfang_wolf: [mat('frostcrystal', 0.28, 1, true)],
  glacial_yeti: [mat('frostcrystal', 0.45, 1, true), mat('iron', 0.4, 2)],
  flame_drake: [mat('sunstone', 0.3, 1, true), mat('arcaneDust', 0.4, 3)],
  ash_templar: [mat('iron', 0.5, 2)],
  void_wraith: [mat('arcaneDust', 0.5, 4)],
  blighted_knight: [mat('iron', 0.5, 2), mat('rune', 0.35)],
}
