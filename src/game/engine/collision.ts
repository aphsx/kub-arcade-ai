import type * as THREE from 'three'
import { BRIDGE_L, BRIDGE_W, BRIDGES, WORLD_HALF } from '@/game/data/zones'
import type { RiverPoint, WorldObstacle } from '@/game/types'
import {
  maxPlayableRadius,
  SUNHAVEN_CENTER,
  sunhavenPolyDistance,
} from '@/game/world/BiomeField'
import { getTempleMoatBlock, getTerrainHeight } from '@/game/world/Heightmap'
import type { SpatialHashGrid } from '@/game/world/SpatialHashGrid'
import { RIVER_COLLISION_BAND } from '@/game/world/worldLayout'

export interface CollisionOptions {
  /** Flying entities ignore river and ground obstacles but stay in world bounds */
  flying?: boolean
  /** Keep enemies outside Sunhaven Citadel safe zone */
  avoidSafeZone?: boolean
  /** Optional O(1) SpatialHashGrid for fast obstacle queries */
  obstacleGrid?: SpatialHashGrid<WorldObstacle>
}

export function resolveCollisions(
  pos: THREE.Vector3,
  radius: number,
  river: RiverPoint[],
  worldObstacles: WorldObstacle[],
  opts?: CollisionOptions,
): void {
  const pad = Math.max(2, radius + 0.5)
  pos.x = Math.max(-WORLD_HALF + pad, Math.min(WORLD_HALF - pad, pos.x))
  pos.z = Math.max(-WORLD_HALF + pad, Math.min(WORLD_HALF - pad, pos.z))

  // Polar-warped natural continent boundary (no square world corners)
  const r = Math.hypot(pos.x, pos.z)
  if (r > 180) {
    const ang = Math.atan2(pos.z, pos.x)
    const limR = maxPlayableRadius(ang) - pad
    if (r > limR) {
      const k = limR / r
      pos.x *= k
      pos.z *= k
    }
  }

  // Keep enemies out of the 7-sided Sunhaven Citadel safe zone
  if (opts?.avoidSafeZone) {
    const d = sunhavenPolyDistance(pos.x, pos.z)
    if (d < radius + 0.6) {
      const dx = pos.x - SUNHAVEN_CENTER.x
      const dz = pos.z - SUNHAVEN_CENTER.z
      const len = Math.hypot(dx, dz) || 1
      const push = radius + 0.6 - d
      pos.x += (dx / len) * push
      pos.z += (dz / len) * push
    }
  }

  if (opts?.flying) return

  // Bridges: walkable over the water; only engage deck/rails when actually inside the bridge corridor
  // (never snap/teleport walkers from outside the railings, and overlap banks cleanly by +1.6u)
  let onDeck = false
  const deckHalfL = BRIDGE_L * 0.5 + 1.6
  const railHalfL = BRIDGE_L * 0.5 - 0.5
  const deckHalfW = BRIDGE_W * 0.5 + 0.15
  const railLim = BRIDGE_W * 0.5 - 0.35
  for (const b of BRIDGES) {
    const dx = pos.x - b.x
    const dz = pos.z - b.z
    const sn = Math.sin(b.rot)
    const cs = Math.cos(b.rot)
    const along = dx * sn + dz * cs
    const across = dx * cs - dz * sn
    if (Math.abs(along) < deckHalfL && Math.abs(across) <= deckHalfW) {
      if (Math.abs(along) < railHalfL) {
        const ac = Math.max(-railLim, Math.min(railLim, across))
        pos.x = b.x + along * sn + ac * cs
        pos.z = b.z + along * cs - ac * sn
      }
      onDeck = true
      break
    }
  }

  // Ocean shoreline collision along South/SW/SE coastline — smooth gradient slide onto dry sand (zero bounce)
  if (!onDeck && pos.z > 40) {
    const WATER_LIMIT = -0.2
    let h = getTerrainHeight(pos.x, pos.z)
    if (h < WATER_LIMIT) {
      const eps = 0.65
      for (let iter = 0; iter < 4 && h < WATER_LIMIT; iter++) {
        const gx = getTerrainHeight(pos.x + eps, pos.z) - getTerrainHeight(pos.x - eps, pos.z)
        const gz = getTerrainHeight(pos.x, pos.z + eps) - getTerrainHeight(pos.x, pos.z - eps)
        let glen = Math.hypot(gx, gz)
        let ux: number
        let uz: number
        if (glen > 0.002) {
          ux = gx / glen
          uz = gz / glen
        } else {
          const rr = Math.hypot(pos.x, pos.z) || 1
          ux = -pos.x / rr
          uz = -pos.z / rr
          glen = 0.35
        }
        const slope = Math.max(0.18, glen / (2 * eps))
        const step = Math.min(0.65, (WATER_LIMIT - h) / slope + 0.03)
        pos.x += ux * step
        pos.z += uz * step
        h = getTerrainHeight(pos.x, pos.z)
      }
    }
  }

  // River: smooth signed-normal bank sliding using exact asymmetric hwL/hwR (no snapping or getting stuck)
  if (
    !onDeck &&
    pos.z > RIVER_COLLISION_BAND.zMin &&
    pos.z < RIVER_COLLISION_BAND.zMax &&
    river.length > 0
  ) {
    let bi = 0
    let bd = Infinity
    for (let i = 0; i < river.length; i++) {
      const d2 = (pos.x - river[i].x) ** 2 + (pos.z - river[i].z) ** 2
      if (d2 < bd) {
        bd = d2
        bi = i
      }
    }
    const p = river[bi]
    const rx = pos.x - p.x
    const rz = pos.z - p.z
    const signedDist = rx * p.nx + rz * p.nz
    const absDist = Math.abs(signedDist)
    const bankHw = signedDist < 0 ? p.hwL : p.hwR
    const lim = bankHw - 0.25 + radius * 0.35
    if (absDist < lim) {
      const side = signedDist >= 0 ? 1 : -1
      const push = lim - absDist
      pos.x += p.nx * side * push
      pos.z += p.nz * side * push
    }
  }

  // Whispering Jungle Ruins: sunken moat water blocks walkers (3 bridges exempt)
  if (!onDeck) {
    const moatPush = getTempleMoatBlock(pos.x, pos.z)
    if (moatPush) {
      pos.x += moatPush.x
      pos.z += moatPush.z
    }
  }

  // Circular world obstacles — O(1) SpatialHashGrid when available, O(N) fallback
  const candidates = opts?.obstacleGrid
    ? opts.obstacleGrid.queryRadius(pos.x, pos.z, radius + 3.5)
    : worldObstacles
  for (const o of candidates) {
    const dx = pos.x - o.x
    const dz = pos.z - o.z
    const minD = o.r + radius
    const d2 = dx * dx + dz * dz
    if (d2 < minD * minD && d2 > 0.0001) {
      const d = Math.sqrt(d2)
      pos.x = o.x + (dx / d) * minD
      pos.z = o.z + (dz / d) * minD
    }
  }
}
