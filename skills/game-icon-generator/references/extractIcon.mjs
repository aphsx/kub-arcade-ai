#!/usr/bin/env node
/**
 * Clean-Room Game Icon Post-Processor (Node + sharp)
 *
 * Turns a white-background (or solid-background) AI/3D render into a production
 * game icon in any of the 3 output modes:
 *   1. Transparent cutout (`--transparent`)
 *   2. Outlined sprite   (`--transparent --outline`)
 *   3. Full icon card    (`--transparent --outline --card`)
 *
 * Features:
 *   - 4-corner auto-color flood-fill (preserves interior white/silver highlights)
 *   - Soft 1px fringe cleanup + tight bounding-box trim + centered padding
 *   - Deterministic circular alpha-dilation ink outline + offset drop shadow
 *   - Optional rounded gradient card with radial sunburst rays, top-left sparkle & border
 *
 * Usage:
 *   node extractIcon.mjs <input> <output.png|webp> [options]
 *
 * Options:
 *   --size <px>            Output square dimension (default: 256)
 *   --transparent          Remove solid exterior background via 4-corner flood-fill
 *   --tolerance <0-100>    RGB distance threshold for flood-fill (default: 10)
 *   --pad-ratio <0-0.25>   Inner padding ratio around trimmed icon (default: 0.08)
 *   --outline              Add crisp cartoon ink outline + offset drop shadow
 *   --outline-color <hex>  Outline hex color (default: #161820)
 *   --outline-radius <px>  Outline thickness in px at output size (default: 2.5% of size)
 *   --card                 Composite onto a rounded gradient card with sunburst + sparkle
 *   --card-top <hex>       Card top gradient hex (default: #38bdf8)
 *   --card-bot <hex>       Card bottom gradient hex (default: #0284c7)
 *   --card-border <hex>    Card outer border hex (default: #161820)
 */
import fs from 'node:fs'
import path from 'node:path'

const USAGE =
  'Usage: node extractIcon.mjs <input> <output.png|webp> [--size 256] [--transparent] [--tolerance 10] [--pad-ratio 0.08] [--outline] [--outline-color #161820] [--outline-radius px] [--card] [--card-top #38bdf8] [--card-bot #0284c7] [--card-border #161820]'

const VALUE_FLAGS = new Set([
  '--size',
  '--pad-ratio',
  '--tolerance',
  '--outline-color',
  '--outline-radius',
  '--card-top',
  '--card-bot',
  '--card-border',
])
const BOOL_FLAGS = new Set(['--transparent', '--outline', '--card', '--help', '-h'])

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log(USAGE)
  process.exit(0)
}

const positional = []
const flagValues = new Map()
const activeBoolFlags = new Set()

for (let i = 0; i < args.length; i++) {
  const token = args[i]
  if (VALUE_FLAGS.has(token)) {
    const val = args[i + 1]
    if (!val || val.startsWith('--')) {
      console.error(`Error: Missing value for ${token}\n${USAGE}`)
      process.exit(1)
    }
    flagValues.set(token, val)
    i++
  } else if (BOOL_FLAGS.has(token)) {
    activeBoolFlags.add(token)
  } else if (token.startsWith('--')) {
    console.error(`Error: Unknown option "${token}"\n${USAGE}`)
    process.exit(1)
  } else {
    positional.push(token)
  }
}

const inputPath = positional[0]
const outputPath = positional[1]

if (!inputPath || !outputPath) {
  console.error(`Error: Missing <input> or <output> path.\n${USAGE}`)
  process.exit(1)
}

if (!fs.existsSync(inputPath)) {
  console.error(`Error: Input file not found: ${inputPath}`)
  process.exit(1)
}

const getFlag = (name, fallback) => (flagValues.has(name) ? flagValues.get(name) : fallback)

const parseHexColor = (value, flagName) => {
  const trimmed = String(value).trim()
  const match = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(trimmed)
  if (!match) {
    console.error(`Error: Invalid hex color for ${flagName}: "${value}" (expected #RRGGBB or #RGB)`)
    process.exit(1)
  }
  let hex = match[1]
  if (hex.length === 3) {
    hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2]
  }
  return `#${hex.toLowerCase()}`
}

