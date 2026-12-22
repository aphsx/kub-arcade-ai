/**
 * Every weapon has a swing (or shot) and a voice of its own when it lands.
 * A swing is drawn so that it is loudest `SWING_PEAK` seconds in: the engine starts it that much
 * before the blow's contact frame.
 */
import type { Synth } from '../dsp'
import { METAL, PLATE, WOOD, boom, chain, crackle, debris, fire, snap, sparkle, thump, whoosh } from '../materials'
import type { SoundDef } from '../types'

export const SWING_PEAK = 0.09

export const MELEE_KINDS = ['blade', 'axe', 'hammer', 'polearm', 'dagger', 'fist', 'unarmed'] as const
export const RANGED_KINDS = ['bow', 'staff', 'wand'] as const
export type MeleeKind = (typeof MELEE_KINDS)[number]
export type RangedKind = (typeof RANGED_KINDS)[number]

/** An air cut whose loudest point sits at SWING_PEAK */
const cut = (s: Synth, from: number, to: number, gain: number, q: number, len = 0.2) =>
  s.noise({ dur: len, f: s.vary(from), f2: s.vary(to), q, gain, a: SWING_PEAK, k: 2, r: 0.05 })

const SWINGS: Record<MeleeKind, (s: Synth, big: boolean) => void> = {
  blade: (s, big) => {
    cut(s, big ? 900 : 1400, big ? 4200 : 5200, 1, 2.2, big ? 0.28 : 0.2)
    s.tone({ at: SWING_PEAK - 0.02, f: s.vary(big ? 2100 : 2900), f2: 1900, dur: 0.14, gain: 0.07 })
  },
  axe: (s, big) => {
    cut(s, 280, 1500, 1, 1.4, big ? 0.34 : 0.27)
    s.noise({ at: 0.02, dur: 0.22, type: 'lp', f: big ? 420 : 600, gain: 0.5, a: 0.08 })
  },
  hammer: (s, big) => {
    cut(s, 180, 800, 1, 1.2, big ? 0.36 : 0.29)
    s.tone({ at: 0.01, f: big ? 70 : 90, f2: 160, dur: 0.2, gain: 0.35, a: 0.08 })
  },
  polearm: (s, big) => {
    cut(s, big ? 600 : 900, big ? 3200 : 4000, 1, 2.6, big ? 0.3 : 0.22)
    s.noise({ dur: 0.18, f: 700, f2: 1300, q: 5, gain: 0.25, a: 0.08 })
  },
  dagger: (s, big) => {
    cut(s, 2600, 7200, 0.9, 2.4, 0.15)
    if (big) s.noise({ at: 0.06, dur: 0.14, f: 3000, f2: 7800, q: 2.4, gain: 0.8, a: 0.04 })
  },
  fist: (s, big) => cut(s, 500, big ? 2600 : 1800, 0.9, 1.3, 0.16),
  unarmed: (s, big) => cut(s, 450, big ? 2200 : 1500, 0.9, 1.3, 0.16),
}

const SWING_GAIN: Record<MeleeKind, number> = { blade: 0.26, axe: 0.34, hammer: 0.34, polearm: 0.28, dagger: 0.2, fist: 0.2, unarmed: 0.18 }

export const swingSounds = Object.fromEntries(
  MELEE_KINDS.flatMap((kind) =>
    [false, true].map((big) => [
      `swing_${kind}${big ? '_big' : ''}`,
      { dur: 0.4, gain: SWING_GAIN[kind] * (big ? 1.25 : 1), variants: 4, gap: 0.06, draw: (s: Synth) => SWINGS[kind](s, big) } satisfies SoundDef,
    ]),
  ),
) as Record<`swing_${MeleeKind}` | `swing_${MeleeKind}_big`, SoundDef>

