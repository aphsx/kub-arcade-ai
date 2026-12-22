/** Ground blasts, gathering and the short cues of the interface. */
import { BELL, GLASS, METAL, PLATE, STONE, WOOD, boom, choir, crackle, debris, fire, screech, shatter, snap, thump, whoosh } from '../materials'
import type { SoundDef } from '../types'

export const BLASTS = ['fire', 'ice', 'void', 'stone', 'water'] as const
export type Blast = (typeof BLASTS)[number]

export const worldSounds = {
  blast_fire: {
    dur: 1.1, gain: 0.55, variants: 3, gap: 0.08,
    draw: (s) => {
      boom(s, 0, 0.6, 0.9, 85)
      fire(s, 0.02, 0.9, 0.7)
    },
  },
  blast_ice: {
    dur: 1, gain: 0.52, variants: 3, gap: 0.08,
    draw: (s) => {
      shatter(s, 0, 0.8, 0.9)
      boom(s, 0, 0.4, 0.6, 100)
    },
  },
  blast_void: {
    dur: 1, gain: 0.55, variants: 3, gap: 0.08,
    draw: (s) => {
      s.tone({ f: 300, f2: 38, dur: 0.7, gain: 1, fm: 4, fmRatio: 0.73, drive: 1.5 })
      s.noise({ dur: 0.6, f: 2400, f2: 200, q: 1, gain: 0.6 })
      crackle(s, 0.05, 0.5, 0.25, 14)
    },
  },
  blast_stone: {
    dur: 1, gain: 0.58, variants: 3, gap: 0.08,
    draw: (s) => {
      boom(s, 0, 0.6, 1, 70)
      s.ring(0, STONE, 0.8)
      debris(s, 0.03, 0.6, 0.7, 600)
    },
  },
  blast_water: {
    dur: 1.1, gain: 0.52, variants: 3, gap: 0.08,
    draw: (s) => {
      thump(s, 0, 100, 0.3, 0.9)
      s.noise({ dur: 0.9, f: 3200, f2: 600, q: 0.6, gain: 0.9, a: 0.02 })
      s.grains({ at: 0.15, dur: 0.7, count: 30, f: 2400, gain: 0.35, len: 0.015 })
    },
  },
  /** A dragon drawing breath before it lets go */
  breath_charge: {
    dur: 1.2, gain: 0.55, gap: 0.3,
    draw: (s) => {
      s.noise({ dur: 0.95, f: 220, f2: 1600, q: 1.2, a: 0.8, k: 0 })
      fire(s, 0.5, 0.65, 0.8)
    },
  },
  breath_release: {
    dur: 1.2, gain: 0.65, gap: 0.3,
    draw: (s) => {
      fire(s, 0, 1.1, 1.2)
      boom(s, 0, 0.4, 0.6, 90)
    },
  },
  boss_phase: {
    dur: 1.8, gain: 0.7, gap: 0.5, jitter: 0,
    draw: (s) => {
      boom(s, 0, 0.9, 1, 55)
      choir(s, 0.05, 1.5, 110, 0.6)
      s.tone({ f: 70, f2: 130, dur: 1.1, wave: 'saw', gain: 0.25, a: 0.3 })
      s.echo(0.28, 0.1)
    },
  },
  /** Something has appeared: a boss, a hunt, an ambush */
  alert_horn: {
    dur: 1.5, gain: 0.45, gap: 0.6, jitter: 0,
    draw: (s) => {
      for (const [at, f] of [[0, 147], [0.34, 220]] as const) {
        s.tone({ at, f, dur: 0.85, wave: 'saw', gain: 0.3, a: 0.07, k: 1, drive: 1.3, vib: 0.008 })
        s.tone({ at, f: f * 2.005, dur: 0.75, wave: 'tri', gain: 0.2, a: 0.09, k: 1 })
      }
      boom(s, 0, 0.5, 0.45, 80)
    },
  },
  /** The interface says no */
  ui_deny: {
    dur: 0.24, gain: 0.3, gap: 0.12, jitter: 0,
    draw: (s) => {
      s.tone({ f: 240, dur: 0.09, wave: 'tri' })
      s.tone({ at: 0.09, f: 180, dur: 0.13, wave: 'tri' })
    },
  },
  forge_fail: {
    dur: 0.8, gain: 0.45, gap: 0.2, jitter: 0,
    draw: (s) => {
      snap(s, 0, 1600, 0.8, 0.05)
      s.ring(0, [[310, 0.7, 0.25], [437, 0.5, 0.2]])
      s.tone({ at: 0.12, f: 294, f2: 139, dur: 0.55, wave: 'tri', gain: 0.5 })
      debris(s, 0.05, 0.35, 0.35, 1400)
    },
  },
  /** Gathering: one sound per kind of node, and a brighter one for a weak spot */
  gather_wood: {
    dur: 0.3, gain: 0.45, variants: 4, gap: 0.07,
    draw: (s) => {
      snap(s, 0, 2000, 0.6)
      s.ring(0, WOOD, 1)
      thump(s, 0, 130, 0.1, 0.8)
    },
  },
  gather_ore: {
    dur: 0.4, gain: 0.4, variants: 4, gap: 0.07,
    draw: (s) => {
      snap(s, 0, 3200, 0.8, 0.02)
      s.ring(0, METAL, 0.55)
      s.ring(0, STONE, 0.6)
      s.grains({ at: 0.02, dur: 0.16, count: 8, f: 2200, gain: 0.35 })
    },
  },
  gather_crystal: {
    dur: 0.6, gain: 0.36, variants: 4, gap: 0.07,
    draw: (s) => {
      snap(s, 0, 4200, 0.6, 0.02)
      s.ring(0, GLASS, 0.6)
    },
  },
  gather_plant: {
    dur: 0.25, gain: 0.34, variants: 4, gap: 0.07,
    draw: (s) => {
      s.grains({ dur: 0.12, count: 16, f: 3800, gain: 0.7 })
      whoosh(s, 0, 0.14, 1200, 3000, 0.6)
    },
  },
  gather_weak: {
    dur: 0.7, gain: 0.5, gap: 0.1,
    draw: (s) => {
      s.ring(0, BELL, 0.5)
      s.ring(0, PLATE, 0.6)
      debris(s, 0.03, 0.3, 0.6, 1200)
      thump(s, 0, 120, 0.2, 0.8)
    },
  },
  /** A wild cry for the ambush a living node wakes */
  gather_ambush: {
    dur: 1, gain: 0.45, gap: 0.5,
    draw: (s) => {
      debris(s, 0, 0.6, 0.8, 500)
      screech(s, 0.1, 0.6, 520, 0.8)
      boom(s, 0, 0.5, 0.7, 70)
    },
  },
} satisfies Record<string, SoundDef>
