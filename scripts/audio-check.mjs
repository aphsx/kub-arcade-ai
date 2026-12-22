/**
 * Checks the recorded sound set — `npm run audio:check`: every clip a sound plays is baked, its
 * measured loudness is still true, and no layer has to be pushed past full scale to reach its row
 * in mix.ts.
 */
import fs from 'node:fs'
import { register } from 'node:module'

register('./lib/ts-alias-hooks.mjs', import.meta.url)

const { SOUND_IDS, SOUNDS, usedClips } = await import('@/game/audio/bank')
const { CLIP_META } = await import('@/game/audio/clips.generated')
const { MIX, clipGain, loudness, mixRow } = await import('@/game/audio/mix')

const DIR = 'public/audio/sfx'
const problems = []
const clips = usedClips()
let bytes = 0
for (const name of clips) {
  const file = `${DIR}/${name}.wav`
  if (!fs.existsSync(file) || !CLIP_META[name]) {
    problems.push(`${name}: not baked, run scripts/ingest-sfx.mjs`)
    continue
  }
  const wav = fs.readFileSync(file)
  bytes += wav.length
  const data = Float32Array.from({ length: (wav.length - 44) / 2 }, (_, i) => wav.readInt16LE(44 + i * 2) / 32767)
  const db = loudness(data, wav.readUInt32LE(24))
  if (Math.abs(db - CLIP_META[name][0]) > 0.3) problems.push(`${name}: ${db.toFixed(1)} dB, clips.generated.ts says ${CLIP_META[name][0]}`)
}
for (const file of fs.readdirSync(DIR)) {
  if (!clips.includes(file.replace('.wav', ''))) problems.push(`${file}: nothing plays it`)
}
for (const id of SOUND_IDS) {
  if (MIX[mixRow(id)] === undefined) problems.push(`${id}: no row in mix.ts`)
  for (const layer of SOUNDS[id].layers) {
    for (const clip of layer.clips.split(' ')) {
      if (CLIP_META[clip] && clipGain(id, clip, layer.db) > 1) problems.push(`${id}: ${clip} is too quiet for its row`)
    }
  }
}

console.log(`${SOUND_IDS.length} sounds from ${clips.length} clips, ${(bytes / 1048576).toFixed(1)} MB`)
if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}
