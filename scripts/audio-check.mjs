/**
 * Draws every synthesised sound and fails on silence, bad samples or a clipped-off tail —
 * `npm run audio:check`. With `--reel <file.wav>` it also writes all of them back to back,
 * with a list of start times next to it, so the set can be listened to outside the game.
 */
import fs from 'node:fs'
import { register } from 'node:module'

register('./lib/ts-alias-hooks.mjs', import.meta.url)

const { SOUND_IDS, SAMPLE_RATE, SOUNDS, renderSound, variantCount } = await import('@/game/audio/bank')

const problems = []
let samples = 0
let slowest = ['', 0]
const started = performance.now()
for (const id of SOUND_IDS) {
  for (let v = 0; v < variantCount(id); v++) {
    const t0 = performance.now()
    const data = renderSound(id, v)
    const ms = performance.now() - t0
    if (ms > slowest[1]) slowest = [id, ms]
    samples += data.length
    let peak = 0
    let energy = 0
    let bad = false
    for (const x of data) {
      if (!Number.isFinite(x)) bad = true
      peak = Math.max(peak, Math.abs(x))
      energy += x * x
    }
    const rms = Math.sqrt(energy / data.length)
    if (bad) problems.push(`${id}#${v}: non-finite samples`)
    else if (peak > 1) problems.push(`${id}#${v}: clips (peak ${peak.toFixed(2)})`)
    else if (rms < 0.01) problems.push(`${id}#${v}: nearly silent (rms ${rms.toFixed(4)})`)
  }
}

console.log(
  `${SOUND_IDS.length} sounds, ${(samples / SAMPLE_RATE).toFixed(0)} s of audio, ${((samples * 4) / 1048576).toFixed(1)} MB if all cached,`,
  `drawn in ${(performance.now() - started).toFixed(0)} ms (slowest ${slowest[0]} ${slowest[1].toFixed(1)} ms)`,
)

const reelAt = process.argv.indexOf('--reel')
if (reelAt > 0) {
  const out = process.argv[reelAt + 1]
  const gap = Math.floor(SAMPLE_RATE * 0.35)
  const takes = SOUND_IDS.map((id) => ({ id, data: renderSound(id, 0), gain: SOUNDS[id].gain }))
  const total = takes.reduce((n, t) => n + t.data.length + gap, 0)
  const wav = Buffer.alloc(44 + total * 2)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + total * 2, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(SAMPLE_RATE, 24)
  wav.writeUInt32LE(SAMPLE_RATE * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(total * 2, 40)
  let at = 0
  const index = []
  for (const t of takes) {
    const sec = at / SAMPLE_RATE
    index.push(`${String(Math.floor(sec / 60)).padStart(2, '0')}:${(sec % 60).toFixed(1).padStart(4, '0')}  ${t.id}`)
    for (const x of t.data) wav.writeInt16LE(Math.round(x * t.gain * 32767), 44 + at++ * 2)
    at += gap
  }
  fs.writeFileSync(out, wav)
  fs.writeFileSync(`${out}.txt`, index.join('\n'))
  console.log(`reel: ${out}`)
}

if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}
