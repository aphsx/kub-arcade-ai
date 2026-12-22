import * as THREE from 'three'
import { SHARED_GPU_RESOURCE } from '@/game/rendering/sharedGpuResources'
import { getWalkableHeight } from '@/game/world/Heightmap'
import { park } from './BerserkerSkillVfx'
import { UV_VERTEX, clamp01, easeOut } from './HeavenfallVfx'
import { NOISE, StormArena, WindWings, clawPool, pillarPool, ringPool } from './RangerWindVfx'

/**
 * Ranger effects: jade wind, white feathers and a hawk. Arrows drag a streak of wind, the hawk
 * circles whoever is marked, and R sends a storm hawk that leaves a gale turning on the ground.
 *
 * Everything is built once, parked hidden so boot warms its shaders, and restarted per use.
 */

/** A live enemy: read every frame, so the hawk and the gale stay on it */
export type Prey = { x: number; z: number }

const _v = new THREE.Vector3()
const _d = new THREE.Object3D()

// --- Arrows: a solid shaft along +Z and a wind streak behind it ---------------------------------------

/** The mesh's X scale is the size of the arrow, its Z scale the length of the streak. */
const ARROW_VERTEX = /* glsl */ `
  attribute vec3 aTint;
  attribute float aTail;
  varying vec2 vUv;
  varying vec3 vTint;
  varying float vTail;
  void main() {
    vUv = uv;
    vTint = aTint;
    vTail = aTail;
    float size = length(modelMatrix[0].xyz);
    float len = length(modelMatrix[2].xyz);
    vec4 p;
    if (aTail < 0.5) {
      p = modelViewMatrix * vec4(position.x, position.y * size, position.z * size / len, 1.0);
    } else {
      p = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      vec3 back = normalize((modelViewMatrix * vec4(0.0, 0.0, -1.0, 0.0)).xyz);
      p.xyz += back * uv.x * len;
      p.xyz += normalize(cross(back, p.xyz) + vec3(0.0, 0.0001, 0.0)) * (uv.y - 0.5) * size * 0.5;
    }
    gl_Position = projectionMatrix * p;
  }
`
const ARROW_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vTint;
  varying float vTail;
  ${NOISE}
  void main() {
    if (vTail < 0.5) {
      gl_FragColor = vec4(vTint, 1.0);
      return;
    }
    float k = vUv.x;
    float y = abs(vUv.y - 0.5) * 2.0;
    float n = noise(vec2(k * 7.0 - uTime * 16.0, vUv.y * 6.0));
    float wide = 0.25 + 0.6 * smoothstep(0.0, 0.35, k);
    float a = (1.0 - smoothstep(wide * (0.35 + 0.65 * n), wide, y)) * pow(1.0 - k, 1.3);
    if (a < 0.02) discard;
    vec3 col = mix(vec3(1.1, 1.4, 1.2), vec3(0.08, 0.85, 0.42), smoothstep(0.05, 0.6, k + y * 0.4));
    gl_FragColor = vec4(col, a);
  }
