import * as THREE from 'three'
import { getWalkableHeight } from '@/game/world/Heightmap'
import { park } from './BerserkerSkillVfx'
import { ENERGY_FRAGMENT, ENERGY_VERTEX, SWORD_LEN, UV_VERTEX, buildSwordGeometry, clamp01, easeOut } from './HeavenfallVfx'
import { BILLBOARD_VERTEX, NOISE, ShapePool } from './RangerWindVfx'
import { Backdrop, SealPool } from './SpectacleVfx'

/**
 * The Knight's sunlight: Valor swords floating at his back, a giant blade of light that follows his
 * own sword, blades breaking out of the ground, sun seals, and the cathedral that rises for R.
 */

/** A blade's sweep. The arc is centred on +Y of the plane, turned by `uRoll`. */
const CRESCENT_FRAGMENT = /* glsl */ `
  uniform float uT;
  uniform float uRoll;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float a = atan(p.x, p.y) - uRoll;
    a = mod(a + 3.14159, 6.28318) - 3.14159;
    float head = mix(-1.0, 1.6, smoothstep(-0.08, 0.3, uT));
    float k = head - a;
    float span = 1.0 - smoothstep(1.0, 1.6, abs(a));
    if (k < 0.0 || r > 0.98 || span <= 0.0) discard;
    float tail = exp(-k * 0.75);
    float width = 0.62 * span * tail * (1.0 - 0.7 * smoothstep(0.4, 1.0, uT));
    float inner = 0.96 - width;
    float edge = clamp((r - inner) / max(width, 0.001), 0.0, 1.0);
    float n = noise(vec2(a * 3.0, r * 16.0));
    float body = edge * edge * (0.65 + 0.35 * n);
    float rim = smoothstep(0.8, 0.95, edge);
    vec3 col = mix(vec3(0.95, 0.22, 0.0), vec3(1.25, 0.62, 0.05), edge);
    col = mix(col, vec3(1.8, 1.55, 0.95), rim);
    float alpha = max(body, rim) * (1.0 - smoothstep(0.45, 1.0, uT));
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`

/** Long and short rays snapping out from a white heart. */
const NOVA_FRAGMENT = /* glsl */ `
  uniform float uT;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float a = atan(p.x, p.y);
    float reach = 0.3 + 0.7 * (1.0 - pow(1.0 - uT, 3.0));
    float ray = max(pow(abs(cos(a * 4.0)), 22.0), 0.62 * pow(abs(cos(a * 8.0 + 0.4)), 16.0));
    float len = reach * (0.2 + 0.78 * ray);
    float body = 1.0 - smoothstep(len * 0.55, len + 0.001, r);
    float heart = 1.0 - smoothstep(0.1, 0.26, r);
    float alpha = max(body, heart) * (1.0 - smoothstep(0.35, 1.0, uT));
    if (alpha < 0.01) discard;
    vec3 col = mix(vec3(1.2, 0.42, 0.02), vec3(1.9, 1.6, 0.95), max(heart, body * body * 0.7));
    gl_FragColor = vec4(col, alpha);
  }
`

