import * as THREE from 'three'
import { getWalkableHeight } from '@/game/world/Heightmap'

/**
 * Builds a subdivided square ground-decal plane centered at (cx, cz) in local space
 * (mesh should be placed at (cx, baseY, cz)) where every vertex conforms to
 * `getWalkableHeight(cx + lx, cz + lz) - baseY + lift`.
 * Prevents half-clipped ground circles on hills and slopes.
 */
export function buildTerrainConformingPlane(
  cx: number,
  cz: number,
  radius: number,
  segs = 10,
  lift = 0.16,
): { geo: THREE.BufferGeometry; baseY: number } {
  const baseY = getWalkableHeight(cx, cz)
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2, segs, segs)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i)
    const lz = pos.getZ(i)
    const wy = getWalkableHeight(cx + lx, cz + lz)
    pos.setY(i, wy - baseY + lift)
  }
  pos.needsUpdate = true
  return { geo, baseY }
}

/**
 * Builds a terrain-conforming circular ring (e.g. enemy AoE telegraph border).
 * Local coordinates are relative to (cx, baseY, cz).
 */
export function buildTerrainConformingRing(
  cx: number,
  cz: number,
  innerR: number,
  outerR: number,
  segs = 28,
  lift = 0.18,
): { geo: THREE.BufferGeometry; baseY: number } {
  const baseY = getWalkableHeight(cx, cz)
  const positions: number[] = []
  const indices: number[] = []

  for (let i = 0; i <= segs; i++) {
    const ang = (i / segs) * Math.PI * 2
    const ca = Math.cos(ang)
    const sa = Math.sin(ang)

    const ix = ca * innerR
    const iz = sa * innerR
    const iy = getWalkableHeight(cx + ix, cz + iz) - baseY + lift

    const ox = ca * outerR
    const oz = sa * outerR
    const oy = getWalkableHeight(cx + ox, cz + oz) - baseY + lift

    positions.push(ix, iy, iz, ox, oy, oz)

    if (i < segs) {
      const a = i * 2
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  return { geo, baseY }
}

/**
 * Builds a terrain-conforming filled disc (multi-ring so interior hugs hills).
 * Local coordinates are relative to (cx, baseY, cz).
 */
export function buildTerrainConformingDisc(
  cx: number,
  cz: number,
  radius: number,
  radialSegs = 24,
  rings = 4,
  lift = 0.14,
): { geo: THREE.BufferGeometry; baseY: number } {
  const baseY = getWalkableHeight(cx, cz)
  const positions: number[] = [0, lift, 0]
  const indices: number[] = []

  for (let r = 1; r <= rings; r++) {
    const rad = (r / rings) * radius
    for (let s = 0; s < radialSegs; s++) {
      const ang = (s / radialSegs) * Math.PI * 2
      const lx = Math.cos(ang) * rad
      const lz = Math.sin(ang) * rad
      const ly = getWalkableHeight(cx + lx, cz + lz) - baseY + lift
      positions.push(lx, ly, lz)
    }
  }

  // Center fan
  for (let s = 0; s < radialSegs; s++) {
    const next = (s + 1) % radialSegs
    indices.push(0, 1 + next, 1 + s)
  }

  // Outer rings
  for (let r = 1; r < rings; r++) {
    const ringStart = 1 + (r - 1) * radialSegs
    const nextStart = 1 + r * radialSegs
    for (let s = 0; s < radialSegs; s++) {
      const next = (s + 1) % radialSegs
      const a = ringStart + s
      const b = ringStart + next
      const c = nextStart + s
      const d = nextStart + next
      indices.push(a, b, c, b, d, c)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  return { geo, baseY }
}

/**
 * Builds a terrain-conforming melee telegraph sector/arc facing `yaw` (+Z forward).
 * Local coordinates are relative to (cx, baseY, cz).
 */
export function buildTerrainConformingArc(
  cx: number,
  cz: number,
  innerR: number,
  outerR: number,
  yaw: number,
  arcAngle: number,
  segs = 14,
  radialSteps = 3,
  lift = 0.16,
): { geo: THREE.BufferGeometry; baseY: number } {
  const baseY = getWalkableHeight(cx, cz)
  const positions: number[] = []
  const indices: number[] = []

  const cols = segs + 1
  for (let r = 0; r <= radialSteps; r++) {
    const rad = innerR + ((outerR - innerR) * r) / radialSteps
    for (let s = 0; s <= segs; s++) {
      const ang = yaw - arcAngle * 0.5 + (arcAngle * s) / segs
      const lx = Math.sin(ang) * rad
      const lz = Math.cos(ang) * rad
      const ly = getWalkableHeight(cx + lx, cz + lz) - baseY + lift
      positions.push(lx, ly, lz)
    }
  }

  for (let r = 0; r < radialSteps; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * cols + s
      const b = a + 1
      const c = (r + 1) * cols + s
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  return { geo, baseY }
}
