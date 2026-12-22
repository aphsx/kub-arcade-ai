import * as THREE from 'three'
import { getWalkableHeight } from '@/game/world/Heightmap'
import { park } from './BerserkerSkillVfx'

/**
 * The Summoner's effects, kept simple: cyan stars for the fox and the dragon (the Mage's star shader),
 * leaves and petals for the golem. A fixed pool of flecks, parked hidden until used.
 */
export type Fleck = 'star' | 'leaf' | 'petal'

const COUNT: Record<Fleck, number> = { star: 72, leaf: 32, petal: 10 }

interface Piece {
  mesh: THREE.Mesh
  vel: THREE.Vector3
  age: number
  life: number
  size: number
  gravity: number
  drag: number
  tail: number
  grow: number
}

const _look = new THREE.Vector3()

export class SummonVfx {
  private readonly leafGeo: THREE.BufferGeometry
  private readonly leafMats = {
    leaf: new THREE.MeshBasicMaterial({ color: 0x7fc24a, side: THREE.DoubleSide }),
    petal: new THREE.MeshBasicMaterial({ color: 0xff9fb8, side: THREE.DoubleSide }),
  }
  private readonly pools: Record<Fleck, Piece[]>
  private readonly cursor: Record<Fleck, number> = { star: 0, leaf: 0, petal: 0 }
  private live = 0

  constructor(
    private readonly scene: THREE.Scene,
    makeStar: () => THREE.Mesh,
  ) {
    this.leafGeo = new THREE.BufferGeometry()
    this.leafGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.5, 0.3, 0, 0, 0, 0, -0.5, -0.3, 0, 0], 3))
    this.leafGeo.setIndex([0, 1, 2, 0, 2, 3])
    const build = (kind: Fleck): Piece[] =>
      Array.from({ length: COUNT[kind] }, () => {
        const mesh = kind === 'star' ? makeStar() : new THREE.Mesh(this.leafGeo, this.leafMats[kind])
        park(scene, mesh)
        return { mesh, vel: new THREE.Vector3(), age: 0, life: 1, size: 1, gravity: 0, drag: 0, tail: 0, grow: 0 }
      })
    this.pools = { star: build('star'), leaf: build('leaf'), petal: build('petal') }
  }

  private take(kind: Fleck): Piece {
    const pool = this.pools[kind]
    const i = this.cursor[kind]
    this.cursor[kind] = (i + 1) % pool.length
    const p = pool[i]
    if (!p.mesh.visible) this.live++
    p.mesh.visible = true
    p.age = 0
    return p
  }

  /** Flecks thrown out from a point. `up` adds lift, leaves and petals fall back down. */
  burst(kind: Fleck, x: number, y: number, z: number, count: number, speed: number, up: number, size: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.take(kind)
      const a = (i / count) * Math.PI * 2 + Math.random()
      const s = speed * (0.45 + Math.random() * 0.55)
      p.vel.set(Math.sin(a) * s, up * (0.3 + Math.random() * 0.9), Math.cos(a) * s)
      p.mesh.position.set(x, y, z)
      p.mesh.rotation.set(Math.random() * 3, Math.random() * 6, Math.random() * 3)
      p.size = size * (0.6 + Math.random() * 0.6)
      p.life = 0.45 + Math.random() * 0.4
      p.gravity = kind === 'star' ? 0 : 9
      p.drag = kind === 'star' ? 4 : 1.6
      p.tail = 0
      p.grow = 0
    }
  }

  /** Starfire: tailed stars rushing out of the dragon's mouth through a cone, swelling as they go. */
  breath(x: number, y: number, z: number, yaw: number, range: number, spread: number): void {
    for (let i = 0; i < 16; i++) {
      const p = this.take('star')
      const a = yaw + (Math.random() - 0.5) * spread
      const sec = 0.3 + Math.random() * 0.16
      const d = range * (0.55 + Math.random() * 0.45)
      p.mesh.position.set(x + Math.sin(yaw) * Math.random(), y, z + Math.cos(yaw) * Math.random())
      const endY = getWalkableHeight(x + Math.sin(a) * d, z + Math.cos(a) * d) + 0.3
      p.vel.set((Math.sin(a) * d) / sec, (endY - y) / sec, (Math.cos(a) * d) / sec)
      p.mesh.lookAt(_look.copy(p.mesh.position).add(p.vel))
      p.size = 0.45 + Math.random() * 0.5
      p.life = sec
      p.gravity = 0
      p.drag = 0
      p.tail = 2.2
      p.grow = 1.8
    }
  }

  hasActive(): boolean {
    return this.live > 0
  }

  update(dt: number): void {
    if (this.live === 0) return
    for (const kind of ['star', 'leaf', 'petal'] as const) {
      for (const p of this.pools[kind]) {
        if (!p.mesh.visible) continue
        p.age += dt
        const t = p.age / p.life
        if (t >= 1) {
          p.mesh.visible = false
          this.live--
          continue
        }
        p.vel.multiplyScalar(Math.exp(-p.drag * dt))
        p.vel.y -= p.gravity * dt
        p.mesh.position.addScaledVector(p.vel, dt)
        const size = p.size * (1 + p.grow * t) * (1 - t * t)
        if (kind === 'star') p.mesh.scale.set(size, size, p.tail ? p.tail * (1 - t * 0.4) : 0.01)
        else {
          p.mesh.scale.setScalar(size)
          p.mesh.rotation.x += dt * 9
          p.mesh.rotation.z += dt * 6
        }
      }
    }
  }

  stop(): void {
    for (const pool of Object.values(this.pools)) for (const p of pool) p.mesh.visible = false
    this.live = 0
  }

  dispose(): void {
    this.stop()
    for (const pool of Object.values(this.pools)) for (const p of pool) this.scene.remove(p.mesh)
    this.leafGeo.dispose()
    this.leafMats.leaf.dispose()
    this.leafMats.petal.dispose()
  }
}
