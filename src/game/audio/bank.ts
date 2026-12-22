/** Every synthesised sound by name. `scripts/audio-check.mjs` draws all of them in Node. */
import { SAMPLE_RATE, Synth } from './dsp'
import { gearSounds, stepSounds } from './recipes/foley'
import { skillSounds } from './recipes/skills'
import { heroVoices, monsterVoices } from './recipes/voices'
import { heavySounds, hitSounds, shotSounds, swingSounds } from './recipes/weapons'
import { worldSounds } from './recipes/world'
import type { SoundDef } from './types'

export const SOUNDS = {
  ...stepSounds,
  ...gearSounds,
  ...swingSounds,
  ...shotSounds,
  ...hitSounds,
  ...heavySounds,
  ...heroVoices,
  ...monsterVoices,
  ...skillSounds,
  ...worldSounds,
}

export type SoundId = keyof typeof SOUNDS

export const SOUND_IDS = Object.keys(SOUNDS) as SoundId[]

const hash = (text: string): number => {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

export const variantCount = (id: SoundId): number => (SOUNDS[id] as SoundDef).variants ?? 3

export function renderSound(id: SoundId, variant: number): Float32Array {
  const def = SOUNDS[id] as SoundDef
  const synth = new Synth(def.dur, hash(`${id}#${variant}`))
  def.draw(synth)
  return synth.finish()
}

export { SAMPLE_RATE }
