import type * as THREE from 'three'
import { BRIDGE_W, BRIDGES, WORLD_HALF } from '@/game/data/zones'
import type { RiverPoint, WorldObstacle } from '@/game/types'

export function resolveCollisions(
  pos: THREE.Vector3,
  radius: number,
  river: RiverPoint[],
  worldObstacles: WorldObstacle[],
): void {
  pos.x = Math.max(-WORLD_HALF + 2, Math.min(WORLD_HALF - 2, pos.x))
  pos.z = Math.max(-WORLD_HALF + 2, Math.min(WORLD_HALF - 2, pos.z))

  // Bridges: walkable over the water, rails keep player on deck
  let onDeck = false
  for (const b of BRIDGES) {
    const dx = pos.x - b.x
    const dz = pos.z - b.z
    const sn = Math.sin(b.rot)
    const cs = Math.cos(b.rot)
    const along = dx * sn + dz * cs
    const across = dx * cs - dz * sn
    if (Math.abs(along) < 4.2 && Math.abs(across) < BRIDGE_W / 2 + 1.5) {
      const lim = BRIDGE_W / 2 - 0.35
      const ac = Math.max(-lim, Math.min(lim, across))
      pos.x = b.x + along * sn + ac * cs
      pos.z = b.z + along * cs - ac * sn
      onDeck = true
    }
  }

  // River: push back to nearest bank when not on a bridge
  if (!onDeck && pos.z > -36 && pos.z < 12 && river.length > 0) {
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
    const lim = p.hw - 0.4
    if (d < lim) {
      const sd = (pos.x - p.x) * p.nx + (pos.z - p.z) * p.nz >= 0 ? 1 : -1
      const k = d > 0.01 ? lim / d : 0
      pos.x = d > 0.01 ? p.x + (pos.x - p.x) * k : p.x + p.nx * sd * lim
      pos.z = d > 0.01 ? p.z + (pos.z - p.z) * k : p.z + p.nz * sd * lim
    }
  }

  // Circular world obstacles
  for (const o of worldObstacles) {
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
