import type * as THREE from 'three'
import { BRIDGE_W, WALKABLE_BRIDGES, WORLD_HALF } from '@/game/data/zones'
import type { RiverPoint, WorldObstacle } from '@/game/types'
import {
  SUNHAVEN_CENTER,
  sunhavenPolyDistance,
} from '@/game/world/BiomeField'
import { findOpenGround, isGroundBlocked } from '@/game/world/groundBlock'
import { getTempleMoatBlock, getTerrainHeight } from '@/game/world/Heightmap'
import type { SpatialHashGrid } from '@/game/world/SpatialHashGrid'
import { getCoastDistance } from '@/game/world/worldMap'

export interface CollisionOptions {
  /** Flying entities ignore river and ground obstacles but stay in world bounds */
  flying?: boolean
  /** Keep enemies outside Sunhaven Citadel safe zone */
  avoidSafeZone?: boolean
  /** Optional O(1) SpatialHashGrid for fast obstacle queries */
  obstacleGrid?: SpatialHashGrid<WorldObstacle>
}

/** Longest move checked in one go, so dashes and knockback cannot jump across a cliff face. */
const MOVE_SUBSTEP = 0.4
/** Directions tried when the straight path is blocked: slide along the edge, nearest angle first. */
const SLIDE_ANGLES = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.35, -1.35]

/**
 * Moves a body by (dx, dz) with full collision. Cliff edges and deep water act as fences from
 * both sides: the body slides along them and never climbs up or falls off.
 * Every walk, dash, knockback, lunge and shove must go through here; use `settleOnGround`
 * after a teleport.
 */
export function moveWithCollisions(
  pos: THREE.Vector3,
  dx: number,
  dz: number,
  radius: number,
  river: RiverPoint[],
  worldObstacles: WorldObstacle[],
  opts?: CollisionOptions,
): void {
  if (opts?.flying) {
    pos.x += dx
    pos.z += dz
    resolveCollisions(pos, radius, river, worldObstacles, opts)
    return
  }
  if (isGroundBlocked(pos.x, pos.z)) {
    settleOnGround(pos, radius, river, worldObstacles, opts)
    return
  }
  const dist = Math.hypot(dx, dz)
  if (dist < 1e-6) return
  const n = Math.ceil(dist / MOVE_SUBSTEP)
  const sx = dx / n
  const sz = dz / n
  for (let i = 0; i < n; i++) {
    const x0 = pos.x
    const z0 = pos.z
    let moved = false
    for (const a of SLIDE_ANGLES) {
      const cs = Math.cos(a)
      const sn = Math.sin(a)
      pos.x = x0 + (sx * cs - sz * sn) * cs
      pos.z = z0 + (sx * sn + sz * cs) * cs
      resolveCollisions(pos, radius, river, worldObstacles, opts)
      if (!isGroundBlocked(pos.x, pos.z)) {
        moved = true
        break
      }
    }
    if (!moved) {
      pos.x = x0
      pos.z = z0
      return
    }
  }
}

/** After a teleport or spawn: resolve overlaps, then leave any cliff face or water. */
export function settleOnGround(
  pos: THREE.Vector3,
  radius: number,
  river: RiverPoint[],
  worldObstacles: WorldObstacle[],
  opts?: CollisionOptions,
): void {
  resolveCollisions(pos, radius, river, worldObstacles, opts)
  if (opts?.flying || !isGroundBlocked(pos.x, pos.z)) return
  const open = findOpenGround(pos.x, pos.z)
  if (open) {
    pos.x = open.x
    pos.z = open.z
  }
}

/** Pushes a body out of obstacles, water and the safe zone. Knows nothing about cliffs. */
export function resolveCollisions(
  pos: THREE.Vector3,
  radius: number,
  _river: RiverPoint[],
  worldObstacles: WorldObstacle[],
  opts?: CollisionOptions,
): void {
  const pad = Math.max(2, radius + 0.5)
  pos.x = Math.max(-WORLD_HALF + pad, Math.min(WORLD_HALF - pad, pos.x))
  pos.z = Math.max(-WORLD_HALF + pad, Math.min(WORLD_HALF - pad, pos.z))

  // (The painted coast / channel is enforced by the water-height slide below.)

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
  const deckHalfW = BRIDGE_W * 0.5 + 0.15
  const railLim = BRIDGE_W * 0.5 - 0.35
  for (const b of WALKABLE_BRIDGES) {
    const deckHalfL = b.len * 0.5 + 1.6
    const railHalfL = b.len * 0.5 - 0.5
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

  // Sea / Great River channel / lake collision — smooth gradient slide back onto dry land (zero bounce).
  // Shore only: the inland temple moat has its own bridge-aware block below.
  if (!onDeck && getCoastDistance(pos.x, pos.z) < 16) {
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