`

/** Collects tinted triangles: `[x, y, z]` corners, three at a time. */
class Mold {
  readonly pos: number[] = []
  readonly uv: number[] = []
  readonly tint: number[] = []
  readonly extra: number[] = []

  tri(tint: number[], extra: number, ...pts: number[][]): this {
    for (const p of pts) {
      this.pos.push(p[0], p[1], p[2])
      this.uv.push(p[3] ?? 0, p[4] ?? 0)
      this.tint.push(tint[0], tint[1], tint[2])
      this.extra.push(extra)
    }
    return this
  }

  /** A long eight-sided gem: `at` is its widest ring, pointed at both ends. */
  spindle(tint: number[], back: number[], front: number[], at: number[], rx: number, ry: number): this {
    const ring = Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2
      return [at[0] + Math.cos(a) * rx, at[1] + Math.sin(a) * ry, at[2]]
    })
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % 8]
      this.tri(tint, 0, p, q, front).tri(tint, 0, q, p, back)
    })
    return this
  }

  build(extraName: string): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(this.tint, 3))
    g.setAttribute(extraName, new THREE.Float32BufferAttribute(this.extra, 1))
    return g
  }
}

function buildArrow(): THREE.BufferGeometry {
  const m = new Mold()
  m.tri([0, 0, 0], 1, [0, 0, 0, 0, 0], [0, 0, 0, 1, 0], [0, 0, 0, 0, 1])
  m.tri([0, 0, 0], 1, [0, 0, 0, 1, 0], [0, 0, 0, 1, 1], [0, 0, 0, 0, 1])
  m.spindle([0.5, 0.95, 0.68], [0, 0, -0.62], [0, 0, 0.5], [0, 0, 0.1], 0.035, 0.035)
  m.spindle([1.25, 1.4, 1.3], [0, 0, 0.36], [0, 0, 0.86], [0, 0, 0.46], 0.11, 0.05)
  for (const [x, y] of [[0.15, 0], [-0.15, 0], [0, 0.15]]) {
    m.tri([1, 1.1, 1], 0, [0, 0, -0.28], [x, y, -0.52], [0, 0, -0.52]).tri([0.1, 0.7, 0.4], 0, [0, 0, -0.52], [x, y, -0.52], [x, y, -0.72])
  }
  return m.build('aTail')
}

// --- The hawk ----------------------------------------------------------------------------------------

/** `aWing` marks the wings: they beat by `uFlap` radians, the tips more than the roots. */
const HAWK_VERTEX = /* glsl */ `
  attribute vec3 aTint;
  attribute float aWing;
  uniform float uFlap;
  varying vec3 vTint;
  varying vec3 vEye;
  varying vec3 vAt;
  void main() {
    vTint = aTint;
    vec3 p = position;
    if (aWing > 0.5) {
      float reach = abs(p.x);
      float a = uFlap * (0.55 + 0.35 * reach);
      p.x = sign(p.x) * reach * cos(a);
      p.y += reach * sin(a);
    }
    vAt = position;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vEye = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`
const HAWK_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uStorm;
  uniform float uOpacity;
  varying vec3 vTint;
  varying vec3 vEye;
  varying vec3 vAt;
  ${NOISE}
  void main() {
    vec3 n = normalize(cross(dFdx(vEye), dFdy(vEye)));
    float light = 0.62 + 0.38 * abs(dot(n, normalize(vec3(-0.3, 0.8, 0.5))));
    vec3 col = vTint * light;
    float a = uOpacity;
    if (uStorm > 0.5) {
      float flow = noise(vec2(abs(vAt.x) * 7.0, vAt.z * 5.0 + uTime * 9.0));
      float lum = min(1.0, dot(vTint, vec3(0.6)));
      col = mix(vec3(0.0, 0.16, 0.08), vec3(0.01, 0.62, 0.24), smoothstep(0.25, 0.8, flow * 0.7 + lum * 0.4));
      col = mix(col, vec3(0.6, 1.3, 0.85), smoothstep(0.78, 1.05, flow * 0.6 + lum * 0.5));
      a *= 0.7 + 0.3 * smoothstep(0.2, 0.7, flow + lum * 0.4);
    }
    if (a < 0.02) discard;
    gl_FragColor = vec4(col, a);
  }
`

function buildHawk(): THREE.BufferGeometry {
  const BROWN = [0.17, 0.07, 0.03]
  const DARK = [0.05, 0.03, 0.03]
  const CREAM = [0.72, 0.52, 0.3]
  const JADE = [0.02, 0.4, 0.17]
  const m = new Mold()
  m.spindle(CREAM, [0, 0, -0.6], [0, 0.06, 0.6], [0, 0, 0.12], 0.17, 0.16)
  m.spindle(BROWN, [0, 0.08, -0.62], [0, 0.14, 0.5], [0, 0.06, 0.05], 0.16, 0.13)
  m.spindle(CREAM, [0, 0.08, 0.36], [0, 0.08, 0.8], [0, 0.1, 0.58], 0.12, 0.12)
  m.spindle([1.1, 0.72, 0.12], [0, 0.07, 0.66], [0, 0, 0.92], [0, 0.07, 0.74], 0.045, 0.05)
  for (const s of [-1, 1]) {
    // tail fan
    m.tri(BROWN, 0, [0, 0.02, -0.4], [s * 0.16, 0.02, -1.05], [0, 0.02, -1.1])
    m.tri(CREAM, 0, [0, 0.02, -0.4], [s * 0.34, 0.02, -0.95], [s * 0.16, 0.02, -1.05])
    // flight feathers: a fan of separate blades, darker toward the tip
    const tips = [[0.42, -0.5], [0.72, -0.56], [1.0, -0.56], [1.28, -0.5], [1.52, -0.36], [1.72, -0.16], [1.84, 0.08]]
    tips.forEach(([x, z], i) => {
      const k = i / (tips.length - 1)
      const rootA = [s * (0.1 + 1.02 * k), 0.05, 0.12 + 0.18 * Math.sin(k * 2.6)]
      const rootB = [s * (0.28 + 1.0 * k), 0.05, 0.14 + 0.18 * Math.sin(k * 2.6)]
      m.tri(i > 4 ? DARK : i % 2 ? BROWN : [0.27, 0.12, 0.05], 1, rootA, [s * x, 0.03, z], rootB)
      m.tri(i > 4 ? DARK : CREAM, 1, rootB, [s * x, 0.03, z], [s * (x + 0.24), 0.03, z + 0.14])
    })
    // coverts and the leading edge
    m.tri(BROWN, 1, [s * 0.08, 0.08, 0.36], [s * 0.72, 0.09, 0.46], [s * 0.08, 0.07, -0.12])
    m.tri(BROWN, 1, [s * 0.72, 0.09, 0.46], [s * 0.78, 0.07, -0.02], [s * 0.08, 0.07, -0.12])
    m.tri(JADE, 1, [s * 0.72, 0.09, 0.46], [s * 1.36, 0.07, 0.3], [s * 0.78, 0.07, -0.02])
  }
  return m.build('aWing')
}

const hawkMaterial = (storm: boolean) =>
  new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFlap: { value: 0 }, uStorm: { value: storm ? 1 : 0 }, uOpacity: { value: 1 } },
    vertexShader: HAWK_VERTEX,
    fragmentShader: HAWK_FRAGMENT,
    side: THREE.DoubleSide,
    transparent: storm,
    depthWrite: !storm,
  })

