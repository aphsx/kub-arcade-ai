/**
 * Hunting ground planner — `npm run world:plan-packs`.
 *
 * Lays out the wild packs between the authored camps (data/zones.ts WORLD_CAMPS) as hunting
 * grounds on the real terrain and writes src/game/data/wildPacks.generated.ts. Rules
 * (docs/world/biome-placement.md 5):
 *   - a ground = a loop of 3-4 packs, 29-46u apart, each next one a short walk away
 *   - inside its own zone, dry, flat enough, and reachable on foot from the hub
 *   - >= 30u from waystones, zone spawns, camps and boss lairs; off the roads (>= 6u)
 *   - every pack gets a short route to stroll
 *   - only deep packs may stand on a harvest site (they guard it)
 * Deterministic: same terrain + same seed = same file. Re-run after moving camps or terrain.
 */
import fs from 'node:fs'
import { register } from 'node:module'

register('./lib/ts-alias-hooks.mjs', import.meta.url)

const zones = await import('@/game/data/zones')
const hm = await import('@/game/world/Heightmap')
const gb = await import('@/game/world/groundBlock')
const wm = await import('@/game/world/worldMap')
const bf = await import('@/game/world/BiomeField')
const hs = await import('@/game/data/harvestSites')
const layout = await import('@/game/world/worldLayout')
const riverMod = await import('@/game/rendering/world/river')
const noiseMod = await import('@/game/rendering/world/noise')
const wilds = await import('@/game/rendering/world/wilds')
const noise = noiseMod.createSeededNoise(noiseMod.SCATTER_SEED)
const river = riverMod.generateRiverPoints(noise)
hm.setHeightmapRiver(river)

// ------------------------------------------------------------------ walkability + reach
const half = zones.WORLD_HALF
const n = half * 2 + 1
const toW = (g) => -half + g
const toG = (v) => Math.round(v + half)
const onBridge = (x, z) =>
  zones.WALKABLE_BRIDGES.some((b) => {
    const dx = x - b.x
    const dz = z - b.z
    const sn = Math.sin(b.rot)
    const cs = Math.cos(b.rot)
    return Math.abs(dx * sn + dz * cs) < b.len / 2 + 0.4 && Math.abs(dx * cs - dz * sn) < zones.BRIDGE_W / 2 + 1.2
  })
const blocked = (x, z) =>
  !onBridge(x, z) &&
  (wm.getCoastDistance(x, z) < 2 ||
    hm.getWalkableHeight(x, z) < -0.2 ||
    hm.getCalderaLavaDepth(x, z) > 0.35 ||
    !!hm.getTempleMoatBlock(x, z) ||
    gb.isGroundBlocked(x, z))
const walk = new Int8Array(n * n).fill(-1)
const seen = new Uint8Array(n * n)
const ok = (gx, gz) => {
  if (gx < 0 || gz < 0 || gx >= n || gz >= n) return false
  const i = gz * n + gx
  if (walk[i] === -1) walk[i] = blocked(toW(gx), toW(gz)) ? 0 : 1
  return walk[i] === 1
}
{
  const sx = toG(zones.HUB_SPAWN.x)
  const sz = toG(zones.HUB_SPAWN.z)
  const st = [[sx, sz]]
  seen[sz * n + sx] = 1
  while (st.length) {
    const [gx, gz] = st.pop()
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = gx + dx
      const nz = gz + dz
      if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue
      const i = nz * n + nx
      if (seen[i] || !ok(nx, nz)) continue
      seen[i] = 1
      st.push([nx, nz])
    }
  }
}
const reach = (x, z) => seen[toG(z) * n + toG(x)] === 1

// ------------------------------------------------------------------ rules
/**
 * Hunting grounds per zone. A ground is a loop of 4 packs of one main monster (so you can farm
 * the drop you want), plus helpers. `near` 1 leans towards the waystone, 0 does not care.
 */
