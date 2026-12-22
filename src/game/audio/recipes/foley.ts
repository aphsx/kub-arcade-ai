/** The body moving: footsteps by ground, what the hero wears, dodging and being struck. */
import type { Synth } from '../dsp'
import { PLATE, STONE, WOOD, debris, snap, thump, whoosh } from '../materials'
import type { SoundDef } from '../types'

export const SURFACES = ['grass', 'leaves', 'dirt', 'sand', 'snow', 'stone', 'rock', 'wood', 'ash', 'crystal'] as const
export type Surface = (typeof SURFACES)[number]

/** Every step is a heel and then, a few milliseconds later, the ball of the foot */
const roll = (s: Synth, paint: (at: number, weight: number) => void) => {
  paint(0, 1)
  paint(s.vary(0.042, 0.2), 0.5)
}

const GROUND: Record<Surface, (s: Synth) => void> = {
  grass: (s) =>
    roll(s, (at, w) => {
      thump(s, at, 95, 0.06, 0.5 * w)
      s.noise({ at, dur: 0.09, f: s.vary(3600), q: 0.7, gain: 0.34 * w, a: 0.012, k: 2 })
      s.grains({ at, dur: 0.06, count: 6, f: 5200, gain: 0.2 * w })
    }),
  leaves: (s) =>
    roll(s, (at, w) => {
      thump(s, at, 100, 0.06, 0.4 * w)
      s.grains({ at, dur: 0.1, count: 16, f: 4300, spread: 0.6, gain: 0.5 * w, q: 1.5 })
    }),
  dirt: (s) =>
    roll(s, (at, w) => {
      thump(s, at, 120, 0.07, 0.8 * w)
      s.noise({ at, dur: 0.06, type: 'lp', f: s.vary(1300), gain: 0.55 * w, k: 2.5 })
      s.grains({ at, dur: 0.05, count: 5, f: 2400, gain: 0.25 * w })
    }),
  sand: (s) =>
    roll(s, (at, w) => {
      thump(s, at, 80, 0.06, 0.35 * w)
      s.noise({ at, dur: 0.13, f: s.vary(2200), f2: 1100, q: 0.6, gain: 0.6 * w, a: 0.025, k: 1.8 })
    }),
  snow: (s) =>
    roll(s, (at, w) => {
      thump(s, at, 90, 0.05, 0.35 * w)
      s.grains({ at, dur: 0.11, count: 34, f: 2100, spread: 0.5, gain: 0.45 * w, len: 0.006, q: 3 })
      s.noise({ at, dur: 0.11, f: 1500, f2: 800, q: 1.4, gain: 0.3 * w, a: 0.02 })
    }),
  stone: (s) =>
    roll(s, (at, w) => {
      snap(s, at, s.vary(2600), 0.55 * w, 0.02)
      s.ring(at, STONE, 0.55 * w)
      thump(s, at, 130, 0.045, 0.6 * w)
    }),
  rock: (s) =>
    roll(s, (at, w) => {
      thump(s, at, 110, 0.06, 0.6 * w)
      snap(s, at, 1900, 0.35 * w)
      s.grains({ at, dur: 0.09, count: 14, f: 1700, spread: 0.7, gain: 0.5 * w, len: 0.01, q: 4 })
    }),
  wood: (s) =>
    roll(s, (at, w) => {
      s.ring(at, WOOD, 0.8 * w)
      snap(s, at, 1500, 0.3 * w, 0.015)
      thump(s, at, 105, 0.07, 0.5 * w)
    }),
  ash: (s) =>
    roll(s, (at, w) => {
      thump(s, at, 85, 0.06, 0.55 * w)
      s.noise({ at, dur: 0.12, type: 'lp', f: 1500, f2: 500, gain: 0.45 * w, a: 0.018 })
      s.grains({ at, dur: 0.1, count: 7, f: 3400, gain: 0.22 * w })
    }),
  crystal: (s) =>
    roll(s, (at, w) => {
      snap(s, at, 3200, 0.3 * w, 0.02)
      s.ring(at, [[s.vary(1900, 0.2), 0.18, 0.12], [s.vary(2850, 0.2), 0.12, 0.09]], w)
      thump(s, at, 115, 0.05, 0.6 * w)
    }),
}