/** The companion: dives at its prey, then circles overhead for as long as the mark lasts. */
class Hawk {
  private mode: 'away' | 'dive' | 'circle' | 'leave' = 'away'
  private age = 0
  private sec = 0.2
  private time = 0
  private turn = 0
  private prey: Prey | null = null
  private readonly from = new THREE.Vector3()
  private readonly next = new THREE.Vector3()
  private readonly mat = hawkMaterial(false)
  private readonly mesh: THREE.Mesh

  constructor(private readonly scene: THREE.Scene, geo: THREE.BufferGeometry) {
    this.mesh = new THREE.Mesh(geo, this.mat)
    park(scene, this.mesh)
  }

  get active(): boolean {
    return this.mode !== 'away'
  }

  /** Starts from wherever it is; `from` is used when it was not in sight. */
  dive(from: THREE.Vector3, prey: Prey, sec: number): void {
    this.from.copy(this.mode === 'away' ? from : this.mesh.position)
    this.mesh.position.copy(this.from)
    this.prey = prey
    this.sec = sec
    this.age = 0
    this.mode = 'dive'
    this.mesh.visible = true
  }

  release(): void {
    if (this.mode === 'away' || this.mode === 'leave') return
    this.mode = 'leave'
    this.age = 0
    this.from.copy(this.mesh.position)
  }

  update(dt: number): void {
    if (this.mode === 'away') return
    this.time += dt
    this.age += dt
    let flap = Math.sin(this.time * 11) * 0.5 + 0.12
    let size = 1
    if (this.mode === 'leave') {
      const t = this.age / 0.7
      if (t >= 1) {
        this.stop()
        return
      }
      this.next.set(this.from.x + Math.sin(this.turn) * 9 * t, this.from.y + 7 * t * t, this.from.z + Math.cos(this.turn) * 9 * t)
      flap = Math.sin(this.time * 20) * 0.7
      size = 1 - t * t
    } else if (this.prey) {
      const { x, z } = this.prey
      const floor = getWalkableHeight(x, z)
      if (this.mode === 'dive') {
        const t = clamp01(this.age / this.sec)
        this.next.set(x, floor + 1.2, z).lerpVectors(this.from, _v.copy(this.next), t * t)
        flap = 0.95 - 0.5 * t
        if (t >= 1) {
          this.mode = 'circle'
          this.age = 0
        }
      } else {
        this.turn += dt * 2.6
        const up = easeOut(this.age / 0.6)
        this.next.set(x + Math.sin(this.turn) * 1.7 * up, floor + 1.2 + 2.3 * up, z + Math.cos(this.turn) * 1.7 * up)
      }
    }
    _v.copy(this.next).sub(this.mesh.position)
    if (_v.lengthSq() > 1e-5) {
      _d.position.copy(this.mesh.position)
      _d.lookAt(this.next)
      this.mesh.quaternion.slerp(_d.quaternion, 1 - Math.exp(-dt * 16))
      if (this.mode === 'circle') this.mesh.rotateZ(-0.05)
      if (this.mode === 'dive') this.turn = Math.atan2(_v.x, _v.z)
    }
    this.mesh.position.copy(this.next)
    this.mesh.scale.setScalar(1.5 * size)
    this.mat.uniforms.uFlap.value = flap
  }