const PLAN = {
  1: [
    { theme: 'forest_wolf', roster: ['forest_wolf'], bands: ['outer', 'mid'], near: 1, habitat: 'woods' },
    { theme: 'goblin', roster: ['goblin', 'goblin', 'goblin_archer'], bands: ['mid', 'outer'], near: 1, habitat: 'open' },
    { theme: 'forest_wolf', roster: ['forest_wolf', 'forest_wolf', 'forest_wolf', 'forest_wolf'], bands: ['deep', 'mid'], near: 0, habitat: 'woods' },
    { theme: 'goblin', roster: ['goblin', 'goblin_archer', 'chieftain'], bands: ['deep'], near: 0, habitat: 'open' },
  ],
  2: [
    { theme: 'tideclaw_crab', roster: ['tideclaw_crab'], bands: ['outer', 'mid'], near: 1, habitat: 'coast' },
    { theme: 'smuggler_marauder', roster: ['smuggler_marauder'], bands: ['mid', 'deep'], near: 1, habitat: 'open' },
    { theme: 'smuggler_marauder', roster: ['smuggler_marauder', 'smuggler_marauder', 'tideclaw_crab'], bands: ['deep'], near: 0, habitat: 'open' },
  ],
  3: [
    { theme: 'rootwoken_skeleton', roster: ['rootwoken_skeleton'], bands: ['outer', 'mid'], near: 1, habitat: 'open' },
    { theme: 'jungle_spider', roster: ['jungle_spider'], bands: ['mid', 'deep'], near: 1, habitat: 'woods' },
    { theme: 'moss_golem', roster: ['moss_golem', 'rootwoken_skeleton', 'rootwoken_skeleton'], bands: ['deep'], near: 0, habitat: 'woods' },
  ],
  4: [
    { theme: 'dune_scorpion', roster: ['dune_scorpion'], bands: ['outer', 'mid'], near: 1, habitat: 'open' },
    { theme: 'sunscarred_mummy', roster: ['sunscarred_mummy', 'sunscarred_mummy', 'dune_scorpion'], bands: ['mid', 'deep'], near: 1, habitat: 'open' },
    { theme: 'sunscarred_mummy', roster: ['sunscarred_mummy'], bands: ['deep'], near: 0, habitat: 'open' },
  ],
  5: [
    { theme: 'crystal_stalker', roster: ['crystal_stalker'], bands: ['outer', 'mid'], near: 1, habitat: 'open' },
    { theme: 'stone_golem', roster: ['stone_golem', 'stone_golem', 'crystal_stalker'], bands: ['mid', 'deep'], near: 1, habitat: 'open' },
    { theme: 'crystal_stalker', roster: ['crystal_stalker', 'crystal_stalker', 'stone_golem'], bands: ['deep'], near: 0, habitat: 'open' },
  ],
  6: [
    { theme: 'frostfang_wolf', roster: ['frostfang_wolf'], bands: ['outer', 'mid'], near: 1, habitat: 'open' },
    { theme: 'frostfang_wolf', roster: ['frostfang_wolf', 'frostfang_wolf', 'frostfang_wolf', 'frostfang_wolf'], bands: ['mid', 'deep'], near: 0, habitat: 'woods' },
    { theme: 'glacial_yeti', roster: ['glacial_yeti', 'frostfang_wolf', 'glacial_yeti'], bands: ['deep', 'mid', 'outer'], near: 0, habitat: 'open' },
  ],
  7: [
    { theme: 'flame_drake', roster: ['flame_drake'], bands: ['outer', 'mid'], near: 1, habitat: 'open' },
    { theme: 'ash_templar', roster: ['ash_templar', 'ash_templar', 'flame_drake'], bands: ['mid', 'deep'], near: 1, habitat: 'open' },
    { theme: 'ash_templar', roster: ['ash_templar'], bands: ['deep'], near: 0, habitat: 'open' },
  ],
  8: [
    { theme: 'void_wraith', roster: ['void_wraith'], bands: ['outer', 'mid'], near: 1, habitat: 'woods' },
    { theme: 'blighted_knight', roster: ['blighted_knight', 'void_wraith', 'void_wraith'], bands: ['mid', 'deep'], near: 1, habitat: 'open' },
    { theme: 'blighted_knight', roster: ['blighted_knight', 'blighted_knight', 'void_wraith'], bands: ['deep'], near: 0, habitat: 'open' },
  ],
}
/** Next pack: far enough to be its own fight, close enough to see and walk to in a few seconds. */
const PACK_GAP_MIN = 29
const PACK_GAP_MAX = 46
const LOOP_R = 27