export const shotSounds = {
  shot_bow: {
    dur: 0.35, gain: 0.4, variants: 4, gap: 0.06,
    draw: (s) => {
      // string, limb, then the arrow leaving
      s.tone({ f: s.vary(190), f2: 140, dur: 0.14, wave: 'tri', gain: 0.8, vib: 0.09, vibHz: 70, a: 0.001 })
      s.ring(0, WOOD, 0.4)
      snap(s, 0, 3000, 0.35, 0.012)
      whoosh(s, 0.01, 0.2, 2200, 4800, 0.5, 3)
    },
  },
  /** The Ranger's arrows ride the wind */
  shot_wind: {
    dur: 0.42, gain: 0.4, variants: 4, gap: 0.06,
    draw: (s) => {
      s.tone({ f: s.vary(220), f2: 160, dur: 0.12, wave: 'tri', gain: 0.7, vib: 0.09, vibHz: 75, a: 0.001 })
      whoosh(s, 0, 0.3, 1400, 5200, 0.8, 3.5)
      s.tone({ at: 0.02, f: s.vary(1480), f2: 2100, dur: 0.22, gain: 0.12, a: 0.05 })
    },
  },
  shot_staff: {
    dur: 0.45, gain: 0.36, variants: 4, gap: 0.06,
    draw: (s) => {
      s.tone({ f: s.vary(300), f2: 720, dur: 0.22, gain: 0.7, fm: 3, fmRatio: 1.5, a: 0.01 })
      whoosh(s, 0, 0.3, 700, 3000, 0.45)
      sparkle(s, 0.02, 0.3, 880, 0.18, 4)
    },
  },
  shot_wand: {
    dur: 0.26, gain: 0.32, variants: 4, gap: 0.05,
    draw: (s) => {
      s.tone({ f: s.vary(1350), f2: 520, dur: 0.14, gain: 0.7, fm: 2, fmRatio: 2.01 })
      snap(s, 0, 4500, 0.3, 0.02)
    },
  },
  /** The Mage's star bolts: a glassy chime that falls away */
  shot_star: {
    dur: 0.4, gain: 0.34, variants: 4, gap: 0.05,
    draw: (s) => {
      s.tone({ f: s.vary(1175), f2: 880, dur: 0.3, gain: 0.55, fm: 2.2, fmRatio: 3.01 })
      s.tone({ at: 0.015, f: s.vary(1760), dur: 0.22, gain: 0.25 })
      whoosh(s, 0, 0.18, 2500, 6000, 0.4, 2)
    },
  },
  /** The Summoner's fox spirits: a small bright yip with a shimmer */
  shot_spirit: {
    dur: 0.4, gain: 0.3, variants: 5, gap: 0.05, jitter: 0.1,
    draw: (s) => {
      s.voice({ dur: 0.13, f0: s.vary(720), f1: 1050, formants: [[1100, 1], [2600, 0.7]], breath: 0.15, k: 1.5 })
      s.tone({ at: 0.01, f: 620, f2: 1240, dur: 0.24, gain: 0.25, fm: 1.5, fmRatio: 2 })
      whoosh(s, 0, 0.22, 900, 2600, 0.35)
    },
  },
} satisfies Record<string, SoundDef>

export const HIT_KINDS = ['slash', 'chop', 'blunt', 'pierce', 'stab', 'punch', 'arrow', 'magic', 'spirit'] as const
export type HitKind = (typeof HIT_KINDS)[number]

const HITS: Record<HitKind, (s: Synth) => void> = {
  slash: (s) => {
    s.noise({ dur: 0.09, f: s.vary(3800), f2: 1500, q: 1.2, gain: 1, a: 0.001, k: 2 })
    thump(s, 0, 170, 0.09, 0.8)
    s.ring(0.004, METAL, 0.18)
  },
  chop: (s) => {
    snap(s, 0, 2200, 0.8)
    thump(s, 0, 130, 0.16, 1)
    s.noise({ dur: 0.11, type: 'lp', f: 2400, f2: 400, gain: 0.8, k: 2.5 })
    s.ring(0.002, WOOD, 0.35)
  },
  blunt: (s) => {
    thump(s, 0, 100, 0.22, 1)
    snap(s, 0, 900, 0.8, 0.05)
    s.noise({ dur: 0.14, type: 'lp', f: 700, f2: 150, gain: 0.8 })
  },
  pierce: (s) => {
    s.noise({ dur: 0.07, f: 2600, f2: 900, q: 1.8, gain: 1, a: 0.001 })
    thump(s, 0.008, 160, 0.1, 0.8)
  },
  stab: (s) => {
    s.noise({ dur: 0.06, f: s.vary(4600), f2: 2000, q: 1.5, gain: 0.9, a: 0.001 })
    thump(s, 0.004, 210, 0.06, 0.6)
  },
  punch: (s) => {
    thump(s, 0, 180, 0.11, 1)
    s.noise({ dur: 0.05, type: 'lp', f: 1600, gain: 0.8, k: 2.5 })
  },
  arrow: (s) => {
    snap(s, 0, 2800, 0.6, 0.02)
    s.ring(0, WOOD, 0.6)
    thump(s, 0, 150, 0.09, 0.7)
    s.tone({ at: 0.02, f: 320, dur: 0.12, wave: 'tri', gain: 0.15, vib: 0.06, vibHz: 45 })
  },
  magic: (s) => {
    s.tone({ f: s.vary(560), f2: 190, dur: 0.2, gain: 0.8, fm: 3, fmRatio: 1.41 })
    s.noise({ dur: 0.14, f: 2600, f2: 700, q: 0.8, gain: 0.6, k: 2 })
    crackle(s, 0.01, 0.15, 0.3, 8)
  },
  spirit: (s) => {
    s.tone({ f: s.vary(820), f2: 410, dur: 0.22, gain: 0.55, fm: 1.6, fmRatio: 2 })
    thump(s, 0, 160, 0.08, 0.5)
    sparkle(s, 0.01, 0.22, 660, 0.2, 4, false)
  },
}