  stop(): void {
    this.mode = 'away'
    this.prey = null
    this.mesh.visible = false
  }

  dispose(): void {
    this.scene.remove(this.mesh)
    this.mat.dispose()
  }
}

const ECHO_GAP = 2.6

/** R: a hawk made of wind, wider than the lane it flies, that comes in low from behind the archer. */
class StormHawk {
  active = false
  private age = 0
  private run = { x: 0, z: 0, yaw: 0, start: 0, low: 0, end: 0, speed: 1, wait: 0 }
  /** The bird and the two echoes streaming behind it */
  private readonly birds: Array<{ mesh: THREE.Mesh; mat: THREE.ShaderMaterial }>

  constructor(private readonly scene: THREE.Scene, geo: THREE.BufferGeometry) {
    this.birds = [0, 1, 2].map(() => {
      const mat = hawkMaterial(true)
      const mesh = new THREE.Mesh(geo, mat)
      mesh.renderOrder = 3
      mesh.rotation.order = 'YXZ'
      park(scene, mesh)
      return { mesh, mat }
    })
  }

  /** Flies along `yaw` through (x, z): skims the ground from `low` to `end` metres ahead of it, then climbs. */
  fly(x: number, z: number, yaw: number, low: number, end: number, speed: number, wait: number): void {
    this.active = true
    this.age = 0
    this.run = { x, z, yaw, start: low - 11, low, end, speed, wait }
    for (const b of this.birds) b.mesh.visible = false
  }

  update(dt: number): void {
    if (!this.active) return
    this.age += dt
    const r = this.run
    // `wait` is when it reaches the low stretch
    const s = r.low + (this.age - r.wait) * r.speed
    if (s > r.end + 14 + ECHO_GAP * this.birds.length) {
      this.stop()
      return
    }
    this.birds.forEach((b, i) => this.place(b.mesh, b.mat, s - i * ECHO_GAP, 1 - i * 0.34))
  }

  private place(mesh: THREE.Mesh, mat: THREE.ShaderMaterial, s: number, strength: number): void {
    const r = this.run
    mesh.visible = s >= r.start
    if (!mesh.visible) return
    const off = s < r.low ? r.low - s : Math.max(0, s - r.end)
    const lift = (off / 11) ** 1.15 * 12
    const at = Math.min(Math.max(s, 0), r.end)
    const floor = getWalkableHeight(r.x + Math.sin(r.yaw) * at, r.z + Math.cos(r.yaw) * at)
    mesh.position.set(r.x + Math.sin(r.yaw) * s, floor + 2.4 + lift, r.z + Math.cos(r.yaw) * s)
    mesh.rotation.set((s < r.low ? 1 : -1) * Math.min(0.7, off * 0.09), r.yaw, 0)
    mesh.scale.setScalar(4.2 + (1 - strength))
    const u = mat.uniforms
    u.uTime.value = this.age
    u.uFlap.value = s < r.low ? 0.6 : 0.12 + 0.5 * Math.sin((s - r.low) * 0.55)
    u.uOpacity.value = strength * Math.min(clamp01((s - r.start - 3) / 6), 1 - clamp01((s - r.end - 4) / 10))
  }

  stop(): void {
    this.active = false
    for (const b of this.birds) b.mesh.visible = false
  }

  dispose(): void {
    for (const b of this.birds) {
      this.scene.remove(b.mesh)
      b.mat.dispose()
    }
  }
}

// --- Marks on the ground ------------------------------------------------------------------------------

const SEGS = 12

