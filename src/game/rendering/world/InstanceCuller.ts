import * as THREE from 'three'

/**
 * Skips instanced props that cannot reach the picture. three culls an InstancedMesh as a whole, so
 * one tree in view used to draw every tree of its chunk, in the main pass and again in the shadow pass.
 *
 * The test is conservative, so the image stays the same: an instance is kept when it is in view, or
 * when it is inside the sun's shadow box and its shadow, however long, could fall into view. The
 * result is reused until the camera has moved or turned a little; the test is widened to cover that.
 */

const MOVE_TOLERANCE = 1.5
const TURN_TOLERANCE = 0.06
/** Longer than any shadow the sun's camera can draw */
const SHADOW_SWEEP = 170
/** Wind bends foliage by at most this much, in units of the instance's scale */
const SWAY = 0.3

interface Entry {
  mesh: THREE.InstancedMesh
  total: number
  matrices: Float32Array
  colors: Float32Array | null
  /** x, y, z, radius of every instance */
  spheres: Float32Array
  /** The instances now in the buffers, in their original order */
  kept: Uint32Array
  keptCount: number
}

interface Group {
  parent: THREE.Object3D
  entries: Entry[]
  /** The view this group was last sorted for */
  stamp: number
}

const _m = new THREE.Matrix4()
const _c = new THREE.Vector3()
const _dir = new THREE.Vector3()
const _light = new THREE.Vector3()

export class InstanceCuller {
  private readonly groups = new Map<THREE.Object3D, Group>()
  private readonly view = new THREE.Frustum()
  private readonly eye = new THREE.Vector3(Infinity, 0, 0)
  private readonly look = new THREE.Vector3()
  private readonly projection = new THREE.Matrix4()
  /** The sun's shadow box: centre, axes and half size */
  private readonly sunAt = new THREE.Vector3(Infinity, 0, 0)
  private readonly sweep = new THREE.Vector3()
  private readonly right = new THREE.Vector3()
  private readonly up = new THREE.Vector3()
  private sunHalf = 0
  private stamp = 0
  private scratch = new Uint32Array(256)

  /** Call once the mesh is filled. World-space instances only: parents must not be moved. */
  add(mesh: THREE.InstancedMesh): void {
    if (!mesh.parent) return
    const total = mesh.count
    const { geometry } = mesh
    if (!geometry.boundingSphere) geometry.computeBoundingSphere()
    const { center, radius } = geometry.boundingSphere!
    const spheres = new Float32Array(total * 4)
    for (let i = 0; i < total; i++) {
      mesh.getMatrixAt(i, _m)
      const scale = _m.getMaxScaleOnAxis()
      _c.copy(center).applyMatrix4(_m).toArray(spheres, i * 4)
      spheres[i * 4 + 3] = (radius + SWAY) * scale
    }
    const kept = new Uint32Array(total)
    for (let i = 0; i < total; i++) kept[i] = i
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.instanceColor?.setUsage(THREE.DynamicDrawUsage)
    let group = this.groups.get(mesh.parent)
    if (!group) {
      group = { parent: mesh.parent, entries: [], stamp: -1 }
      this.groups.set(mesh.parent, group)
    }
    group.stamp = -1
    group.entries.push({
      mesh,
      total,
      matrices: (mesh.instanceMatrix.array as Float32Array).slice(),
      colors: mesh.instanceColor ? (mesh.instanceColor.array as Float32Array).slice() : null,
      spheres,
      kept,
      keptCount: total,
    })
    if (this.scratch.length < total) this.scratch = new Uint32Array(total)
  }