/** Loose ground is quieter than hard ground to the ear, so it is mixed a little louder */
const GROUND_GAIN: Record<Surface, number> = {
  grass: 0.2, leaves: 0.2, dirt: 0.22, sand: 0.2, snow: 0.22, stone: 0.19, rock: 0.22, wood: 0.22, ash: 0.21, crystal: 0.18,
}

export const stepSounds = Object.fromEntries(
  SURFACES.map((name) => [
    `step_${name}`,
    { dur: 0.19, gain: GROUND_GAIN[name], variants: 6, jitter: 0.06, gap: 0.09, draw: GROUND[name] } satisfies SoundDef,
  ]),
) as Record<`step_${Surface}`, SoundDef>

export const gearSounds = {
  /** Plates knocking together on each step */
  gear_plate: {
    dur: 0.14, gain: 0.07, variants: 5, jitter: 0.08, gap: 0.09,
    draw: (s) => {
      for (let i = 0; i < 3; i++) s.ring(s.rand() * 0.04, [[s.vary(2300, 0.3), 0.4, 0.06], [s.vary(3900, 0.3), 0.25, 0.04]], 0.7)
      s.noise({ dur: 0.05, f: 4200, q: 1, gain: 0.2 })
    },
  },
  /** Leather and cloth */
  gear_cloth: {
    dur: 0.14, gain: 0.06, variants: 5, jitter: 0.1, gap: 0.09,
    draw: (s) => s.noise({ dur: 0.12, f: s.vary(1500, 0.25), f2: 900, q: 0.8, a: 0.035, k: 1.5 }),
  },
  dash: {
    dur: 0.3, gain: 0.34, variants: 3, gap: 0.08,
    draw: (s) => {
      whoosh(s, 0, 0.24, 500, 2600, 1, 1.2)
      s.noise({ at: 0.02, dur: 0.22, type: 'lp', f: 900, f2: 200, gain: 0.4, a: 0.03 })
      thump(s, 0, 120, 0.07, 0.4)
    },
  },
  perfect_dodge: {
    dur: 0.6, gain: 0.42, gap: 0.2, jitter: 0,
    draw: (s) => {
      whoosh(s, 0, 0.2, 800, 6000, 0.7, 2)
      s.tone({ at: 0.04, f: 1319, dur: 0.4, gain: 0.45, fm: 1.5, fmRatio: 3 })
      s.tone({ at: 0.1, f: 1976, dur: 0.45, gain: 0.4, fm: 1.5, fmRatio: 3 })
    },
  },
  /** A blow taken on the body */
  hurt_impact: {
    dur: 0.22, gain: 0.45, variants: 4, gap: 0.12,
    draw: (s) => {
      thump(s, 0, 150, 0.16, 1)
      s.noise({ dur: 0.08, type: 'lp', f: 1800, f2: 400, gain: 0.7, k: 2.5 })
    },
  },
  /** A blow that the shield or the Sunwall took */
  block: {
    dur: 0.4, gain: 0.42, variants: 3, gap: 0.12,
    draw: (s) => {
      snap(s, 0, 2000, 0.8)
      s.ring(0, PLATE, 0.8)
      thump(s, 0, 140, 0.1, 0.6)
    },
  },
  /** A body hitting the ground */
  body_fall: {
    dur: 0.55, gain: 0.45, gap: 0.3,
    draw: (s) => {
      thump(s, 0, 110, 0.2, 1)
      debris(s, 0.02, 0.2, 0.3, 500)
      thump(s, 0.19, 85, 0.22, 0.7)
    },
  },
} satisfies Record<string, SoundDef>