/** A sheet that lies on the terrain, `halfX` by `halfZ`, its +Z turned to `yaw`. */
class GroundSheet {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private x = Infinity
  private z = Infinity

  constructor(private readonly scene: THREE.Scene, fragmentShader: string, uniforms: Record<string, THREE.IUniform>) {
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2, SEGS, SEGS),
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uGrow: { value: 0 }, uOpacity: { value: 0 }, ...uniforms },
        vertexShader: UV_VERTEX,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    )
    park(scene, this.mesh)
  }

  get u(): Record<string, THREE.IUniform> {
    return this.mesh.material.uniforms
  }

  lay(x: number, z: number, halfX: number, halfZ: number, yaw: number): void {
    this.x = x
    this.z = z
    const y = getWalkableHeight(x, z)
    this.mesh.position.set(x, y, z)
    const attr = this.mesh.geometry.attributes.position as THREE.BufferAttribute
    const uv = this.mesh.geometry.attributes.uv as THREE.BufferAttribute
    const sin = Math.sin(yaw)
    const cos = Math.cos(yaw)
    for (let i = 0; i < attr.count; i++) {
      const a = (uv.getX(i) * 2 - 1) * halfX
      const b = (uv.getY(i) * 2 - 1) * halfZ
      const dx = a * cos + b * sin
      const dz = b * cos - a * sin
      attr.setXYZ(i, dx, getWalkableHeight(x + dx, z + dz) - y + 0.12, dz)
    }
    attr.needsUpdate = true
  }

  /** Laid again only once the prey has really moved. */
  follow(p: Prey, half: number): void {
    if (Math.hypot(p.x - this.x, p.z - this.z) > 0.08) this.lay(p.x, p.z, half, half, 0)
  }

  dispose(): void {
    this.scene.remove(this.mesh)
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

/** Four talons closing on the prey; the ring burns down with the mark. */
const MARK_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uGrow;
  uniform float uOpacity;
  uniform float uLeft;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float ang = atan(p.x, p.y);
    float lit = step(abs(ang) / 3.14159, uLeft);
    float ring = 1.0 - smoothstep(0.03, 0.05, abs(r - 0.62));
    float quarter = mod(ang + uTime * 0.9, 1.5708) - 0.7854;
    float out1 = mix(1.25, 0.95, uGrow);
    float k = clamp((out1 - r) / 0.42, 0.0, 1.0);
    float talon = (1.0 - smoothstep(0.75, 1.0, abs(quarter + 0.25 * k * k) * r / (0.17 * (1.0 - k) + 0.001))) * step(r, out1) * step(out1 - 0.42, r);
    float pulse = 0.85 + 0.15 * sin(uTime * 7.0);
    vec3 col = mix(vec3(0.05, 0.6, 0.32), vec3(0.75, 1.4, 1.0), max(talon, lit * 0.6));
    float a = max(ring * mix(0.3, 1.0, lit), talon) * uOpacity * pulse;
    a = max(a, (1.0 - smoothstep(0.1, 0.62, r)) * 0.18 * uOpacity);
    if (a < 0.01) discard;
    gl_FragColor = vec4(col, a);
  }
`

/** Wind on the ground: a turning storm, or (`uLane`) a stream running along the strip. */
const GALE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uGrow;
  uniform float uOpacity;
  uniform float uLane;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float body, streak, edge;
    if (uLane > 0.5) {
      float side = abs(p.x);
      float n = noise(vec2(p.x * 9.0, p.y * 4.0 - uTime * 7.0));
      streak = smoothstep(0.62, 0.86, n * 0.75 + noise(vec2(p.x * 21.0, p.y * 7.0 - uTime * 11.0)) * 0.35);
      body = (1.0 - smoothstep(0.8, 1.0, side)) * step(vUv.y, uGrow) * smoothstep(0.0, 0.06, vUv.y) * (1.0 - smoothstep(0.93, 1.0, vUv.y));
      edge = smoothstep(0.66, 0.8, side) * (0.4 + 0.6 * n);
    } else {
      float r = length(p) / max(uGrow, 0.05);
      float a = atan(p.x, p.y) + log(r + 0.05) * 2.2 + uTime * 6.0;
      vec2 q = vec2(sin(a), cos(a)) * r;
      float n = noise(q * 4.0 + 7.0);
      streak = smoothstep(0.35, 0.95, sin(a * 5.0 + n * 3.0)) * smoothstep(0.08, 0.35, r) * (0.55 + 0.45 * n);
      body = 1.0 - smoothstep(0.93, 1.0, r);
      edge = smoothstep(0.82, 0.92, r) * (0.55 + 0.45 * n);
    }
    vec3 col = mix(vec3(0.0, 0.14, 0.07), vec3(0.01, 0.6, 0.24), streak);
    col = mix(col, vec3(0.45, 1.25, 0.75), max(edge * 0.6, smoothstep(0.88, 1.0, streak) * 0.8));
    float a = body * uOpacity * max(0.3, max(streak * 0.85, edge));
    if (a < 0.01) discard;
    gl_FragColor = vec4(col, a);
  }
`

