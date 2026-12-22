/**
 * Which sound belongs to whom: the tables between game data (weapon, class, monster, resource)
 * and the sound bank.
 */
import type { SoundId } from '@/game/audio/bank'
import type { MonsterEvent, MonsterFamily } from '@/game/audio/recipes/voices'
import type { HitKind } from '@/game/audio/recipes/weapons'
import type { Blast } from '@/game/audio/recipes/world'
import type { WeaponKind } from '@/game/combat/weaponProfiles'
import type { ClassId, EnemyType, ResourceKind } from '@/game/types'

/** `rate` pitches a shared family voice to the size of the creature */
export const MONSTER_VOICE: Record<EnemyType, { family: MonsterFamily; rate: number; stomp?: boolean }> = {
  goblin: { family: 'goblin', rate: 1 },
  goblin_archer: { family: 'goblin', rate: 1.12 },
  chieftain: { family: 'goblin', rate: 0.76 },
  warlord: { family: 'goblin', rate: 0.62, stomp: true },
  forest_wolf: { family: 'wolf', rate: 1 },
  frostfang_wolf: { family: 'wolf', rate: 0.86 },
  tideclaw_crab: { family: 'crawler', rate: 0.66 },
  jungle_spider: { family: 'crawler', rate: 1.15 },
  dune_scorpion: { family: 'crawler', rate: 0.9 },
  smuggler_marauder: { family: 'human', rate: 1.06 },
  captain_dreadtide: { family: 'human', rate: 0.74 },
  ash_templar: { family: 'human', rate: 0.8 },
  blighted_knight: { family: 'human', rate: 0.7 },
  moss_golem: { family: 'golem', rate: 1.15, stomp: true },
  stone_golem: { family: 'golem', rate: 1, stomp: true },
  colossus: { family: 'golem', rate: 0.68, stomp: true },
  pharaoh_colossus: { family: 'golem', rate: 0.78, stomp: true },
  rootwoken_skeleton: { family: 'undead', rate: 1.15 },
  rootwoken_warden: { family: 'undead', rate: 0.68, stomp: true },
  sunscarred_mummy: { family: 'undead', rate: 0.85 },
  crystal_stalker: { family: 'crystal', rate: 1 },
  glacial_yeti: { family: 'yeti', rate: 1.05, stomp: true },
  frostpeak_sovereign: { family: 'yeti', rate: 0.72, stomp: true },
  flame_drake: { family: 'dragon', rate: 1.35 },
  wyvern: { family: 'dragon', rate: 0.82, stomp: true },
  void_wraith: { family: 'wraith', rate: 1 },
  abyssal_stalker: { family: 'wraith', rate: 0.66 },
}

export const monsterSound = (type: EnemyType, event: MonsterEvent): { id: SoundId; rate: number } => {
  const v = MONSTER_VOICE[type]
  return { id: `mon_${v.family}_${event}`, rate: v.rate }
}

export const WEAPON_HIT: Record<WeaponKind, HitKind> = {
  blade: 'slash',
  axe: 'chop',
  hammer: 'blunt',
  polearm: 'pierce',
  dagger: 'stab',
  fist: 'punch',
  unarmed: 'punch',
  bow: 'arrow',
  staff: 'magic',
  wand: 'magic',
}

/** Loudness and pitch of each hero's footfall, and what they wear */
export const HERO_STEP: Record<ClassId, { gain: number; rate: number; gear: 'gear_plate' | 'gear_cloth' }> = {
  knight: { gain: 1.1, rate: 0.92, gear: 'gear_plate' },
  barbarian: { gain: 1.2, rate: 0.84, gear: 'gear_cloth' },
  mage: { gain: 0.75, rate: 1.1, gear: 'gear_cloth' },
  ranger: { gain: 0.8, rate: 1.06, gear: 'gear_cloth' },
  rogue: { gain: 0.6, rate: 1.16, gear: 'gear_cloth' },
  summoner: { gain: 0.72, rate: 1.14, gear: 'gear_cloth' },
}

/** The sound each class skill makes on the key press */
export const SKILL_CAST: Record<ClassId, readonly [SoundId, SoundId, SoundId]> = {
  knight: ['knight_charge', 'knight_wall', 'knight_heaven'],
  barbarian: ['berserk_chain', 'berserk_howl', 'berserk_wave'],
  mage: ['mage_comet', 'mage_mirror', 'mage_star_fall'],
  ranger: ['ranger_gale', 'ranger_vault', 'ranger_storm'],
  rogue: ['rogue_fang', 'rogue_shadow', 'rogue_cuts'],
  summoner: ['summon_nimbi', 'summon_moss', 'summon_dragon'],
}

export const nodeSound = (kind: ResourceKind): SoundId => {
  const k = kind.toLowerCase()
  if (/wood|tree|log/.test(k)) return 'gather_wood'
  if (/herb|flower|plant|berry|mush|fiber|flax/.test(k)) return 'gather_plant'
  if (/rune|crystal|astral|mythril|gem|shard/.test(k)) return 'gather_crystal'
  return 'gather_ore'
}

/** Ground blasts carry their element in their ring colour */
export const blastSound = (color: number): `blast_${Blast}` => {
  const r = (color >> 16) & 255
  const g = (color >> 8) & 255
  const b = color & 255
  if (r > 200 && b < 120) return 'blast_fire'
  if (b > 200 && r > 90 && g < 160) return 'blast_void'
  if (b > 200 && g > 180 && r > 100) return 'blast_ice'
  if (b > 180 && r < 100) return 'blast_water'
  return 'blast_stone'
}
