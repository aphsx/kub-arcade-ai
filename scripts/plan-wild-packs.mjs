/**
 * Hunting ground planner — `npm run world:plan-packs`.
 *
 * Lays out the wild packs between the authored camps (data/zones.ts WORLD_CAMPS) as hunting
 * grounds on the real terrain and writes src/game/data/wildPacks.generated.ts. Rules
 * (docs/world/biome-placement.md 5):
 *   - a ground = one kind of monster scattered over a ~30u field in singles, pairs and small
 *     groups, by its habits (data/wildHabits.ts); a few loners live in the empty country between
 *   - inside its own zone, dry, flat enough, and reachable on foot from the hub
 *   - >= 30u from waystones, zone spawns, camps and boss lairs; off the roads (>= 6u)
 *   - every group gets an uneven route to wander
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
const habits = await import('@/game/data/wildHabits')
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
 * Hunting grounds per zone: which monster, how deep, in what country. Group sizes, room and
 * roaming come from its habits (data/wildHabits.ts). `with` adds kin of the same tribe, which
 * never lead a group. `near` 1 leans towards the waystone, 0 does not care.
 */
const PLAN = {
  1: [
    { theme: 'forest_wolf', bands: ['outer', 'mid'], near: 1, habitat: 'woods' },
    { theme: 'goblin', with: ['goblin', 'goblin_archer'], bands: ['mid', 'outer'], near: 1, habitat: 'open' },
    { theme: 'forest_wolf', bands: ['deep', 'mid'], near: 0, habitat: 'woods' },
    { theme: 'goblin', with: ['goblin_archer', 'goblin'], bands: ['deep'], near: 0, habitat: 'open' },
  ],
  2: [
    { theme: 'tideclaw_crab', bands: ['outer', 'mid'], near: 1, habitat: 'coast' },
    { theme: 'smuggler_marauder', bands: ['mid', 'deep'], near: 1, habitat: 'open' },
    { theme: 'smuggler_marauder', bands: ['deep'], near: 0, habitat: 'open' },
  ],
  3: [
    { theme: 'rootwoken_skeleton', bands: ['outer', 'mid'], near: 1, habitat: 'open' },
    { theme: 'jungle_spider', bands: ['mid', 'deep'], near: 1, habitat: 'woods' },
    { theme: 'moss_golem', bands: ['deep'], near: 0, habitat: 'woods' },
  ],
  4: [
    { theme: 'dune_scorpion', bands: ['outer', 'mid'], near: 1, habitat: 'open' },
    { theme: 'sunscarred_mummy', bands: ['mid', 'deep'], near: 1, habitat: 'open' },
    { theme: 'sunscarred_mummy', bands: ['deep'], near: 0, habitat: 'open' },
  ],
  5: [
    { theme: 'crystal_stalker', bands: ['outer', 'mid'], near: 1, habitat: 'open' },
    { theme: 'stone_golem', bands: ['mid', 'deep'], near: 1, habitat: 'open' },
    { theme: 'crystal_stalker', bands: ['deep'], near: 0, habitat: 'open' },
  ],
  6: [
    { theme: 'frostfang_wolf', bands: ['outer', 'mid'], near: 1, habitat: 'open' },
    { theme: 'frostfang_wolf', bands: ['mid', 'deep'], near: 0, habitat: 'woods' },
    { theme: 'glacial_yeti', bands: ['deep', 'mid', 'outer'], near: 0, habitat: 'open' },
  ],
  7: [
    { theme: 'flame_drake', bands: ['outer', 'mid'], near: 1, habitat: 'open' },
    { theme: 'ash_templar', bands: ['mid', 'deep'], near: 1, habitat: 'open' },
    { theme: 'ash_templar', bands: ['deep'], near: 0, habitat: 'open' },
  ],
  8: [
    { theme: 'void_wraith', bands: ['outer', 'mid'], near: 1, habitat: 'woods' },
    { theme: 'blighted_knight', bands: ['mid', 'deep'], near: 1, habitat: 'open' },
    { theme: 'blighted_knight', bands: ['deep'], near: 0, habitat: 'open' },
  ],
}
const FIELD_R = 30
/** Loners between the grounds, so empty country is not dead: at most this many per zone, this far from any other home. */
const STRAYS_PER_ZONE = 5
const STRAY_CLEAR = 42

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
/** An uneven walk around home: each leg is a straight, dry line. */
function planRoute(p, roam) {
  const base = rand() * Math.PI * 2
  const out = []
  for (let i = 0; i < 5; i++) {
    const a = base + (Math.PI * 2 * (i + (rand() - 0.5) * 0.7)) / 5
    const want = roam * (0.45 + rand() * 0.55)
    for (const k of [1, 0.75, 0.5, 0.3]) {
      const x = Math.round((p.x + Math.cos(a) * want * k) * 10) / 10
      const z = Math.round((p.z + Math.sin(a) * want * k) * 10) / 10
      const from = out.length ? out[out.length - 1] : [p.x, p.z]
      if (!clearLine(p.x, p.z, x, z) || !clearLine(from[0], from[1], x, z)) continue
      out.push([x, z])
      break
    }
  }
  return out
}

/** Mates stand loosely around the first one, never in a ring. */
function placeMembers(p, types, spread) {
  const out = [[types[0], p.x, p.z]]
  for (const type of types.slice(1)) {
    for (let t = 0; t < 40; t++) {
      const a = rand() * Math.PI * 2
      const d = 1.8 + rand() * (spread - 1.8)
      const x = Math.round((p.x + Math.cos(a) * d) * 10) / 10
      const z = Math.round((p.z + Math.sin(a) * d) * 10) / 10
      if (!standable(x, z) || out.some((m) => Math.hypot(m[1] - x, m[2] - z) < 1.8)) continue
      out.push([type, x, z])
      break
    }
  }
  return out
}

