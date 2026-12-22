/**
 * Every combat, character, monster and world sound by name, built from recordings
 * (public/audio/sfx, baked by scripts/ingest-sfx.mjs). A sound is one or more layers played
 * together; each layer picks one of its clips at random. Levels come from mix.ts.
 */
export const SURFACES = ['grass', 'leaves', 'dirt', 'sand', 'snow', 'stone', 'rock', 'wood', 'ash', 'crystal'] as const
export type Surface = (typeof SURFACES)[number]
export type MeleeKind = 'blade' | 'axe' | 'hammer' | 'polearm' | 'dagger' | 'fist' | 'unarmed'
export type HitKind = 'slash' | 'chop' | 'blunt' | 'pierce' | 'stab' | 'punch' | 'arrow' | 'magic' | 'spirit'
export type MonsterFamily = 'goblin' | 'wolf' | 'crawler' | 'human' | 'golem' | 'undead' | 'crystal' | 'yeti' | 'dragon' | 'wraith'
export type MonsterEvent = 'aggro' | 'attack' | 'strike' | 'hurt' | 'die' | 'shot'
export type Blast = 'fire' | 'ice' | 'void' | 'stone' | 'water'

/** A swing is loudest this long after it starts; the engine starts it that much before contact */
export const SWING_PEAK = 0.05

export interface Layer {
  /** Clip names, separated by spaces */
  clips: string
  rate?: number
  /** Decibels against the sound's row in mix.ts */
  db?: number
  /** Seconds after the sound starts */
  at?: number
  /** Skip the build-up and start at the impact */
  hit?: boolean
  /** Fade out after this many seconds */
  dur?: number
}

export interface SoundDef {
  layers: readonly Layer[]
  /** Shortest time between two plays, seconds */
  gap?: number
  /** Random pitch spread */
  jitter?: number
}

const s = (gap: number, ...layers: Layer[]): SoundDef => ({ layers, gap })

// only steps that land in one go: a drawn-out heel and toe would fall behind the feet
const BOOTS = 'boot0 boot1 boot5 boot6 boot7 boot8'
const SOFT = 'boot0 boot5 boot6 boot8'
const PUNCH = 'punch0 punch1 punch2 punch3 punch4'
const SLAM = 'slam0 slam1 slam2 slam3 slam4'
const LIGHT = 'swish10 swish11 swish12 swish13'
const MID = 'swish1 swish2 swish5 swish6'
const WIDE = 'swish3 swish4 swish8'
const HEAVY = 'swish7 swish9'

const step = (...layers: Layer[]): SoundDef => ({ layers, gap: 0.09, jitter: 0.05 })
const leaf = (db: number): Layer => ({ clips: 'leaves1 leaves2', db, dur: 0.16 })
const mud = (db: number, rate = 0.8): Layer => ({ clips: 'mud', db, rate })

const steps: Record<`step_${Surface}`, SoundDef> = {
  step_grass: step({ clips: SOFT }, leaf(-11)),
  step_leaves: step({ clips: SOFT }, leaf(-5)),
  step_dirt: step({ clips: SOFT }, mud(-12)),
  step_sand: step({ clips: SOFT, db: -3 }, mud(-5, 0.7)),
  step_snow: step({ clips: SOFT, db: -3 }, mud(-4, 0.6)),
  step_stone: step({ clips: BOOTS }),
  step_rock: step({ clips: BOOTS, rate: 0.92 }, mud(-13)),
  step_wood: step({ clips: 'plank1 plank2 plank3' }, { clips: SOFT, db: -5 }),
  step_ash: step({ clips: SOFT, rate: 0.9 }, mud(-8, 0.65)),
  step_crystal: step({ clips: BOOTS, rate: 1.05 }),
}

