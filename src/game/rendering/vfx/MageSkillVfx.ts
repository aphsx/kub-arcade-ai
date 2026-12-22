import * as THREE from 'three'
import { SHARED_GPU_RESOURCE } from '@/game/rendering/sharedGpuResources'
import { getWalkableHeight } from '@/game/world/Heightmap'
import { park } from './BerserkerSkillVfx'
import { UV_VERTEX, clamp01, easeOut } from './HeavenfallVfx'

/**
 * Mage effects: four-point stars, midnight indigo and ice. Every shot is a star with a tail, star
 * charts mark the ground, the mirror is a window into the night sky, and ice grows where stars pass.
 *
 * Everything is built once, parked hidden so boot warms its shaders, and restarted per use.
 */

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
`

const _d = new THREE.Object3D()
const _hidden = new THREE.Matrix4().makeScale(0, 0, 0)
const _v = new THREE.Vector3()

// --- Stars: one billboard star and a tail along the mesh's own -Z ------------------------------------

/** The mesh's X scale is the size of the star, its Z scale the length of the tail. */
const STAR_VERTEX = /* glsl */ `
  attribute float aTail;
  uniform float uTime;
  uniform float uSpin;
  varying vec2 vUv;
  varying float vTail;
  void main() {
    vUv = uv;
    vTail = aTail;
    float size = length(modelMatrix[0].xyz);
    float len = length(modelMatrix[2].xyz);
    vec4 p = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    if (aTail < 0.5) {
      float a = uTime * uSpin;
      p.xy += mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy * size;
      p.z += size * 0.12;
    } else {
      vec3 back = normalize((modelViewMatrix * vec4(0.0, 0.0, -1.0, 0.0)).xyz);
      p.xyz += back * uv.x * len;
      p.xyz += normalize(cross(back, p.xyz) + vec3(0.0, 0.0001, 0.0)) * position.y * size * 0.42 * (1.0 - 0.75 * uv.x);
    }
    gl_Position = projectionMatrix * p;
  }
`
const STAR_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  varying float vTail;
  ${NOISE}
  void main() {
    vec3 col;
    float a;
    if (vTail < 0.5) {
      vec2 p = abs(vUv - 0.5) * 2.0;
      float d = pow(p.x, 0.58) + pow(p.y, 0.58);
      float body = 1.0 - smoothstep(0.94, 1.0, d);
      float halo = exp(-dot(p, p) * 7.0) * 0.6;
      col = mix(vec3(1.5, 1.6, 1.7), vec3(0.08, 0.72, 1.35), smoothstep(0.55, 0.78, d));
      col = mix(col, vec3(0.2, 0.1, 0.95), smoothstep(0.82, 0.98, d));
      col = mix(vec3(0.16, 0.14, 1.0), col, body);
      a = max(body, halo);
    } else {
      float k = vUv.x;
      float y = abs(vUv.y - 0.5) * 2.0;
      float n = noise(vec2(k * 9.0 - uTime * 14.0, vUv.y * 5.0));
      a = (1.0 - smoothstep(0.35 + 0.4 * n, 1.0, y)) * pow(1.0 - k, 1.2);
      col = mix(vec3(0.9, 1.4, 1.6), vec3(0.06, 0.5, 1.25), smoothstep(0.0, 0.3, k + y * 0.35));
      col = mix(col, vec3(0.2, 0.06, 0.75), smoothstep(0.3, 0.85, k + y * 0.2));
    }
    a *= uOpacity;
    if (a < 0.015) discard;
    gl_FragColor = vec4(col, a);
  }
`

function buildStarGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  const pos: number[] = []
  const uv: number[] = []
  const tail: number[] = []
  // the tail first, so the star is drawn over it
  for (const t of [1, 0]) {
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      pos.push(x - 0.5, y - 0.5, 0)
      uv.push(x, y)
      tail.push(t)
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('aTail', new THREE.Float32BufferAttribute(tail, 1))
  g.setIndex([0, 1, 2, 1, 3, 2, 4, 5, 6, 5, 7, 6])
  return g
}

