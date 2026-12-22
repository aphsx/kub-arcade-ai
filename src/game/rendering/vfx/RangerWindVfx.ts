import * as THREE from 'three'
import { getWalkableHeight } from '@/game/world/Heightmap'
import { park } from './BerserkerSkillVfx'
import { UV_VERTEX, clamp01, easeOut } from './HeavenfallVfx'

/**
 * The big wind pieces of the Ranger's skills: wings that open on her back, claw marks, wind rings,
 * updrafts, and the storm that closes around R. RangerSkillVfx.ts puts them together.
 */

export const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
`

const windMaterial = (vertexShader: string, fragmentShader: string, uniforms: Record<string, number>, side: THREE.Side = THREE.DoubleSide) =>
  new THREE.ShaderMaterial({
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side,
  })

// --- One-shot shapes: `uT` runs 0..1 over their life ----------------------------------------------------

/** Always faces the camera; rotation.z rolls it. */
export const BILLBOARD_VERTEX = /* glsl */ `
  uniform float uRoll;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 p = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    float c = cos(uRoll), s = sin(uRoll);
    p.xy += mat2(c, s, -s, c) * position.xy * length(modelMatrix[0].xyz);
    p.z += 0.6;
    gl_Position = projectionMatrix * p;
  }
`
/** Three talons raked across, torn open from the top down, that then thin out. */
const CLAW_FRAGMENT = /* glsl */ `
  uniform float uT;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float drawn = smoothstep(0.0, 0.28, uT);
    float fade = 1.0 - smoothstep(0.45, 1.0, uT);
    float core = 0.0, body = 0.0;
    for (int k = -1; k <= 1; k++) {
      float i = float(k);
      float len = 0.92 - 0.2 * abs(i);
      float y = p.y / len;
      float x = p.x - i * 0.42 - 0.2 * (1.0 - y * y) + 0.1;
      float taper = sqrt(max(0.0, 1.0 - y * y)) * step(1.0 - 2.0 * drawn, y);
      float w = 0.13 * taper * (0.35 + 0.65 * fade);
      body = max(body, (1.0 - smoothstep(w * 0.8, w + 0.001, abs(x))) * step(0.001, w));
      core = max(core, (1.0 - smoothstep(w * 0.25, w * 0.55 + 0.001, abs(x))) * step(0.001, w));
    }
    if (body < 0.01) discard;
    vec3 col = mix(vec3(0.0, 0.42, 0.16), vec3(0.9, 1.7, 1.15), core);
    gl_FragColor = vec4(col, body * min(1.0, fade * 1.6));
  }
`
/** A hoop of wind in broken strokes, thrown outward. */
const RING_FRAGMENT = /* glsl */ `
  uniform float uT;
  uniform vec3 uDeep;
  uniform vec3 uLight;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float open = 0.25 + 0.7 * (1.0 - pow(1.0 - uT, 3.0));
    float a = atan(p.x, p.y) + r * 2.5 - uT * 5.0;
    float n = noise(vec2(sin(a), cos(a)) * 3.0 + 5.0);
    float w = (0.05 + 0.13 * n) * (1.0 - uT * 0.75);
    float hoop = 1.0 - smoothstep(w * 0.4, w, abs(r - open));
    float inner = smoothstep(open - 0.4, open, r) * step(r, open) * smoothstep(0.45, 0.8, n) * 0.55;
    float alpha = max(hoop, inner) * (1.0 - uT * uT);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(mix(uDeep, uLight, hoop * n * 1.1), alpha);
  }
`
/** An updraft: streaks racing up an open column. */
const PILLAR_FRAGMENT = /* glsl */ `
  uniform float uT;
  uniform vec3 uDeep;
  uniform vec3 uLight;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    float a = vUv.x * 6.28318;
    float n = noise(vec2(sin(a) * 9.0 + cos(a) * 6.0 + 20.0, vUv.y * 2.2 - uT * 6.0 + cos(a) * 2.0));
    float streak = smoothstep(0.5, 0.85, n);
    float top = smoothstep(0.0, 0.35, uT * 2.2 - vUv.y + 0.35);
    float alpha = 0.8 * streak * top * (1.0 - vUv.y) * (1.0 - smoothstep(0.35, 1.0, uT));
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(mix(uDeep, uLight, smoothstep(0.7, 0.95, n)), alpha);
  }