const swings: Record<`swing_${MeleeKind}` | `swing_${MeleeKind}_big`, SoundDef> = {
  swing_blade: s(0.06, { clips: LIGHT, rate: 0.6 }),
  swing_blade_big: s(0.06, { clips: WIDE, rate: 0.62 }),
  swing_axe: s(0.06, { clips: WIDE, rate: 0.58 }),
  swing_axe_big: s(0.06, { clips: HEAVY, rate: 0.58 }),
  swing_hammer: s(0.06, { clips: HEAVY, rate: 0.58 }),
  swing_hammer_big: s(0.06, { clips: HEAVY, rate: 0.5 }),
  swing_polearm: s(0.06, { clips: WIDE, rate: 0.7 }),
  swing_polearm_big: s(0.06, { clips: HEAVY, rate: 0.66 }),
  swing_dagger: s(0.06, { clips: LIGHT, rate: 0.75 }),
  swing_dagger_big: s(0.06, { clips: LIGHT, rate: 0.62 }),
  swing_fist: s(0.06, { clips: MID, rate: 0.75 }),
  swing_fist_big: s(0.06, { clips: MID, rate: 0.65 }),
  swing_unarmed: s(0.06, { clips: MID, rate: 0.8 }),
  swing_unarmed_big: s(0.06, { clips: MID, rate: 0.7 }),
}

const hits: Record<`hit_${HitKind}`, SoundDef> = {
  hit_slash: s(0.04, { clips: PUNCH, rate: 1.1 }, { clips: 'chop', db: -6 }),
  hit_chop: s(0.04, { clips: 'chop', rate: 0.85, db: -2 }, { clips: SLAM, rate: 1.1 }),
  hit_blunt: s(0.04, { clips: SLAM, rate: 0.9 }),
  hit_pierce: s(0.04, { clips: PUNCH, rate: 1.2 }, { clips: 'thunk', db: -7 }),
  hit_stab: s(0.04, { clips: PUNCH, rate: 1.35 }, { clips: 'chop', rate: 1.3, db: -8 }),
  hit_punch: s(0.04, { clips: PUNCH }),
  hit_arrow: s(0.04, { clips: 'thunk book', rate: 1.2 }, { clips: PUNCH, rate: 1.2, db: -4 }),
  hit_magic: s(0.04, { clips: PUNCH, rate: 0.9 }, { clips: 'fire4', hit: true, dur: 0.3, db: -6 }),
  hit_spirit: s(0.04, { clips: PUNCH, rate: 1.1, db: -2 }, { clips: 'wind5', hit: true, dur: 0.3, db: -6 }),
}

const weapons = {
  shot_bow: s(0.06, { clips: 'thunk', rate: 1.4, db: -3 }, { clips: LIGHT, at: 0.01 }),
  shot_wind: s(0.06, { clips: 'thunk', rate: 1.4, db: -4 }, { clips: 'wind5', hit: true, dur: 0.35 }),
  shot_staff: s(0.06, { clips: 'fire4', hit: true, rate: 1.2, dur: 0.45 }, { clips: MID, db: -5 }),
  shot_wand: s(0.05, { clips: LIGHT }, { clips: 'cloth4', db: -8 }),
  shot_star: s(0.05, { clips: LIGHT, rate: 1.1 }, { clips: 'wind5', hit: true, rate: 1.3, dur: 0.3, db: -4 }),
  shot_spirit: s(0.05, { clips: MID }, { clips: 'wind5', hit: true, rate: 1.15, dur: 0.3, db: -5 }),
  /** Laid over the weapon's own hit */
  hit_crit: s(0.07, { clips: SLAM }, { clips: 'chop', rate: 0.75, db: -5 }),
  /** Damage over time, lava, breath */
  hit_tick: s(0.12, { clips: 'grip leather' }),
  poise_break: s(0.2, { clips: SLAM, rate: 0.8 }, { clips: 'door', db: -3 }),
  heavy_blade: s(0.05, { clips: HEAVY }, { clips: SLAM, at: 0.05, db: -2 }),
  heavy_axe: s(0.05, { clips: 'earth4', hit: true, dur: 0.8 }, { clips: 'chop', rate: 0.75, db: -4 }),
  heavy_hammer: s(0.05, { clips: 'earth1', hit: true, dur: 0.9 }, { clips: SLAM, rate: 0.75 }),
  heavy_polearm: s(0.05, { clips: HEAVY, rate: 1.1 }, { clips: SLAM, at: 0.05, rate: 1.15, db: -3 }),
  heavy_dagger: s(0.05, { clips: LIGHT, rate: 0.9 }, { clips: PUNCH, rate: 1.3, db: -4 }),
  heavy_fist: s(0.05, { clips: SLAM, rate: 1.1 }),
  heavy_unarmed: s(0.05, { clips: SLAM, rate: 1.15 }),
  heavy_bow: s(0.05, { clips: 'thunk' }, { clips: 'wind5', hit: true, dur: 0.6 }),
  heavy_staff: s(0.05, { clips: 'fire4 fire5', hit: true, dur: 0.8 }),
  heavy_wand: s(0.05, { clips: 'wind5', hit: true, rate: 1.1, dur: 0.5 }, { clips: LIGHT, db: -3 }),
} satisfies Record<string, SoundDef>