/** A sun with a corona of blades, two turning rings and a lion's-mane heart. */
const SUN_SEAL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uGrow;
  uniform float uOpacity;
  varying vec2 vUv;
  float ring(float r, float at, float w) { return 1.0 - smoothstep(w * 0.55, w, abs(r - at)); }
  /** n spikes from r0 to r1 */
  float spikes(float a, float r, float n, float r0, float r1, float w) {
    float k = (r - r0) / (r1 - r0);
    if (k < 0.0 || k > 1.0) return 0.0;
    float s = abs(fract(a * n / 6.28318) - 0.5) * 2.0;
    float edge = 1.0 - w * (1.0 - k);
    return smoothstep(edge - 0.06, edge + 0.02, s);
  }
  void main() {
    vec2 p = (vUv * 2.0 - 1.0) / max(uGrow, 0.05);
    float r = length(p);
    if (r > 1.0) discard;
    float a = atan(p.x, p.y);
    float t = uTime * 0.5;
    float corona = max(spikes(a + t, r, 12.0, 0.62, 1.0, 0.55), spikes(a + t + 0.2618, r, 12.0, 0.62, 0.86, 0.45));
    float mane = max(spikes(a - t * 1.6, r, 16.0, 0.2, 0.44, 0.75), 0.0);
    float line = max(ring(r, 0.6, 0.022), ring(r, 0.48, 0.014));
    float beads = step(0.5, fract((a - t) * 24.0 / 6.28318)) * ring(r, 0.54, 0.03);
    float heart = 1.0 - smoothstep(0.17, 0.2, r);
    float ink = max(max(line, beads), max(mane * 0.85, heart));
    float glow = 0.2 * (1.0 - smoothstep(0.0, 0.62, r));
    float alpha = max(max(ink, corona * (0.95 - 0.5 * smoothstep(0.62, 1.0, r))), glow) * uOpacity;
    if (alpha < 0.01) discard;
    vec3 col = mix(vec3(1.1, 0.36, 0.01), vec3(1.35, 0.78, 0.1), max(corona * (1.6 - r), ink));
    col = mix(col, vec3(1.8, 1.6, 1.0), max(line, heart * 0.9));
    gl_FragColor = vec4(col, alpha);
  }
`

/** Gothic windows of sunlit glass, one bay after another. */
const CATHEDRAL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uGrow;
  uniform float uOpacity;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  /** <0 inside a pointed arch of half-width w whose straight sides end at y0 */
  float arch(vec2 p, float w, float y0, float h) {
    float k = clamp((p.y - y0) / h, 0.0, 1.0);
    float side = w * (1.0 - pow(k, 1.7));
    return max(abs(p.x) - side, max(p.y - y0 - h, 0.1 - p.y));
  }
  void main() {
    float bays = 16.0;
    float h = vUv.y;
    if (h > uGrow) discard;
    float bay = floor(vUv.x * bays);
    vec2 p = vec2(fract(vUv.x * bays) - 0.5, h);
    float window = arch(p, 0.36, 0.42, 0.34);
    float rose = length((p - vec2(0.0, 0.5)) * vec2(1.0, 2.0));
    vec3 col = mix(vec3(0.16, 0.06, 0.02), vec3(0.34, 0.14, 0.03), h);
    float alpha = 0.55;
    if (window < 0.0) {
      // panes: a grid of diamonds below, a wheel in the head of the arch
      vec2 q = mat2(1.0, 1.0, -1.0, 1.0) * vec2(p.x * 9.0, p.y * 15.0);
      vec2 cell = floor(q);
      float lead = min(min(fract(q.x), 1.0 - fract(q.x)), min(fract(q.y), 1.0 - fract(q.y)));
      float pick = hash(cell + bay * 7.0);
      if (rose < 0.27) {
        float w = atan(p.x, (p.y - 0.5) * 2.0) * 1.27324;
        lead = min(min(fract(w), 1.0 - fract(w)) * rose * 5.0, abs(rose - 0.11) * 9.0);
        pick = hash(vec2(floor(w), step(0.11, rose)) + 3.0);
      }
      vec3 glass = pick < 0.5 ? vec3(1.05, 0.5, 0.04) : pick < 0.75 ? vec3(0.85, 0.16, 0.03) : pick < 0.9 ? vec3(1.3, 0.95, 0.35) : vec3(0.05, 0.3, 0.75);
      float sun = 0.75 + 0.35 * sin(uTime * 1.6 + bay * 1.9 + h * 5.0);
      col = mix(vec3(0.12, 0.04, 0.01), glass * sun, smoothstep(0.05, 0.16, lead));
      alpha = 0.72;
    }
    float frame = 1.0 - smoothstep(0.012, 0.028, abs(window));
    float pier = 1.0 - smoothstep(0.02, 0.05, abs(abs(p.x) - 0.47));
    float gold = max(frame, pier);
    col = mix(col, vec3(1.45, 0.85, 0.16), gold);
    alpha = mix(alpha, 0.95, gold);
    // it rises out of the ground with a burning edge
    float front = (1.0 - smoothstep(0.0, 0.05, uGrow - h)) * step(uGrow, 0.995);
    col = mix(col, vec3(1.8, 1.5, 0.8), front);
    alpha *= smoothstep(0.02, 0.09, h) * (1.0 - smoothstep(0.7, 1.0, h)) * uOpacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`