`

/** Rings and pillars in another hero's colours: the dark and the bright end. */
export interface Tint {
  deep: THREE.Color
  light: THREE.Color
}
export const JADE: Tint = { deep: new THREE.Color(0, 0.41, 0.165), light: new THREE.Color(0.35, 1.25, 0.7) }
export const SUN: Tint = { deep: new THREE.Color(1, 0.3, 0), light: new THREE.Color(1.7, 1.25, 0.45) }
export const STARLIGHT: Tint = { deep: new THREE.Color(0.1, 0.12, 0.95), light: new THREE.Color(0.35, 1.2, 1.7) }

/** A few copies of one shape, each restarted when it is needed. */
export class ShapePool {
  private readonly items: Array<{ mesh: THREE.Mesh; mat: THREE.ShaderMaterial; age: number; sec: number }>

  constructor(private readonly scene: THREE.Scene, count: number, private readonly geo: THREE.BufferGeometry, vertex: string, fragment: string, side: THREE.Side = THREE.DoubleSide) {
    this.items = Array.from({ length: count }, () => {
      const mat = windMaterial(vertex, fragment, { uT: 0, uRoll: 0 }, side)
      mat.uniforms.uDeep = { value: JADE.deep }
      mat.uniforms.uLight = { value: JADE.light }
      const mesh = new THREE.Mesh(geo, mat)
      mesh.renderOrder = 4
      mesh.rotation.order = 'YXZ'
      park(scene, mesh)
      return { mesh, mat, age: 0, sec: 1 }
    })
  }

  get active(): boolean {
    return this.items.some((o) => o.mesh.visible)
  }

  start(pos: THREE.Vector3, size: number, sec: number, o: { yaw?: number; pitch?: number; roll?: number; height?: number; flip?: boolean; tint?: Tint } = {}): void {
    const s = this.items.find((i) => !i.mesh.visible) ?? this.items.reduce((a, b) => (a.age / a.sec > b.age / b.sec ? a : b))
    s.mesh.position.copy(pos)
    s.mesh.rotation.set(o.pitch ?? 0, o.yaw ?? 0, 0)
    s.mesh.scale.set(o.flip ? -size : size, o.height ?? size, size)
    s.mat.uniforms.uDeep.value = (o.tint ?? JADE).deep
    s.mat.uniforms.uLight.value = (o.tint ?? JADE).light
    s.mat.uniforms.uRoll.value = o.roll ?? 0
    s.mat.uniforms.uT.value = 0
    s.age = 0
    s.sec = sec
    s.mesh.visible = true
  }

  update(dt: number): void {
    for (const s of this.items) {
      if (!s.mesh.visible) continue
      s.age += dt
      s.mat.uniforms.uT.value = clamp01(s.age / s.sec)
      if (s.age >= s.sec) s.mesh.visible = false
    }
  }

  stop(): void {
    for (const s of this.items) s.mesh.visible = false
  }

  dispose(): void {
    for (const s of this.items) {
      this.scene.remove(s.mesh)
      s.mat.dispose()
    }
    this.geo.dispose()
  }
}

export const clawPool = (scene: THREE.Scene) => new ShapePool(scene, 8, new THREE.PlaneGeometry(2, 2), BILLBOARD_VERTEX, CLAW_FRAGMENT)
export const ringPool = (scene: THREE.Scene) => new ShapePool(scene, 12, new THREE.PlaneGeometry(2, 2), UV_VERTEX, RING_FRAGMENT)
export const pillarPool = (scene: THREE.Scene) =>
  new ShapePool(scene, 4, new THREE.CylinderGeometry(1.15, 0.8, 1, 24, 1, true).translate(0, 0.5, 0), UV_VERTEX, PILLAR_FRAGMENT, THREE.BackSide)

// --- Wings of wind ------------------------------------------------------------------------------------

/** Feathers hang from an arm that unfolds as `uOpen` goes to 1: short at the body, long at the wrist. */
const WINGS_VERTEX = /* glsl */ `
  attribute vec4 aFeather; // side, angle, along, across
  attribute vec2 aRoot;
  uniform float uOpen;
  uniform float uBeat;
  varying vec2 vAt;
  varying float vRow;
  void main() {
    float a = mix(-1.45, aFeather.y, uOpen);
    vec2 dir = vec2(cos(a), sin(a));
    vec2 p = aRoot * vec2(uOpen, 0.55 + 0.45 * uOpen) + dir * aFeather.z + vec2(-dir.y, dir.x) * aFeather.w;
    float lift = uBeat * length(p) * 0.6;
    p.y += lift;
    float back = 0.07 * p.x * p.x;
    vAt = uv;
    vRow = position.z;
    gl_Position = projectionMatrix * modelViewMatrix * vec4((p.x + 0.1) * aFeather.x, p.y, -back - position.z * 0.06, 1.0);
  }