const body = {
  dash: s(0.08, { clips: HEAVY, rate: 0.8 }, { clips: 'cloth2 cloth4', db: -5 }),
  perfect_dodge: s(0.2, { clips: HEAVY, rate: 0.7 }, { clips: 'wind5', db: -3, dur: 0.6 }),
  hurt_impact: s(0.12, { clips: PUNCH, rate: 0.9 }),
  block: s(0.12, { clips: 'door', rate: 1.2 }, { clips: PUNCH, db: -2 }),
  body_fall: s(0.3, { clips: 'leather', rate: 0.8 }, { clips: SLAM, rate: 0.8, db: -3 }),
} satisfies Record<string, SoundDef>

type Hero = 'knight' | 'barbarian' | 'mage' | 'ranger' | 'rogue' | 'summoner'
/** Heroes only cry out when struck or dying: shouting on every swing wears the ear out */
const THROAT: Record<Hero, [clips: string, rate: number]> = {
  knight: ['hurt3 hurt5', 0.9],
  barbarian: ['hurt4 hurt5', 0.78],
  mage: ['hurt3 hurt5', 1.2],
  ranger: ['hurt3 hurt4', 1.12],
  rogue: ['hurt4 hurt5', 1.08],
  summoner: ['hurt3 hurt5', 1.26],
}
const heroVoices = Object.fromEntries(
  (Object.keys(THROAT) as Hero[]).flatMap((h) => {
    const [clips, rate] = THROAT[h]
    return [
      [`voice_${h}_hurt`, s(0.25, { clips, rate })],
      [`voice_${h}_death`, s(0.25, { clips: 'grunt1 grunt3', rate: rate * 0.85 })],
    ]
  }),
) as Record<`voice_${Hero}_${'hurt' | 'death'}`, SoundDef>

const claw: Layer[] = [{ clips: PUNCH, rate: 1.15 }, { clips: LIGHT, db: -4 }]
const blade: Layer[] = [{ clips: PUNCH }, { clips: 'chop', db: -6 }]
const slam: Layer[] = [{ clips: SLAM, rate: 0.75 }, { clips: 'earth4', hit: true, dur: 0.6, db: -4 }]
const throwing: Layer[] = [{ clips: MID }]
const orb: Layer[] = [{ clips: 'fire4', hit: true, dur: 0.5 }, { clips: MID, db: -5 }]

