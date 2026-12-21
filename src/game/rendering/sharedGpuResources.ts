import * as THREE from 'three'

/**
 * Process-wide caches for small geometries/materials that hot gameplay paths used to allocate on
 * every shot (projectile orbs and arrows). Shared resources carry a userData flag so generic
 * teardown (GameEngine.disposeObject3D) leaves them alive for the next projectile.
 */
export const SHARED_GPU_RESOURCE = '__perfShared'

export function isSharedGpuResource(res: { userData?: Record<string, unknown> } | null | undefined): boolean {
  return res?.userData?.[SHARED_GPU_RESOURCE] === true
}

const geometryCache = new Map<string, THREE.BufferGeometry>()
const basicMaterialCache = new Map<number, THREE.MeshBasicMaterial>()

function share<T extends { userData: Record<string, unknown> }>(res: T): T {
  res.userData[SHARED_GPU_RESOURCE] = true
  return res
}

/** Shared sphere geometry (same args as `new THREE.SphereGeometry(radius, w, h)`). */
export function getSharedSphereGeometry(radius: number, widthSegments: number, heightSegments: number): THREE.BufferGeometry {
  const key = `sphere:${radius}:${widthSegments}:${heightSegments}`
  let geo = geometryCache.get(key)
  if (!geo) {
    geo = share(new THREE.SphereGeometry(radius, widthSegments, heightSegments))
    geometryCache.set(key, geo)
  }
  return geo
}

/** Shared cylinder geometry (same args as `new THREE.CylinderGeometry(rt, rb, h, radial)`). */
export function getSharedCylinderGeometry(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  radialSegments: number,
): THREE.BufferGeometry {
  const key = `cyl:${radiusTop}:${radiusBottom}:${height}:${radialSegments}`
  let geo = geometryCache.get(key)
  if (!geo) {
    geo = share(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments))
    geometryCache.set(key, geo)
  }
  return geo
}

/**
 * Shared opaque `MeshBasicMaterial({ color })`. Callers must treat it as read-only
 * (never change color/opacity on a mesh that uses it).
 */
export function getSharedBasicMaterial(color: number): THREE.MeshBasicMaterial {
  let mat = basicMaterialCache.get(color)
  if (!mat) {
    mat = share(new THREE.MeshBasicMaterial({ color }))
    basicMaterialCache.set(color, mat)
  }
  return mat
}

/**
 * Flags every geometry/material under `root` as shared. Use on clones of asset templates
 * (`Object3D.clone()` shares the template's geometry and materials) that are later torn down
 * with GameEngine.disposeObject3D, so teardown never frees the template's GPU buffers.
 */
export function markSharedGpuResources(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.geometry) share(m.geometry)
    const mat = m.material
    if (!mat) return
    for (const x of Array.isArray(mat) ? mat : [mat]) share(x)
  })
}
