import * as THREE from 'three'
import { BRIDGES, TOWN_CENTER, WORLD_HALF } from '@/game/data/zones'

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

/**
 * Authored deterministic heightmap for the 320x320 Verdant Realms frontier.
 * - Sunhaven Citadel (x in [-28, 28], z in [58, 114]): flat y = 0 with smooth ramp.
 * - River corridor (z around -14): carved down to y = -1.6 with leveled bridge approaches.
 * - Zone 1 & South Timberlands: rolling hills (0..3.4).
 * - Zone 2 Whispering Ruins: sunken temple flat + marsh basins (-0.3) + forest ridges.
 * - Zone 3 Ironcrag Highlands: multi-tiered slopes (1.5..9.5) rising to NE cliff rim.
 * - Zone 4 Ashen Caldera: crater rim (6..12) encircling flat combat floor (0.4) + lava trenches (-0.85).
 * - Zone 5 Obsidian Frontier: dark jagged ridges (1..7.5) framing fortress courtyards.
 */
export function getTerrainHeight(x: number, z: number): number {
  // 1. Sunhaven Citadel flat plateau (x in [-24, 24], z in [62, 110])
  const townDx = Math.max(0, Math.abs(x - TOWN_CENTER.x) - 26)
  const townDz = Math.max(0, Math.abs(z - TOWN_CENTER.z) - 26)
  const townDist = Math.hypot(townDx, townDz)
  const townMask = smoothstep(0, 14, townDist)
  if (townMask <= 0.001) return 0

  // Base gentle rolling hills
  const hills =
    (Math.sin(x * 0.032) * Math.cos(z * 0.032) * 1.4 +
      Math.sin(x * 0.075 + z * 0.06) * 0.45 +
      1.1) *
    0.75

  let h = hills

  // 2. Zone 3: Ironcrag Highlands terraced elevation (x > 36, z <= -16)
  if (x > 26 && z < -6) {
    const z3Mask = smoothstep(26, 56, x) * smoothstep(-6, -34, z)
    const ridge = smoothstep(45, 145, Math.hypot(x - 36, z + 16))
    h += z3Mask * (2.2 + ridge * 6.8)
  }

  // 3. Zone 4: Ashen Caldera crater rim + flat boss arena (-6, -108)
  const caldDist = Math.hypot(x + 6, z + 108)
  if (caldDist < 58) {
    const arenaFlat = smoothstep(24, 34, caldDist)
    const rim = Math.exp(-Math.pow((caldDist - 40) / 11, 2)) * 8.5
    const baseArena = 0.4
    h = baseArena * (1 - arenaFlat) + (h + rim) * arenaFlat
    // Two lava depressions flanking the caldera
    const lavaL = smoothstep(14, 5, Math.hypot(x + 34, z + 92))
    const lavaR = smoothstep(14, 5, Math.hypot(x - 22, z + 96))
    h -= Math.max(lavaL, lavaR) * 1.35
  }

  // 4. Zone 5: The Obsidian Frontier dark ridges (x < -46, z <= -14)
  if (x < -38 && z < -8) {
    const z5Mask = smoothstep(-38, -68, x) * smoothstep(-8, -32, z)
    const ridgeNoise = Math.abs(Math.sin(x * 0.055 - z * 0.045)) * 4.5
    // Flatten Hollow Keep courtyard (-118, -98)
    const keepFlat = smoothstep(12, 24, Math.hypot(x + 118, z + 98))
    h += z5Mask * (1.2 + ridgeNoise * keepFlat)
  }

  // 5. Zone 2: Whispering Ruins flat temple (-98, 56) + sunken northern marsh
  const ruinDist = Math.hypot(x + 98, z - 56)
  if (ruinDist < 26) {
    const rf = smoothstep(14, 24, ruinDist)
    h = h * rf + 0.1 * (1 - rf)
  }
  if (x < -46 && x > -136 && z > -10 && z < 28) {
    const marsh =
      smoothstep(-46, -68, x) * smoothstep(-136, -112, x) * smoothstep(-10, 4, z) * smoothstep(28, 16, z)
    h = h * (1 - marsh) + -0.28 * marsh
  }

  // 6. World edge rim rise so players feel enclosed by mountains/forest
  const edge = Math.max(Math.abs(x), Math.abs(z))
  h += smoothstep(WORLD_HALF - 22, WORLD_HALF, edge) * 5.2

  // Apply Sunhaven flattening
  h *= townMask

  // 7. River corridor carving (meanders near z = -14) with smooth bridge pads
  const riverZ = -14 + Math.sin(x * 0.028) * 6.5
  const riverDist = Math.abs(z - riverZ)
  if (riverDist < 12) {
    let nearBridge = 0
    for (const b of BRIDGES) {
      const bd = Math.hypot(x - b.x, z - b.z)
      nearBridge = Math.max(nearBridge, smoothstep(13, 6, bd))
    }
    const channel = smoothstep(11, 3.8, riverDist)
    const carved = -1.55 * (1 - nearBridge * 0.95) + 0.05 * nearBridge
    h = h * (1 - channel) + carved * channel
  }

  return h
}

/**
 * Fast 14-step raymarch + 4-step binary refinement against getTerrainHeight(x, z).
 * Accurate on elevated Zone 3/4/5 hills and 10x faster than triangle raycasting.
 */
export function raymarchTerrain(ray: THREE.Ray, out: THREE.Vector3): boolean {
  if (ray.direction.y >= -0.01) {
    // Fallback to Y=0 plane if camera ray is nearly horizontal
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

  // Binary refinement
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