const energy = () =>
  new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 }, uHeat: { value: 0 } },
    vertexShader: ENERGY_VERTEX,
    fragmentShader: ENERGY_FRAGMENT,
    vertexColors: true,
    transparent: true,
    side: THREE.DoubleSide,
  })

const _d = new THREE.Object3D()
const _hidden = new THREE.Matrix4().makeScale(0, 0, 0)
const BLADES = 40
const VALOR = 3
const FAN = 9

interface Blade {
  x: number
  y: number
  z: number
  len: number
  yaw: number
  lean: number
  falls: boolean
  born: number
  dies: number
}

/** Swords of light that break out of the ground, or drop into it. */
class BladeField {
  private time = 0
  private next = 0
  private until = -1
  private readonly blades: Blade[] = Array.from({ length: BLADES }, () => ({
    x: 0, y: 0, z: 0, len: 1, yaw: 0, lean: 0, falls: false, born: 0, dies: -1,
  }))
  readonly mat = energy()
  private readonly mesh: THREE.InstancedMesh

  constructor(private readonly scene: THREE.Scene, geo: THREE.BufferGeometry) {
    this.mesh = new THREE.InstancedMesh(geo, this.mat, BLADES)
    for (let i = 0; i < BLADES; i++) this.mesh.setMatrixAt(i, _hidden)
    park(scene, this.mesh)
  }

  get active(): boolean {
    return this.mesh.visible
  }

  add(x: number, z: number, len: number, yaw: number, lean: number, hold: number, wait: number, falls: boolean): void {
    const b = this.blades[this.next++ % BLADES]
    b.x = x
    b.z = z
    b.y = getWalkableHeight(x, z)
    b.len = len
    b.yaw = yaw
    b.lean = lean
    b.falls = falls
    b.born = this.time + wait
    b.dies = b.born + hold
    this.until = Math.max(this.until, b.dies + 0.3)
    this.mesh.visible = true
  }

  /** Everything standing goes out at once. */
  end(): void {
    for (const b of this.blades) b.dies = Math.min(b.dies, this.time)
    this.until = this.time + 0.3
  }

  update(dt: number): void {
    if (!this.mesh.visible) return
    this.time += dt
    if (this.time >= this.until) {
      this.mesh.visible = false
      return
    }
    this.mat.uniforms.uTime.value = this.time
    for (let i = 0; i < BLADES; i++) {
      const b = this.blades[i]
      const age = this.time - b.born
      const over = clamp01((this.time - b.dies) / 0.28)
      if (b.dies < 0 || age <= 0 || over >= 1) {
        this.mesh.setMatrixAt(i, _hidden)
        continue
      }
      const s = b.len / SWORD_LEN
      if (b.falls) {
        const drop = 1 - clamp01(age / 0.16)
        _d.position.set(b.x, b.y - 0.1 * b.len + 13 * drop, b.z)
        _d.rotation.set(b.lean, b.yaw, 0, 'YXZ')
      } else {
        // the hilt stays under the ground
        const up = easeOut(age / 0.12) * (1 - over * over) * 0.66 * b.len
        _d.position.set(b.x + Math.sin(b.yaw) * Math.sin(b.lean) * up, b.y + Math.cos(b.lean) * up, b.z + Math.cos(b.yaw) * Math.sin(b.lean) * up)
        _d.rotation.set(Math.PI + b.lean, b.yaw, 0, 'YXZ')
      }
      const thin = s * (1 - over)
      _d.scale.set(thin, s, thin)
      _d.updateMatrix()
      this.mesh.setMatrixAt(i, _d.matrix)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }

  stop(): void {
    for (const b of this.blades) b.dies = -1
    this.until = -1
    this.mesh.visible = false
  }

  dispose(): void {
    this.scene.remove(this.mesh)
    this.mesh.dispose()
    this.mat.dispose()
  }
}

export class KnightSunVfx {
  readonly blades: BladeField
  readonly seals: SealPool
  readonly novas: ShapePool
  readonly crescents: ShapePool
  readonly cathedral: Backdrop
  private time = 0
  private readonly geo = buildSwordGeometry()
  /** The giant blade that copies his swing */
  private readonly giantMat = energy()
  private readonly giant: THREE.Mesh
  private readonly swing = { on: false, age: 0, sec: 0.12, yaw: 0, over: false, flip: 1, size: 1, wearer: null as THREE.Object3D | null }
  /** Valor at his back, then the fan that opens for a skill */
  private readonly backMat = energy()
  private readonly back: THREE.InstancedMesh
  private readonly valorSize = new Array<number>(VALOR).fill(0)
  private fanLeft = 0
  private fanSize = 0