function bandOf(zoneId, x, z) {
  if (zoneId === 1) {
    const d = bf.sunhavenPolyDistance(x, z)
    return d >= zones.BAND_DEEP_DIST ? 'deep' : d >= zones.BAND_MID_DIST ? 'mid' : 'outer'
  }
  const ws = zones.WAYSTONES.find((w) => w.zoneId === zoneId)
  const d = Math.hypot(ws.x - x, ws.z - z)
  return d >= 130 ? 'deep' : d >= 70 ? 'mid' : 'outer'
}

const anchors = [
  ...zones.WAYSTONES.map((w) => ({ x: w.x, z: w.z, r: 30 })),
  ...zones.ZONES.map((zn) => ({ x: zn.spawn.x, z: zn.spawn.z, r: 30 })),
  ...zones.WORLD_CAMPS.map((c) => ({ x: c.x, z: c.z, r: 30 })),
  ...zones.BOSS_LAIRS.map((c) => ({ x: c.x, z: c.z, r: 32 })),
  ...zones.AUTHORED_BOSS_AND_CAMP_SPAWNS.map((s) => ({ x: s.homeX, z: s.homeZ, r: 28 })),
  ...zones.SHRINES_OF_POWER.map((s) => ({ x: s.x, z: s.z, r: 14 })),
  ...zones.EXTRACTION_SHRINES.map((s) => ({ x: s.x, z: s.z, r: 16 })),
  ...layout.PROP_KEEP_OUT.filter((k) => !k.id.startsWith('pass')).map((k) => ({ x: k.x, z: k.z, r: k.r + 6 })),
  ...layout.ENEMY_KEEP_OUT.map((k) => ({ x: k.x, z: k.z, r: k.r + 4 })),
]

function standable(x, z) {
  return reach(x, z) && !blocked(x, z) && hm.getWalkableHeight(x, z) > -0.2
}

function siteOk(zoneId, x, z, band) {
  if (bf.getDominantBiome(x, z) !== zoneId) return false
  if (bf.sunhavenPolyDistance(x, z) < zones.SAFE_RING) return false
  if (wm.getCoastDistance(x, z) < 10) return false
  if (zones.getRoadDistance(x, z) < 6) return false
  if (Math.abs(z - layout.RIVER_ENEMY_EXCLUDE.z) < layout.RIVER_ENEMY_EXCLUDE.half) return false
  if (anchors.some((a) => Math.hypot(a.x - x, a.z - z) < a.r)) return false
  if (band !== 'deep' && hs.HARVEST_SITES.some((h) => Math.hypot(h.x - x, h.z - z) < h.r + 3)) return false
  const h0 = hm.getTerrainHeight(x, z)
  for (let a = 0; a < 8; a++) {
    const px = x + Math.cos((a / 8) * Math.PI * 2) * 4
    const pz = z + Math.sin((a / 8) * Math.PI * 2) * 4
    if (!standable(px, pz)) return false
    if (Math.abs(hm.getTerrainHeight(px, pz) - h0) > 1.6) return false
  }
  return standable(x, z)
}

let seed = 424242
const rand = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}

/** Steps to walk from a to b on the 1u grid, or Infinity past `max`. */
function walkLen(a, b, max) {
  const gx0 = toG(a.x), gz0 = toG(a.z), tx = toG(b.x), tz = toG(b.z)
  const dist = new Map([[gz0 * n + gx0, 0]])
  const buckets = [[[gx0, gz0]]]
  const D = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]]
  for (let c = 0; c < Math.min(buckets.length, max * 10); c++) {
    for (const [x, z] of buckets[c] ?? []) {
      if (dist.get(z * n + x) !== c) continue
      if (Math.abs(x - tx) + Math.abs(z - tz) <= 1) return c / 10
      for (const [dx, dz, w] of D) {
        const nx = x + dx, nz = z + dz
        if (!ok(nx, nz) || (dist.get(nz * n + nx) ?? Infinity) <= c + w) continue
        dist.set(nz * n + nx, c + w)
        ;(buckets[c + w] ??= []).push([nx, nz])
      }
    }
  }
  return Infinity
}

