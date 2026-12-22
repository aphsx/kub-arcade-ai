import * as THREE from 'three'

/**
 * Fixed-capacity instanced debris particles (hit sparks, death bursts, loot pops, fire streams).
 *
 * Replaces "one Mesh + one new Geometry + one new Material per particle": every burst used to
 * allocate GPU buffers that were never disposed and cost one draw call per particle. Here each
 * look is ONE InstancedMesh with per-instance colour, so a burst costs zero allocations and the
 * whole pool is one draw call. Motion is the exact integration the old per-mesh loop used:
 * position += v*dt, vy -= 14*dt, life -= dt, uniform scale = max(0.01, life * 1.5).
 */
class InstancedParticleLayer {
  public readonly mesh: THREE.InstancedMesh
  private readonly capacity: number
  private count = 0
  private readonly px: Float32Array
  private readonly py: Float32Array
  private readonly pz: Float32Array
  private readonly vx: Float32Array
  private readonly vy: Float32Array
  private readonly vz: Float32Array
  private readonly life: Float32Array
  private readonly colors: Float32Array
  private readonly color = new THREE.Color()
  private readonly matrix = new THREE.Matrix4()

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number, name: string) {
    this.capacity = capacity
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity)
    this.mesh.name = name
    this.mesh.count = 0
    // Instances live anywhere in the world; the default bounds sit at the origin
    this.mesh.frustumCulled = false
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    // Allocate the colour buffer up front so instanceColor exists before the first compile
    this.mesh.setColorAt(0, this.color.setHex(0xffffff))
    this.mesh.instanceColor?.setUsage(THREE.DynamicDrawUsage)
    this.px = new Float32Array(capacity)
    this.py = new Float32Array(capacity)
    this.pz = new Float32Array(capacity)
    this.vx = new Float32Array(capacity)
    this.vy = new Float32Array(capacity)
    this.vz = new Float32Array(capacity)
    this.life = new Float32Array(capacity)
    this.colors = new Float32Array(capacity * 3)
  }

  public spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, colorHex: number): void {
    // Full pool: recycle the particle closest to fading out (never visible for long anyway)
    let i = this.count
    if (i >= this.capacity) {
      i = 0
      for (let k = 1; k < this.capacity; k++) if (this.life[k] < this.life[i]) i = k
    } else {
      this.count++
    }
    this.px[i] = x
    this.py[i] = y
    this.pz[i] = z
    this.vx[i] = vx
    this.vy[i] = vy
    this.vz[i] = vz
    this.life[i] = life
    this.color.setHex(colorHex)
    this.colors[i * 3] = this.color.r
    this.colors[i * 3 + 1] = this.color.g
    this.colors[i * 3 + 2] = this.color.b
  }

  public update(dt: number): void {
    let n = this.count
    let i = 0
    while (i < n) {
      this.px[i] += this.vx[i] * dt
      this.py[i] += this.vy[i] * dt
      this.pz[i] += this.vz[i] * dt
      this.vy[i] -= 14 * dt
      this.life[i] -= dt
      if (this.life[i] <= 0) {
        // Swap-remove: move the last live particle into this slot
        n--
        if (i !== n) this.copySlot(n, i)
        continue
      }
      i++
    }
    this.count = n
    this.mesh.count = n
    if (n === 0) return

    const m = this.matrix.elements
    const ic = this.mesh.instanceColor
    for (let k = 0; k < n; k++) {
      const s = Math.max(0.01, this.life[k] * 1.5)
      // Translation + uniform scale only (the old meshes were never rotated)
      m[0] = s; m[1] = 0; m[2] = 0; m[3] = 0
      m[4] = 0; m[5] = s; m[6] = 0; m[7] = 0
      m[8] = 0; m[9] = 0; m[10] = s; m[11] = 0
      m[12] = this.px[k]; m[13] = this.py[k]; m[14] = this.pz[k]; m[15] = 1
      this.mesh.setMatrixAt(k, this.matrix)
      if (ic) ic.setXYZ(k, this.colors[k * 3], this.colors[k * 3 + 1], this.colors[k * 3 + 2])
    }
    // Upload only the live slots, not the whole pool buffer, every frame
    const im = this.mesh.instanceMatrix
    im.clearUpdateRanges()
    im.addUpdateRange(0, n * 16)
    im.needsUpdate = true
    if (ic) {
      ic.clearUpdateRanges()
      ic.addUpdateRange(0, n * 3)
      ic.needsUpdate = true
    }
  }

  private copySlot(from: number, to: number): void {
    this.px[to] = this.px[from]
    this.py[to] = this.py[from]
    this.pz[to] = this.pz[from]
    this.vx[to] = this.vx[from]
    this.vy[to] = this.vy[from]
    this.vz[to] = this.vz[from]
    this.life[to] = this.life[from]
    this.colors[to * 3] = this.colors[from * 3]
    this.colors[to * 3 + 1] = this.colors[from * 3 + 1]
    this.colors[to * 3 + 2] = this.colors[from * 3 + 2]
  }

  public clear(): void {
    this.count = 0
    this.mesh.count = 0
  }

  public dispose(): void {
    this.mesh.parent?.remove(this.mesh)
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
    this.mesh.dispose()
  }
}

export class ParticlePool {
  /** Opaque 0.22u cubes: hit sparks, death bursts, loot pops (was `spawnParticles`). */
  private readonly debris: InstancedParticleLayer
  /** Slightly transparent 0.18u spheres: dragon breath / fire streams (was `spawnFireStream`). */
  private readonly fire: InstancedParticleLayer

  constructor(scene: THREE.Scene) {
    this.debris = new InstancedParticleLayer(
      new THREE.BoxGeometry(0.22, 0.22, 0.22),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      768,
      'particlePool_debris',
    )
    this.fire = new InstancedParticleLayer(
      new THREE.SphereGeometry(0.18, 5, 5),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 }),
      384,
      'particlePool_fire',
    )
    scene.add(this.debris.mesh)
    scene.add(this.fire.mesh)
  }

  public spawnDebris(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, colorHex: number): void {
    this.debris.spawn(x, y, z, vx, vy, vz, life, colorHex)
  }

  public spawnFire(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, colorHex: number): void {
    this.fire.spawn(x, y, z, vx, vy, vz, life, colorHex)
  }

  public update(dt: number): void {
    this.debris.update(dt)
    this.fire.update(dt)
  }

  public clear(): void {
    this.debris.clear()
    this.fire.clear()
  }

  public dispose(): void {
    this.debris.dispose()
    this.fire.dispose()
  }
}