const starMaterial = (spin: number) =>
  new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSpin: { value: spin }, uOpacity: { value: 1 } },
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })

/** Where a homing star is headed: a live enemy, followed until it lands */
export type StarTarget = { x: number; z: number }

interface Seeker {
  mesh: THREE.Mesh
  from: THREE.Vector3
  to: StarTarget | null
  age: number
  sec: number
  bend: number
}

const ORBIT = 3
const SEEKERS = 6

// --- Star charts on the ground, and the upright one a lance is fired through ------------------------

/** `uSky` fills the circle with night; `uPull` draws everything toward the middle. */
const CHART_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uGrow;
  uniform float uOpacity;
  uniform float uSky;
  uniform float uPull;
  varying vec2 vUv;
  ${NOISE}
  vec2 node(float i) {
    float r = 0.46 + 0.26 * hash(vec2(i, 3.0));
    float a = i * 0.8976 + 0.5 * hash(vec2(i, 9.0));
    return vec2(sin(a), cos(a)) * r;
  }
  float ring(float r, float at, float w) { return 1.0 - smoothstep(w * 0.5, w, abs(r - at)); }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float ang = atan(p.x, p.y);
    float open = 0.94 * uGrow;
    float disc = 1.0 - smoothstep(open - 0.01, open, r);
    float turn = uTime * 0.35;
    float ticks = step(0.5, fract((ang + turn) * 5.73)) * ring(r, open - 0.075, 0.025);
    float ink = max(ring(r, open - 0.02, 0.022), ring(r, open - 0.13, 0.012));
    ink = max(ink, ticks);
    vec2 q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * p / max(uGrow, 0.05);
    float stars = 0.0;
    for (int k = 0; k < 7; k++) {
      float i = float(k);
      float shown = clamp(uGrow * 9.0 - i, 0.0, 1.0);
      vec2 a = node(i), b = node(mod(i + 1.0, 7.0));
      vec2 pa = q - a, ba = b - a;
      float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, shown);
      ink = max(ink, (1.0 - smoothstep(0.006, 0.014, length(pa - ba * h))) * 0.8 * shown);
      vec2 s = abs(pa) / 0.1;
      stars = max(stars, (1.0 - smoothstep(0.85, 1.0, pow(s.x, 0.6) + pow(s.y, 0.6))) * shown);
    }
    float swirl = smoothstep(0.72, 1.0, sin(ang * 5.0 + log(r + 0.02) * 9.0 + uTime * 11.0)) * smoothstep(0.0, 0.25, r) * uPull;
    vec2 cell = p * 16.0;
    float dust = step(0.9, hash(floor(cell))) * (1.0 - smoothstep(0.05, 0.28, length(fract(cell) - 0.5)));
    vec3 col = mix(vec3(0.02, 0.02, 0.13), vec3(0.09, 0.03, 0.28), noise(p * 4.0 + uTime * 0.6));
    col += vec3(0.5, 0.7, 1.0) * dust + vec3(0.12, 0.08, 0.6) * swirl;
    col += vec3(0.1, 0.5, 1.0) * uPull * exp(-r * r * 26.0) * (1.0 + 0.4 * sin(uTime * 24.0));
    col = mix(col, vec3(0.1, 0.85, 1.4), ink);
    col = mix(col, vec3(1.4, 1.5, 1.6), stars);
    float a = disc * uOpacity * max(max(ink, stars), uSky * (0.82 + 0.18 * swirl));
    if (a < 0.01) discard;
    gl_FragColor = vec4(col, a);
  }
