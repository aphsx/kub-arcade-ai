/**
 * Bakes the recorded CC0 sounds the game plays into public/audio/sfx/ (mono 24 kHz WAV: no decoder
 * delay, so footsteps stay on the beat, and it plays on every browser) and writes their measured
 * loudness to src/game/audio/clips.generated.ts.
 *
 *   node scripts/ingest-sfx.mjs --src <folder with combat/ creature/ swish/ steps/> --ffmpeg <ffmpeg>
 *
 * The packs and their pages are listed in public/audio/CREDITS.md. No synthetic "retro", laser or
 * zap files: the game should sound like things, not like an arcade cabinet.
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { register } from 'node:module'

register('./lib/ts-alias-hooks.mjs', import.meta.url)
const { loudness } = await import('@/game/audio/mix')

const arg = (name) => process.argv[process.argv.indexOf(name) + 1]
const src = arg('--src')
const ffmpeg = process.argv.includes('--ffmpeg') ? arg('--ffmpeg') : 'ffmpeg'
if (!process.argv.includes('--src')) throw new Error('--src <folder> is required')
const RATE = 24000
const OUT = 'public/audio/sfx'
const range = (n, from = 0) => Array.from({ length: n }, (_, i) => i + from)
const pad = (n) => String(n).padStart(2, '0')

const files = fs.readdirSync(src, { recursive: true }).map(String).filter((f) => !f.includes('__MACOSX'))
const find = (start) => {
  const hit = files.find((f) => path.basename(f).startsWith(start))
  if (!hit) throw new Error(`no source file starts with "${start}"`)
  return path.join(src, hit)
}
const rpg = (name) => `public/audio/cc0/rpg-audio/${name}.ogg`

/** clip name -> source file */
const CLIPS = {
  ...Object.fromEntries(range(10).map((i) => [`boot${i}`, rpg(`footstep0${i}`)])),
  ...Object.fromEntries(range(3, 1).map((i) => [`plank${i}`, find(`wood0${i}.`)])),
  leaves1: find('leaves01.'), leaves2: find('leaves02.'), mud: find('mud02.'),
  ...Object.fromEntries(range(13, 1).map((i) => [`swish${i}`, find(`swish-${i}.`)])),
  ...Object.fromEntries(range(5).map((i) => [`punch${i}`, find(`impact_punch_medium_00${i}`)])),
  ...Object.fromEntries(range(5).map((i) => [`slam${i}`, find(`impact_punch_heavy_00${i}`)])),
  chop: rpg('chop'), slice1: rpg('knifeSlice'), slice2: rpg('knifeSlice2'),
  cloth1: rpg('cloth1'), cloth2: rpg('cloth2'), cloth3: rpg('cloth3'), cloth4: rpg('cloth4'),
  leather: rpg('dropLeather'), grip: rpg('handleSmallLeather'), book: rpg('bookPlace3'), thunk: rpg('bookPlace2'),
  door: rpg('doorClose_4'), pot: rpg('metalPot1'), creak: rpg('creak2'),
  rumble1: find('low_frequency_explosion_000'), rumble2: find('low_frequency_explosion_001'), blast: find('explosion_crunch_004'),
  ...Object.fromEntries(
    ['Earth', 'Fire', 'Ice', 'Lightning', 'Plant', 'Water', 'Wind'].flatMap((k) =>
      range(5, 1).map((i) => [`${k.toLowerCase()}${i}`, find(`${k} Spell Impact ${i}_`)])),
  ),
  heal1: find('Healing Spell Impact 4_'), heal2: find('Healing Spell Impact 10_'),
  ...Object.fromEntries(
    Object.entries({ bark: 2, bug: 4, cute: 10, eat: 4, grunt: 5, hurt: 5, monster: 7, roar: 3, scream: 2, spit: 3, troll: 3, cough: 3 })
      .flatMap(([k, n]) => range(n, 1).map((i) => [`${k}${i}`, find(`${k === 'bark' ? 'barking' : k}_${pad(i)}.`)])),
  ),
  howl: find('howl.'), breath: find('breath.'),
}

const { usedClips } = await import('@/game/audio/bank')
const used = usedClips()
fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })
const meta = {}
let bytes = 0
for (const name of used) {
  if (!CLIPS[name]) throw new Error(`bank.ts plays "${name}", which has no source here`)
  const run = spawnSync(ffmpeg, ['-v', 'error', '-i', CLIPS[name], '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 })
  if (run.status !== 0) throw new Error(`${name}: ${run.stderr}`)
  const raw = new Float32Array(run.stdout.buffer.slice(run.stdout.byteOffset, run.stdout.byteOffset + run.stdout.length))
  const win = Math.floor(RATE * 0.01)
  const env = []
  for (let i = 0; i + win <= raw.length; i += win) {
    let e = 0
    for (let j = i; j < i + win; j++) e += raw[j] * raw[j]
    env.push(Math.sqrt(e / win))
  }
  const top = Math.max(...env)
  // starts the instant there is something to hear, ends when the tail has died away
  const from = Math.max(0, env.findIndex((e) => e > top * 0.08) - 0.5) * win
  const to = Math.min(raw.length, (env.findLastIndex((e) => e > top * 0.02) + 2) * win)
  const data = raw.slice(from, to)
  const peak = data.reduce((m, x) => Math.max(m, Math.abs(x)), 0)
  const fadeIn = Math.floor(RATE * 0.002)
  const fadeOut = Math.min(Math.floor(RATE * 0.06), data.length >> 2)
  for (let i = 0; i < data.length; i++) {
    data[i] *= (0.95 / peak) * Math.min(1, i / fadeIn) * Math.min(1, (data.length - i) / fadeOut)
  }
  const wav = Buffer.alloc(44 + data.length * 2)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + data.length * 2, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(RATE, 24)
  wav.writeUInt32LE(RATE * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(data.length * 2, 40)
  data.forEach((x, i) => wav.writeInt16LE(Math.round(x * 32767), 44 + i * 2))
  fs.writeFileSync(`${OUT}/${name}.wav`, wav)
  bytes += wav.length
  const peakAt = Math.max(0, env.indexOf(top) * win - from) / RATE
  meta[name] = [Number(loudness(data, RATE).toFixed(1)), Number(peakAt.toFixed(2)), Number((data.length / RATE).toFixed(2))]
}
fs.writeFileSync(
  'src/game/audio/clips.generated.ts',
  `/** Generated by scripts/ingest-sfx.mjs. [loudness dB, loudest moment s, length s] of public/audio/sfx/<name>.wav */
export const CLIP_META: Record<string, readonly [number, number, number]> = {
${Object.entries(meta).map(([k, v]) => `  ${k}: [${v.join(', ')}],`).join('\n')}
}
`,
)
console.log(`${used.length} clips, ${(bytes / 1048576).toFixed(1)} MB`)
