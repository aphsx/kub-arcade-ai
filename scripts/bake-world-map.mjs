/**
 * Bakes docs/world/island-map-v2-reference.webp into compact runtime grids
 * (src/game/world/worldMapData.ts): coastline signed-distance field, per-zone
 * influence weights and a relief hint. The reference painting is the design
 * source of truth for the island outline, so the shape is traced, not guessed.
 *
 *   node scripts/bake-world-map.mjs            # writes worldMapData.ts
 *   DEBUG_DIR=<dir> node scripts/bake-world-map.mjs   # also writes debug PNGs
 *
 * Image px -> world: x = (px - ANCHOR_PX.x) * K, z = (py - ANCHOR_PX.y) * K + SUNHAVEN_Z
 * (Sunhaven castle in the painting is pinned to the in-game hub at (0, 140)).
 */
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const ROOT = path.resolve(import.meta.dirname, '..')
const REF = path.join(ROOT, 'docs/world/island-map-v2-reference.webp')
const OUT = path.join(ROOT, 'src/game/world/worldMapData.ts')
const DEBUG = process.env.DEBUG_DIR || ''

export const K = 960 / 1024
export const ANCHOR_PX = { x: 490, y: 670 }
export const HUB = { x: 0, z: 140 }
const WORLD_HALF = 480
const COAST_N = 192 // coast SDF grid (5 world units / cell)
const ZONE_N = 96 // zone weight grid (10 world units / cell)
const SDF_CLAMP = 63 // world units stored in the Int8 (0.5u resolution)

const px2w = (px, py) => [(px - ANCHOR_PX.x) * K, (py - ANCHOR_PX.y) * K + HUB.z]

const { data, info } = await sharp(REF).raw().toBuffer({ resolveWithObject: true })
const W = info.width
const H = info.height
const hsv = (r, g, b) => {
  r /= 255; g /= 255; b /= 255
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn
  let h = 0
  if (d) {
    if (mx === r) h = ((g - b) / d) % 6
    else if (mx === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return [h, mx ? d / mx : 0, mx]
}

// ---------------------------------------------------------------- water mask
const water = new Uint8Array(W * H)
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3
    const [h, s, v] = hsv(data[i], data[i + 1], data[i + 2])
    water[y * W + x] = h >= 160 && h <= 222 && s >= 0.2 && v >= 0.38 ? 1 : 0
  }
}
const rect = (x0, y0, x1, y1, val) => {
  for (let y = Math.max(0, y0); y < Math.min(H, y1); y++)
    for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) water[y * W + x] = val
}
// painting frame, legend bar, banners and compass are not terrain
rect(0, 0, W, 44, 1); rect(0, H - 44, W, H, 1); rect(0, 0, 44, H, 1); rect(W - 44, 0, W, H, 1)
rect(0, 952, W, H, 1)
rect(540, 14, 830, 72, 1)
rect(60, 805, 175, 950, 1) // compass rose sits on the sea
rect(0, 780, 60, 830, 1) // "soft-gating" tag on the sea

const stroke = (x0, y0, x1, y1, r, val) => {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0))
  for (let i = 0; i <= n; i++) {
    const t = n ? i / n : 0
    const cx = x0 + (x1 - x0) * t, cy = y0 + (y1 - y0) * t
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++)
        if (dx * dx + dy * dy <= r * r) {
          const x = Math.round(cx + dx), y = Math.round(cy + dy)
          if (x >= 0 && y >= 0 && x < W && y < H) water[y * W + x] = val
        }
  }
}
// The painted bridge decks read as land; the game builds bridges as objects, so
// cut the channel open under each one (west cursed, broken central, east gate).
const CUTS = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/world-map-cuts.json'), 'utf8'))
for (const c of CUTS.waterStrokes ?? []) stroke(c[0], c[1], c[2], c[3], c[4], 1)
for (const c of CUTS.landStrokes ?? []) stroke(c[0], c[1], c[2], c[3], c[4], 0)
for (const poly of CUTS.waterPolys ?? []) {
  const ys = poly.map((p) => p[1])
  for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(H - 1, Math.ceil(Math.max(...ys))); y++) {
    const xs = []
    for (let i = 0; i < poly.length; i++) {
      const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length]
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0))
    }
    xs.sort((a, b) => a - b)
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let x = Math.max(0, Math.ceil(xs[k])); x <= Math.min(W - 1, Math.floor(xs[k + 1])); x++) water[y * W + x] = 1
  }
}