`
const chartMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uGrow: { value: 0 }, uOpacity: { value: 0 }, uSky: { value: 1 }, uPull: { value: 0 } },
    vertexShader: UV_VERTEX,
    fragmentShader: CHART_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  })
const CHARTS = 3
const CHART_SEGS = 14

class StarChart {
  active = false
  elapsed = 0
  private hold = 1
  private readonly mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, CHART_SEGS, CHART_SEGS), chartMaterial())

  constructor(private readonly scene: THREE.Scene) {
    park(scene, this.mesh)
  }

  start(pos: THREE.Vector3, radius: number, hold: number, pull: boolean): void {
    this.active = true
    this.elapsed = 0
    this.hold = hold
    this.mesh.position.copy(pos)
    const attr = this.mesh.geometry.attributes.position as THREE.BufferAttribute
    const uv = this.mesh.geometry.attributes.uv as THREE.BufferAttribute
    for (let i = 0; i < attr.count; i++) {
      const x = (uv.getX(i) * 2 - 1) * radius
      const z = (uv.getY(i) * 2 - 1) * radius
      attr.setXYZ(i, x, getWalkableHeight(pos.x + x, pos.z + z) - pos.y + 0.12, z)
    }
    attr.needsUpdate = true
    this.mesh.material.uniforms.uPull.value = pull ? 1 : 0
    this.mesh.visible = true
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
    const u = this.mesh.material.uniforms
    u.uTime.value = this.elapsed
    u.uGrow.value = easeOut(this.elapsed / 0.35)
    u.uOpacity.value = 0.95 * (1 - over)
  }

  stop(): void {
    this.active = false
    this.mesh.visible = false
  }

  dispose(): void {
    this.scene.remove(this.mesh)
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

// --- Ice ------------------------------------------------------------------------------------------

const ICE_VERTEX = /* glsl */ `
  varying float vH;
  varying vec3 vN;
  varying vec3 vEye;
  void main() {
    vH = position.y;
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
    vEye = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`
const ICE_FRAGMENT = /* glsl */ `
  varying float vH;
  varying vec3 vN;
  varying vec3 vEye;
  void main() {
    vec3 n = normalize(vN);
    float light = 0.5 + 0.5 * dot(n, normalize(vec3(-0.4, 0.75, 0.5)));
    vec3 col = mix(vec3(0.05, 0.08, 0.5), vec3(0.12, 0.62, 1.05), smoothstep(0.0, 0.75, vH * 0.6 + light * 0.5));
    col = mix(col, vec3(0.95, 1.3, 1.45), smoothstep(0.62, 0.95, light * 0.65 + vH * 0.4));
    col += vec3(0.25, 0.4, 0.8) * pow(1.0 - abs(dot(n, vEye)), 3.0);
    gl_FragColor = vec4(col, 1.0);
  }
`
const SPIKES = 72

class IceField {
  private time = 0
  private next = 0
  private until = -1
  private readonly spikes = Array.from({ length: SPIKES }, () => ({ x: 0, y: 0, z: 0, size: 0, yaw: 0, lean: 0, born: 0, dies: -1 }))
  private readonly mat = new THREE.ShaderMaterial({ vertexShader: ICE_VERTEX, fragmentShader: ICE_FRAGMENT })
  private readonly mesh: THREE.InstancedMesh

  constructor(private readonly scene: THREE.Scene) {
    const lathe = new THREE.LatheGeometry([[0.24, -0.25], [0.2, 0.12], [0.1, 0.62], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 5)
    const geo = lathe.toNonIndexed()
    geo.computeVertexNormals()
    lathe.dispose()
    this.mesh = new THREE.InstancedMesh(geo, this.mat, SPIKES)
    for (let i = 0; i < SPIKES; i++) this.mesh.setMatrixAt(i, _hidden)
    park(scene, this.mesh)
  }

  get active(): boolean {
    return this.time < this.until
  }

  /** One spike leaning `lean` radians toward `yaw`; it sinks back after `hold` seconds. */
  grow(x: number, z: number, size: number, yaw: number, lean: number, hold: number, wait = 0): void {
    const s = this.spikes[this.next++ % SPIKES]
    s.x = x
    s.z = z
    s.y = getWalkableHeight(x, z)
    s.size = size
    s.yaw = yaw
    s.lean = lean
    s.born = this.time + wait
    s.dies = s.born + hold
    this.until = Math.max(this.until, s.dies + 0.3)
    this.mesh.visible = true
  }

  update(dt: number): void {
    if (!this.mesh.visible) return
    this.time += dt
    if (!this.active) {
      this.mesh.visible = false
      return
    }
    for (let i = 0; i < SPIKES; i++) {
      const s = this.spikes[i]
      const age = this.time - s.born
      const over = clamp01((this.time - s.dies) / 0.28)
      if (s.dies < 0 || age <= 0 || over >= 1) {
        this.mesh.setMatrixAt(i, _hidden)
        continue
      }
      const k = easeOut(age / 0.13) * (1 - over * over)
      _d.position.set(s.x, s.y - 0.05, s.z)
      _d.rotation.set(s.lean, s.yaw, 0, 'YXZ')
      _d.scale.set(s.size * (0.5 + 0.5 * k), s.size * k, s.size * (0.5 + 0.5 * k))
      _d.updateMatrix()
      this.mesh.setMatrixAt(i, _d.matrix)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }

  stop(): void {
    for (const s of this.spikes) s.dies = -1
    this.until = -1
    this.mesh.visible = false
  }

  dispose(): void {
    this.scene.remove(this.mesh)
    this.mesh.geometry.dispose()
    this.mesh.dispose()
    this.mat.dispose()
  }
}

// --- E: the mirror --------------------------------------------------------------------------------

const MIRROR_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uLeft;
  uniform float uFlash;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float ang = atan(p.x, p.y);
    float a = 1.0 - smoothstep(0.985, 1.0, r);
    if (a < 0.01) discard;
    float rim = smoothstep(0.84, 0.87, r);
    float lit = step(abs(ang) / 3.14159, uLeft);
    vec3 sky = mix(vec3(0.03, 0.03, 0.2), vec3(0.16, 0.06, 0.5), noise(p * 2.6 + vec2(uTime * 0.4, -uTime * 0.25)));
    vec2 cell = p * vec2(7.0, 11.0) + vec2(0.0, uTime * 0.5);
    vec2 s = abs(fract(cell) - 0.5) * 2.4;
    sky += vec3(0.7, 1.1, 1.5) * step(0.8, hash(floor(cell))) * (1.0 - smoothstep(0.7, 1.0, pow(s.x, 0.6) + pow(s.y, 0.6)));
    float glare = smoothstep(0.12, 0.0, abs(fract((p.x + p.y) * 0.32 - uTime * 0.55) - 0.5));
    sky += vec3(0.12, 0.4, 0.7) * glare;
    vec3 col = mix(sky, mix(vec3(0.12, 0.1, 0.5), vec3(0.3, 1.15, 1.6), lit), rim);
    col = mix(col, vec3(1.3, 1.6, 1.8), uFlash * (1.0 - 0.5 * r));
    gl_FragColor = vec4(col, a * mix(0.62 + 0.38 * uFlash, 1.0, rim));
  }
`

class NightMirror {
  active = false
  private elapsed = 0
  private sec = 2
  private flash = 0
  private readonly mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 2.9),
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uLeft: { value: 1 }, uFlash: { value: 0 } },
      vertexShader: UV_VERTEX,
      fragmentShader: MIRROR_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  )

  constructor(private readonly scene: THREE.Scene) {
    park(scene, this.mesh)
  }

  start(pos: THREE.Vector3, yaw: number, sec: number): void {
    this.active = true
    this.elapsed = 0
    this.sec = sec
    this.flash = 1
    // just past the clone, so it stands before its own glass
    this.mesh.position.set(pos.x + Math.sin(yaw) * 0.6, pos.y + 1.5, pos.z + Math.cos(yaw) * 0.6)
    this.mesh.rotation.y = yaw
    this.mesh.visible = true
    this.update(0)
  }

  shine(): void {
    this.flash = 1.2
  }

  update(dt: number): void {
    if (!this.active) return
    this.elapsed += dt
    // the skill ends it; this only guards against one that never came
    if (this.elapsed > this.sec + 0.5) {
      this.stop()
      return
    }
    this.flash = Math.max(0, this.flash - dt * 4.5)
    const u = this.mesh.material.uniforms
    u.uTime.value = this.elapsed
    u.uLeft.value = 1 - this.elapsed / this.sec
    u.uFlash.value = Math.min(1, this.flash)
    this.mesh.scale.set(easeOut(this.elapsed / 0.16), 0.6 + 0.4 * easeOut(this.elapsed / 0.12), 1)
  }

  stop(): void {
    this.active = false
    this.mesh.visible = false
  }

  dispose(): void {
    this.scene.remove(this.mesh)
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

// --- R: hail of starlight while the ice storm lasts -------------------------------------------------

const HAIL_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uRadius;
  varying float vH;
  float h1(float n) { return fract(sin(n * 91.7) * 4375.5); }
  void main() {
    float id = float(gl_InstanceID);
    float cycle = uTime * 1.9 + h1(id);
    float turn = floor(cycle);
    float k = fract(cycle);
    float a = h1(id + turn * 17.0) * 6.28318;
    float r = sqrt(h1(id * 1.7 + turn * 5.0)) * uRadius;
    vH = position.y;
    vec3 p = vec3(position.x, position.y * 1.5, position.z);
    p += vec3(sin(a) * r, 0.0, cos(a) * r) + vec3(-2.2, 9.0, -1.2) * (1.0 - k) + vec3(-0.24, 0.0, -0.13) * position.y * 1.5;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`
const HAIL_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying float vH;
  void main() {
    gl_FragColor = vec4(mix(vec3(1.2, 1.5, 1.7), vec3(0.08, 0.35, 1.1), smoothstep(0.05, 0.6, vH)), uOpacity * (1.0 - vH * 0.85));
  }
`
const HAIL = 40

/** Everything the Mage draws, except the particle bursts VfxManager adds on top. */
export class MageVfx {
  readonly ice: IceField
  readonly mirror: NightMirror
  private time = 0
  private readonly starGeo = buildStarGeometry()
  private readonly starMat = starMaterial(5)
  private readonly warm: THREE.Mesh
  private readonly orbit: THREE.Mesh[]
  private readonly orbitSize = new Array<number>(ORBIT).fill(0)
  private readonly seekers: Seeker[]
  private readonly charts: StarChart[]
  private readonly rune = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), chartMaterial())
  private runeAge = 9
  /** The falling star, and the flashes stars leave where they land */
  private readonly comet: THREE.Mesh
  private readonly flashes: Array<{ mesh: THREE.Mesh; mat: THREE.ShaderMaterial; age: number; size: number }>
  private readonly fall = { from: new THREE.Vector3(), to: new THREE.Vector3(), age: 0, sec: 1, on: false }
  private readonly hailMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uRadius: { value: 5 }, uOpacity: { value: 0 } },
    vertexShader: HAIL_VERTEX,
    fragmentShader: HAIL_FRAGMENT,
    transparent: true,
    depthWrite: false,
  })
  private readonly hail: THREE.InstancedMesh
  private hailLeft = 0

  constructor(private readonly scene: THREE.Scene) {
    // projectiles borrow these: their teardown must leave them alone
    this.starGeo.userData[SHARED_GPU_RESOURCE] = true
    this.starMat.userData[SHARED_GPU_RESOURCE] = true
    const star = (mat = this.starMat) => {
      const m = new THREE.Mesh(this.starGeo, mat)
      m.renderOrder = 3
      park(scene, m)
      return m
    }
    this.warm = star()
    this.orbit = Array.from({ length: ORBIT }, () => star())
    this.seekers = Array.from({ length: SEEKERS }, () => ({ mesh: star(), from: new THREE.Vector3(), to: null, age: 0, sec: 1, bend: 0 }))
    this.comet = star()
    this.flashes = Array.from({ length: 3 }, () => {
      const mat = starMaterial(0)
      return { mesh: star(mat), mat, age: 9, size: 1 }
    })
    this.charts = Array.from({ length: CHARTS }, () => new StarChart(scene))
    this.rune.rotation.order = 'YXZ'
    this.rune.material.uniforms.uSky.value = 0.35
    park(scene, this.rune)
    this.ice = new IceField(scene)
    this.mirror = new NightMirror(scene)
    this.hail = new THREE.InstancedMesh(new THREE.ConeGeometry(0.09, 1, 4).translate(0, 0.5, 0), this.hailMat, HAIL)
    park(scene, this.hail)
  }

  /** A star for one projectile. Its geometry and material are shared, so it is free to throw away. */
  bolt(size: number, tail: number, yaw: number): THREE.Mesh {
    const m = new THREE.Mesh(this.starGeo, this.starMat)
    m.scale.set(size, size, tail)
    m.rotation.y = yaw
    m.renderOrder = 3
    m.frustumCulled = false
    return m
  }

  /** Called every frame for the Mage. */
  syncOrbit(at: THREE.Vector3, count: number, dt: number): void {
    for (let i = 0; i < ORBIT; i++) {
      const size = (this.orbitSize[i] = clamp01(this.orbitSize[i] + (i < count ? dt * 6 : -dt * 12)))
      const m = this.orbit[i]
      m.visible = size > 0
      if (!m.visible) continue
      const a = this.time * 2.4 + (i / ORBIT) * Math.PI * 2
      const full = count >= ORBIT ? 1.35 : 1
      m.position.set(at.x + Math.sin(a) * 0.95, at.y + 1.45 + Math.sin(this.time * 3 + i * 2) * 0.12, at.z + Math.cos(a) * 0.95)
      m.rotation.y = a + Math.PI / 2
      m.scale.set(0.5 * full * size, 0.5 * full * size, 0.6 * full * size)
    }
  }

  /** An orbiting star breaks away and reaches `to` in `sec` seconds. */
  seek(i: number, from: THREE.Vector3, to: StarTarget, sec: number): void {
    const s = this.seekers.find((o) => !o.to) ?? this.seekers[i % SEEKERS]
    s.from.copy(this.orbit[i % ORBIT].visible ? this.orbit[i % ORBIT].position : from)
    s.to = to
    s.age = 0
    s.sec = sec
    s.bend = i % 2 ? -1 : 1
    s.mesh.position.copy(s.from)
    s.mesh.scale.set(0.9, 0.9, 1.8)
    s.mesh.visible = true
  }

  chart(pos: THREE.Vector3, radius: number, hold: number, pull = false): void {
    const c = this.charts.find((o) => !o.active) ?? this.charts.reduce((a, b) => (a.elapsed > b.elapsed ? a : b))
    c.start(pos, radius, hold, pull)
  }

  openRune(pos: THREE.Vector3, yaw: number): void {
    this.rune.position.copy(pos)
    this.rune.rotation.set(-0.12, yaw, 0)
    this.rune.visible = true
    this.runeAge = 0
  }

  dropStar(from: THREE.Vector3, to: THREE.Vector3, sec: number): void {
    const f = this.fall
    f.from.copy(from)
    f.to.copy(to)
    f.age = 0
    f.sec = sec
    f.on = true
    this.comet.position.copy(from)
    this.comet.lookAt(to)
    this.comet.visible = true
  }

  burstStar(pos: THREE.Vector3, size: number): void {
    const f = this.flashes.find((o) => !o.mesh.visible) ?? this.flashes.reduce((a, b) => (a.age > b.age ? a : b))
    f.mesh.position.copy(pos)
    f.mesh.visible = true
    f.age = 0
    f.size = size
  }

  startHail(pos: THREE.Vector3, radius: number, sec: number): void {
    this.hail.position.copy(pos)
    this.hailMat.uniforms.uRadius.value = radius
    this.hail.visible = true
    this.hailLeft = sec
  }

  hasActive(): boolean {
    return (
      this.ice.active || this.mirror.active || this.fall.on || this.flashes.some((o) => o.mesh.visible) || this.rune.visible || this.hail.visible ||
      this.charts.some((c) => c.active) || this.seekers.some((s) => s.to)
    )
  }

  update(dt: number): void {
    this.time += dt
    this.starMat.uniforms.uTime.value = this.time
    this.ice.update(dt)
    this.mirror.update(dt)
    for (const c of this.charts) c.update(dt)

    for (const s of this.seekers) {
      if (!s.to) continue
      s.age += dt
      const t = s.age / s.sec
      if (t >= 1) {
        s.to = null
        s.mesh.visible = false
        continue
      }
      const k = t * t
      const arc = Math.sin(t * Math.PI)
      const dx = s.to.x - s.from.x
      const dz = s.to.z - s.from.z
      const y = getWalkableHeight(s.to.x, s.to.z) + 1.1
      _v.set(
        s.from.x + dx * k - dz * 0.22 * s.bend * arc,
        s.from.y + (y - s.from.y) * k + arc * 1.1,
        s.from.z + dz * k + dx * 0.22 * s.bend * arc,
      )
      if (_v.distanceToSquared(s.mesh.position) > 1e-6) {
        // the star faces where it is going; the tail trails behind
        _d.position.copy(s.mesh.position)
        _d.lookAt(_v)
        s.mesh.quaternion.copy(_d.quaternion)
      }
      s.mesh.position.copy(_v)
    }

    if (this.rune.visible) {
      this.runeAge += dt
      const t = this.runeAge / 0.42
      const u = this.rune.material.uniforms
      u.uTime.value = this.runeAge * 6
      u.uGrow.value = easeOut(t * 2.6)
      u.uOpacity.value = 1 - clamp01((t - 0.5) * 2)
      this.rune.scale.setScalar(1.15 + 0.35 * clamp01((t - 0.5) * 2))
      if (t >= 1) this.rune.visible = false
    }

    const f = this.fall
    if (f.on) {
      f.age += dt
      const t = clamp01(f.age / f.sec)
      this.comet.position.lerpVectors(f.from, f.to, t ** 1.5)
      const size = 1.5 + 4 * t
      this.comet.scale.set(size, size, 4 + 9 * t)
      if (t >= 1) {
        f.on = false
        this.comet.visible = false
      }
    }

    for (const o of this.flashes) {
      if (!o.mesh.visible) continue
      o.age += dt
      const t = o.age / 0.4
      const size = o.size * (0.35 + 0.65 * easeOut(t * 2.2))
      o.mesh.scale.set(size, size, 0.01)
      o.mat.uniforms.uOpacity.value = 1 - clamp01((t - 0.25) / 0.75) ** 0.7
      if (t >= 1) o.mesh.visible = false
    }

    if (this.hail.visible) {
      this.hailLeft -= dt
      const u = this.hailMat.uniforms
      u.uTime.value = this.time
      u.uOpacity.value = clamp01(this.hailLeft / 0.3)
      if (this.hailLeft <= 0) this.hail.visible = false
    }
  }

  stop(): void {
    this.ice.stop()
    this.mirror.stop()
    for (const c of this.charts) c.stop()
    for (const s of this.seekers) {
      s.to = null
      s.mesh.visible = false
    }
    this.orbitSize.fill(0)
    for (const m of this.orbit) m.visible = false
    this.fall.on = false
    for (const o of this.flashes) o.mesh.visible = false
    this.comet.visible = this.rune.visible = this.hail.visible = false
  }

  dispose(): void {
    this.stop()
    this.ice.dispose()
    this.mirror.dispose()
    for (const c of this.charts) c.dispose()
    this.scene.remove(this.warm, this.comet, ...this.flashes.map((o) => o.mesh), this.rune, this.hail, ...this.orbit, ...this.seekers.map((s) => s.mesh))
    this.starGeo.dispose()
    this.starMat.dispose()
    for (const o of this.flashes) o.mat.dispose()
    this.rune.geometry.dispose()
    this.rune.material.dispose()
    this.hail.geometry.dispose()
    this.hail.dispose()
    this.hailMat.dispose()
  }
}