  constructor(private readonly scene: THREE.Scene) {
    this.blades = new BladeField(scene, this.geo)
    this.seals = new SealPool(scene, 4, SUN_SEAL_FRAGMENT)
    this.novas = new ShapePool(scene, 4, new THREE.PlaneGeometry(2, 2), BILLBOARD_VERTEX, NOVA_FRAGMENT)
    this.crescents = new ShapePool(scene, 3, new THREE.PlaneGeometry(2, 2), UV_VERTEX, CRESCENT_FRAGMENT)
    this.cathedral = new Backdrop(scene, CATHEDRAL_FRAGMENT, 13)
    this.giant = new THREE.Mesh(this.geo, this.giantMat)
    const pivot = new THREE.Group()
    // grip at the pivot, point along +Y
    this.giant.rotation.z = Math.PI
    this.giant.position.y = SWORD_LEN
    pivot.rotation.order = 'YXZ'
    pivot.add(this.giant)
    this.back = new THREE.InstancedMesh(this.geo, this.backMat, VALOR + FAN)
    for (let i = 0; i < VALOR + FAN; i++) this.back.setMatrixAt(i, _hidden)
    park(scene, pivot, this.back)
  }

  /** `step` 0 / 1 sweep across, 2 comes down from overhead. */
  slash(wearer: THREE.Object3D, step: 0 | 1 | 2, reach: number): void {
    const { position: p, rotation } = wearer
    const s = this.swing
    s.wearer = wearer
    s.on = true
    s.age = 0
    s.yaw = rotation.y
    s.over = step === 2
    s.flip = step === 1 ? -1 : 1
    s.size = reach * (step === 2 ? 1.55 : 1)
    this.giant.parent!.visible = true
    const at = new THREE.Vector3(p.x, p.y + (s.over ? 1.3 : 1.05), p.z)
    if (s.over) this.crescents.start(at, reach * 1.45, 0.36, { yaw: s.yaw - Math.PI / 2, roll: 1.15 })
    else this.crescents.start(at, reach * 1.25, 0.32, { yaw: s.yaw, pitch: Math.PI / 2, flip: step === 1 })
  }

  /** Nine swords open behind him like a sunrise. */
  fan(sec: number): void {
    this.fanLeft = sec
  }