// -------------------------------------------------- components + hole filling
const land = new Uint8Array(W * H)
for (let i = 0; i < W * H; i++) land[i] = 1 - water[i]
const lab = new Int32Array(W * H).fill(-1)
const comps = []
for (let s = 0; s < W * H; s++) {
  if (!land[s] || lab[s] >= 0) continue
  const id = comps.length
  let n = 0, sx = 0, sy = 0
  const st = [s]
  lab[s] = id
  while (st.length) {
    const p = st.pop()
    n++
    const x = p % W, y = (p / W) | 0
    sx += x; sy += y
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue
      const q = ny * W + nx
      if (land[q] && lab[q] < 0) { lab[q] = id; st.push(q) }
    }
  }
  comps.push({ id, n, cx: sx / n, cy: sy / n })
}
comps.sort((a, b) => b.n - a.n)
const keep = comps.filter((c) => c.n > 6000) // two big islands (+ nothing else of size)
const keepIds = new Set(keep.map((c) => c.id))
console.log('land components kept:', keep.map((c) => `${c.n}px@(${c.cx | 0},${c.cy | 0})`).join(' '))
let isLand = new Uint8Array(W * H)
for (let i = 0; i < W * H; i++) isLand[i] = keepIds.has(lab[i]) ? 1 : 0

// fill small enclosed water bodies (painted ponds, labels); big ones (sea, the
// Great River channel) stay water
{
  const seen = new Uint8Array(W * H)
  for (let s0 = 0; s0 < W * H; s0++) {
    if (isLand[s0] || seen[s0]) continue
    const cells = [s0]
    seen[s0] = 1
    for (let h = 0; h < cells.length; h++) {
      const p = cells[h]
      const x = p % W, y = (p / W) | 0
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue
        const q = ny * W + nx
        if (!isLand[q] && !seen[q]) { seen[q] = 1; cells.push(q) }
      }
    }
    if (cells.length < 2500) for (const p of cells) isLand[p] = 1
  }
}

// smooth the outline (kills JPEG-ish fuzz): blur + threshold
function boxBlur(src, r) {
  const tmp = new Float32Array(W * H), out = new Float32Array(W * H)
  for (let y = 0; y < H; y++) {
    let acc = 0
    for (let x = -r; x <= r; x++) acc += src[y * W + Math.min(W - 1, Math.max(0, x))]
    for (let x = 0; x < W; x++) {
      tmp[y * W + x] = acc / (2 * r + 1)
      acc += src[y * W + Math.min(W - 1, x + r + 1)] - src[y * W + Math.max(0, x - r)]
    }
  }
  for (let x = 0; x < W; x++) {
    let acc = 0
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(H - 1, Math.max(0, y)) * W + x]
    for (let y = 0; y < H; y++) {
      out[y * W + x] = acc / (2 * r + 1)
      acc += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x]
    }
  }
  return out
}
{
  let f = Float32Array.from(isLand)
  for (let k = 0; k < 3; k++) f = boxBlur(f, 3)
  for (let i = 0; i < W * H; i++) isLand[i] = f[i] > 0.5 ? 1 : 0
}

// -------------------------------------------------------- signed distance (px)
function edt(mask /* 1 = feature */) {
  const INF = 1e12
  const f = new Float64Array(Math.max(W, H))
  const d = new Float64Array(Math.max(W, H))
  const v = new Int32Array(Math.max(W, H))
  const z = new Float64Array(Math.max(W, H) + 1)
  const g = new Float64Array(W * H)
  const run = (n) => {
    let k = 0
    v[0] = 0; z[0] = -INF; z[1] = INF
    for (let q = 1; q < n; q++) {
      let s
      for (;;) {
        s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
        if (s <= z[k]) k--
        else break
      }
      k++
      v[k] = q; z[k] = s; z[k + 1] = INF
    }
    k = 0
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++
      d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]
    }
  }
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = mask[y * W + x] ? 0 : INF
    run(H)
    for (let y = 0; y < H; y++) g[y * W + x] = d[y]
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) f[x] = g[y * W + x]
    run(W)
    for (let x = 0; x < W; x++) g[y * W + x] = d[x]
  }
  return g.map(Math.sqrt)
}
const inv = new Uint8Array(W * H)
for (let i = 0; i < W * H; i++) inv[i] = 1 - isLand[i]
const dLand = edt(isLand) // distance to nearest land px (0 on land)
const dWater = edt(inv) // distance to nearest water px (0 in water)
const sdfPx = new Float32Array(W * H)
for (let i = 0; i < W * H; i++) sdfPx[i] = isLand[i] ? dWater[i] - 0.5 : -(dLand[i] - 0.5)

function sampleBilinear(arr, fx, fy, outside) {
  if (fx < 0 || fy < 0 || fx > W - 1 || fy > H - 1) return outside
  const x0 = Math.floor(fx), y0 = Math.floor(fy)
  const x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1)
  const tx = fx - x0, ty = fy - y0
  const a = arr[y0 * W + x0], b = arr[y0 * W + x1], c = arr[y1 * W + x0], d = arr[y1 * W + x1]
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty
}
const w2px = (wx, wz) => [wx / K + ANCHOR_PX.x, (wz - HUB.z) / K + ANCHOR_PX.y]

