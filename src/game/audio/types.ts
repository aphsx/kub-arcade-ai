import type { Synth } from './dsp'

export interface SoundDef {
  /** Seconds */
  dur: number
  /** Mix level, 0..1 */
  gain: number
  /** How many differently seeded takes exist */
  variants?: number
  /** Shortest time between two plays of this sound, seconds */
  gap?: number
  /** Random pitch spread at play time */
  jitter?: number
  draw: (s: Synth) => void
}
