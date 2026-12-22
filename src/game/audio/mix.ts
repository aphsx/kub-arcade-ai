/**
 * How loud everything is. This is the only place levels are set: the recordings are measured the
 * way an ear hears them when they are baked, and played so that they land on their row here.
 * Numbers are decibels (less negative is louder; 6 dB is twice the amplitude).
 */
import type { SoundId } from '@/game/audio/bank'
import { CLIP_META } from '@/game/audio/clips.generated'

export const MIX = {
  // under everything: heard all the time
  step: -41,
  // small and frequent
  hitTick: -36,
  monHurt: -33,
  uiDeny: -31,
  dash: -33,
  bodyFall: -31,
  skillSmall: -32,
  swing: -33,
  // the fight
  monStrike: -30,
  monAttack: -30,
  monShot: -29,
  monAggro: -29,
  swingBig: -30,
  gather: -28,
  shot: -29,
  heroHurt: -28,
  hurtImpact: -27,
  block: -27,
  hit: -28,
  monDie: -27,
  // things to notice
  blast: -26,
  poiseBreak: -26,
  dodge: -26,
  forgeFail: -26,
  alert: -24,
  heavy: -26,
  skill: -26,
  // rare moments
  heroDeath: -23,
  skillBig: -23,
} as const

export type MixRow = keyof typeof MIX

const SKILL_BIG = new Set([
  'knight_heaven', 'knight_heaven_slam', 'berserk_split', 'mage_star_land', 'rogue_finish',
  'summon_meteor', 'summon_dragon_land',
])

/** Skill sounds that repeat many times in one cast */
const SKILL_SMALL = new Set([
  'knight_wave', 'berserk_wave', 'mage_ice', 'mage_burst', 'mage_star_orbit', 'ranger_rain',
  'rogue_cut', 'summon_nimbi_bite', 'summon_moss_slam', 'summon_dragon_breath',
])

const EXACT: Record<string, MixRow> = {
  dash: 'dash',
  perfect_dodge: 'dodge',
  hurt_impact: 'hurtImpact',
  block: 'block',
  body_fall: 'bodyFall',
  hit_tick: 'hitTick',
  poise_break: 'poiseBreak',
  ui_deny: 'uiDeny',
  forge_fail: 'forgeFail',
  alert_horn: 'alert',
  boss_phase: 'alert',
}

const VOICE: Record<string, MixRow> = { hurt: 'heroHurt', death: 'heroDeath' }
const MONSTER: Record<string, MixRow> = {
  aggro: 'monAggro', attack: 'monAttack', strike: 'monStrike', hurt: 'monHurt', die: 'monDie', shot: 'monShot',
}

export function mixRow(id: string): MixRow {
  if (EXACT[id]) return EXACT[id]
  const event = id.slice(id.lastIndexOf('_') + 1)
  if (id.startsWith('step_')) return 'step'
  if (id.startsWith('swing_')) return event === 'big' ? 'swingBig' : 'swing'
  if (id.startsWith('shot_')) return 'shot'
  if (id.startsWith('hit_')) return 'hit'
  if (id.startsWith('heavy_')) return 'heavy'
  if (id.startsWith('voice_')) return VOICE[event]
  if (id.startsWith('mon_')) return MONSTER[event]
  if (id.startsWith('blast_') || id.startsWith('breath_')) return 'blast'
  if (id.startsWith('gather_')) return 'gather'
  return SKILL_BIG.has(id) ? 'skillBig' : SKILL_SMALL.has(id) ? 'skillSmall' : 'skill'
}

/**
 * Sounds that many bodies make at once share one wait (seconds), so a crowd never turns into a
 * wall of cries. Returns null for everything else.
 */
export function crowdGate(id: string): { key: string; gap: number } | null {
  const row = mixRow(id)
  if (row === 'heroHurt') return { key: row, gap: 0.9 }
  if (row === 'monAggro') return { key: row, gap: 1.4 }
  if (row === 'monHurt') return { key: row, gap: 0.35 }
  if (row === 'monAttack') return { key: row, gap: 0.25 }
  if (row === 'monStrike' || row === 'monShot') return { key: row, gap: 0.12 }
  if (row === 'monDie') return { key: row, gap: 0.1 }
  if (row === 'hit') return { key: id, gap: 0.08 }
  return null
}

/**
 * Loudness of the loudest tenth of a second, weighted like hearing: deep bass counts for little,
 * the harsh 2.5 kHz and up counts double.
 */
export function loudness(data: Float32Array, rate: number): number {
  const a = Math.exp((-2 * Math.PI * 250) / rate)
  const b = Math.exp((-2 * Math.PI * 150) / rate)
  const c = Math.exp((-2 * Math.PI * 2500) / rate)
  const n = Math.floor(rate * 0.1)
  const squares = new Float32Array(n)
  let y1 = 0, p1 = 0, y2 = 0, p2 = 0, y3 = 0, p3 = 0
  let sum = 0
  let max = 0
  for (let i = 0; i < data.length; i++) {
    y1 = a * (y1 + data[i] - p1)
    p1 = data[i]
    y2 = b * (y2 + y1 - p2)
    p2 = y1
    y3 = c * (y3 + y2 - p3)
    p3 = y2
    const w = y2 + y3
    const sq = w * w
    sum += sq - squares[i % n]
    squares[i % n] = sq
    if (sum > max) max = sum
  }
  return 10 * Math.log10(max / n + 1e-12)
}

/** Gain that puts one clip of a sound on its row, `db` above or below. */
export function clipGain(id: SoundId, clip: string, db = 0): number {
  return 10 ** ((MIX[mixRow(id)] + db - CLIP_META[clip][0]) / 20)
}