/** [aggro, attack, strike, hurt, die, shot] */
const FAMILY: Record<MonsterFamily, [Layer[], Layer[], Layer[], Layer[], Layer[], Layer[]]> = {
  goblin: [[{ clips: 'troll3 grunt4' }], [{ clips: 'grunt5 grunt4', rate: 1.1 }], blade, [{ clips: 'hurt1 hurt3', rate: 1.2 }], [{ clips: 'troll2', rate: 1.05 }], throwing],
  wolf: [[{ clips: 'bark1 bark2', rate: 0.8 }], [{ clips: 'roar3', rate: 1.05 }], claw, [{ clips: 'bark1', rate: 1.15 }], [{ clips: 'howl', rate: 0.95 }], throwing],
  crawler: [[{ clips: 'bug2 bug4', rate: 0.8 }], [{ clips: 'bug1 bug4', rate: 0.9 }], claw, [{ clips: 'eat2 eat4', rate: 0.9 }], [{ clips: 'bug2', rate: 0.65 }, { clips: 'eat1', db: -4 }], [{ clips: 'spit1 spit3' }]],
  human: [[{ clips: 'grunt3', rate: 0.95 }], [{ clips: 'grunt5' }], blade, [{ clips: 'hurt4 hurt5' }], [{ clips: 'grunt1', rate: 0.9 }], throwing],
  golem: [[{ clips: 'earth2', hit: true, rate: 0.85, dur: 0.9 }], [{ clips: 'roar2', rate: 0.8 }], slam, [{ clips: SLAM, rate: 0.8 }], [{ clips: 'earth3', hit: true, rate: 0.85 }], slam],
  undead: [[{ clips: 'breath', rate: 0.6 }, { clips: 'creak', rate: 0.7, db: -8 }], [{ clips: 'monster2', rate: 0.75 }], blade, [{ clips: 'cough2', rate: 0.75 }], [{ clips: 'breath', rate: 0.5 }, { clips: 'leather', at: 0.25 }], orb],
  crystal: [[{ clips: 'earth4', hit: true, dur: 0.6, rate: 1.15 }], [{ clips: 'monster5', rate: 0.8 }], claw, [{ clips: SLAM, rate: 1.2 }], [{ clips: 'earth3', hit: true, rate: 1.1 }], orb],
  yeti: [[{ clips: 'roar2', rate: 0.9 }], [{ clips: 'roar1 troll1', rate: 0.85 }], slam, [{ clips: 'troll3', rate: 0.75 }], [{ clips: 'troll2', rate: 0.7 }], slam],
  dragon: [[{ clips: 'roar2', rate: 0.65 }, { clips: 'roar3', rate: 0.5, db: -3 }], [{ clips: 'roar3', rate: 0.6 }], slam, [{ clips: 'troll1', rate: 0.65 }], [{ clips: 'roar2', rate: 0.5 }, { clips: 'rumble1', db: -9 }], [{ clips: 'fire5', hit: true, dur: 0.8 }]],
  wraith: [[{ clips: 'monster1', rate: 0.7 }], [{ clips: 'monster2', rate: 0.85 }], claw, [{ clips: 'breath', rate: 0.9, dur: 0.3 }], [{ clips: 'monster1', rate: 0.55 }], orb],
}
const EVENTS: readonly MonsterEvent[] = ['aggro', 'attack', 'strike', 'hurt', 'die', 'shot']
const monsterVoices = Object.fromEntries(
  Object.entries(FAMILY).flatMap(([family, rows]) =>
    EVENTS.map((event, i): [string, SoundDef] => [`mon_${family}_${event}`, { layers: rows[i], gap: 0.09, jitter: 0.09 }]),
  ),
) as Record<`mon_${MonsterFamily}_${MonsterEvent}`, SoundDef>