// coast SDF grid: cell centres span the full +-WORLD_HALF square
const coast = new Int8Array(COAST_N * COAST_N)
for (let j = 0; j < COAST_N; j++) {
  for (let i = 0; i < COAST_N; i++) {
    const wx = -WORLD_HALF + (i / (COAST_N - 1)) * 2 * WORLD_HALF
    const wz = -WORLD_HALF + (j / (COAST_N - 1)) * 2 * WORLD_HALF
    const [fx, fy] = w2px(wx, wz)
    const sd = sampleBilinear(sdfPx, fx, fy, -90 / K) * K // world units
    coast[j * COAST_N + i] = Math.max(-SDF_CLAMP, Math.min(SDF_CLAMP, Math.round(sd * 2)))
  }
}

// ----------------------------------------------------------- zone assignment
// Zone borders traced from the painting (px). Polylines are [x,y] points.
const xAt = (poly, y) => {
  if (y <= poly[0][1]) return poly[0][0]
  for (let i = 1; i < poly.length; i++) {
    if (y <= poly[i][1]) {
      const [x0, y0] = poly[i - 1], [x1, y1] = poly[i]
      return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0 || 1)
    }
  }
  return poly[poly.length - 1][0]
}
const yAt = (poly, x) => {
  if (x <= poly[0][0]) return poly[0][1]
  for (let i = 1; i < poly.length; i++) {
    if (x <= poly[i][0]) {
      const [x0, y0] = poly[i - 1], [x1, y1] = poly[i]
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0 || 1)
    }
  }
  return poly[poly.length - 1][1]
}
const RIVER_MID = [[0, 505], [100, 512], [200, 497], [250, 490], [330, 505], [420, 492], [470, 497], [540, 512], [600, 500], [660, 478], [720, 468], [800, 480], [1024, 480]]
const L_OBS = [[310, 120], [318, 250], [330, 330], [345, 400], [335, 480], [335, 560]] // obsidian | caldera
const L_CAL = [[560, 95], [585, 200], [590, 300], [540, 380], [510, 470], [500, 560]] // caldera | east
const L_FROST = [[590, 200], [625, 285], [720, 288], [800, 300], [900, 300], [1000, 310]] // frost above, mithril below
const L_RUIN = [[365, 500], [372, 600], [380, 700], [345, 775]] // ruins | forest
const L_BAD = [[720, 640], [655, 700], [640, 790], [650, 900]] // badlands lies to the right of this line (by y)
const COAST_Y = 782
const zoneHard = new Uint8Array(W * H)
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    let id
    if (y < yAt(RIVER_MID, x)) {
      if (x < xAt(L_OBS, y)) id = 8
      else if (x < xAt(L_CAL, y)) id = 7
      else id = y < yAt(L_FROST, x) ? 6 : 5
    } else if (y > 600 && x > xAt(L_BAD, y) && y > yAt([[640, 640], [780, 615], [1000, 600]], x) - 4) {
      id = 4
    } else if (y >= COAST_Y) {
      id = 2
    } else if (x < xAt(L_RUIN, y)) {
      id = 3
    } else {
      id = 1
    }
    zoneHard[y * W + x] = id
  }
}
// one-hot -> blurred weights, sampled on the ZONE_N grid
const zoneW = new Uint8Array(9 * ZONE_N * ZONE_N)
const chan = (id) => {
  const f = new Float32Array(W * H)
  for (let i = 0; i < W * H; i++) f[i] = zoneHard[i] === id ? 1 : 0
  let b = f
  for (let k = 0; k < 3; k++) b = boxBlur(b, 9) // ~ gaussian sigma 15px => ~30u belt
  return b
}
const chans = []
for (let id = 0; id < 9; id++) chans.push(chan(id))
for (let j = 0; j < ZONE_N; j++) {
  for (let i = 0; i < ZONE_N; i++) {
    const wx = -WORLD_HALF + (i / (ZONE_N - 1)) * 2 * WORLD_HALF
    const wz = -WORLD_HALF + (j / (ZONE_N - 1)) * 2 * WORLD_HALF
    const [fx, fy] = w2px(wx, wz)
    const cx = Math.min(W - 1, Math.max(0, fx)), cy = Math.min(H - 1, Math.max(0, fy))
    const v = chans.map((c) => sampleBilinear(c, cx, cy, 0))
    const sum = v.reduce((a, b) => a + b, 0) || 1
    for (let id = 0; id < 9; id++)
      zoneW[id * ZONE_N * ZONE_N + j * ZONE_N + i] = Math.round((v[id] / sum) * 255)
  }
}