`
const WINGS_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vAt;
  varying float vRow;
  ${NOISE}
  void main() {
    float flow = noise(vec2(vAt.x * 5.0 - uTime * 6.0, vAt.y * 3.0 + vRow * 5.0));
    float spine = 1.0 - smoothstep(0.02, 0.07, abs(vAt.y - 0.5));
    float tip = smoothstep(0.55, 1.0, vAt.x);
    // each feather is dark along one edge, so neighbours read apart
    float shade = smoothstep(0.0, 0.7, vAt.y);
    vec3 col = mix(vec3(0.0, 0.09, 0.05), vec3(0.0, 0.42, 0.18), shade * (0.6 + 0.4 * flow));
    col = mix(col, vec3(0.05, 0.85, 0.4), tip * shade);
    col = mix(col, vec3(0.5, 1.3, 0.8), max(spine * 0.55, tip * flow * 0.6));
    col *= 0.75 + 0.25 * vRow;
    float a = uOpacity * 0.88;
    if (a < 0.01) discard;
    gl_FragColor = vec4(col, a);
  }
`

function buildWings(): THREE.BufferGeometry {
  const feather: number[] = []
  const root: number[] = []
  const pos: number[] = []
  const uv: number[] = []
  // half-width along a feather: broad, with a rounded tip
  const shape = [[0, 0.35], [0.3, 0.85], [0.7, 1], [0.9, 0.7], [1, 0]]
  for (const side of [-1, 1]) {
    // flight feathers, then two shorter rows of coverts over them
    for (const [row, count, size, width] of [[0, 11, 1, 0.17], [1, 9, 0.58, 0.15], [2, 7, 0.3, 0.13]]) {
      for (let i = 0; i < count; i++) {
        const k = i / (count - 1)
        // the arm: up and out to the wrist, then level to the tip
        const rx = 1.25 * k
        const ry = 0.85 * Math.sin(Math.min(1, k * 1.25) * Math.PI * 0.5)
        const a = -1.5 + 1.95 * k ** 1.5
        const l = (0.95 + 1.35 * Math.sin(k * 2.0)) * size
        for (let n = 0; n < shape.length - 1; n++) {
          const [a0, w0] = shape[n]
          const [a1, w1] = shape[n + 1]
          for (const [t, w] of [[a0, -w0], [a1, -w1], [a0, w0], [a1, -w1], [a1, w1], [a0, w0]]) {
            feather.push(side, a, t * l, w * width)
            root.push(rx, ry)
            pos.push(0, 0, row)
            uv.push(t, 0.5 + w * 0.5)
          }
        }
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('aFeather', new THREE.Float32BufferAttribute(feather, 4))
  g.setAttribute('aRoot', new THREE.Float32BufferAttribute(root, 2))
  return g
}

export class WindWings {
  private age = 0
  private sec = 1
  private size = 1
  private wearer: THREE.Object3D | null = null
  private readonly mat = windMaterial(WINGS_VERTEX, WINGS_FRAGMENT, { uTime: 0, uOpen: 0, uBeat: 0, uOpacity: 0 })
  private readonly mesh: THREE.Mesh

  constructor(private readonly scene: THREE.Scene) {
    this.mesh = new THREE.Mesh(buildWings(), this.mat)
    this.mesh.renderOrder = 3
    park(scene, this.mesh)
  }

  get active(): boolean {
    return this.wearer !== null
  }

  open(wearer: THREE.Object3D, size: number, sec: number): void {
    this.wearer = wearer
    this.size = size
    this.sec = sec
    this.age = 0
    this.mesh.visible = true
    this.update(0)
  }

  update(dt: number): void {
    if (!this.wearer) return
    this.age += dt
    const over = clamp01((this.age - this.sec) / 0.3)
    if (over >= 1) {
      this.stop()
      return
    }
    const { position: p, rotation } = this.wearer
    const yaw = rotation.y
    this.mesh.position.set(p.x - Math.sin(yaw) * 0.32, p.y + 1.2, p.z - Math.cos(yaw) * 0.32)
    this.mesh.rotation.y = yaw
    this.mesh.scale.setScalar(this.size * (1 + 0.25 * over))
    const u = this.mat.uniforms
    u.uTime.value = this.age
    u.uOpen.value = easeOut(this.age / 0.2)
    u.uBeat.value = Math.sin(this.age * 7) * 0.16
    u.uOpacity.value = clamp01(this.age / 0.06) * (1 - over)
  }

  stop(): void {
    this.wearer = null
    this.mesh.visible = false
  }

  dispose(): void {
    this.scene.remove(this.mesh)
    this.mesh.geometry.dispose()
    this.mat.dispose()
  }
}

// --- R: the storm that closes around the fight -----------------------------------------------------------

/** Only the far inside wall is drawn, so the fight stays in plain view. */
const WALL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    float h = vUv.y;
    float a = vUv.x * 6.28318;
    vec2 q = vec2(sin(a), cos(a));
    float slow = a + uTime * 1.3 + h * 1.4;
    float cloud = noise(vec2(sin(slow), cos(slow)) * 5.0 + vec2(h * 5.0, 0.0));
    float fast = a + uTime * 3.4 + h * 0.6;
    float streak = smoothstep(0.62, 0.9, noise(vec2(sin(fast) * 3.0 + cos(fast) * 2.0, h * 26.0)));
    vec3 col = mix(vec3(0.0, 0.035, 0.035), vec3(0.0, 0.2, 0.12), cloud);
    col = mix(col, vec3(0.1, 0.85, 0.42), streak * 0.65);
    // lightning: a jagged line at a new bearing on every beat
    float beat = floor(uTime * 3.2);
    float at = hash(vec2(beat, 4.0)) * 6.28318;
    float jag = (noise(vec2(h * 9.0, beat)) - 0.5) * 0.3 + (noise(vec2(h * 31.0, beat)) - 0.5) * 0.08;
    float d = abs(mod(a - at + jag + 3.14159, 6.28318) - 3.14159);
    float flash = exp(-fract(uTime * 3.2) * 7.0);
    col += vec3(0.7, 1.7, 1.2) * (1.0 - smoothstep(0.006, 0.02, d)) * flash;
    col += vec3(0.05, 0.3, 0.18) * exp(-d * 5.0) * flash;
    float top = 1.0 - smoothstep(0.45 + 0.4 * cloud, 0.75 + 0.25 * cloud, h);
    float alpha = uOpacity * top * smoothstep(0.0, 0.05, h) * (0.72 + 0.28 * cloud);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`

/** Arrows falling inside a circle, or inside a strip along the mesh's Z when `uHalfZ` is set. */
const RAIN_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uHalfX;
  uniform float uHalfZ;
  varying float vH;
  float h1(float n) { return fract(sin(n * 91.7) * 4375.5); }
  void main() {
    float id = float(gl_InstanceID);
    float cycle = uTime * 2.1 + h1(id);
    float turn = floor(cycle);
    float k = fract(cycle);
    float a = h1(id + turn * 17.0);
    float b = h1(id * 1.7 + turn * 5.0);
    vec2 at = uHalfZ > 0.0 ? (vec2(a, b) * 2.0 - 1.0) * vec2(uHalfX, uHalfZ) : vec2(sin(a * 6.28318), cos(a * 6.28318)) * sqrt(b) * uHalfX;
    // the last part of the cycle they stand in the ground
    float fall = clamp(k / 0.62, 0.0, 1.0);
    vH = position.y;
    vec3 p = vec3(position.x, position.y * mix(3.2, 1.1, step(1.0, fall)), position.z);
    p.x += position.y * 0.35;
    p += vec3(at.x + (1.0 - fall) * 4.0, (1.0 - fall) * 12.0, at.y);
    if (k > 0.9) p.y -= (k - 0.9) * 14.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`
const RAIN_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying float vH;
  void main() {
    gl_FragColor = vec4(mix(vec3(0.9, 1.7, 1.2), vec3(0.0, 0.5, 0.2), smoothstep(0.0, 0.7, vH)), uOpacity * (1.0 - vH * 0.7));
  }
`
const RAIN = 56

/** Feathers and leaves carried up around the funnel */
const SWARM_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uRadius;
  varying float vShade;
  varying vec2 vUv;
  float h1(float n) { return fract(sin(n * 57.3) * 9341.7); }
  void main() {
    float id = float(gl_InstanceID);
    float k = fract(uTime * (0.35 + 0.3 * h1(id)) + h1(id * 3.1));
    float a = h1(id * 7.7) * 6.28318 - uTime * (5.5 - 2.0 * k) ;
    float r = uRadius * (0.3 + 0.75 * k) * (0.75 + 0.5 * h1(id * 2.3));
    float spin = uTime * 7.0 + id;
    vec3 p = vec3(position.x * cos(spin), position.y * 0.6 + position.x * sin(spin) * 0.6, position.y);
    p *= (0.5 + h1(id * 5.9)) * smoothstep(0.0, 0.1, k) * (1.0 - smoothstep(0.85, 1.0, k));
    p += vec3(sin(a) * r, 0.2 + k * 8.0, cos(a) * r);
    vShade = h1(id * 1.3);
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`
const SWARM_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying float vShade;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    if (abs(p.x) > 1.0 - p.y * p.y) discard;
    vec3 col = vShade > 0.45 ? vec3(0.75, 1.0, 0.8) : vec3(0.02, 0.5, 0.2);
    gl_FragColor = vec4(col * (0.75 + 0.35 * step(0.0, p.x)), uOpacity);
  }
`
const SWARM = 44

/** Wall, arrow rain and feathers. The gale on the ground tells it where the middle is. */
export class StormArena {
  private time = 0
  private readonly wallMat = windMaterial(UV_VERTEX, WALL_FRAGMENT, { uTime: 0, uOpacity: 0 }, THREE.BackSide)
  private readonly wall: THREE.Mesh
  private readonly rainMat = windMaterial(RAIN_VERTEX, RAIN_FRAGMENT, { uTime: 0, uOpacity: 0, uHalfX: 1, uHalfZ: 0 })
  private readonly rain: THREE.InstancedMesh
  private readonly swarmMat = windMaterial(SWARM_VERTEX, SWARM_FRAGMENT, { uTime: 0, uOpacity: 0, uRadius: 1 })
  private readonly swarm: THREE.InstancedMesh

  constructor(private readonly scene: THREE.Scene) {
    this.wall = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1, 1, 48, 1, true).translate(0, 0.5, 0), this.wallMat)
    this.wall.renderOrder = 1
    this.rain = new THREE.InstancedMesh(new THREE.ConeGeometry(0.07, 1, 4).rotateX(Math.PI).translate(0, 0.5, 0), this.rainMat, RAIN)
    this.swarm = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.22, 0.6), this.swarmMat, SWARM)
    this.rain.renderOrder = this.swarm.renderOrder = 3
    park(scene, this.wall, this.rain, this.swarm)
  }

  /** `halfZ` 0 makes the rain round. `wall` is the radius of the storm around it all. */
  start(yaw: number, halfX: number, halfZ: number, wall: number): void {
    this.time = 0
    this.rain.rotation.y = yaw
    this.rainMat.uniforms.uHalfX.value = halfX
    this.rainMat.uniforms.uHalfZ.value = halfZ
    this.swarmMat.uniforms.uRadius.value = halfZ > 0 ? halfX * 1.3 : halfX * 0.8
    this.wall.scale.set(wall, 9, wall)
    this.wall.visible = this.rain.visible = this.swarm.visible = true
  }

  /** `level` fades everything; the wall keeps its ground while the funnel wanders. */
  update(dt: number, x: number, z: number, level: number): void {
    this.time += dt
    const y = getWalkableHeight(x, z)
    this.wall.position.set(x, y - 0.5, z)
    this.rain.position.set(x, y, z)
    this.swarm.position.set(x, y, z)
    for (const m of [this.wallMat, this.rainMat, this.swarmMat]) m.uniforms.uTime.value = this.time
    this.wallMat.uniforms.uOpacity.value = 0.9 * level * easeOut(this.time / 0.5)
    this.rainMat.uniforms.uOpacity.value = level
    this.swarmMat.uniforms.uOpacity.value = level
  }

  stop(): void {
    this.wall.visible = this.rain.visible = this.swarm.visible = false
  }

  dispose(): void {
    this.scene.remove(this.wall, this.rain, this.swarm)
    this.wall.geometry.dispose()
    this.wallMat.dispose()
    for (const m of [this.rain, this.swarm]) {
      m.geometry.dispose()
      m.dispose()
    }
    this.rainMat.dispose()
    this.swarmMat.dispose()
  }
}