const skills = {
  // ---- Knight
  knight_charge: s(0.08, { clips: 'wind3', dur: 0.8 }, { clips: HEAVY, rate: 0.7, db: -2 }),
  knight_roar: s(0.08, { clips: 'earth4', hit: true }, { clips: SLAM, rate: 0.75 }),
  knight_wall: s(0.08, { clips: 'earth2', hit: true, dur: 0.9 }, { clips: 'heal1', db: -7 }),
  knight_wall_burst: s(0.08, { clips: 'earth3', hit: true }, { clips: SLAM, rate: 0.7 }),
  knight_heaven: s(0.08, { clips: 'wind1', dur: 1.1 }),
  knight_heaven_slam: s(0.08, { clips: 'blast' }, { clips: 'earth5', hit: true }),
  knight_valor: s(0.08, { clips: 'heal2', dur: 1.2 }),
  knight_heaven_burst: s(0.08, { clips: 'fire2', hit: true }, { clips: 'rumble2', db: -9 }),
  knight_wave: s(0.08, { clips: 'wind5', hit: true, dur: 0.6 }, { clips: WIDE }),
  // ---- Barbarian
  berserk_chain: s(0.08, { clips: HEAVY, rate: 0.65 }, { clips: 'wind3', hit: true, dur: 0.6, db: -4 }),
  berserk_chain_bite: s(0.08, { clips: SLAM, rate: 0.85 }, { clips: 'chop', rate: 0.7, db: -4 }),
  berserk_slam: s(0.08, { clips: 'earth1', hit: true }, { clips: SLAM, rate: 0.7 }),
  berserk_howl: s(0.08, { clips: 'roar2', rate: 0.85 }, { clips: 'troll2', rate: 0.75, db: -3 }),
  berserk_wave: s(0.08, { clips: 'fire4', hit: true, dur: 0.5 }, { clips: HEAVY }),
  berserk_leap: s(0.08, { clips: HEAVY, rate: 0.65 }, { clips: 'cloth3', db: -5 }),
  berserk_split: s(0.08, { clips: 'earth5', hit: true }, { clips: 'blast', db: -2 }),
  berserk_erupt: s(0.08, { clips: 'fire1', hit: true }, { clips: 'earth3', hit: true, db: -4 }),
  // ---- Mage
  mage_comet: s(0.08, { clips: 'fire3', dur: 0.9 }),
  mage_refract: s(0.08, { clips: 'ice5', hit: true, rate: 0.85, dur: 0.6 }),
  mage_mirror: s(0.08, { clips: 'wind3', rate: 0.9, dur: 1 }),
  mage_mirror_break: s(0.08, { clips: 'ice4', hit: true, rate: 0.8 }, { clips: SLAM, db: -2 }),
  mage_star_fall: s(0.08, { clips: 'wind1', rate: 0.85, dur: 1.3 }),
  mage_star_land: s(0.08, { clips: 'fire1', hit: true }, { clips: 'blast' }),
  mage_bloom: s(0.08, { clips: 'fire2', hit: true }),
  mage_ice: s(0.08, { clips: 'ice3 ice5', hit: true, rate: 0.85, dur: 0.45 }),
  mage_burst: s(0.08, { clips: 'fire4 fire5', hit: true, dur: 0.6 }),
  mage_star_orbit: s(0.08, { clips: 'wind5', hit: true, rate: 1.2, dur: 0.4 }),
  // ---- Ranger
  ranger_gale: s(0.07, { clips: 'wind2', hit: true, dur: 0.9 }, { clips: 'thunk', rate: 1.2, db: -4 }),
  ranger_gale_return: s(0.08, { clips: 'wind3', dur: 0.7 }),
  ranger_vault: s(0.08, { clips: 'cloth1 cloth3' }, { clips: HEAVY, rate: 0.75 }),
  ranger_hawk: s(0.15, { clips: HEAVY, rate: 1.1 }, { clips: 'wind5', hit: true, dur: 0.5, db: -4 }),
  ranger_hawk_strike: s(0.08, { clips: LIGHT }, { clips: PUNCH, rate: 1.2, at: 0.04 }),
  ranger_storm: s(0.08, { clips: 'wind4', dur: 1.6 }),
  ranger_rain: s(0.12, { clips: LIGHT }, { clips: 'thunk book', rate: 1.2, at: 0.05, db: -3 }),
  ranger_burst: s(0.2, { clips: 'wind1', hit: true }, { clips: SLAM, db: -3 }),
  // ---- Rogue
  rogue_fang: s(0.08, { clips: WIDE }, { clips: PUNCH, rate: 1.1, at: 0.05 }),
  rogue_wound: s(0.08, { clips: 'chop', db: -2 }, { clips: SLAM, rate: 1.1 }),
  rogue_shadow: s(0.08, { clips: 'wind5', rate: 0.8, dur: 0.9 }, { clips: 'cloth2', db: -5 }),
  rogue_swap: s(0.08, { clips: 'wind3', hit: true, rate: 1.1, dur: 0.5 }),
  rogue_cuts: s(0.08, { clips: LIGHT }, { clips: LIGHT, at: 0.1 }, { clips: WIDE, at: 0.2 }),
  rogue_cut: s(0.05, { clips: LIGHT, rate: 1.1 }, { clips: PUNCH, rate: 1.3, db: -5 }),
  rogue_finish: s(0.08, { clips: 'earth4', hit: true }, { clips: SLAM, rate: 0.8 }, { clips: 'slice1', hit: true, db: -9 }),
  // ---- Summoner
  summon_nimbi: s(0.08, { clips: 'cute1 cute3 cute6', rate: 1.1, db: -3 }, { clips: 'wind5', hit: true, dur: 0.6 }),
  summon_nimbi_pop: s(0.08, { clips: 'water4', hit: true, dur: 0.6 }),
  summon_nimbi_bite: s(0.11, { clips: 'eat2', rate: 1.2 }, { clips: PUNCH, rate: 1.3, db: -3 }),
  summon_moss: s(0.08, { clips: 'plant1' }),
  summon_moss_land: s(0.08, { clips: 'plant2', hit: true }, { clips: SLAM, rate: 0.7 }),
  summon_moss_slam: s(0.3, { clips: 'earth4', hit: true, dur: 0.7 }),
  summon_meteor: s(0.08, { clips: 'fire1', hit: true }, { clips: 'blast', db: -2 }),
  summon_dragon: s(0.08, { clips: 'roar2', rate: 0.6 }, { clips: 'wind2', db: -3 }),
  summon_dragon_land: s(0.08, { clips: 'earth5', hit: true }, { clips: 'rumble1', db: -9 }, { clips: 'roar2', rate: 0.6, at: 0.3, db: -4 }),
  summon_dragon_breath: s(0.2, { clips: 'fire5', hit: true, dur: 0.7 }),
} satisfies Record<string, SoundDef>

