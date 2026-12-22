/** Shared strokes the recipes are built from. */
import type { Mode, Synth } from './dsp'

export const METAL: ReadonlyArray<Mode> = [[1180, 0.5, 0.22], [1870, 0.35, 0.18], [2760, 0.25, 0.12], [4130, 0.15, 0.08]]
export const PLATE: ReadonlyArray<Mode> = [[430, 0.6, 0.3], [960, 0.4, 0.22], [1710, 0.25, 0.14]]
export const WOOD: ReadonlyArray<Mode> = [[210, 0.8, 0.09], [480, 0.45, 0.06], [890, 0.2, 0.04]]
export const STONE: ReadonlyArray<Mode> = [[150, 0.7, 0.08], [390, 0.5, 0.05], [1150, 0.2, 0.03]]
export const GLASS: ReadonlyArray<Mode> = [[2350, 0.5, 0.45], [3120, 0.4, 0.38], [4480, 0.3, 0.3], [6200, 0.18, 0.2]]
export const BELL: ReadonlyArray<Mode> = [[523, 0.6, 0.9], [1046, 0.35, 0.7], [1568, 0.25, 0.5], [2637, 0.12, 0.3]]

/** Air cut by something moving: the body of every swing and dash */
export function whoosh(s: Synth, at: number, dur: number, from: number, to: number, gain = 1, q = 1.6): void {
  s.noise({ at, dur, f: s.vary(from), f2: s.vary(to), q, gain, a: dur * 0.45, k: 1.6 })
}

/** Low body of a blow */
export function thump(s: Synth, at: number, f: number, dur: number, gain = 1): void {
  s.tone({ at, f: s.vary(f), f2: f * 0.35, dur, gain, k: 2.2, a: 0.001, drive: 1.6 })
}

/** The sharp first instant of a hit */
export function snap(s: Synth, at: number, f: number, gain = 1, dur = 0.035): void {
  s.noise({ at, dur, f, q: 0.8, gain, a: 0.0005, k: 3 })
}

export function boom(s: Synth, at: number, dur: number, gain = 1, f = 95): void {
  s.tone({ at, f, f2: f * 0.3, dur, gain, k: 1.8, a: 0.002, drive: 2.2 })
  s.noise({ at, dur: dur * 0.8, type: 'lp', f: 1400, f2: 90, q: 0.7, gain: gain * 0.9, k: 2.2 })
  snap(s, at, 2400, gain * 0.5)
}

export function crackle(s: Synth, at: number, dur: number, gain = 0.6, count = 28): void {
  s.grains({ at, dur, count, f: 2600, spread: 0.8, gain, len: 0.008 })
}

export function fire(s: Synth, at: number, dur: number, gain = 1): void {
  s.noise({ at, dur, type: 'lp', f: 420, f2: 1500, gain, flutter: 17, a: dur * 0.25, k: 1.2 })
  s.noise({ at, dur, f: 2900, f2: 1600, q: 0.7, gain: gain * 0.25, flutter: 29, a: dur * 0.3, k: 1.2 })
  crackle(s, at, dur, gain * 0.35, Math.round(dur * 26))
}

/** Bright rising or falling sparkle of magic */
export function sparkle(s: Synth, at: number, dur: number, base: number, gain = 0.5, count = 7, up = true): void {
  const steps = [1, 1.25, 1.5, 2, 2.5, 3, 3.75, 4]
  for (let i = 0; i < count; i++) {
    const step = steps[up ? i % steps.length : steps.length - 1 - (i % steps.length)]
    s.tone({ at: at + (i / count) * dur * 0.7, f: s.vary(base * step, 0.01), dur: dur * 0.35, gain: gain * (0.6 + s.rand() * 0.4), k: 2.5, fm: 1.2, fmRatio: 3.5 })
  }
}

/** A held chord that swells: holy light, dragons, big summons */
export function choir(s: Synth, at: number, dur: number, root: number, gain = 0.4): void {
  for (const mul of [1, 1.5, 2, 2.52]) {
    for (const detune of [0.994, 1.006]) {
      s.tone({ at, f: root * mul * detune, dur, wave: 'tri', gain: (gain / mul) * 0.6, a: dur * 0.3, k: 1.3, vib: 0.006, vibHz: 4.5, r: dur * 0.3 })
    }
  }
}

export function chain(s: Synth, at: number, dur: number, gain = 0.7): void {
  const links = Math.round(dur * 34)
  for (let i = 0; i < links; i++) {
    s.ring(at + (i / links) * dur + s.rand() * 0.012, [[s.vary(2100, 0.35), 0.5, 0.05], [s.vary(3400, 0.3), 0.25, 0.035]], gain * (0.5 + s.rand() * 0.5))
  }
}

export function debris(s: Synth, at: number, dur: number, gain = 0.5, f = 800): void {
  s.grains({ at, dur, count: Math.round(dur * 50), f, spread: 0.7, gain, len: 0.02, q: 3 })
}

export function shatter(s: Synth, at: number, dur: number, gain = 0.8): void {
  s.noise({ at, dur: dur * 0.35, type: 'hp', f: 3200, gain, k: 2.5, a: 0.0008 })
  s.ring(at, GLASS, gain * 0.5)
  for (let i = 0; i < 14; i++) s.ring(at + s.rand() * dur * 0.7, [[s.vary(4200, 0.45), 0.3, 0.06]], gain * 0.6)
}

export function screech(s: Synth, at: number, dur: number, f: number, gain = 0.6): void {
  s.tone({ at, f: s.vary(f), f2: f * 0.62, dur, wave: 'saw', gain: gain * 0.35, vib: 0.035, vibHz: 34, a: dur * 0.12, k: 1.2 })
  s.tone({ at, f: s.vary(f * 1.51), f2: f * 0.95, dur: dur * 0.85, gain: gain * 0.5, vib: 0.05, vibHz: 29, a: dur * 0.1, k: 1.4 })
  s.noise({ at, dur, f: f * 2, f2: f * 1.2, q: 3, gain: gain * 0.3, k: 1.4 })
}
