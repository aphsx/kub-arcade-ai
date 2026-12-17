import * as THREE from 'three'
import { BRIDGE_L, BRIDGE_W, BRIDGES } from '@/game/data/zones'
import type { RiverPoint } from '@/game/types'
import {
  fbm2D,
  getOceanCoastFactor,
  getOrganicBiomeWeights,
  maxPlayableRadius,
  ridgedFbm2D,
  sunhavenPolyDistance,
} from '@/game/world/BiomeField'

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
  if (activeRiver.length === 0 || z < -54 || z > 24) {
    return { dist: 99, hw: 3.8 }
  }
  let bestD2 = Infinity
  let bestHw = 3.8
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
 * Sculpted deterministic heightmap for the organic 560x560 Verdant Realms frontier.
 * - Sunhaven 7-sided hilltop plateau: flat y = 0.
 * - 4-octave rolling FBM + Ridged Multifractal Noise in Ironcrag/Frostpeak/Caldera.
 * - Polar-warped natural continent boundary: South/SW slopes into Ocean Coastline;
 *   North/East/NW rises into impassable Mountain/Glacier/Basalt ridges (+14..+26).
 * - Wide gentle valley (±18u) carved along the Great River spline.
 */
export function getTerrainHeight(x: number, z: number): number {
  // 1. Sunhaven 7-sided hilltop plateau (flat y = 0 inside citadel)
  const sunDist = sunhavenPolyDistance(x, z)
  const townMask = smoothstep(0, 14, sunDist)
  if (townMask <= 0.001) return 0

  const bw = getOrganicBiomeWeights(x, z)

  // 2. 4-octave rolling FBM base
  const roll = (fbm2D(x * 0.011 + 4.1, z * 0.011 + 8.7, 4) - 0.42) * 5.2
  // Ridged multifractal for mountainous zones (Ironcrag 5, Frostpeak 6, Caldera 7, Obsidian 8)
  const ridged = ridgedFbm2D(x * 0.014 + 21.3, z * 0.014 + 13.9, 4)

  let h =
    roll * (0.65 + bw[1] * 0.3 + bw[4] * 0.45) +
    bw[5] * (1.8 + ridged * 6.4) +
    bw[6] * (3.2 + ridged * 9.0) +
    bw[7] * (1.2 + ridged * 5.2) +
    bw[8] * (1.1 + ridged * 4.6) +
    bw[4] * (0.9 + ridged * 2.6)

  // 3. Zone 7: Ashen Caldera flat Wyvern arena (-8, -126) + crater rim + lava pits
  const caldDist = Math.hypot(x + 8, z + 126)
  if (caldDist < 62) {
    const arenaFlat = smoothstep(24, 36, caldDist)
    const rim = Math.exp(-Math.pow((caldDist - 42) / 11, 2)) * 8.2
    const baseArena = 0.45
    h = baseArena * (1 - arenaFlat) + (h + rim) * arenaFlat
    const lavaL = smoothstep(14, 5, Math.hypot(x + 36, z + 110))
    const lavaR = smoothstep(14, 5, Math.hypot(x - 20, z + 114))
    h -= Math.max(lavaL, lavaR) * 1.4
  }

  // 4. Zone 3: Whispering Ruins flat sunken temple (-102, 58)
  const ruinDist = Math.hypot(x + 102, z - 58)
  if (ruinDist < 26) {
    const rf = smoothstep(14, 24, ruinDist)
    h = h * rf + 0.12 * (1 - rf)
  }

  // 5. Zone 8: Hollow Keep flat dais (-156, -112)
  const keepDist = Math.hypot(x + 156, z + 112)
  if (keepDist < 24) {
    const kf = smoothstep(12, 22, keepDist)
    h = h * kf + 0.8 * (1 - kf)
  }

  // 6. Polar-warped natural continent edge
  const r = Math.hypot(x, z)
  const ang = Math.atan2(z, x)
  const maxR = maxPlayableRadius(ang)
  const oceanFactor = getOceanCoastFactor(x, z)

  if (oceanFactor > 0.001) {
    // South & Southwest: gently slope below water (-0.35) into turquoise coast (-1.8)
    const coastTarget = -1.75
    h = h * (1 - oceanFactor) + coastTarget * oceanFactor
  } else {
    // North, East & Northwest: natural impassable mountain / glacier / basalt ridges (+14..+26)
    const ridgeMask = smoothstep(maxR - 26, maxR + 18, r)
    if (ridgeMask > 0.001) {
      const crag = 14 + ridged * 12
      h += ridgeMask * crag
    }
  }

  // Apply Sunhaven hilltop flattening
  h *= townMask

  // 7. Wide gentle river valley (±18u) & continuous riverbed (NEVER dammed at bridges!)
  const { dist, hw } = exactRiverDistance(x, z)
  if (dist < hw + 18) {
    const valleyFlatten = smoothstep(hw + 18, hw + 2.8, dist)
    h = h * (1 - valleyFlatten) + 0.1 * valleyFlatten

    const channel = smoothstep(hw + 2.5, Math.max(0.5, hw - 1.2), dist)
    h = h * (1 - channel) + -1.65 * channel
  }

  return h
}

/**
 * Returns walkable surface Y for player/enemies: lifts smoothly onto bridge decks
 * when crossing over the carved riverbed!
 */
export function getWalkableHeight(x: number, z: number): number {
  const halfL = BRIDGE_L * 0.5
  for (const b of BRIDGES) {
    const dx = x - b.x
    const dz = z - b.z
    const sn = Math.sin(b.rot)
    const cs = Math.cos(b.rot)
    const along = dx * sn + dz * cs
    const across = dx * cs - dz * sn
    if (Math.abs(along) < halfL + 0.4 && Math.abs(across) < BRIDGE_W / 2 + 1.2) {
      const t = Math.max(-0.5, Math.min(0.5, along / BRIDGE_L))
      return 0.24 + 0.32 * (1 - 4 * t * t)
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

  const tMax = Math.min(280, (ray.origin.y + 12) / -ray.direction.y)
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