/** Bands of wind climbing a funnel */
const FUNNEL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uGround;
  uniform float uOpacity;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    float h = vUv.y;
    float turn = vUv.x * 6.28318;
    float n = noise(vec2(sin(turn) * 1.6 + 4.0, h * 5.0 - uTime * 2.2) + cos(turn));
    float band = smoothstep(0.45, 0.95, sin(turn * 2.0 + h * 13.0 - uTime * 15.0) * 0.6 + n * 0.8);
    float a = band * smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.55, 1.0, h)) * uOpacity;
    // seen from the overhead camera it would hide the fight inside it
    a *= 1.0 - 0.7 * smoothstep(7.0, 14.0, cameraPosition.y - uGround);
    if (a < 0.015) discard;
    gl_FragColor = vec4(mix(vec3(0.0, 0.42, 0.17), vec3(0.2, 1.05, 0.52), band * n), a * 0.62);
  }
`
const FUNNELS = 3

/** Three gouges torn along +Z, still glowing at the lips */
const GOUGE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uGrow;
  uniform float uOpacity;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float best = 0.0, lip = 0.0;
    for (int k = -1; k <= 1; k++) {
      float i = float(k);
      float y = p.y / (0.95 - 0.18 * abs(i));
      float w = 0.15 * sqrt(max(0.0, 1.0 - y * y)) * step(-y, 2.0 * uGrow - 1.0);
      float x = abs(p.x - i * 0.48 - 0.12 * i * y + (noise(vec2(p.y * 9.0, i)) - 0.5) * 0.07);
      best = max(best, (1.0 - smoothstep(w * 0.9, w + 0.001, x)) * step(0.001, w));
      lip = max(lip, smoothstep(w * 0.45, w * 0.85, x) * (1.0 - smoothstep(w * 0.9, w + 0.001, x)) * step(0.001, w));
    }
    if (best < 0.01) discard;
    gl_FragColor = vec4(mix(vec3(0.01, 0.025, 0.015), vec3(0.15, 1.3, 0.6) * exp(-uTime * 0.9), lip), best * uOpacity);
  }
`

function buildFunnel(): THREE.BufferGeometry {
  const pts = [[0.28, 0], [0.36, 0.2], [0.5, 0.45], [0.74, 0.72], [1.05, 1]].map(([x, y]) => new THREE.Vector2(x, y))
  return new THREE.LatheGeometry(pts, 20)
}

