#!/usr/bin/env node
/**
 * Clean-Room Icon Post-Processor (Node + sharp)
 *
 * Extracts crisp transparent icons from white-background renders using
 * 4-corner flood-fill (preserving interior white/silver highlights),
 * 1px halo feathering, tight bounding-box trim, and centered square padding.
 *
 * Usage:
 *   node extractIcon.mjs <input> <output.png|output.webp> [--size 256] [--transparent] [--pad-ratio 0.08]
 */
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const args = process.argv.slice(2)
const positional = args.filter((a) => !a.startsWith('--'))
const inputPath = positional[0]
const outputPath = positional[1]

if (!inputPath || !outputPath) {
  console.error('Usage: node extractIcon.mjs <input> <output.png|webp> [--size 256] [--transparent]')
  process.exit(1)
}

const getFlag = (name, fallback) => {
  const idx = args.indexOf(name)
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback
}

const size = Number(getFlag('--size', '256'))
const padRatio = Number(getFlag('--pad-ratio', '0.08'))
const tolerance = Number(getFlag('--tolerance', '10'))
const transparent = args.includes('--transparent')

fs.mkdirSync(path.dirname(path.resolve(outputPath)), { recursive: true })
const isWebp = outputPath.toLowerCase().endsWith('.webp')

async function writeFinal(pipeline) {
  if (isWebp) {
    await pipeline.webp({ quality: 90, effort: 6 }).toFile(outputPath)
  } else {
    await pipeline.png({ compressionLevel: 9 }).toFile(outputPath)
  }
}

if (!transparent) {
  await writeFinal(sharp(inputPath).resize(size, size, { fit: 'cover' }))
  console.log(`Saved card icon (${size}x${size}) -> ${outputPath}`)
  process.exit(0)
}

// 1. Decode to raw RGBA at 512x512 working resolution for clean flood-fill
const workSize = Math.max(512, size)
const { data, info } = await sharp(inputPath)
  .resize(workSize, workSize)
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true })

const w = info.width
const h = info.height
const visited = new Uint8Array(w * h)
const queue = []

// Sample the 4 corners to auto-detect background color (supports white, chroma-green, magenta, or dark bg)
const cornerOffsets = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + (w - 1)) * 4]
let bgR = 0
let bgG = 0
let bgB = 0
for (const off of cornerOffsets) {
  bgR += data[off]
  bgG += data[off + 1]
  bgB += data[off + 2]
}
bgR /= 4
bgG /= 4
bgB /= 4

const tolSq = tolerance * tolerance
const isBgPixel = (idx) => {
  const dr = data[idx] - bgR
  const dg = data[idx + 1] - bgG
  const db = data[idx + 2] - bgB
  return dr * dr + dg * dg + db * db <= tolSq
}

const enqueue = (x, y) => {
  if (x < 0 || x >= w || y < 0 || y >= h) return
  const p = y * w + x
  if (visited[p]) return
  if (isBgPixel(p * 4)) {
    visited[p] = 1
    queue.push(p)
  }
}

// Seed flood-fill from all 4 outer borders
for (let x = 0; x < w; x++) {
  enqueue(x, 0)
  enqueue(x, h - 1)
}
for (let y = 0; y < h; y++) {
  enqueue(0, y)
  enqueue(w - 1, y)
}

let head = 0
while (head < queue.length) {
  const p = queue[head++]
  const x = p % w
  const y = (p - x) / w
  data[p * 4 + 3] = 0
  enqueue(x + 1, y)
  enqueue(x - 1, y)
  enqueue(x, y + 1)
  enqueue(x, y - 1)
}

// 2. Soften only 1px anti-aliased fringe very close to detected background color
const softTolSq = (tolerance * 1.7) * (tolerance * 1.7)
for (let y = 1; y < h - 1; y++) {
  for (let x = 1; x < w - 1; x++) {
    const p = y * w + x
    if (data[p * 4 + 3] === 0) continue
    const touchesTransparent =
      data[(p - 1) * 4 + 3] === 0 ||
      data[(p + 1) * 4 + 3] === 0 ||
      data[(p - w) * 4 + 3] === 0 ||
      data[(p + w) * 4 + 3] === 0
    if (touchesTransparent) {
      const dr = data[p * 4] - bgR
      const dg = data[p * 4 + 1] - bgG
      const db = data[p * 4 + 2] - bgB
      const dSq = dr * dr + dg * dg + db * db
      if (dSq <= softTolSq) {
        data[p * 4 + 3] = Math.round((Math.sqrt(dSq) / (tolerance * 1.7)) * 180)
      }
    }
  }
}

// 3. Tight trim + aspect-preserving centered fit with uniform padding
const trimmed = await sharp(data, { raw: { width: w, height: h, channels: 4 } })
  .trim()
  .png()
  .toBuffer()

const pad = Math.max(4, Math.round(size * padRatio))
const inner = Math.max(16, size - pad * 2)

await writeFinal(
  sharp(trimmed)
    .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .extend({
      top: pad,
      bottom: pad,
      left: pad,
      right: pad,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    }),
)

console.log(`Saved transparent icon (${size}x${size}) -> ${outputPath}`)