const world = {
  blast_fire: s(0.08, { clips: 'fire1 fire5', hit: true, dur: 1.1 }),
  blast_ice: s(0.08, { clips: 'ice2 ice3', hit: true, rate: 0.85, dur: 0.9 }),
  blast_void: s(0.08, { clips: 'fire4', hit: true, rate: 0.7 }, { clips: 'wind5', hit: true, rate: 0.7, db: -4 }),
  blast_stone: s(0.08, { clips: 'earth4 earth1', hit: true, dur: 1 }),
  blast_water: s(0.08, { clips: 'water1 water4', hit: true, dur: 1.1 }),
  breath_charge: s(0.3, { clips: 'wind3', rate: 0.75, dur: 1.2 }),
  breath_release: s(0.3, { clips: 'fire3', hit: true }),
  boss_phase: s(0.5, { clips: 'roar2', rate: 0.55 }, { clips: 'rumble1', db: -9 }),
  alert_horn: s(0.6, { clips: 'rumble1', db: -9 }, { clips: 'door', rate: 0.6 }),
  ui_deny: s(0.12, { clips: 'book', rate: 0.8 }),
  forge_fail: s(0.2, { clips: 'pot', rate: 0.75, dur: 0.6 }),
  gather_wood: s(0.07, { clips: 'chop', rate: 0.85 }, { clips: 'thunk', db: -4 }),
  gather_ore: s(0.07, { clips: 'chop', rate: 0.7 }, { clips: PUNCH, rate: 1.3, db: -2 }),
  gather_crystal: s(0.07, { clips: 'chop', rate: 1.1 }, { clips: PUNCH, rate: 1.4, db: -3 }),
  gather_plant: s(0.07, { clips: 'cloth4 cloth2' }, { clips: 'leaves1 leaves2', db: -6 }),
  gather_weak: s(0.1, { clips: 'chop', rate: 0.7 }, { clips: SLAM }),
  gather_ambush: s(0.5, { clips: 'plant2', hit: true, dur: 0.9 }, { clips: 'roar3', rate: 0.8, db: -3 }),
} satisfies Record<string, SoundDef>

export const SOUNDS = { ...steps, ...body, ...swings, ...hits, ...weapons, ...heroVoices, ...monsterVoices, ...skills, ...world }

export type SoundId = keyof typeof SOUNDS

export const SOUND_IDS = Object.keys(SOUNDS) as SoundId[]

/** Every clip these sounds can play */
export const usedClips = (ids: readonly SoundId[] = SOUND_IDS): string[] => [
  ...new Set(ids.flatMap((id) => (SOUNDS[id] as SoundDef).layers.flatMap((l) => l.clips.split(' ')))),
]