// --------------------------------------------------------------------- output
const b64 = (u8) => Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('base64')
const chunk = (s) => s.match(/.{1,120}/g).map((l) => `  '${l}'`).join(' +\n')
const out = `/**
 * GENERATED by scripts/bake-world-map.mjs from docs/world/island-map-v2-reference.webp.
 * Do not edit by hand — re-run \`node scripts/bake-world-map.mjs\`.
 */

/** Painting px -> world transform (hub pinned at HUB). */
export const MAP_K = ${K}
export const MAP_ANCHOR_PX = { x: ${ANCHOR_PX.x}, y: ${ANCHOR_PX.y} } as const

export const COAST_N = ${COAST_N}
export const COAST_SCALE = 2 // Int8 value / COAST_SCALE = signed distance in world units (+ = land)
export const ZONE_N = ${ZONE_N}

export const COAST_B64 =
${chunk(b64(new Uint8Array(coast.buffer)))}

export const ZONE_B64 =
${chunk(b64(zoneW))}
`
fs.writeFileSync(OUT, out)
console.log('wrote', path.relative(ROOT, OUT), (out.length / 1024).toFixed(0) + ' KB')

// ---------------------------------------------------------------- debug dumps
if (DEBUG) {
  fs.mkdirSync(DEBUG, { recursive: true })
  const ov = Buffer.alloc(W * H * 3)
  const zc = [[212, 182, 120], [64, 148, 68], [204, 184, 122], [42, 128, 114], [194, 126, 74], [96, 116, 134], [208, 226, 238], [108, 52, 46], [64, 38, 102]]
  for (let i = 0; i < W * H; i++) {
    const o = i * 3
    ov[o] = data[o]; ov[o + 1] = data[o + 1]; ov[o + 2] = data[o + 2]
    if (isLand[i]) {
      const c = zc[zoneHard[i]]
      ov[o] = ov[o] * 0.45 + c[0] * 0.55; ov[o + 1] = ov[o + 1] * 0.45 + c[1] * 0.55; ov[o + 2] = ov[o + 2] * 0.45 + c[2] * 0.55
      if (sdfPx[i] < 2) { ov[o] = 255; ov[o + 1] = 0; ov[o + 2] = 255 }
    }
  }
  await sharp(ov, { raw: { width: W, height: H, channels: 3 } }).png().toFile(path.join(DEBUG, 'bake-zones.png'))
  // world-space render of the baked coast grid
  const S = 768
  const wv = Buffer.alloc(S * S * 3)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const gx = (x / (S - 1)) * (COAST_N - 1), gy = (y / (S - 1)) * (COAST_N - 1)
    const x0 = Math.floor(gx), y0 = Math.floor(gy)
    const x1 = Math.min(COAST_N - 1, x0 + 1), y1 = Math.min(COAST_N - 1, y0 + 1)
    const tx = gx - x0, ty = gy - y0
    const g = (a, b) => coast[b * COAST_N + a] / 2
    const sd = g(x0, y0) * (1 - tx) * (1 - ty) + g(x1, y0) * tx * (1 - ty) + g(x0, y1) * (1 - tx) * ty + g(x1, y1) * tx * ty
    const o = (y * S + x) * 3
    if (sd >= 0) { const t = Math.min(1, sd / 40); wv[o] = 90 + 100 * t; wv[o + 1] = 150 + 60 * t; wv[o + 2] = 80 }
    else { const t = Math.min(1, -sd / 40); wv[o] = 40; wv[o + 1] = 110 - 50 * t; wv[o + 2] = 170 - 40 * t }
    const wx = -WORLD_HALF + (x / (S - 1)) * 2 * WORLD_HALF, wz = -WORLD_HALF + (y / (S - 1)) * 2 * WORLD_HALF
    if (Math.abs(sd) < 1.2) { wv[o] = 255; wv[o + 1] = 255; wv[o + 2] = 255 }
    if (((wx % 100) + 100) % 100 < 1.3 && Math.abs(wx) <= 440) { wv[o] = 0; wv[o + 1] = 0; wv[o + 2] = 0 }
    if (((wz % 100) + 100) % 100 < 1.3 && Math.abs(wz) <= 440) { wv[o] = 0; wv[o + 1] = 0; wv[o + 2] = 0 }
  }
  await sharp(wv, { raw: { width: S, height: S, channels: 3 } }).png().toFile(path.join(DEBUG, 'bake-world-coast.png'))
}
void px2w
if (DEBUG) {
  const crop = Buffer.alloc(W * 160 * 3)
  for (let y = 0; y < 160; y++) for (let x = 0; x < W; x++) {
    const v = isLand[(420 + y) * W + x] ? 200 : 40
    const o = (y * W + x) * 3
    crop[o] = v; crop[o + 1] = v; crop[o + 2] = v
  }
  await sharp(crop, { raw: { width: W, height: 160, channels: 3 } }).resize({ width: 2048 }).png().toFile(path.join(DEBUG, 'bake-channel.png'))
}