export const hitSounds = {
  ...(Object.fromEntries(
    HIT_KINDS.map((k) => [`hit_${k}`, { dur: 0.32, gain: 0.4, variants: 5, gap: 0.04, draw: HITS[k] } satisfies SoundDef]),
  ) as Record<`hit_${HitKind}`, SoundDef>),
  /** Laid over the weapon's own hit */
  hit_crit: {
    dur: 0.42, gain: 0.42, variants: 3, gap: 0.07,
    draw: (s) => {
      snap(s, 0, 5000, 0.8, 0.03)
      s.ring(0, METAL, 0.55)
      boom(s, 0, 0.2, 0.55, 130)
    },
  },
  /** Damage over time, lava, breath */
  hit_tick: {
    dur: 0.12, gain: 0.14, variants: 4, gap: 0.12,
    draw: (s) => {
      s.noise({ dur: 0.07, f: s.vary(2200, 0.3), q: 1.5 })
      thump(s, 0, 160, 0.05, 0.4)
    },
  },
  poise_break: {
    dur: 0.8, gain: 0.55, gap: 0.2,
    draw: (s) => {
      snap(s, 0, 3000, 1, 0.05)
      s.ring(0, PLATE, 0.8)
      boom(s, 0, 0.45, 0.8)
      for (let i = 0; i < 10; i++) s.ring(0.03 + s.rand() * 0.3, [[s.vary(3600, 0.4), 0.2, 0.09]], 0.8)
    },
  },
} satisfies Record<string, SoundDef>

export const HEAVY_KINDS = [...MELEE_KINDS, ...RANGED_KINDS] as const
export type HeavyKind = MeleeKind | RangedKind

/** Right-click attacks: played at the moment the blow or shot happens */
const HEAVIES: Record<HeavyKind, (s: Synth) => void> = {
  blade: (s) => {
    whoosh(s, 0, 0.26, 700, 5200, 1, 2)
    s.ring(0.09, METAL, 0.35)
    thump(s, 0.09, 140, 0.16, 0.7)
  },
  axe: (s) => {
    boom(s, 0, 0.55, 1, 100)
    debris(s, 0.03, 0.35, 0.45, 900)
    s.ring(0, PLATE, 0.3)
  },
  hammer: (s) => {
    boom(s, 0, 0.8, 1, 72)
    debris(s, 0.04, 0.55, 0.55, 600)
    s.ring(0, [[120, 0.7, 0.35], [265, 0.4, 0.22]], 0.8)
  },
  polearm: (s) => {
    whoosh(s, 0, 0.22, 500, 3800, 1, 3)
    thump(s, 0.06, 150, 0.14, 0.7)
    s.ring(0.06, METAL, 0.2)
  },
  dagger: (s) => {
    for (const at of [0, 0.02]) s.noise({ at, dur: 0.12, f: s.vary(5200), f2: 2400, q: 2, gain: 0.9, a: 0.004 })
    s.ring(0.01, METAL, 0.25)
  },
  fist: (s) => {
    thump(s, 0, 190, 0.1, 1)
    whoosh(s, 0, 0.09, 700, 2400, 0.5)
  },
  unarmed: (s) => {
    thump(s, 0, 170, 0.1, 1)
    whoosh(s, 0, 0.09, 600, 2000, 0.5)
  },
  bow: (s) => {
    s.tone({ f: 120, f2: 80, dur: 0.24, wave: 'tri', gain: 0.9, vib: 0.08, vibHz: 55, a: 0.001 })
    s.ring(0, WOOD, 0.7)
    whoosh(s, 0.01, 0.34, 1200, 5000, 0.9, 3)
    thump(s, 0, 110, 0.14, 0.7)
  },
  staff: (s) => {
    s.tone({ f: 180, f2: 520, dur: 0.35, gain: 0.8, fm: 4, fmRatio: 1.5, a: 0.02 })
    fire(s, 0, 0.5, 0.55)
    thump(s, 0, 130, 0.16, 0.6)
  },
  wand: (s) => {
    s.tone({ f: s.vary(1500), f2: 640, dur: 0.15, gain: 0.8, fm: 2.4, fmRatio: 2 })
    chain(s, 0, 0.06, 0.12)
    snap(s, 0, 4800, 0.4)
  },
}

export const heavySounds = Object.fromEntries(
  HEAVY_KINDS.map((k) => [
    `heavy_${k}`,
    {
      dur: k === 'hammer' ? 1 : 0.75,
      gain: k === 'fist' || k === 'unarmed' || k === 'wand' ? 0.34 : 0.55,
      variants: 3,
      gap: 0.05,
      draw: HEAVIES[k],
    } satisfies SoundDef,
  ]),
) as Record<`heavy_${HeavyKind}`, SoundDef>