const size = Number(getFlag('--size', '256'))
if (!Number.isFinite(size) || size < 16 || size > 4096) {
  console.error(`Error: --size must be a number between 16 and 4096 (got "${getFlag('--size', '256')}").`)
  process.exit(1)
}

const padRatio = Number(getFlag('--pad-ratio', '0.08'))
if (!Number.isFinite(padRatio) || padRatio < 0 || padRatio >= 0.45) {
  console.error(`Error: --pad-ratio must be between 0 and 0.45 (got "${getFlag('--pad-ratio', '0.08')}").`)
  process.exit(1)
}

const tolerance = Number(getFlag('--tolerance', '10'))
if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 255) {
  console.error(`Error: --tolerance must be between 0 and 255 (got "${getFlag('--tolerance', '10')}").`)
  process.exit(1)
}

const transparent = activeBoolFlags.has('--transparent')
const withOutline = activeBoolFlags.has('--outline')
const withCard = activeBoolFlags.has('--card')
const outlineColor = parseHexColor(getFlag('--outline-color', '#161820'), '--outline-color')
const outlineRadius = Number(getFlag('--outline-radius', String(Math.max(3, Math.round(size * 0.026)))))
if (!Number.isFinite(outlineRadius) || outlineRadius < 1 || outlineRadius > 128) {
  console.error(`Error: --outline-radius must be between 1 and 128 (got "${outlineRadius}").`)
  process.exit(1)
}
const cardTop = parseHexColor(getFlag('--card-top', '#38bdf8'), '--card-top')
const cardBot = parseHexColor(getFlag('--card-bot', '#0284c7'), '--card-bot')
const cardBorder = parseHexColor(getFlag('--card-border', '#161820'), '--card-border')

let sharp
try {
  ;({ default: sharp } = await import('sharp'))
} catch {
  console.error('Error: Missing dependency "sharp". Install it with: npm install -D sharp')
  process.exit(1)
}

fs.mkdirSync(path.dirname(path.resolve(outputPath)), { recursive: true })
const isWebp = outputPath.toLowerCase().endsWith('.webp')

async function writeFinal(pipeline) {
  if (isWebp) {
    await pipeline.webp({ quality: 90, effort: 6 }).toFile(outputPath)
  } else {
    await pipeline.png({ compressionLevel: 9 }).toFile(outputPath)
  }
}

