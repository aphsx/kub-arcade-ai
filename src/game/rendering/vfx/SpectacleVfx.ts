import * as THREE from 'three'
import { getWalkableHeight } from '@/game/world/Heightmap'
import { park } from './BerserkerSkillVfx'
import { UV_VERTEX, clamp01, easeOut } from './HeavenfallVfx'

/**
 * Big set pieces shared by several heroes: seals (upright or flat discs, fixed or carried above
 * a hero) and backdrops (a wall around the fight, only its far inside drawn). Each hero brings
 * a fragment shader; everything is built once and restarted.
 */

const material = (fragmentShader: string, uniforms: Record<string, number>, side: THREE.Side) =>
  new THREE.ShaderMaterial({
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
    vertexShader: UV_VERTEX,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side,
  })

interface SealSlot {
  mesh: THREE.Mesh
  mat: THREE.ShaderMaterial
  age: number
  sec: number
  size: number
  wearer: THREE.Object3D | null
  up: number
}

/** The fragment reads `uTime`, `uGrow` (0..1 while it opens) and `uOpacity`. */
export class SealPool {
  private readonly slots: SealSlot[]
  private readonly geo = new THREE.PlaneGeometry(2, 2)

  constructor(private readonly scene: THREE.Scene, count: number, fragment: string) {
    this.slots = Array.from({ length: count }, () => {
      const mat = material(fragment, { uTime: 0, uGrow: 0, uOpacity: 0 }, THREE.DoubleSide)
      const mesh = new THREE.Mesh(this.geo, mat)
      mesh.renderOrder = 2
      mesh.rotation.order = 'YXZ'
      park(scene, mesh)
      return { mesh, mat, age: 0, sec: 1, size: 1, wearer: null, up: 0 }
    })
  }

  get active(): boolean {
    return this.slots.some((s) => s.mesh.visible)
  }

  private take(size: number, sec: number): SealSlot {
    const s = this.slots.find((o) => !o.mesh.visible) ?? this.slots.reduce((a, b) => (a.age / a.sec > b.age / b.sec ? a : b))
    s.age = 0
    s.sec = sec
    s.size = size
    s.wearer = null
    s.mesh.visible = true
    return s
  }

  /** Stands across `yaw`, tipped back by `pitch` (-PI/2 lies flat). */
  open(pos: THREE.Vector3, size: number, sec: number, yaw: number, pitch = 0): void {
    const s = this.take(size, sec)
    s.mesh.position.copy(pos)
    s.mesh.rotation.set(pitch, yaw, 0)
    this.pose(s)
  }

  /** Carried lying flat, `up` metres above the wearer's feet. */
  wear(wearer: THREE.Object3D, size: number, sec: number, up: number): void {
    const s = this.take(size, sec)
    s.wearer = wearer
    s.up = up
    s.mesh.rotation.set(-Math.PI / 2, 0, 0)
    this.pose(s)
  }

  private pose(s: SealSlot): void {
    const over = clamp01((s.age - s.sec) / 0.3)
    if (s.wearer) {
      const p = s.wearer.position
      s.mesh.position.set(p.x, p.y + s.up, p.z)
    }
    s.mesh.scale.setScalar(s.size * (1 + 0.3 * over))
    const u = s.mat.uniforms
    u.uTime.value = s.age
    u.uGrow.value = easeOut(s.age / 0.28)
    u.uOpacity.value = 1 - over
  }

  update(dt: number): void {
    for (const s of this.slots) {
      if (!s.mesh.visible) continue
      s.age += dt
      if (s.age >= s.sec + 0.3) s.mesh.visible = false
      else this.pose(s)
    }
  }

  stop(): void {
    for (const s of this.slots) s.mesh.visible = false
  }

  dispose(): void {
    for (const s of this.slots) {
      this.scene.remove(s.mesh)
      s.mat.dispose()
    }
    this.geo.dispose()
  }
}

/** A wall around the fight. Only the far inside is drawn, so nobody is ever hidden behind it. */
export class Backdrop {
  private age = 0
  private hold = 0
  private readonly mat: THREE.ShaderMaterial
  private readonly mesh: THREE.Mesh

  constructor(private readonly scene: THREE.Scene, fragment: string, private readonly height: number) {
    this.mat = material(fragment, { uTime: 0, uGrow: 0, uOpacity: 0 }, THREE.BackSide)
    this.mesh = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1, 1, 48, 1, true).translate(0, 0.5, 0), this.mat)
    this.mesh.renderOrder = 1
    park(scene, this.mesh)
  }

  get active(): boolean {
    return this.mesh.visible
  }

  start(x: number, z: number, radius: number, hold: number): void {
    this.age = 0
    this.hold = hold
    this.mesh.position.set(x, getWalkableHeight(x, z) - 0.6, z)
    this.mesh.scale.set(radius, this.height, radius)
    this.mesh.visible = true
    this.update(0)
  }

  /** Fades from now on. */
  end(): void {
    this.hold = Math.min(this.hold, this.age)
  }

  update(dt: number): void {
    if (!this.mesh.visible) return
    this.age += dt
    const over = clamp01((this.age - this.hold) / 0.6)
    const u = this.mat.uniforms
    u.uTime.value = this.age
    u.uGrow.value = easeOut(this.age / 0.7)
    u.uOpacity.value = 1 - over
    if (over >= 1) this.stop()
  }

  stop(): void {
    this.mesh.visible = false
  }

  dispose(): void {
    this.scene.remove(this.mesh)
    this.mesh.geometry.dispose()
    this.mat.dispose()
  }
}
