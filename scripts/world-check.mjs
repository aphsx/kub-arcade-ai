/**
 * World integrity check — `npm run world:check`.
 *
 * Loads the real game modules (Heightmap, zones, river, walkable-height rules)
 * in Node and verifies, on the actual terrain:
 *   1. Every bridge spans the painted Great River channel (both ends on dry land, middle over water).
 *   2. Every authored gameplay anchor (zone spawns, waystones, boss/camp posts,
 *      shrines, extraction shrines, hub/home spawns, set-piece landmarks) is on
 *      dry, walkable ground inside the coast.
 *   3. Every authored anchor is reachable on foot from the Sunhaven hub.
 *   4. INFO: how strongly the river + bridges gate the north (zones 5-8).
 *      Cliff faces block both ways, and the Rift arena must be fully dry.
 *   5. Every monster (camps, lairs, wild packs from plan-wild-packs.mjs) is dry and reachable;
 *      no camp within 25u of a waystone.
 *   6. Every Harvest Site (data/harvestSites.ts) lays out all its slots on dry, walkable, off-road
 *      ground, and each slot is reachable on foot from the hub.
 *
 * `scripts/world-check.known.json` lists problems that already exist and are
 * scheduled to be fixed. Known problems are reported as KNOWN and do not fail
 * the run; any NEW problem fails it, and a known entry that no longer occurs is
 * reported as FIXED so it can be deleted from the list.
 *
 * Exit code 1 on any new FAIL. Env: WORLD_CHECK_STEP (grid step, default 1: cliff faces are only 2-3u thick).
 */
import fs from 'node:fs'
import { register } from 'node:module'

register('./lib/ts-alias-hooks.mjs', import.meta.url)

const STEP = Number(process.env.WORLD_CHECK_STEP ?? 1)
const WATER_LIMIT = -0.2
const KNOWN_PATH = new URL('./world-check.known.json', import.meta.url)

const harvest = await import('@/game/data/harvestSites')
const ground = await import('@/game/world/groundBlock')
const [zones, heightmap, biome, layout, riverMod, noiseMod, worldMap] = await Promise.all([
  import('@/game/data/zones'),
  import('@/game/world/Heightmap'),
  import('@/game/world/BiomeField'),
  import('@/game/world/worldLayout'),
  import('@/game/rendering/world/river'),
  import('@/game/rendering/world/noise'),
  import('@/game/world/worldMap'),
])

const river = riverMod.generateRiverPoints(noiseMod.createSeededNoise(noiseMod.SCATTER_SEED))
heightmap.setHeightmapRiver(river) // empty: the channel is part of the painted coastline now

const knownList = fs.existsSync(KNOWN_PATH) ? JSON.parse(fs.readFileSync(KNOWN_PATH, 'utf8')) : []
const known = new Set(knownList)
const problems = new Map() // key -> message
const oks = []
const infos = []
const warns = []
const problem = (key, msg) => problems.set(key, msg)

// ---------------------------------------------------------------- walkability
function onRiverBridge(x, z) {
  for (const b of zones.WALKABLE_BRIDGES) {
    const dx = x - b.x
    const dz = z - b.z
    const sn = Math.sin(b.rot)
    const cs = Math.cos(b.rot)
    const along = dx * sn + dz * cs
    const across = dx * cs - dz * sn
    if (Math.abs(along) < b.len * 0.5 + 0.4 && Math.abs(across) < zones.BRIDGE_W / 2 + 1.2) return true
  }
  return false
}

/** Why (x,z) cannot be stood on, or null. `bridges:false` removes the 3 river bridges. */
function blockedReason(x, z, { bridges = true } = {}) {
  const onBridge = onRiverBridge(x, z)
  if (onBridge) return bridges ? null : 'river bridge removed'
  if (worldMap.getCoastDistance(x, z) < 2) return 'outside coast boundary (sea / channel)'
  // getWalkableHeight includes temple bridges/dais and the Wyvern altar dais.
  if (heightmap.getWalkableHeight(x, z) < WATER_LIMIT) return 'under water (ocean / river bed)'
  if (heightmap.getCalderaLavaDepth(x, z) > 0.35) return 'in lava'
  if (heightmap.getTempleMoatBlock(x, z)) return 'in temple moat'
  if (ground.isGroundBlocked(x, z)) return 'on a cliff face'
  return null
}

// -------------------------------------------------------------------- anchors
const anchors = []
const add = (kind, name, x, z) => anchors.push({ kind, name, x, z })