async function applyOutlineAndShadow(baseBuf, radius, hexColor, shadowOffsetY) {
  const { data, info } = await sharp(baseBuf).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const w = info.width
  const h = info.height
  const rInt = Math.ceil(radius)
  const rSq = radius * radius
  const clean = hexColor.replace('#', '')
  const cr = parseInt(clean.slice(0, 2), 16)
  const cg = parseInt(clean.slice(2, 4), 16)
  const cb = parseInt(clean.slice(4, 6), 16)

  const offsets = []
  for (let dy = -rInt; dy <= rInt; dy++) {
    for (let dx = -rInt; dx <= rInt; dx++) {
      if (dx * dx + dy * dy <= rSq) offsets.push([dx, dy])
    }
  }

  const mask = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 80) {
        for (let k = 0; k < offsets.length; k++) {
          const nx = x + offsets[k][0]
          const ny = y + offsets[k][1]
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) mask[ny * w + nx] = 255
        }
      }
    }
  }

  const outlineRaw = Buffer.alloc(w * h * 4)
  const shadowRaw = Buffer.alloc(w * h * 4)
  for (let y = 0; y < h; y++) {
    const sy = y + shadowOffsetY
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (mask[i]) {
        outlineRaw[i * 4] = cr
        outlineRaw[i * 4 + 1] = cg
        outlineRaw[i * 4 + 2] = cb
        outlineRaw[i * 4 + 3] = 255
        if (sy >= 0 && sy < h) {
          const si = sy * w + x
          shadowRaw[si * 4] = cr
          shadowRaw[si * 4 + 1] = cg
          shadowRaw[si * 4 + 2] = cb
          shadowRaw[si * 4 + 3] = 140
        }
      }
    }
  }

  const outlinePng = await sharp(outlineRaw, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer()
  const shadowPng = await sharp(shadowRaw, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer()

  return sharp({ create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([
      { input: shadowPng, left: 0, top: 0 },
      { input: outlinePng, left: 0, top: 0 },
      { input: baseBuf, left: 0, top: 0 },
    ])
    .png()
    .toBuffer()
}

function buildCardSvg(s, topHex, botHex, borderHex) {
  const cx = s / 2
  const cy = s / 2
  const r = Math.round(s * 0.09)
  const bw = Math.max(4, Math.round(s * 0.025))
  let rays = ''
  for (let i = 0; i < 12; i++) {
    const a0 = (i / 12) * Math.PI * 2
    const a1 = a0 + Math.PI / 12
    rays += `<path d="M ${cx} ${cy} L ${(cx + Math.cos(a0) * s).toFixed(1)} ${(cy + Math.sin(a0) * s).toFixed(1)} L ${(cx + Math.cos(a1) * s).toFixed(1)} ${(cy + Math.sin(a1) * s).toFixed(1)} Z" fill="rgba(255,255,255,0.16)" />`
  }
  const spX = Math.round(s * 0.19)
  const spY = Math.round(s * 0.19)
  const spR = Math.round(s * 0.075)
  const spIn = Math.round(spR * 0.28)
  const sparkle = `<path d="M ${spX} ${spY - spR} L ${spX + spIn} ${spY - spIn} L ${spX + spR} ${spY} L ${spX + spIn} ${spY + spIn} L ${spX} ${spY + spR} L ${spX - spIn} ${spY + spIn} L ${spX - spR} ${spY} L ${spX - spIn} ${spY - spIn} Z" fill="rgba(255,255,255,0.92)" />`

  return Buffer.from(
    `<svg width="${s}" height="${s}" xmlns="http://www.w3.org/2000/svg">` +
      `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${topHex}"/><stop offset="100%" stop-color="${botHex}"/></linearGradient>` +
      `<clipPath id="c"><rect x="${bw / 2}" y="${bw / 2}" width="${s - bw}" height="${s - bw}" rx="${r}"/></clipPath></defs>` +
      `<g clip-path="url(#c)"><rect width="${s}" height="${s}" fill="url(#g)"/>${rays}` +
      `<rect x="${bw + 2}" y="${bw + 2}" width="${s - (bw + 2) * 2}" height="${Math.max(6, Math.round(s * 0.045))}" rx="${Math.round(r * 0.4)}" fill="rgba(255,255,255,0.24)"/>${sparkle}</g>` +
      `<rect x="${bw / 2}" y="${bw / 2}" width="${s - bw}" height="${s - bw}" rx="${r}" fill="none" stroke="${borderHex}" stroke-width="${bw}"/>` +
      `</svg>`,
  )
}

if (!transparent) {
  await writeFinal(sharp(inputPath).resize(size, size, { fit: 'cover' }))
  console.log(`Saved icon (${size}x${size}) -> ${outputPath}`)
  process.exit(0)
}

// 1. Decode to raw RGBA at >= 512px working resolution for clean flood-fill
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

// 2. Soften 1px anti-aliased fringe near background color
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

// 3. Tight trim + centered square fit (reserve extra padding if outline/card enabled)
const trimmed = await sharp(data, { raw: { width: w, height: h, channels: 4 } }).trim().png().toBuffer()
const effectivePadRatio = withOutline || withCard ? Math.max(padRatio, 0.1) : padRatio
const pad = Math.max(4, Math.round(size * effectivePadRatio))
const inner = Math.max(16, size - pad * 2)

let iconBuf = await sharp(trimmed)
  .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .extend({
    top: pad,
    bottom: pad,
    left: pad,
    right: pad,
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  })
  .png()
  .toBuffer()

// 4. Optional deterministic cartoon ink outline + offset drop shadow
if (withOutline) {
  const shadowY = Math.max(2, Math.round(size * 0.02))
  iconBuf = await applyOutlineAndShadow(iconBuf, outlineRadius, outlineColor, shadowY)
}

// 5. Optional rounded gradient card background
if (withCard) {
  const cardSvg = buildCardSvg(size, cardTop, cardBot, cardBorder)
  await writeFinal(sharp(cardSvg).composite([{ input: iconBuf, left: 0, top: 0 }]))
  console.log(`Saved card icon (${size}x${size}) -> ${outputPath}`)
} else {
  await writeFinal(sharp(iconBuf))
  console.log(`Saved ${withOutline ? 'outlined' : 'transparent'} icon (${size}x${size}) -> ${outputPath}`)
}
