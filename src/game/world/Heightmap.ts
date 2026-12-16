import * as THREE from 'three'
import { BRIDGE_W, BRIDGES, TOWN_CENTER, WORLD_HALF } from '@/game/data/zones'
import type { RiverPoint } from '@/game/types'

let activeRiver: RiverPoint[] = []

/**
 * Registers the exact generated river spline so Heightmap carves the REAL riverbed
 * continuously beneath all 3 bridges (no fake sine-wave mismatch or dirt dams).
 */
export function setHeightmapRiver(river: RiverPoint[]): void {
  activeRiver = river
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function exactRiverDistance(x: number, z: number): { dist: number; hw: number } {
  if (activeRiver.length === 0 || z < -46 || z > 22) {
    return { dist: 99, hw: 3.5 }
  }
  let bestD2 = Infinity
  let bestHw = 3.5
  for (let i = 0; i < activeRiver.length; i += 2) {
    const p = activeRiver[i]
    const dx = x - p.x
    const dz = z - p.z
    const d2 = dx * dx + dz * dz
    if (d2 < bestD2) {
      bestD2 = d2
      bestHw = p.hw
    }
  }
  return { dist: Math.sqrt(bestD2), hw: bestHw }
}

/**
 * Authored deterministic heightmap for the 320x320 Verdant Realms frontier.
 * - Sunhaven Citadel (x in [-28, 28], z in [58, 114]): flat y = 0.
 * - Riverbed: carved to y = -1.65 along the EXACT river spline (flows continuously under all bridges!).
 * - Bridge approaches: banks smoothly taper to y = 0.05 right at bridge ends.
 */
export function getTerrainHeight(x: number, z: number): number {
  // 1. Sunhaven Citadel flat plateau
  const townDx = Math.max(0, Math.abs(x - TOWN_CENTER.x) - 26)
  const townDz = Math.max(0, Math.abs(z - TOWN_CENTER.z) - 26)
  const townDist = Math.hypot(townDx, townDz)
  const townMask = smoothstep(0, 14, townDist)
  if (townMask <= 0.001) return 0

  // Base gentle rolling hills
  const hills =
    (Math.sin(x * 0.032) * Math.cos(z * 0.032) * 1.2 +
      Math.sin(x * 0.075 + z * 0.06) * 0.38 +
      0.9) *
    0.65

  let h = hills

  // 2. Zone 3: Ironcrag Highlands terraced elevation
  if (x > 26 && z < -6) {
    const z3Mask = smoothstep(26, 56, x) * smoothstep(-6, -34, z)
    const ridge = smoothstep(45, 145, Math.hypot(x - 36, z + 16))
    h += z3Mask * (1.8 + ridge * 6.2)
  }

  // 3. Zone 4: Ashen Caldera crater rim + flat boss arena (-6, -108)
  const caldDist = Math.hypot(x + 6, z + 108)
  if (caldDist < 58) {
    const arenaFlat = smoothstep(24, 34, caldDist)
    const rim = Math.exp(-Math.pow((caldDist - 40) / 11, 2)) * 8.0
    const baseArena = 0.4
    h = baseArena * (1 - arenaFlat) + (h + rim) * arenaFlat
    const lavaL = smoothstep(14, 5, Math.hypot(x + 34, z + 92))
    const lavaR = smoothstep(14, 5, Math.hypot(x - 22, z + 96))
    h -= Math.max(lavaL, lavaR) * 1.35
  }

  // 4. Zone 5: The Obsidian Frontier dark ridges
  if (x < -38 && z < -8) {
    const z5Mask = smoothstep(-38, -68, x) * smoothstep(-8, -32, z)
    const ridgeNoise = Math.abs(Math.sin(x * 0.055 - z * 0.045)) * 4.0
    const keepFlat = smoothstep(12, 24, Math.hypot(x + 118, z + 98))
    h += z5Mask * (1.0 + ridgeNoise * keepFlat)
  }

  // 5. Zone 2: Whispering Ruins flat temple + sunken northern marsh
  const ruinDist = Math.hypot(x + 98, z - 56)
  if (ruinDist < 26) {
    const rf = smoothstep(14, 24, ruinDist)
    h = h * rf + 0.1 * (1 - rf)
  }
  if (x < -46 && x > -136 && z > -10 && z < 28) {
    const marsh =
      smoothstep(-46, -68, x) * smoothstep(-136, -112, x) * smoothstep(-10, 4, z) * smoothstep(28, 16, z)
    h = h * (1 - marsh) + -0.15 * marsh
  }

  // 6. World edge rim rise
  const edge = Math.max(Math.abs(x), Math.abs(z))
  h += smoothstep(WORLD_HALF - 22, WORLD_HALF, edge) * 5.0

  // Apply Sunhaven flattening
  h *= townMask

  // 7. Exact river valley & continuous riverbed (NEVER dammed at bridges!)
  const { dist, hw } = exactRiverDistance(x, z)
  if (dist < hw + 11) {
    // Flatten riverbanks gently to ~0.08 near water so bridges connect cleanly to banks
    const bankFlatten = smoothstep(hw + 11, hw + 2.5, dist)
    h = h * (1 - bankFlatten) + 0.08 * bankFlatten

    // Carve riverbed down to -1.65 right under the water surface (-0.32)
    const channel = smoothstep(hw + 2.4, Math.max(0.5, hw - 1.2), dist)
    h = h * (1 - channel) + -1.65 * channel
  }

  return h
}

/**
 * Returns walkable surface Y for player/enemies: lifts smoothly onto bridge decks
 * when crossing over the carved riverbed!
 */
export function getWalkableHeight(x: number, z: number): number {
  for (const b of BRIDGES) {
    const dx = x - b.x
    const dz = z - b.z
    const sn = Math.sin(b.rot)
    const cs = Math.cos(b.rot)
    const along = dx * sn + dz * cs
    const across = dx * cs - dz * sn
    if (Math.abs(along) < 7.2 && Math.abs(across) < BRIDGE_W / 2 + 1.2) {
      const t = Math.max(-0.5, Math.min(0.5, along / 14))
      return 0.24 + 0.3 * (1 - 4 * t * t)
    }
  }
  return getTerrainHeight(x, z)
}

/**
 * Fast 14-step raymarch + 4-step binary refinement against getTerrainHeight(x, z).
 */
export function raymarchTerrain(ray: THREE.Ray, out: THREE.Vector3): boolean {
  if (ray.direction.y >= -0.01) {
    const t = -ray.origin.y / Math.min(-0.01, ray.direction.y)
    out.copy(ray.origin).addScaledVector(ray.direction, Math.max(0, t))
    out.y = getTerrainHeight(out.x, out.z)
    return true
  }

  const tMax = Math.min(260, (ray.origin.y + 8) / -ray.direction.y)
  const steps = 14
  let prevT = 0
  let hitT = tMax

  for (let i = 1; i <= steps; i++) {
    const t = (i / steps) * tMax
    const px = ray.origin.x + ray.direction.x * t
    const py = ray.origin.y + ray.direction.y * t
    const pz = ray.origin.z + ray.direction.z * t
    if (py <= getTerrainHeight(px, pz)) {
      hitT = t
      break
    }
    prevT = t
  }

  let lo = prevT
  let hi = hitT
  for (let i = 0; i < 4; i++) {
    const mid = (lo + hi) * 0.5
    const px = ray.origin.x + ray.direction.x * mid
    const py = ray.origin.y + ray.direction.y * mid
    const pz = ray.origin.z + ray.direction.z * mid
    if (py <= getTerrainHeight(px, pz)) hi = mid
    else lo = mid
  }

  const finalT = (lo + hi) * 0.5
  out.set(
    ray.origin.x + ray.direction.x * finalT,
    0,
    ray.origin.z + ray.direction.z * finalT,
  )
  out.y = getTerrainHeight(out.x, out.z)
  return true
}