const density = (x, z) => wilds.computeForestDensity(noise, river, x, z, [])
function habitatScore(kind, x, z) {
  if (kind === 'coast') return -Math.max(0, wm.getCoastDistance(x, z) - 14) * 0.25
  const d = density(x, z)
  return (kind === 'woods' ? d : -d) * 8
}

/** Straight, dry line (a pack strolls it without the path finder). */
function clearLine(ax, az, bx, bz) {
  const len = Math.hypot(bx - ax, bz - az)
  for (let t = 0; t <= len; t += 0.7) if (!standable(ax + ((bx - ax) * t) / len, az + ((bz - az) * t) / len)) return false
  return true
}
function planRoute(p) {
  const base = rand() * Math.PI * 2
  const out = []
  for (let i = 0; i < 4; i++) {
    const a = base + (Math.PI * 2 * i) / 4
    for (const r of [8, 6.5, 5, 3.5]) {
      const x = Math.round((p.x + Math.cos(a) * r) * 10) / 10
      const z = Math.round((p.z + Math.sin(a) * r) * 10) / 10
      const from = out.length ? out[out.length - 1] : [p.x, p.z]
      if (!clearLine(p.x, p.z, x, z) || !clearLine(from[0], from[1], x, z)) continue
      out.push([x, z])
      break
    }
  }
  return out
}

const packs = []
const grounds = []
let failed = 0
for (const [zid, specs] of Object.entries(PLAN)) {
  const zoneId = Number(zid)
  const ws = zones.WAYSTONES.find((w) => w.zoneId === zoneId)
  const spots = []
  for (let gz = -half + 20; gz < half - 20; gz += 6) {
    for (let gx = -half + 20; gx < half - 20; gx += 6) {
      const x = Math.round((gx + (rand() - 0.5) * 4) * 10) / 10
      const z = Math.round((gz + (rand() - 0.5) * 4) * 10) / 10
      if (bf.getDominantBiome(x, z) !== zoneId) continue
      const band = bandOf(zoneId, x, z)
      if (siteOk(zoneId, x, z, band)) spots.push({ x, z, band })
    }
  }
  const report = []
  specs.forEach((spec, si) => {
    let best = null
    for (const [gapToGround, need] of [[80, 4], [66, 4], [66, 3], [58, 3], [46, 3]]) {
      const options = []
      for (const c of spots) {
        if (!spec.bands.includes(c.band)) continue
        if (grounds.some((g) => Math.hypot(g.x - c.x, g.z - c.z) < gapToGround)) continue
        const around = spots.filter((s) => {
          const d = Math.hypot(s.x - c.x, s.z - c.z)
          return d >= 15 && d <= LOOP_R && spec.bands.includes(s.band) && !packs.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < PACK_GAP_MIN)
        })
        if (around.length < need) continue
        // One spot in each quarter (or third) of the ring, turned to the best fitting angle
        for (let turn = 0; turn < 4; turn++) {
          const loop = []
          for (let i = 0; i < need; i++) {
            const a = ((i + turn / 4) / need) * Math.PI * 2
            const tx = c.x + Math.cos(a) * 23, tz = c.z + Math.sin(a) * 23
            let pick = null, pd = 9
            for (const s of around) {
              const d = Math.hypot(s.x - tx, s.z - tz)
              if (d < pd) { pd = d; pick = s }
            }
            if (pick) loop.push(pick)
          }
          if (loop.length < need) continue
          const gaps = loop.map((p, i) => Math.hypot(p.x - loop[(i + 1) % need].x, p.z - loop[(i + 1) % need].z))
          if (Math.min(...gaps) < PACK_GAP_MIN || Math.max(...gaps) > PACK_GAP_MAX) continue
          const rank = spec.bands.indexOf(c.band)
          const score = habitatScore(spec.habitat, c.x, c.z) - rank * 6 - spec.near * Math.hypot(ws.x - c.x, ws.z - c.z) * 0.06 + rand()
          options.push({ c, loop, score })
        }
      }
      options.sort((a, b) => b.score - a.score)
      best = options.slice(0, 400).find((o) => o.loop.every((p, i) => {
        const q = o.loop[(i + 1) % o.loop.length]
        return walkLen(p, q, Math.hypot(p.x - q.x, p.z - q.z) * 1.35) < Infinity
      }))
      if (best) break
    }
    if (!best) {
      report.push(`${spec.theme}: NO ROOM`)
      failed++
      return
    }
    const id = `z${zoneId}_hunt_${si + 1}`
    const band = best.c.band
    grounds.push({ id, zoneId, theme: spec.theme, band, x: best.c.x, z: best.c.z, r: LOOP_R + 8 })
    best.loop.forEach((p, pi) => {
      const size = Math.max(3, spec.roster.length)
      const members = []
      for (let i = 0; i < size; i++) {
        for (let t = 0; t < 8; t++) {
          const a = (Math.PI * 2 * i) / size + rand() * 0.7 + t * 0.4
          const d = 1.8 + rand() * 2
          const mx = Math.round((p.x + Math.cos(a) * d) * 10) / 10
          const mz = Math.round((p.z + Math.sin(a) * d) * 10) / 10
          if (!standable(mx, mz)) continue
          members.push([spec.roster[i % spec.roster.length], mx, mz])
          break
        }
      }
      packs.push({ id: `${id}_${pi + 1}`, groundId: id, zoneId, band, x: p.x, z: p.z, members, route: planRoute(p) })
    })
    report.push(`${spec.theme} ${band} x${best.loop.length} @${best.c.x},${best.c.z}`)
  })
  console.log(`Z${zoneId} (${spots.length} spots): ${report.join(' | ')}`)
}