  /** Every frame, after the camera and the sun have been placed and before rendering. */
  update(camera: THREE.PerspectiveCamera, sun: THREE.DirectionalLight): void {
    camera.updateMatrixWorld()
    camera.getWorldDirection(_dir)
    const turned = _dir.angleTo(this.look) > TURN_TOLERANCE
    const moved = _c.setFromMatrixPosition(camera.matrixWorld).distanceTo(this.eye) > MOVE_TOLERANCE
    const sunMoved = sun.target.position.distanceTo(this.sunAt) > MOVE_TOLERANCE
    if (moved || turned || sunMoved || !this.projection.equals(camera.projectionMatrix)) {
      this.eye.copy(_c)
      this.look.copy(_dir)
      this.projection.copy(camera.projectionMatrix)
      this.view.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      this.sunAt.copy(sun.target.position)
      _light.copy(sun.target.position).sub(sun.position).normalize()
      this.sweep.copy(_light).multiplyScalar(SHADOW_SWEEP)
      this.right.crossVectors(_light, sun.up).normalize()
      this.up.crossVectors(this.right, _light)
      this.sunHalf = sun.shadow.camera.right
      this.stamp += 1
    }
    for (const g of this.groups.values()) {
      if (g.stamp === this.stamp || !g.parent.visible) continue
      g.stamp = this.stamp
      for (const e of g.entries) this.sort(e)
    }
  }

  private reaches(x: number, y: number, z: number, r: number, casts: boolean): boolean {
    const far = Math.hypot(x - this.eye.x, y - this.eye.y, z - this.eye.z)
    const reach = r + MOVE_TOLERANCE + TURN_TOLERANCE * 1.5 * far
    let seen = true
    let shades = casts
    for (const { normal: n, constant } of this.view.planes) {
      const d = n.x * x + n.y * y + n.z * z + constant
      if (d >= -reach) continue
      seen = false
      // the shadow streams away along the sunlight: outside only if both of its ends are
      const sweep = n.x * this.sweep.x + n.y * this.sweep.y + n.z * this.sweep.z
      const slack = TURN_TOLERANCE * 1.5 * SHADOW_SWEEP
      if (d + sweep < -reach - slack) {
        shades = false
        break
      }
      if (!shades) break
    }
    if (seen) return true
    if (!shades) return false
    const dx = x - this.sunAt.x
    const dy = y - this.sunAt.y
    const dz = z - this.sunAt.z
    const half = this.sunHalf + r + MOVE_TOLERANCE
    return (
      Math.abs(dx * this.right.x + dy * this.right.y + dz * this.right.z) <= half &&
      Math.abs(dx * this.up.x + dy * this.up.y + dz * this.up.z) <= half
    )
  }

  private sort(e: Entry): void {
    const { mesh, spheres, kept } = e
    const scratch = this.scratch
    let n = 0
    for (let i = 0; i < e.total; i++) {
      const k = i * 4
      if (this.reaches(spheres[k], spheres[k + 1], spheres[k + 2], spheres[k + 3], mesh.castShadow)) scratch[n++] = i
    }
    let same = n === e.keptCount
    for (let i = 0; same && i < n; i++) same = kept[i] === scratch[i]
    if (same) return

    const to = mesh.instanceMatrix.array as Float32Array
    const tint = mesh.instanceColor?.array as Float32Array | undefined
    // Slots that already hold the right instance need no upload
    let first = 0
    while (first < n && first < e.keptCount && kept[first] === scratch[first]) first++
    for (let i = first; i < n; i++) {
      const from = scratch[i]
      for (let j = 0; j < 16; j++) to[i * 16 + j] = e.matrices[from * 16 + j]
      if (tint && e.colors) for (let j = 0; j < 3; j++) tint[i * 3 + j] = e.colors[from * 3 + j]
      kept[i] = from
    }
    e.keptCount = n
    mesh.count = n
    mesh.visible = n > 0
    if (first === n) return
    mesh.instanceMatrix.addUpdateRange(first * 16, (n - first) * 16)
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) {
      mesh.instanceColor.addUpdateRange(first * 3, (n - first) * 3)
      mesh.instanceColor.needsUpdate = true
    }
  }

  dispose(): void {
    this.groups.clear()
  }
}
