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

  // Bridges: walkable over the water, rails keep entities on deck
  let onDeck = false
  const halfL = BRIDGE_L * 0.5 - 0.2
  for (const b of BRIDGES) {
    const dx = pos.x - b.x
    const dz = pos.z - b.z
    const sn = Math.sin(b.rot)
    const cs = Math.cos(b.rot)
    const along = dx * sn + dz * cs
    const across = dx * cs - dz * sn
    if (Math.abs(along) < halfL && Math.abs(across) < BRIDGE_W / 2 + 1.5) {
      const lim = BRIDGE_W / 2 - 0.35
      const ac = Math.max(-lim, Math.min(lim, across))
      pos.x = b.x + along * sn + ac * cs
      pos.z = b.z + along * cs - ac * sn
      onDeck = true
    }
  }

  // Ocean shoreline collision along South/SW/SE coastline — never let player or mobs walk onto water (y < -0.22)
  if (!onDeck && pos.z > 40) {
    const h = getTerrainHeight(pos.x, pos.z)
    if (h < -0.22) {
      const rr = Math.hypot(pos.x, pos.z) || 1
      const push = Math.min(3.2, (-0.22 - h) * 3.5 + 0.85)
      pos.x -= (pos.x / rr) * push
      pos.z -= (pos.z / rr) * push
    }
  }

  // River: push back to nearest bank when not on a bridge (full sweeping Z-band)
  if (!onDeck && pos.z > -128 && pos.z < 68 && river.length > 0) {
    let bi = 0
    let bd = Infinity
    for (let i = 0; i < river.length; i++) {
      const d = (pos.x - river[i].x) ** 2 + (pos.z - river[i].z) ** 2
      if (d < bd) {
        bd = d
        bi = i
      }
    }
    const p = river[bi]
    const d = Math.sqrt(bd)
    const lim = p.hw - 0.4 + radius * 0.4
    if (d < lim) {
      const sd = (pos.x - p.x) * p.nx + (pos.z - p.z) * p.nz >= 0 ? 1 : -1
      const k = d > 0.01 ? lim / d : 0
      pos.x = d > 0.01 ? p.x + (pos.x - p.x) * k : p.x + p.nx * sd * lim
      pos.z = d > 0.01 ? p.z + (pos.z - p.z) * k : p.z + p.nz * sd * lim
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
