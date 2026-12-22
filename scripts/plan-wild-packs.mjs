/**
 * Wild pack planner — `node scripts/plan-wild-packs.mjs`.
 *
 * Lays out the roaming monster packs between the authored camps (data/zones.ts WORLD_CAMPS)
 * on the real terrain and writes src/game/data/wildPacks.generated.ts. Rules
 * (docs/world/biome-placement.md):
 *   - inside the pack's own zone, dry, flat enough, and reachable on foot from the hub
 *   - >= 30u from waystones, zone spawns, camps and boss lairs; >= 26u from other packs
 *   - off the roads (>= 6u) and out of the Sunhaven safe ring
 *   - depth band from the zone waystone (Zone 1: from the town wall); outer packs are few and weak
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
hm.setHeightmapRiver(riverMod.generateRiverPoints(noiseMod.createSeededNoise(noiseMod.SCATTER_SEED)))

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
/** Packs per zone, and the roster of each band (outer never has the bruiser). */
const PLAN = {
  1: { count: 6, outer: [], mid: ['goblin', 'goblin_archer', 'forest_wolf'], deep: ['goblin', 'goblin_archer', 'forest_wolf', 'chieftain'] },
  2: { count: 11, outer: ['tideclaw_crab'], mid: ['tideclaw_crab', 'smuggler_marauder'], deep: ['smuggler_marauder', 'tideclaw_crab', 'smuggler_marauder'] },
  3: { count: 13, outer: ['rootwoken_skeleton'], mid: ['rootwoken_skeleton', 'jungle_spider'], deep: ['rootwoken_skeleton', 'jungle_spider', 'moss_golem'] },
  4: { count: 11, outer: ['dune_scorpion'], mid: ['dune_scorpion', 'sunscarred_mummy'], deep: ['dune_scorpion', 'sunscarred_mummy', 'sunscarred_mummy'] },
  5: { count: 12, outer: ['crystal_stalker'], mid: ['crystal_stalker', 'stone_golem'], deep: ['stone_golem', 'crystal_stalker', 'stone_golem'] },
  6: { count: 11, outer: ['frostfang_wolf'], mid: ['frostfang_wolf'], deep: ['frostfang_wolf', 'glacial_yeti'], wolfPack: true },
  7: { count: 13, outer: ['flame_drake'], mid: ['flame_drake', 'ash_templar'], deep: ['ash_templar', 'flame_drake', 'ash_templar'] },
  8: { count: 14, outer: ['void_wraith'], mid: ['void_wraith', 'blighted_knight'], deep: ['blighted_knight', 'void_wraith', 'void_wraith'] },
}
const MAX_OUTER = 2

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

const packs = []
for (const [zid, plan] of Object.entries(PLAN)) {
  const zoneId = Number(zid)
  const cands = []
  for (let gz = -half + 20; gz < half - 20; gz += 9) {
    for (let gx = -half + 20; gx < half - 20; gx += 9) {
      const x = Math.round((gx + (rand() - 0.5) * 7) * 10) / 10
      const z = Math.round((gz + (rand() - 0.5) * 7) * 10) / 10
      if (bf.getDominantBiome(x, z) !== zoneId) continue
      const band = bandOf(zoneId, x, z)
      if (plan[band].length === 0) continue
      if (!siteOk(zoneId, x, z, band)) continue
      cands.push({ x, z, band, k: rand() })
    }
  }
  cands.sort((a, b) => a.k - b.k)
  const mine = []
  let outer = 0
  // Spread: first pass with wide spacing, relax only if the zone cannot fit its count
  for (const spacing of [48, 38, 30, 26]) {
    for (const c of cands) {
      if (mine.length >= plan.count) break
      if (c.band === 'outer' && outer >= MAX_OUTER) continue
      if (mine.some((m) => Math.hypot(m.x - c.x, m.z - c.z) < spacing)) continue
      if (packs.some((m) => Math.hypot(m.x - c.x, m.z - c.z) < 26)) continue
      mine.push(c)
      if (c.band === 'outer') outer++
    }
    if (mine.length >= plan.count) break
  }
  for (const c of mine) {
    const roster = plan[c.band]
    const size = c.band === 'outer' ? 2 : plan.wolfPack && c.band === 'mid' ? 4 : c.band === 'deep' ? 3 : 2 + (rand() < 0.5 ? 1 : 0)
    const members = []
    for (let i = 0; i < size; i++) {
      for (let t = 0; t < 8; t++) {
        const a = (Math.PI * 2 * i) / size + rand() * 0.7 + t * 0.4
        const d = 1.8 + rand() * 2.2
        const mx = Math.round((c.x + Math.cos(a) * d) * 10) / 10
        const mz = Math.round((c.z + Math.sin(a) * d) * 10) / 10
        if (!standable(mx, mz)) continue
        const type = c.band === 'outer' ? roster[0] : roster[Math.floor(rand() * roster.length)]
        members.push([type, mx, mz])
        break
      }
    }
    packs.push({ zoneId, band: c.band, x: c.x, z: c.z, members })
  }
  const by = { outer: 0, mid: 0, deep: 0 }
  for (const m of mine) by[m.band]++
  console.log(`Z${zoneId}: ${mine.length}/${plan.count} packs (outer ${by.outer}, mid ${by.mid}, deep ${by.deep}) from ${cands.length} candidate spots`)
}

const lines = packs.map(
  (p) =>
    `  { zoneId: ${p.zoneId}, band: '${p.band}', x: ${p.x}, z: ${p.z}, members: [${p.members.map(([t, x, z]) => `['${t}', ${x}, ${z}]`).join(', ')}] },`,
)
const out = `/* Auto-generated by scripts/plan-wild-packs.mjs — do not edit by hand. */
import type { EnemyType } from '@/game/types'

export interface WildPack {
  zoneId: number
  band: 'outer' | 'mid' | 'deep'
  x: number
  z: number
  /** [type, x, z] of each member (checked walkable by the planner). */
  members: Array<[EnemyType, number, number]>
}

export const WILD_PACKS: WildPack[] = [
${lines.join('\n')}
]
`
fs.writeFileSync(new URL('../src/game/data/wildPacks.generated.ts', import.meta.url), out)
console.log(`wrote ${packs.length} packs (${packs.reduce((s, p) => s + p.members.length, 0)} monsters)`)