class Gale {
  active = false
  private elapsed = 0
  private hold = 1
  private half = 1
  private prey: Prey | null = null
  private readonly sheet: GroundSheet
  private readonly funnelGeo = buildFunnel()
  private readonly funnelMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uGround: { value: 0 } },
    vertexShader: UV_VERTEX,
    fragmentShader: FUNNEL_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  private readonly funnels: THREE.Mesh[]
  private readonly arena: StormArena
  /** Metres along the lane, for each funnel */
  private lane: { x: number; z: number; yaw: number; length: number } | null = null

  constructor(private readonly scene: THREE.Scene) {
    this.sheet = new GroundSheet(scene, GALE_FRAGMENT, { uLane: { value: 0 } })
    this.funnels = Array.from({ length: FUNNELS }, () => new THREE.Mesh(this.funnelGeo, this.funnelMat))
    for (const f of this.funnels) f.renderOrder = 2
    park(scene, ...this.funnels)
    this.arena = new StormArena(scene)
  }

  private begin(hold: number, lane: boolean): void {
    this.active = true
    this.elapsed = 0
    this.hold = hold
    this.sheet.u.uLane.value = lane ? 1 : 0
    this.sheet.mesh.visible = true
    for (const f of this.funnels) f.visible = true
  }

  around(prey: Prey, radius: number, hold: number): void {
    this.prey = prey
    this.lane = null
    this.half = radius
    this.sheet.lay(prey.x, prey.z, radius, radius, 0)
    this.begin(hold, false)
    this.arena.start(0, radius, 0, radius * 2.1)
    this.update(0)
  }

  along(x: number, z: number, yaw: number, length: number, halfWidth: number, hold: number): void {
    this.prey = null
    this.lane = { x, z, yaw, length }
    this.half = halfWidth
    this.sheet.lay(x + (Math.sin(yaw) * length) / 2, z + (Math.cos(yaw) * length) / 2, halfWidth, length / 2, yaw)
    this.begin(hold, true)
    this.arena.start(yaw, halfWidth * 1.15, length / 2, length * 0.62)
    this.update(0)
  }

  update(dt: number): void {
    if (!this.active) return
    this.elapsed += dt
    const over = clamp01((this.elapsed - this.hold) / 0.4)
    if (over >= 1) {
      this.stop()
      return
    }
    const { u } = this.sheet
    u.uTime.value = this.funnelMat.uniforms.uTime.value = this.elapsed
    u.uGrow.value = easeOut(this.elapsed / 0.4)
    u.uOpacity.value = 0.9 * (1 - over)
    this.funnelMat.uniforms.uOpacity.value = Math.min(1, this.elapsed * 4) * (1 - over)
    if (this.prey) {
      this.sheet.follow(this.prey, this.half)
      const { x, z } = this.prey
      const y = (this.funnelMat.uniforms.uGround.value = getWalkableHeight(x, z))
      // one inside the other: a tight fast core, and two wide skirts that sway against each other
      this.funnels.forEach((f, i) => {
        const sway = i * 0.22
        f.position.set(x + Math.sin(this.elapsed * 2.6 + i * 2) * sway, y, z + Math.cos(this.elapsed * 2.1 + i * 2) * sway)
        f.rotation.y = i * 2.1 - this.elapsed * (3 - i)
        f.scale.set(this.half * (0.45 + 0.3 * i), 10 - i * 2.2, this.half * (0.45 + 0.3 * i))
      })
      this.arena.update(dt, x, z, 1 - over)
    } else if (this.lane) {
      const l = this.lane
      this.funnelMat.uniforms.uGround.value = getWalkableHeight(l.x, l.z)
      this.funnels.forEach((f, i) => {
        // each wanders up its own third of the lane and back
        const s = l.length * ((i + 0.5) / FUNNELS + 0.13 * Math.sin(this.elapsed * 2.2 + i * 2))
        const side = Math.sin(this.elapsed * 3.1 + i * 2.4) * this.half * 0.35
        const x = l.x + Math.sin(l.yaw) * s + Math.cos(l.yaw) * side
        const z = l.z + Math.cos(l.yaw) * s - Math.sin(l.yaw) * side
        f.position.set(x, getWalkableHeight(x, z), z)
        f.rotation.y = 0
        f.scale.set(this.half * 1.1, 6.5, this.half * 1.1)
      })
      this.arena.update(dt, l.x + (Math.sin(l.yaw) * l.length) / 2, l.z + (Math.cos(l.yaw) * l.length) / 2, 1 - over)
    }
  }

  stop(): void {
    this.active = false
    this.prey = null
    this.lane = null
    this.sheet.mesh.visible = false
    this.arena.stop()
    for (const f of this.funnels) f.visible = false
  }

  dispose(): void {
    this.sheet.dispose()
    this.arena.dispose()
    this.scene.remove(...this.funnels)
    this.funnelGeo.dispose()
    this.funnelMat.dispose()
  }
}