const packs = []
const strayJobs = []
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
    const habit = habits.wildHabit(spec.theme)
    const sizes = []
    for (let left = habit.count, i = 0; left > 0; i++) {
      const size = Math.min(left, habit.groups[i % habit.groups.length])
      sizes.push(size)
      left -= size
    }
    let best = null
    for (const [gapToGround, share] of [[80, 1], [68, 1], [68, 0.8], [60, 0.7]]) {
      const need = Math.ceil(sizes.length * share)
      const options = []
      for (const c of spots) {
        if (!spec.bands.includes(c.band)) continue
        if (grounds.some((g) => Math.hypot(g.x - c.x, g.z - c.z) < gapToGround)) continue
        const field = spots.filter((s) => Math.hypot(s.x - c.x, s.z - c.z) <= FIELD_R && spec.bands.includes(s.band))
        if (field.length < need) continue
        const rank = spec.bands.indexOf(c.band)
        options.push({ c, field, score: habitatScore(spec.habitat, c.x, c.z) - rank * 6 - spec.near * Math.hypot(ws.x - c.x, ws.z - c.z) * 0.06 + rand() })
      }
      options.sort((a, b) => b.score - a.score)
      for (const o of options.slice(0, 200)) {
        // Scatter the groups: any free spot will do, with uneven room between them
        const homes = []
        const pool = o.field.map((s) => ({ s, k: rand() })).sort((a, b) => a.k - b.k)
        for (const { s } of pool) {
          if (homes.length >= sizes.length) break
          const room = habit.gap * (0.85 + rand() * 0.45)
          if (homes.some((h) => Math.hypot(h.x - s.x, h.z - s.z) < room)) continue
          if (packs.some((h) => Math.hypot(h.x - s.x, h.z - s.z) < 24)) continue
          homes.push(s)
        }
        if (homes.length < need) continue
        // Walking order: once around the middle
        homes.sort((a, b) => Math.atan2(a.z - o.c.z, a.x - o.c.x) - Math.atan2(b.z - o.c.z, b.x - o.c.x))
        const linked = homes.every((p, i) => {
          const q = homes[(i + 1) % homes.length]
          return walkLen(p, q, Math.hypot(p.x - q.x, p.z - q.z) * 1.5 + 4) < Infinity
        })
        if (!linked) continue
        best = { c: o.c, homes }
        break
      }
      if (best) break
    }
    if (!best) {
      report.push(`${spec.theme}: NO ROOM`)
      failed++
      return
    }
    const id = `z${zoneId}_hunt_${si + 1}`
    const band = best.c.band
    grounds.push({ id, zoneId, theme: spec.theme, band, x: best.c.x, z: best.c.z, r: FIELD_R + 8 })
    let kin = 0
    best.homes.forEach((p, pi) => {
      const types = [spec.theme]
      while (types.length < sizes[pi]) types.push(spec.with ? spec.with[kin++ % spec.with.length] : spec.theme)
      packs.push({ id: `${id}_${pi + 1}`, groundId: id, zoneId, band, x: p.x, z: p.z, members: placeMembers(p, types, habit.spread), route: planRoute(p, habit.roam) })
    })
    report.push(`${spec.theme} ${band} ${best.homes.length} groups @${best.c.x},${best.c.z}`)
  })
  strayJobs.push({ zoneId, specs, spots })
  console.log(`Z${zoneId} (${spots.length} spots): ${report.join(' | ')}`)
}

// Loners go last, into whatever country is still empty
for (const { zoneId, specs, spots } of strayJobs) {
  const kinds = [...new Set(specs.map((s) => s.theme))]
  const homes = [...packs, ...zones.AUTHORED_BOSS_AND_CAMP_SPAWNS.map((s) => ({ x: s.homeX, z: s.homeZ }))]
  let placed = 0
  for (const { s } of spots.map((s) => ({ s, k: rand() })).sort((a, b) => a.k - b.k)) {
    if (placed >= STRAYS_PER_ZONE) break
    if (homes.some((h) => Math.hypot(h.x - s.x, h.z - s.z) < STRAY_CLEAR)) continue
    // The kind whose hunting ground is nearest: a straggler from there
    const near = grounds.filter((g) => g.zoneId === zoneId).sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0]
    const type = near?.theme ?? kinds[0]
    if (type === 'tideclaw_crab' && wm.getCoastDistance(s.x, s.z) > 45) continue
    placed++
    homes.push(s)
    packs.push({ id: `z${zoneId}_stray_${placed}`, groundId: '', zoneId, band: s.band, x: s.x, z: s.z, members: [[type, s.x, s.z]], route: planRoute(s, habits.wildHabit(type).roam) })
  }
}

const lines = packs.map(
  (p) =>
    `  { id: '${p.id}', groundId: '${p.groundId}', zoneId: ${p.zoneId}, band: '${p.band}', x: ${p.x}, z: ${p.z}, members: [${p.members.map(([t, x, z]) => `['${t}', ${x}, ${z}]`).join(', ')}], route: ${JSON.stringify(p.route)} },`,
)
const out = `/* Auto-generated by scripts/plan-wild-packs.mjs — do not edit by hand. */
import type { EnemyType } from '@/game/types'

export interface WildPack {
  id: string
  /** Hunting ground this pack belongs to (packs are listed in walking order); '' for a loner between grounds. */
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

/** A field where one kind of monster lives, made to be farmed in circles. */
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