const lines = packs.map(
  (p) =>
    `  { id: '${p.id}', groundId: '${p.groundId}', zoneId: ${p.zoneId}, band: '${p.band}', x: ${p.x}, z: ${p.z}, members: [${p.members.map(([t, x, z]) => `['${t}', ${x}, ${z}]`).join(', ')}], route: ${JSON.stringify(p.route)} },`,
)
const out = `/* Auto-generated by scripts/plan-wild-packs.mjs — do not edit by hand. */
import type { EnemyType } from '@/game/types'

export interface WildPack {
  id: string
  /** Hunting ground this pack belongs to; its packs are listed in walking order. */
  groundId: string
  zoneId: number
  band: 'outer' | 'mid' | 'deep'
  x: number
  z: number
  /** [type, x, z] of each member (checked walkable by the planner). */
  members: Array<[EnemyType, number, number]>
  /** Waypoints the pack strolls between. */
  route: Array<[number, number]>
}

/** A loop of packs of one main monster, made to be farmed in circles. */
export interface HuntGround {
  id: string
  zoneId: number
  theme: EnemyType
  band: 'outer' | 'mid' | 'deep'
  x: number
  z: number
  r: number
}

export const HUNT_GROUNDS: HuntGround[] = [
${grounds.map((g) => `  { id: '${g.id}', zoneId: ${g.zoneId}, theme: '${g.theme}', band: '${g.band}', x: ${g.x}, z: ${g.z}, r: ${g.r} },`).join('\n')}
]

export const WILD_PACKS: WildPack[] = [
${lines.join('\n')}
]
`
if (failed) {
  console.error(`${failed} hunting ground(s) found no room; file not written`)
  process.exit(1)
}
fs.writeFileSync(new URL('../src/game/data/wildPacks.generated.ts', import.meta.url), out)
console.log(`wrote ${grounds.length} hunting grounds, ${packs.length} packs (${packs.reduce((s, p) => s + p.members.length, 0)} monsters)`)