/** Everything the Ranger draws, except the particle bursts VfxManager adds on top. */
export class RangerVfx {
  readonly hawk: Hawk
  readonly storm: StormHawk
  readonly gale: Gale
  readonly wings: WindWings
  readonly claws: ReturnType<typeof clawPool>
  readonly rings: ReturnType<typeof ringPool>
  readonly pillars: ReturnType<typeof pillarPool>
  private readonly gouge: GroundSheet
  private gougeAge = 9
  private time = 0
  private marked: Prey | null = null
  private markAge = 0
  private readonly mark: GroundSheet
  private readonly hawkGeo = buildHawk()
  private readonly arrowGeo = buildArrow()
  private readonly arrowMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: ARROW_VERTEX,
    fragmentShader: ARROW_FRAGMENT,
    transparent: true,
    side: THREE.DoubleSide,
  })
  private readonly warm: THREE.Mesh

  constructor(private readonly scene: THREE.Scene) {
    // projectiles borrow these: their teardown must leave them alone
    this.arrowGeo.userData[SHARED_GPU_RESOURCE] = true
    this.arrowMat.userData[SHARED_GPU_RESOURCE] = true
    this.warm = new THREE.Mesh(this.arrowGeo, this.arrowMat)
    park(scene, this.warm)
    this.hawk = new Hawk(scene, this.hawkGeo)
    this.storm = new StormHawk(scene, this.hawkGeo)
    this.gale = new Gale(scene)
    this.wings = new WindWings(scene)
    this.claws = clawPool(scene)
    this.rings = ringPool(scene)
    this.pillars = pillarPool(scene)
    this.gouge = new GroundSheet(scene, GOUGE_FRAGMENT, {})
    this.mark = new GroundSheet(scene, MARK_FRAGMENT, { uLeft: { value: 1 } })
  }

  /** An arrow for one projectile. Its geometry and material are shared, so it is free to throw away. */
  arrow(size: number, streak: number, yaw: number): THREE.Mesh {
    const m = new THREE.Mesh(this.arrowGeo, this.arrowMat)
    m.scale.set(size, size, streak)
    m.rotation.y = yaw
    m.renderOrder = 3
    m.frustumCulled = false
    return m
  }

  /** Called every frame for the Ranger. `left` runs from 1 to 0 over the life of the mark. */
  syncMark(prey: Prey | null, left: number): void {
    if (prey !== this.marked) {
      this.marked = prey
      this.markAge = 0
      if (!prey) this.hawk.release()
    }
    this.mark.mesh.visible = prey !== null
    if (!prey) return
    this.mark.follow(prey, 1.9)
    this.mark.u.uLeft.value = left
  }

  /** The storm hawk's talons drag through the ground. */
  tear(x: number, z: number, yaw: number, size: number): void {
    this.gouge.lay(x, z, size * 0.7, size, yaw)
    this.gougeAge = 0
    this.gouge.mesh.visible = true
  }

  hasActive(): boolean {
    return (
      this.hawk.active || this.storm.active || this.gale.active || this.wings.active || this.claws.active || this.rings.active || this.pillars.active ||
      this.gouge.mesh.visible
    )
  }

  update(dt: number): void {
    this.time += dt
    this.arrowMat.uniforms.uTime.value = this.time
    this.hawk.update(dt)
    this.storm.update(dt)
    this.gale.update(dt)
    this.wings.update(dt)
    this.claws.update(dt)
    this.rings.update(dt)
    this.pillars.update(dt)
    if (this.gouge.mesh.visible) {
      this.gougeAge += dt
      const { u } = this.gouge
      u.uTime.value = this.gougeAge
      u.uGrow.value = clamp01(this.gougeAge / 0.12)
      u.uOpacity.value = 0.92 * (1 - clamp01((this.gougeAge - 3) / 0.8))
      if (this.gougeAge > 3.8) this.gouge.mesh.visible = false
    }
    if (!this.marked) return
    this.markAge += dt
    const { u } = this.mark
    u.uTime.value = this.time
    u.uGrow.value = easeOut(this.markAge / 0.25)
    u.uOpacity.value = clamp01(this.markAge / 0.1)
  }

  stop(): void {
    this.marked = null
    this.mark.mesh.visible = false
    this.hawk.stop()
    this.storm.stop()
    this.gale.stop()
    this.wings.stop()
    this.claws.stop()
    this.rings.stop()
    this.pillars.stop()
    this.gouge.mesh.visible = false
  }

  dispose(): void {
    this.stop()
    this.scene.remove(this.warm)
    this.mark.dispose()
    this.hawk.dispose()
    this.storm.dispose()
    this.gale.dispose()
    this.wings.dispose()
    this.claws.dispose()
    this.rings.dispose()
    this.pillars.dispose()
    this.gouge.dispose()
    this.hawkGeo.dispose()
    this.arrowGeo.dispose()
    this.arrowMat.dispose()
  }
}