for (const zn of zones.ZONES) add('zone spawn', `Z${zn.id} ${zn.name}`, zn.spawn.x, zn.spawn.z)
for (const ws of zones.WAYSTONES) add('waystone', ws.id, ws.x, ws.z)
for (const sh of zones.SHRINES_OF_POWER) add('shrine', sh.id, sh.x, sh.z)
for (const ex of zones.EXTRACTION_SHRINES) add('extraction', ex.id, ex.x, ex.z)
add('hub spawn', 'HUB_SPAWN', zones.HUB_SPAWN.x, zones.HUB_SPAWN.z)
add('home spawn', 'HOME_SPAWN', zones.HOME_SPAWN.x, zones.HOME_SPAWN.z)
const seenPost = new Set()
for (const e of zones.AUTHORED_BOSS_AND_CAMP_SPAWNS) {
  const key = `${e.homeX},${e.homeZ}`
  if (seenPost.has(key)) continue
  seenPost.add(key)
  add('authored enemy post', `${e.type}@${e.homeX},${e.homeZ}`, e.homeX, e.homeZ)
}
for (const v of zones.VISTAS) add('vista', v.id, v.x, v.z)
for (const sg of zones.SIGNPOSTS) add('signpost', sg.id, sg.x, sg.z)
for (const [id, p] of Object.entries(layout.LANDMARKS)) add('landmark', id, p.x, p.z)

// The temple centre is a sanctum island ringed by a moat; it is only checked for reachability.
const TEMPLE_ISLAND = (a) => a.name === 'ws_ruins' || a.name === 'temple'

// 1) every bridge spans the channel: both ends on dry land, the middle over water
for (const b of layout.BRIDGE_SITES) {
  const sn = Math.sin(b.rot)
  const cs = Math.cos(b.rot)
  const at = (t) => worldMap.getCoastDistance(b.x + sn * t, b.z + cs * t)
  const e = b.len * 0.5 + 2
  const endA = at(-e)
  const endB = at(e)
  const mid = at(0)
  if (endA < 1 || endB < 1) {
    problem(`bridge|${b.id}|ends`, `bridge ${b.id}: an end does not reach dry land (coast distance ${endA.toFixed(1)} / ${endB.toFixed(1)})`)
  } else if (mid > -2) {
    problem(`bridge|${b.id}|mid`, `bridge ${b.id}: the middle is not over water (coast distance ${mid.toFixed(1)})`)
  } else oks.push(`bridge ${b.id}${b.broken ? ' (collapsed)' : ''} spans the channel (ends ${endA.toFixed(1)} / ${endB.toFixed(1)}u, middle ${mid.toFixed(1)}u)`)
}

// 2) authored anchors on walkable ground
let standable = 0
for (const a of anchors) {
  const why = blockedReason(a.x, a.z)
  if (why && !TEMPLE_ISLAND(a)) {
    problem(`${a.kind}|${a.name}|${why}`, `${a.kind} "${a.name}" at (${a.x}, ${a.z}): ${why}`)
  } else standable += 1
}
oks.push(`${standable}/${anchors.length} authored anchors stand on walkable ground`)

// -------------------------------------------------------------- flood fill
function flood(startX, startZ, bridges) {
  const half = zones.WORLD_HALF
  const n = Math.floor((half * 2) / STEP) + 1
  const toW = (g) => -half + g * STEP
  const toG = (v) => Math.round((v + half) / STEP)
  const seen = new Uint8Array(n * n)
  const walk = new Int8Array(n * n).fill(-1)
  const ok = (gx, gz) => {
    if (gx < 0 || gz < 0 || gx >= n || gz >= n) return false
    const i = gz * n + gx
    if (walk[i] === -1) walk[i] = blockedReason(toW(gx), toW(gz), { bridges }) === null ? 1 : 0
    return walk[i] === 1
  }
  const sx = toG(startX)
  const sz = toG(startZ)
  if (!ok(sx, sz)) return { started: false }
  const stack = [[sx, sz]]
  seen[sz * n + sx] = 1
  while (stack.length) {
    const [gx, gz] = stack.pop()
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = gx + dx
      const nz = gz + dz
      if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue
      const i = nz * n + nx
      if (seen[i] || !ok(nx, nz)) continue
      seen[i] = 1
      stack.push([nx, nz])
    }
  }
  return { started: true, seen, n, toG }
}

/** Anchors sit between grid points: accept any reached cell within 2 cells. */
const isReached = (f, a) => {
  const cx = f.toG(a.x)
  const cz = f.toG(a.z)
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const gx = cx + dx
      const gz = cz + dz
      if (gx >= 0 && gz >= 0 && gx < f.n && gz < f.n && f.seen[gz * f.n + gx]) return true
    }
  }
  return false
}

