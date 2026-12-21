/**
 * Where a walker may NOT stand: cliff faces and deep water.
 *
 * A cliff works like a fence in both directions: nobody climbs it and nobody falls off it.
 * Short steep bumps (total rise under CLIFF_MIN_RELIEF) stay walkable, lava stays enterable
 * (it burns, but you can always walk back out), and bridge decks are always clear.
 *
 * The answer per 0.5u cell is a pure function of the terrain, so it is computed once on first
 * touch and remembered. Shared by collision.ts and `npm run world:check`.
 */
import { BRIDGE_W, WALKABLE_BRIDGES, WORLD_HALF } from '@/game/data/zones'
import {
  CALDERA_CENTER,
  getTempleBridgeDeckHeight,
  getTempleMoatBlock,
  getTerrainHeight,
} from '@/game/world/Heightmap'
import { getCoastDistance } from '@/game/world/worldMap'

/** Rise over run above which ground counts as steep. */
const CLIFF_SLOPE = 0.85
/** A steep face shorter than this (world units) is a step, not a cliff. */
const CLIFF_MIN_RELIEF = 1.4
/** Inside the crater, a taller allowance lets the 2u lava banks be climbed back out of. */
const LAVA_BANK_RELIEF = 2.7
/** Backstop only: the shoreline slide in collision.ts already stops walkers at -0.2. */
const DEEP_WATER_Y = -0.3
/** Feet clearance kept from a cliff edge. */
const EDGE_MARGIN = 0.4

const CELL = 0.5
const CELLS = Math.round((WORLD_HALF * 2) / CELL)
/** 0 = not computed yet, 1 = clear, 2 = blocked */
const cells = new Uint8Array(CELLS * CELLS)

const EPS = 0.65
const grad = { x: 0, z: 0, slope: 0 }
function sampleGradient(x: number, z: number): void {
  const gx = getTerrainHeight(x + EPS, z) - getTerrainHeight(x - EPS, z)
  const gz = getTerrainHeight(x, z + EPS) - getTerrainHeight(x, z - EPS)
  const len = Math.hypot(gx, gz)
  grad.x = len > 0 ? gx / len : 0
  grad.z = len > 0 ? gz / len : 0
  grad.slope = len / (2 * EPS)
}

/** Follows the slope up and down from a steep point and measures how tall the face is. */
function isCliffFace(x: number, z: number, minRelief: number): boolean {
  sampleGradient(x, z)
  if (grad.slope <= CLIFF_SLOPE) return false
  const ux = grad.x
  const uz = grad.z
  let hi = getTerrainHeight(x, z)
  let lo = hi
  for (const dir of [1, -1]) {
    let px = x
    let pz = z
    let vx = ux
    let vz = uz
    for (let i = 0; i < 14; i++) {
      px += vx * 0.5 * dir
      pz += vz * 0.5 * dir
      const h = getTerrainHeight(px, pz)
      if (h > hi) hi = h
      if (h < lo) lo = h
      if (hi - lo > minRelief) return true
      sampleGradient(px, pz)
      if (grad.slope < CLIFF_SLOPE * 0.6) break
      vx = grad.x
      vz = grad.z
    }
  }
  return false
}

function isCellBlocked(x: number, z: number): boolean {
  const i = Math.floor((x + WORLD_HALF) / CELL)
  const j = Math.floor((z + WORLD_HALF) / CELL)
  if (i < 0 || j < 0 || i >= CELLS || j >= CELLS) return true
  const k = j * CELLS + i
  if (cells[k] === 0) {
    const cx = (i + 0.5) * CELL - WORLD_HALF
    const cz = (j + 0.5) * CELL - WORLD_HALF
    const deep = getCoastDistance(cx, cz) < 16 && getTerrainHeight(cx, cz) < DEEP_WATER_Y
    const relief = Math.hypot(cx - CALDERA_CENTER.x, cz - CALDERA_CENTER.z) < 40 ? LAVA_BANK_RELIEF : CLIFF_MIN_RELIEF
    cells[k] = deep || isCliffFace(cx, cz, relief) ? 2 : 1
  }
  return cells[k] === 2
}

/** True on a walkable river bridge or one of the 3 temple bridges. */
export function isOnBridgeDeck(x: number, z: number): boolean {
  for (const b of WALKABLE_BRIDGES) {
    const dx = x - b.x
    const dz = z - b.z
    const sn = Math.sin(b.rot)
    const cs = Math.cos(b.rot)
    if (
      Math.abs(dx * sn + dz * cs) < b.len * 0.5 + 1.6 &&
      Math.abs(dx * cs - dz * sn) <= BRIDGE_W * 0.5 + 0.15
    ) {
      return true
    }
  }
  return getTempleBridgeDeckHeight(x, z) !== null
}

/** True when a walker's feet at (x, z) would be on a cliff face or in deep water. */
export function isGroundBlocked(x: number, z: number): boolean {
  if (isOnBridgeDeck(x, z)) return false
  return (
    isCellBlocked(x, z) ||
    isCellBlocked(x + EDGE_MARGIN, z) ||
    isCellBlocked(x - EDGE_MARGIN, z) ||
    isCellBlocked(x, z + EDGE_MARGIN) ||
    isCellBlocked(x, z - EDGE_MARGIN) ||
    getTempleMoatBlock(x, z) !== null
  )
}

/** Open ground big enough to walk away from, not a ledge halfway down a cliff. */
function hasRoom(x: number, z: number): boolean {
  const NEED = 120
  const seen = new Set<string>(['0,0'])
  const queue: Array<[number, number]> = [[0, 0]]
  for (let q = 0; q < queue.length; q++) {
    if (queue.length >= NEED) return true
    const [a, b] = queue[q]
    for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const key = `${a + da},${b + db}`
      if (seen.has(key)) continue
      seen.add(key)
      if (!isGroundBlocked(x + a + da, z + b + db)) queue.push([a + da, b + db])
    }
  }
  return false
}

/** Nearest open ground to a blocked point (after a teleport, spawn or shove), or null. */
export function findOpenGround(x: number, z: number): { x: number; z: number } | null {
  for (let r = 0.5; r <= 40; r += r < 8 ? 0.5 : 2) {
    const n = Math.max(8, Math.ceil(r * 5))
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const px = x + Math.cos(a) * r
      const pz = z + Math.sin(a) * r
      if (!isGroundBlocked(px, pz) && hasRoom(px, pz)) return { x: px, z: pz }
    }
  }
  return null
}