  /** Called every frame for the Knight. */
  sync(wearer: THREE.Object3D, valor: number, dt: number): void {
    this.fanLeft = Math.max(0, this.fanLeft - dt)
    this.fanSize = clamp01(this.fanSize + (this.fanLeft > 0 ? dt * 6 : -dt * 4))
    let any = this.fanSize > 0
    const { position: p, rotation } = wearer
    const yaw = rotation.y
    const place = (i: number, roll: number, out: number, up: number, len: number, back: number) => {
      const side = Math.sin(roll) * out
      _d.position.set(
        p.x - Math.sin(yaw) * back + Math.cos(yaw) * side,
        p.y + up + Math.cos(roll) * out,
        p.z - Math.cos(yaw) * back - Math.sin(yaw) * side,
      )
      // point outward: the geometry's point is at its origin, its hilt along +Y
      _d.rotation.set(0, yaw, Math.PI - roll, 'YXZ')
      _d.scale.setScalar(len / SWORD_LEN)
      _d.updateMatrix()
      this.back.setMatrixAt(i, _d.matrix)
    }
    for (let i = 0; i < VALOR; i++) {
      const size = (this.valorSize[i] = clamp01(this.valorSize[i] + (i < valor ? dt * 5 : -dt * 10)))
      if (size <= 0) this.back.setMatrixAt(i, _hidden)
      else {
        any = true
        place(i, (i - 1) * 0.62, 1.5 + 0.06 * Math.sin(this.time * 2.6 + i * 1.7), 1.05, 1.35 * size, 0.5)
      }
    }
    const k = easeOut(this.fanSize)
    for (let i = 0; i < FAN; i++) {
      if (k <= 0) this.back.setMatrixAt(VALOR + i, _hidden)
      else {
        const a = (i / (FAN - 1) - 0.5) * 3.5 * k
        place(VALOR + i, a, 1.1 + 2.1 * k, 1.2, 2.5 * k * (1 - 0.18 * Math.abs(i - 4) / 4), 0.7)
      }
    }
    this.back.visible = any
    if (any) this.back.instanceMatrix.needsUpdate = true
    this.backMat.uniforms.uTime.value = this.time
    this.backMat.uniforms.uHeat.value = valor >= VALOR ? 0.12 + 0.1 * Math.sin(this.time * 6) : 0
  }

  hasActive(): boolean {
    return this.swing.on || this.blades.active || this.seals.active || this.novas.active || this.crescents.active || this.cathedral.active
  }

  update(dt: number): void {
    this.time += dt
    this.blades.update(dt)
    this.seals.update(dt)
    this.novas.update(dt)
    this.crescents.update(dt)
    this.cathedral.update(dt)
    const s = this.swing
    if (!s.on || !s.wearer) return
    s.age += dt
    const pivot = this.giant.parent!
    const t = clamp01(s.age / s.sec)
    const over = clamp01((s.age - s.sec) / 0.2)
    if (over >= 1) {
      s.on = false
      pivot.visible = false
      return
    }
    const p = s.wearer.position
    pivot.position.set(p.x, p.y + (s.over ? 1.3 : 1.05), p.z)
    const k = t * t * (3 - 2 * t)
    if (s.over) pivot.rotation.set(-0.9 + 2.5 * k, s.yaw, 0)
    else pivot.rotation.set(1.5, s.yaw + s.flip * (-1.8 + 3.5 * k), 0)
    pivot.scale.setScalar(s.size / SWORD_LEN)
    const u = this.giantMat.uniforms
    u.uTime.value = this.time
    u.uOpacity.value = clamp01(s.age / 0.04) * (1 - over) * 0.92
    u.uHeat.value = 0.25 * (1 - t)
  }

  stop(): void {
    this.swing.on = false
    this.giant.parent!.visible = false
    this.back.visible = false
    this.valorSize.fill(0)
    this.fanLeft = this.fanSize = 0
    this.blades.stop()
    this.seals.stop()
    this.novas.stop()
    this.crescents.stop()
    this.cathedral.stop()
  }

  dispose(): void {
    this.stop()
    this.scene.remove(this.giant.parent!, this.back)
    this.back.dispose()
    this.giantMat.dispose()
    this.backMat.dispose()
    this.blades.dispose()
    this.seals.dispose()
    this.novas.dispose()
    this.crescents.dispose()
    this.cathedral.dispose()
    this.geo.dispose()
  }
}