const hub = { x: zones.HUB_SPAWN.x, z: zones.HUB_SPAWN.z }
const full = flood(hub.x, hub.z, true)
if (!full.started) {
  problem('hub|HUB_SPAWN|not walkable', 'hub spawn itself is not walkable — reachability cannot be checked')
} else {
  let reached = 0
  for (const a of anchors) {
    if (isReached(full, a)) reached += 1
    else problem(`${a.kind}|${a.name}|unreachable`, `${a.kind} "${a.name}" at (${a.x}, ${a.z}) is NOT reachable on foot from the hub`)
  }
  oks.push(`${reached}/${anchors.length} authored anchors reachable from the hub (grid step ${STEP})`)

  const cut = flood(hub.x, hub.z, false)
  const north = anchors.filter((a) => {
    const id = biome.getDominantBiome(a.x, a.z)
    return id >= 5 && a.kind !== 'landmark'
  })
  const gated = north.filter((a) => !isReached(cut, a))
  const leaked = north.filter((a) => isReached(cut, a))
  infos.push(`channel gate: ${gated.length}/${north.length} anchors in zones 5-8 are unreachable without a bridge`)
  if (leaked.length) {
    infos.push(`river gate leaks (reachable without a bridge): ${leaked.map((a) => a.name).join(', ')}`)
  }
}

// Rift arena: only reachable by portal, so it must be fully clear on its own
{
  const { x: rx, z: rz, r: rr } = layout.RIFT_ISLE
  let blocked = 0
  for (let x = -rr; x <= rr; x++) {
    for (let z = -rr; z <= rr; z++) {
      if (Math.hypot(x, z) <= rr - 1.5 && ground.isGroundBlocked(rx + x, rz + z)) blocked += 1
    }
  }
  if (blocked) problem('rift|arena|blocked', `rift arena: ${blocked} spots are under water or on a cliff`)
  else oks.push('rift arena is dry, flat ground')
}

// 5) every monster stands on dry ground the player can walk to: camps, lairs, wild packs
{
  let n = 0
  for (const e of zones.FRONTIER_ENEMY_SPAWNS) {
    n += 1
    const why = blockedReason(e.x, e.z)
    const name = `${e.type}@${e.x},${e.z}`
    if (why) problem(`monster|${name}|${why}`, `monster ${name}: ${why}`)
    else if (full.started && !isReached(full, e)) problem(`monster|${name}|unreachable`, `monster ${name} is not reachable on foot from the hub`)
  }
  for (const c of [...zones.WORLD_CAMPS, ...zones.BOSS_LAIRS]) {
    if (blockedReason(c.x, c.z)) problem(`camp|${c.id}|blocked`, `camp ${c.id} at (${c.x}, ${c.z}): ${blockedReason(c.x, c.z)}`)
    for (const w of zones.WAYSTONES) {
      if (Math.hypot(w.x - c.x, w.z - c.z) < 25) problem(`camp|${c.id}|waystone`, `camp ${c.id} is within 25u of waystone ${w.id}`)
    }
  }
  oks.push(`${n} monsters (${zones.WORLD_CAMPS.length} camps, ${zones.BOSS_LAIRS.length} lairs) stand on reachable ground`)
}

// 6) harvest sites: every slot laid out, dry and reachable
{
  let slotCount = 0
  for (const s of harvest.HARVEST_SITES) {
    const slots = harvest.getSiteSlots(s)
    slotCount += slots.length
    if (slots.length < s.slots) problem(`harvest|${s.id}|slots`, `harvest site ${s.id}: only ${slots.length}/${s.slots} slots fit on dry off-road ground`)
    if (slots.length < s.active) problem(`harvest|${s.id}|active`, `harvest site ${s.id}: fewer slots than active nodes`)
    slots.forEach((p, i) => {
      if (blockedReason(p.x, p.z)) problem(`harvest|${s.id}|slot${i}`, `harvest site ${s.id} slot ${i} (${p.x}, ${p.z}) is not walkable`)
      else if (!isReached(full, { x: p.x, z: p.z })) problem(`harvest|${s.id}|reach${i}`, `harvest site ${s.id} slot ${i} (${p.x}, ${p.z}) is not reachable on foot from the hub`)
    })
  }
  oks.push(`${harvest.HARVEST_SITES.length} harvest sites, ${slotCount} slots laid out`)
}

// --------------------------------------------------------------------- report
const newFails = []
const knownHits = []
for (const [key, msg] of problems) (known.has(key) ? knownHits : newFails).push(msg)
const fixed = knownList.filter((k) => !problems.has(k))

console.log(`World gen version: ${layout.WORLD_GEN_VERSION}  (grid step ${STEP})`)
for (const m of oks) console.log(`  OK     ${m}`)
for (const m of infos) console.log(`  INFO   ${m}`)
for (const m of warns) console.log(`  WARN   ${m}`)
for (const m of knownHits) console.log(`  KNOWN  ${m}`)
for (const k of fixed) console.log(`  FIXED  "${k}" no longer occurs — remove it from scripts/world-check.known.json`)
for (const m of newFails) console.log(`  FAIL   ${m}`)
console.log(
  newFails.length
    ? `\n${newFails.length} new problem(s) found.`
    : `\nWorld check passed (${knownHits.length} known problem(s) still open).`,
)
process.exit(newFails.length ? 1 : 0)
