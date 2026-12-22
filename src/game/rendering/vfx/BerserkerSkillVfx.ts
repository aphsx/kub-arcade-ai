import * as THREE from 'three'
import { getWalkableHeight } from '@/game/world/Heightmap'
import { CRACK_FRAGMENT, ENERGY_VERTEX, UV_VERTEX, clamp01, easeOut, loft, merge, paint } from './HeavenfallVfx'

/**
 * Berserker effects, all black iron and molten ember (the Knight owns clean gold light):
 * Q "Hell Chain" (a hooked iron chain), the ember axe that lands every slam, E "Blood Howl" (a
 * horned demon bursts from the ground and roars), the rage aura (burning axe, flaming horns while
 * Berserk) and R "Worldsplitter" (a lava rift between basalt slabs that can be set off).
 *
 * One player, one set of objects: everything is built once, parked hidden in the scene so boot
 * warms its shaders, and restarted on each cast. No GPU allocations while playing.
 */

const IRON = 0x33262b
const STEEL = 0x3f3136
const EMBER = 0xff6a1a
const MOLTEN = 0xffb347
const BLOOD = 0xc4161c
const BONE = 0xffe2b0

const EMBER_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uHeat;
  varying vec3 vColor;
  varying vec3 vNormalV;
  varying vec3 vViewDir;
  varying float vY;
  void main() {
    if (uOpacity < 0.01) discard;
    vec3 n = normalize(vNormalV);
    float rim = pow(1.0 - abs(dot(n, normalize(vViewDir))), 2.2);
    float key = 0.45 + 0.6 * clamp(dot(n, normalize(vec3(0.6, 0.7, 0.4))), 0.0, 1.0);
    float pulse = 0.8 + 0.2 * sin(uTime * 9.0 + vY * 4.0);
    vec3 col = vColor * key + vec3(1.0, 0.3, 0.05) * rim * 0.9 * pulse;
    col = mix(col, vec3(1.35, 0.34, 0.04), uHeat);
    gl_FragColor = vec4(col, uOpacity);
  }
`

const emberMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uHeat: { value: 0 } },
    vertexShader: ENERGY_VERTEX,
    fragmentShader: EMBER_FRAGMENT,
    vertexColors: true,
    transparent: true,
    side: THREE.DoubleSide,
  })

/** Instanced flame tongues: they lean and lick with time, hot at the root and red at the tip. */
export const FLAME_VERTEX = /* glsl */ `
  uniform float uTime;
  varying float vH;
  varying float vFacing;
  varying float vSeed;
  void main() {
    vec4 origin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vSeed = fract(sin(dot(origin.xz, vec2(12.98, 78.23)) + float(gl_InstanceID) * 3.7) * 43.5);
    vH = position.y;
    vec3 p = position;
    float t = uTime * 9.0 + vSeed * 40.0;
    p.x += sin(t + p.y * 4.0) * 0.16 * p.y;
    p.z += cos(t * 0.8 + p.y * 3.5) * 0.16 * p.y;
    p.y *= 0.85 + 0.25 * sin(t * 0.7);
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
    vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * normal);
    vFacing = abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }
`

const FLAME_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  uniform float uBlood;
  varying float vH;
  varying float vFacing;
  varying float vSeed;
  void main() {
    float a = uOpacity * (1.0 - smoothstep(0.35, 1.0, vH)) * smoothstep(0.1, 0.75, vFacing);
    if (a < 0.01) discard;
    vec3 root = mix(vec3(1.3, 0.6, 0.08), vec3(1.25, 0.3, 0.05), uBlood);
    vec3 tip = mix(vec3(1.0, 0.13, 0.01), vec3(0.7, 0.01, 0.03), uBlood);
    gl_FragColor = vec4(mix(root, tip, smoothstep(0.0, 0.6, vH + vSeed * 0.15)), a);
  }
`

const flameMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uBlood: { value: 0 } },
    vertexShader: FLAME_VERTEX,
    fragmentShader: FLAME_FRAGMENT,
    // additive orange washes out to cream over bright grass, so ember colours blend normally
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })

/** Unit-tall teardrop with its root at the origin. */
export function buildFlameGeometry(): THREE.BufferGeometry {
  const pts = [[0.02, 0], [0.17, 0.12], [0.2, 0.28], [0.13, 0.55], [0.05, 0.82], [0, 1]]
  return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 8)
}

/** The lava rift: black crust at the lips, molten flow inside, drawn open along its length. */
const RIFT_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uGrow;
  uniform float uHeat;
  uniform float uOpacity;
  uniform float uLength;
  uniform float uSeed;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  // straight facets between random offsets: broken rock, not a river
  float jag(float y, float s) {
    float k = floor(y);
    return mix(hash(vec2(k, s)), hash(vec2(k + 1.0, s)), fract(y)) - 0.5;
  }
  void main() {
    if (vUv.y > uGrow) discard;
    float y = vUv.y * uLength;
    float x = (vUv.x - 0.5) * 2.0;
    float ends = smoothstep(0.0, 0.1, vUv.y) * (1.0 - smoothstep(0.72, 1.0, vUv.y));
    float open = smoothstep(0.0, 0.16, uGrow - vUv.y);
    float mid = jag(y * 0.9, uSeed) * 0.28;
    float side = step(mid, x);
    float w = (0.4 + jag(y * 1.6, uSeed + 3.0 + side * 7.0) * 0.26) * (0.25 + 0.75 * ends) * open;
    float d = abs(x - mid);
    float inside = 1.0 - smoothstep(w - 0.03, w, d);
    float flow = noise(vec2(x * 5.0, y * 1.3 - uTime * 0.9)) * 0.6 + noise(vec2(x * 11.0 + 5.0, y * 3.0 + uTime * 0.6)) * 0.4;
    float deep = smoothstep(0.0, 0.55, (w - d) / max(w, 0.01));
    vec3 lava = mix(vec3(0.75, 0.06, 0.01), vec3(1.25, 0.42, 0.05), smoothstep(0.25, 0.6, flow));
    lava = mix(lava, vec3(1.5, 0.8, 0.16), smoothstep(0.58, 0.82, flow) * deep);
    lava *= 0.45 + 0.75 * deep;
    lava += vec3(0.7, 0.25, 0.03) * uHeat;
    lava = mix(vec3(0.07, 0.04, 0.04), lava, clamp(uOpacity * 1.3, 0.0, 1.0));
    // scorched lips with side cracks that still glow
    float crust = (1.0 - smoothstep(w, w + 0.42, d)) * ends * open;
    float vein = 1.0 - smoothstep(0.0, 0.07, abs(noise(vec2(x * 4.0, y * 1.7) + uSeed) - 0.5));
    vec3 rock = mix(vec3(0.06, 0.035, 0.035), vec3(1.0, 0.3, 0.04), vein * crust * (0.35 + uHeat));
    float a = max(inside, crust * 0.85) * smoothstep(0.0, 0.25, uOpacity);
    if (a < 0.01) discard;
    gl_FragColor = vec4(mix(rock, lava, inside), a);
  }
`

/** Double-bladed axe, grip at the origin, head up +Y, edges facing +Z and -Z. */
function buildAxeGeometry(): THREE.BufferGeometry {
  const blade = (inner: number, outer: number, tip: number, depth: number, color: number) => {
    const s = new THREE.Shape()
    s.moveTo(inner, -0.3)
    s.quadraticCurveTo(inner + 0.35, -0.38, tip, -1.0)
    s.quadraticCurveTo(outer, 0, tip, 1.0)
    s.quadraticCurveTo(inner + 0.35, 0.38, inner, 0.3)
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 8 })
    g.translate(0, 2.75, -depth / 2)
    g.rotateY(-Math.PI / 2)
    return paint(g, color)
  }
  const edge = (color: number) => {
    const s = new THREE.Shape()
    s.moveTo(1.12, -1.08)
    s.quadraticCurveTo(1.85, 0, 1.12, 1.08)
    s.quadraticCurveTo(1.3, 0, 1.12, -1.08)
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false, curveSegments: 10 })
    g.translate(0, 2.75, -0.06)
    g.rotateY(-Math.PI / 2)
    return paint(g, color)
  }
  const parts: THREE.BufferGeometry[] = []
  for (const flip of [0, Math.PI]) {
    for (const g of [blade(0.1, 1.5, 1.05, 0.2, STEEL), edge(EMBER)]) {
      g.rotateY(flip)
      parts.push(g)
    }
  }
  const gem = new THREE.OctahedronGeometry(0.26, 0)
  gem.translate(0, 2.75, 0)
  parts.push(
    loft([[-0.5, 0.09, 0.09], [3.0, 0.09, 0.09]], 0x5b1d18),
    loft([[2.25, 0.2, 0.26], [2.75, 0.26, 0.32], [3.25, 0.2, 0.26]], 0xd98b2b),
    loft([[3.2, 0.13, 0.13], [3.95, 0, 0]], STEEL),
    paint(gem, MOLTEN),
  )
  return merge(parts)
}

/** Horned demon skull facing +Z, about 2 units wide between the horn tips' roots. The jaw is separate. */
function buildDemonGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const skull = new THREE.IcosahedronGeometry(0.8, 1)
  skull.scale(0.95, 1.02, 0.9)
  parts.push(paint(skull, BLOOD))
  const snout = new THREE.CylinderGeometry(0.26, 0.46, 0.5, 6)
  snout.rotateX(Math.PI / 2)
  snout.scale(1.15, 0.7, 1)
  snout.translate(0, -0.22, 0.78)
  parts.push(paint(snout, 0xe0302a))
  for (const side of [-1, 1]) {
    parts.push(...buildHorn(side, 1, 0.52, 0.5, 0.05))
    const cheek = loft([[-0.3, 0.05, 0.08], [0.05, 0.2, 0.18], [0.4, 0.03, 0.05]], 0x8a0f16)
    cheek.rotateZ(side * -0.5)
    cheek.translate(side * 0.58, -0.22, 0.42)
    const brow = loft([[-0.34, 0.03, 0.08], [0, 0.14, 0.17], [0.36, 0.03, 0.06]], IRON)
    brow.rotateZ(side * -1.05)
    brow.translate(side * 0.34, 0.3, 0.68)
    const eye = new THREE.OctahedronGeometry(0.17, 0)
    eye.scale(1.4, 0.62, 0.7)
    eye.rotateZ(side * 0.5)
    eye.translate(side * 0.33, 0.1, 0.72)
    const nostril = new THREE.OctahedronGeometry(0.06, 0)
    nostril.translate(side * 0.13, -0.12, 1.03)
    parts.push(cheek, brow, paint(eye, 0xfff2a0), paint(nostril, 0x2a0508))
    for (const [x, len] of [[0.34, 0.46], [0.12, 0.24]]) {
      const fang = new THREE.ConeGeometry(0.08, len, 5)
      fang.rotateX(Math.PI)
      fang.translate(side * x, -0.42 - len / 2, 0.86)
      parts.push(paint(fang, BONE))
    }
  }
  // mane of fire swept back
  for (let i = 0; i < 13; i++) {
    const a = -1.9 + (i / 12) * 3.8
    const lock = loft([[0, 0.14, 0.12], [0.55, 0.2, 0.14], [i % 2 ? 1.1 : 1.45, 0, 0]], i % 2 ? MOLTEN : EMBER)
    lock.rotateX(-0.85)
    lock.translate(0, 0.5, -0.25)
    lock.rotateZ(a)
    parts.push(lock)
  }
  return merge(parts)
}

/** A curved horn of three straight segments, black at the root and molten at the tip. */
function buildHorn(side: number, scale: number, x: number, y: number, z: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = []
  let px = x
  let py = y
  for (const [tilt, len, w0, w1, color] of [
    [1.15, 0.55, 0.23, 0.2, IRON],
    [0.45, 0.55, 0.2, 0.13, 0x7a2318],
    [-0.35, 0.7, 0.13, 0, MOLTEN],
  ]) {
    const seg = loft([[0, w0 * scale, w0 * scale], [len * scale, w1 * scale, w1 * scale]], color)
    seg.rotateZ(-side * tilt)
    seg.translate(side * px, py, z)
    out.push(seg)
    px += Math.sin(tilt) * len * scale
    py += Math.cos(tilt) * len * scale
  }
  return out
}

function buildDemonJaw(): THREE.BufferGeometry {
  const jaw = new THREE.CylinderGeometry(0.24, 0.5, 0.85, 6)
  jaw.rotateX(Math.PI / 2)
  jaw.scale(1.05, 0.38, 1)
  jaw.translate(0, -0.08, 0.45)
  const parts = [paint(jaw, 0x9c131a)]
  for (const side of [-1, 1]) {
    const tusk = new THREE.ConeGeometry(0.1, 0.55, 5)
    tusk.rotateZ(side * -0.2)
    tusk.translate(side * 0.3, 0.28, 0.72)
    parts.push(paint(tusk, BONE))
  }
  return merge(parts)
}

/** Forged link lying along +Z. */
function buildLinkGeometry(): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(0.15, 0.052, 5, 9)
  g.scale(1.0, 1.7, 1.25)
  g.rotateX(Math.PI / 2)
  return merge([paint(g, IRON)])
}

/** Three-clawed grapple pointing along +Z. */
function buildHookGeometry(): THREE.BufferGeometry {
  const parts = [loft([[-0.35, 0.1, 0.1], [0.1, 0.17, 0.17], [0.75, 0, 0]], STEEL)]
  for (let i = 0; i < 3; i++) {
    const arm = loft([[0, 0.09, 0.07], [0.5, 0.08, 0.06]], IRON)
    arm.rotateX(0.95)
    const claw = loft([[0, 0.09, 0.07], [0.55, 0, 0]], EMBER)
    claw.rotateX(2.65)
    claw.translate(0, 0.29, 0.41)
    for (const g of [arm, claw]) {
      g.rotateZ((i / 3) * Math.PI * 2)
      parts.push(g)
    }
  }
  return merge(parts)
}

const _d = new THREE.Object3D()
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _hidden = new THREE.Matrix4().makeScale(0, 0, 0)

export function park(scene: THREE.Scene, ...objs: THREE.Object3D[]): void {
  for (const o of objs) {
    o.visible = false
    o.traverse((c) => {
      c.frustumCulled = false
    })
    scene.add(o)
  }
}

// --- Q: Hell Chain ------------------------------------------------------------------------------

const LINK_GAP = 0.38
const MAX_LINKS = 28
export const CHAIN_FLY_SEC = 0.12
/** A live enemy: the hook follows it until it dies */
export type ChainTarget = { x: number; z: number; dead?: boolean }
const CHAIN_BACK_SEC = 0.3
const HAND_Y = 1.35
const HAND_X = 0.85

class HellChain {
  active = false
  private elapsed = 0
  private reach = 9
  private landed = false
  /** Seconds since the chain came home; it cools and fades */
  private ending = -1
  private readonly dir = new THREE.Vector3()
  private readonly tip = new THREE.Vector3()
  private follow: THREE.Object3D | null = null
  private hooked: ChainTarget | null = null
  private readonly mat = emberMaterial()
  private readonly links = new THREE.InstancedMesh(buildLinkGeometry(), this.mat, MAX_LINKS)
  private readonly hook = new THREE.Mesh(buildHookGeometry(), this.mat)

  constructor(private readonly scene: THREE.Scene) {
    park(scene, this.links, this.hook)
  }

  start(follow: THREE.Object3D, yaw: number, reach: number): void {
    this.active = true
    this.elapsed = 0
    this.ending = -1
    this.landed = false
    this.hooked = null
    this.follow = follow
    this.reach = reach
    this.dir.set(Math.sin(yaw), 0, Math.cos(yaw))
    this.tip.copy(follow.position)
    this.links.visible = this.hook.visible = true
    this.update(0)
  }

  /** The hook bit: it stays in this foe while it is dragged in (or while the player flies to it). */
  bite(target: ChainTarget | null): void {
    this.hooked = target
    this.landed = true
  }

  update(dt: number): void {
    if (!this.active || !this.follow) return
    this.elapsed += dt
    const p = this.follow.position
    const out = clamp01(this.elapsed / CHAIN_FLY_SEC)
    const back = clamp01((this.elapsed - CHAIN_FLY_SEC) / CHAIN_BACK_SEC)
    const target = this.hooked && !this.hooked.dead ? this.hooked : null
    if (this.landed && target) {
      this.tip.set(target.x, 0, target.z)
    } else {
      const d = this.reach * (this.landed || out >= 1 ? 1 - easeOut(back) : out)
      this.tip.set(p.x + this.dir.x * d, 0, p.z + this.dir.z * d)
    }
    this.tip.y = getWalkableHeight(this.tip.x, this.tip.z) + 1
    if (this.ending < 0 && this.elapsed > CHAIN_FLY_SEC + CHAIN_BACK_SEC) this.ending = 0
    if (this.ending >= 0) {
      this.ending += dt
      if (this.ending > 0.22) {
        this.stop()
        return
      }
    }

    // from the right hand, so the player's own back does not hide it from the camera
    _a.set(p.x + this.dir.x * 0.4 - this.dir.z * HAND_X, p.y + HAND_Y, p.z + this.dir.z * 0.4 + this.dir.x * HAND_X)
    _b.subVectors(this.tip, _a)
    const len = Math.max(0.01, _b.length())
    _b.divideScalar(len)
    const n = Math.min(MAX_LINKS, Math.ceil(len / LINK_GAP))
    const gap = len / n
    // whips while flying, snaps taut on the bite
    const slack = 0.34 * (1 - out) + 0.2 * back * (target ? 0 : 1)
    _d.scale.setScalar(1)
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * gap
      const wave = Math.sin((s / len) * Math.PI) * slack
      _d.position.copy(_a).addScaledVector(_b, s)
      _d.position.x += this.dir.z * Math.sin(s * 2 - this.elapsed * 40) * wave
      _d.position.z -= this.dir.x * Math.sin(s * 2 - this.elapsed * 40) * wave
      _d.position.y += Math.cos(s * 1.7 - this.elapsed * 36) * wave + Math.sin((s / len) * Math.PI) * 0.35
      _d.rotation.set(-Math.asin(_b.y), Math.atan2(_b.x, _b.z), (i % 2) * (Math.PI / 2) + 0.4, 'YXZ')
      _d.updateMatrix()
      this.links.setMatrixAt(i, _d.matrix)
    }
    this.links.count = n
    this.links.instanceMatrix.needsUpdate = true
    this.hook.position.copy(this.tip)
    this.hook.rotation.set(-Math.asin(_b.y), Math.atan2(_b.x, _b.z), this.landed ? 0 : this.elapsed * 26, 'YXZ')
    this.hook.scale.setScalar(2)

    const u = this.mat.uniforms
    u.uTime.value = this.elapsed
    u.uOpacity.value = this.ending < 0 ? 1 : 1 - this.ending / 0.22
    u.uHeat.value = this.landed ? 0.7 * Math.exp(-Math.max(0, this.elapsed - CHAIN_FLY_SEC) * 9) : 0.12
  }

  stop(): void {
    this.active = false
    this.follow = null
    this.hooked = null
    this.links.visible = this.hook.visible = false
  }

  dispose(): void {
    this.scene.remove(this.links, this.hook)
    this.links.geometry.dispose()
    this.links.dispose()
    this.hook.geometry.dispose()
    this.mat.dispose()
  }
}

// --- The ember axe that lands every slam ----------------------------------------------------------

const AXE_FADE_SEC = 0.32
const AXE_BACK = -0.45
const AXE_DOWN = 1.72
const TRAIL_SEGS = 24

/** Molten crescent: white-hot leading edge, red licks torn off behind it. uv.x along the arc, uv.y inner to outer. */
const CRESCENT_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uHead;
  uniform float uTail;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    float span = smoothstep(uTail, uTail + 0.22, vUv.x) * (1.0 - smoothstep(uHead - 0.03, uHead, vUv.x));
    float ends = smoothstep(0.0, 0.2, vUv.x) * (1.0 - smoothstep(0.8, 1.0, vUv.x));
    float n = noise(vec2(vUv.x * 14.0, vUv.y * 3.0 + uTime * 9.0)) * 0.65 + noise(vec2(vUv.x * 30.0, vUv.y * 6.0 + uTime * 14.0)) * 0.35;
    float body = smoothstep(1.0 - 0.95 * ends, 1.0, vUv.y + (n - 0.5) * 0.45);
    float a = uOpacity * span * body * (1.0 - smoothstep(0.97, 1.0, vUv.y));
    if (a < 0.02) discard;
    vec3 col = mix(vec3(0.85, 0.05, 0.02), vec3(1.25, 0.36, 0.03), smoothstep(0.2, 0.65, vUv.y));
    col = mix(col, vec3(1.7, 1.15, 0.45), smoothstep(0.76, 0.95, vUv.y));
    gl_FragColor = vec4(col, a);
  }
`

const crescentMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uHead: { value: 1.1 }, uTail: { value: -0.3 } },
    vertexShader: UV_VERTEX,
    fragmentShader: CRESCENT_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })

/** Ribbon in the YZ plane from `from` to `to` radians, measured from +Y toward +Z. */
export function buildArcRibbon(inner: number, outer: number, from: number, to: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, TRAIL_SEGS, 4)
  const pos = g.attributes.position as THREE.BufferAttribute
  const uv = g.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const a = from + (to - from) * uv.getX(i)
    const r = inner + (outer - inner) * uv.getY(i)
    pos.setXYZ(i, 0, Math.cos(a) * r, Math.sin(a) * r)
  }
  return g
}

class EmberAxe {
  active = false
  private elapsed = 0
  private windup = 0.3
  private size = 1
  private follow: THREE.Object3D | null = null
  private readonly mat = emberMaterial()
  private readonly root = new THREE.Group()
  private readonly axe = new THREE.Mesh(buildAxeGeometry(), this.mat)
  private readonly trailMat = crescentMaterial()
  private readonly trail = new THREE.Mesh(buildArcRibbon(1.5, 4.5, AXE_BACK - 0.25, AXE_DOWN), this.trailMat)

  constructor(private readonly scene: THREE.Scene) {
    // the ends of the arc fade in the shader, so the head runs a little past the blade
    this.root.add(this.axe, this.trail)
    this.root.rotation.order = 'YXZ'
    park(scene, this.root)
  }

  /** `tilt` leans the swing so its flat side shows; the blade lands `windup` seconds from now. */
  start(follow: THREE.Object3D, yaw: number, size: number, windup: number, tilt: number): void {
    this.active = true
    this.follow = follow
    this.elapsed = 0
    this.windup = windup
    this.size = size
    this.root.rotation.set(0, yaw, tilt)
    this.root.visible = true
    this.update(0)
  }

  update(dt: number): void {
    if (!this.active) return
    this.elapsed += dt
    const t = this.elapsed / this.windup
    const since = this.elapsed - this.windup
    if (since > AXE_FADE_SEC) {
      this.stop()
      return
    }
    if (since < 0 && this.follow) {
      const p = this.follow.position
      this.root.position.set(p.x, p.y + 1.1, p.z)
    }
    // hangs behind the shoulder for half the wind-up, then falls ever faster
    const fall = clamp01((t - 0.5) / 0.5)
    this.axe.rotation.x = AXE_BACK - 0.25 * easeOut(t * 2) * (1 - fall) + (AXE_DOWN - AXE_BACK) * fall * fall
    this.axe.scale.setScalar(this.size * (0.45 + 0.55 * easeOut(t * 2)))
    this.trail.scale.setScalar(this.size)
    this.trail.visible = fall > 0
    const v = this.trailMat.uniforms
    v.uTime.value = this.elapsed
    v.uHead.value = since < 0 ? 0.12 + fall * fall : 1.2
    v.uTail.value = since < 0 ? -0.3 : -0.3 + easeOut(since / AXE_FADE_SEC) * 1.2
    v.uOpacity.value = 0.95
    const u = this.mat.uniforms
    u.uTime.value = this.elapsed
    u.uOpacity.value = since < 0 ? Math.min(1, t * 3) * 0.95 : (1 - since / AXE_FADE_SEC) * 0.95
    u.uHeat.value = since < 0 ? 0.5 * (1 - easeOut(t * 2)) + 0.12 * fall : 0.12 + 0.5 * (since / AXE_FADE_SEC)
  }

  stop(): void {
    this.active = false
    this.follow = null
    this.root.visible = false
  }

  dispose(): void {
    this.scene.remove(this.root)
    this.axe.geometry.dispose()
    this.trail.geometry.dispose()
    this.mat.dispose()
    this.trailMat.dispose()
  }
}

// --- Glowing ground cracks ------------------------------------------------------------------------

const CRACK_SEGS = 12

/** The Knight's crack pattern in ember red, with the shock ring drawn in the same pass. */
const EMBER_CRACK_FRAGMENT = CRACK_FRAGMENT.replace('uniform float uSeed;', 'uniform float uSeed;\n  uniform float uRing;')
  .replace('if (r > uGrow) discard;', 'if (r > 1.0) discard;')
  .replace('float alpha = m * uOpacity;', `m *= 1.0 - smoothstep(uGrow - 0.05, uGrow, r);
    float ring = smoothstep(uRing - 0.3, uRing, r) * (1.0 - smoothstep(uRing, uRing + 0.04, r)) * (1.0 - uRing);
    float alpha = max(m * uOpacity, ring * 1.1);`)
  .replace('vec3(1.0, 0.5, 0.1), vec3(1.5, 1.3, 0.8)', 'vec3(1.0, 0.16, 0.01), vec3(1.25, 0.5, 0.1)')

const SPIKES = 11
const JETS = 9
const SPIKE_SEC = 1

/** A slam: glowing cracks, a crown of black rock thrown up around the blow and fire jetting between. */
export class GroundCrack {
  active = false
  elapsed = 0
  private radius = 1
  private power = 0
  private readonly spikeAt = Array.from({ length: SPIKES }, () => ({ x: 0, y: 0, z: 0, yaw: 0, lean: 0, w: 1, h: 1 }))
  private readonly rockMat = new THREE.MeshStandardMaterial({
    color: 0x4d474b,
    roughness: 0.9,
    flatShading: true,
    emissive: 0xff4a10,
    emissiveIntensity: 0,
  })
  private readonly jetMat = flameMaterial()
  private readonly spikes = new THREE.InstancedMesh(
    loft([[-0.5, 0.3, 0.24], [0.3, 0.28, 0.2], [0.75, 0.13, 0.1], [1, 0, 0]], 0xffffff),
    this.rockMat,
    SPIKES,
  )
  private readonly jets = new THREE.InstancedMesh(buildFlameGeometry(), this.jetMat, JETS)
  private readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>

  constructor(private readonly scene: THREE.Scene) {
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2, CRACK_SEGS, CRACK_SEGS),
      new THREE.ShaderMaterial({
        uniforms: { uOpacity: { value: 0 }, uGrow: { value: 0 }, uHeat: { value: 0 }, uSeed: { value: 0 }, uRing: { value: 0 } },
        vertexShader: UV_VERTEX,
        fragmentShader: EMBER_CRACK_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    )
    park(scene, this.mesh, this.spikes, this.jets)
  }

  /** `power` scales the rocks and fire; 0 leaves only the cracks. */
  start(pos: THREE.Vector3, radius: number, power: number): void {
    this.radius = radius
    this.power = power
    this.spikes.visible = this.jets.visible = power > 0
    this.spikeAt.forEach((s, i) => {
      const a = ((i + Math.random() * 0.5) / SPIKES) * Math.PI * 2
      const r = radius * (0.48 + Math.random() * 0.2)
      s.x = pos.x + Math.sin(a) * r
      s.z = pos.z + Math.cos(a) * r
      s.y = getWalkableHeight(s.x, s.z)
      s.yaw = a
      s.lean = 0.5 + Math.random() * 0.35
      s.w = power * (0.8 + Math.random() * 0.6)
      s.h = power * (0.8 + Math.random() * 0.8)
    })
    this.active = true
    this.elapsed = 0
    this.mesh.position.copy(pos)
    this.mesh.visible = true
    this.mesh.material.uniforms.uSeed.value = Math.random() * 10
    const attr = this.mesh.geometry.attributes.position as THREE.BufferAttribute
    const uv = this.mesh.geometry.attributes.uv as THREE.BufferAttribute
    for (let i = 0; i < attr.count; i++) {
      const x = (uv.getX(i) * 2 - 1) * radius
      const z = (uv.getY(i) * 2 - 1) * radius
      attr.setXYZ(i, x, getWalkableHeight(pos.x + x, pos.z + z) - pos.y + 0.13, z)
    }
    attr.needsUpdate = true
    this.update(0)
  }

  update(dt: number): void {
    if (!this.active) return
    this.elapsed += dt
    const u = this.mesh.material.uniforms
    const heat = Math.exp(-this.elapsed * 3)
    u.uGrow.value = easeOut(this.elapsed / 0.2)
    u.uRing.value = easeOut(this.elapsed / 0.45)
    u.uHeat.value = heat
    u.uOpacity.value = (0.45 + 0.55 * heat) * (1 - clamp01((this.elapsed - 0.9) / 0.7))
    if (this.elapsed > 1.6) {
      this.stop()
      return
    }
    if (this.power <= 0) return
    const t = this.elapsed
    const up = (easeOut(t / 0.12) + Math.exp(-t * 9) * Math.sin(t * 26) * 0.25) * (1 - clamp01((t - 0.55) / (SPIKE_SEC - 0.55)))
    this.rockMat.emissiveIntensity = 0.5 * Math.exp(-t * 5)
    this.spikeAt.forEach((s, i) => {
      _d.position.set(s.x, s.y - 1.1 * s.h * (1 - up), s.z)
      _d.rotation.set(s.lean, s.yaw, 0, 'YXZ')
      _d.scale.set(s.w, s.h, s.w)
      _d.updateMatrix()
      this.spikes.setMatrixAt(i, t < SPIKE_SEC ? _d.matrix : _hidden)
    })
    this.spikes.instanceMatrix.needsUpdate = true
    const jet = Math.sin(clamp01(t / 0.45) ** 0.5 * Math.PI)
    const c = this.mesh.position
    for (let i = 0; i < JETS; i++) {
      const a = (i / (JETS - 1)) * Math.PI * 2
      // one tall jet in the middle, the rest in a crown around it
      const r = i === JETS - 1 ? 0 : this.radius * (0.2 + 0.25 * easeOut(t / 0.3))
      _d.position.set(c.x + Math.sin(a) * r, c.y - 0.05, c.z + Math.cos(a) * r)
      _d.rotation.set(0.35 * Math.sign(r), a, 0, 'YXZ')
      const w = this.power * (r ? 2 : 3.2)
      _d.scale.set(w, Math.max(0.001, this.power * (r ? 2.1 : 3.8) * jet), w)
      _d.updateMatrix()
      this.jets.setMatrixAt(i, t < 0.45 ? _d.matrix : _hidden)
    }
    this.jets.instanceMatrix.needsUpdate = true
    this.jetMat.uniforms.uTime.value = t
    this.jetMat.uniforms.uOpacity.value = 0.9
  }

  stop(): void {
    this.active = false
    this.mesh.visible = this.spikes.visible = this.jets.visible = false
  }

  dispose(): void {
    this.scene.remove(this.mesh, this.spikes, this.jets)
    for (const m of [this.mesh, this.spikes, this.jets]) m.geometry.dispose()
    this.spikes.dispose()
    this.jets.dispose()
    this.mesh.material.dispose()
    this.rockMat.dispose()
    this.jetMat.dispose()
  }
}

// --- E: Blood Howl --------------------------------------------------------------------------------

const DEMON_SEC = 1.05
const WALL_FLAMES = 30

class DemonHowl {
  active = false
  private elapsed = 0
  private size = 1
  private radius = 6
  /** Heading from the head to the camera: the face is always seen, whichever way Bram looks */
  private faceYaw = 0
  private readonly origin = new THREE.Vector3()
  private follow: THREE.Object3D | null = null
  private readonly wallMat = flameMaterial()
  private readonly wall = new THREE.InstancedMesh(buildFlameGeometry(), this.wallMat, WALL_FLAMES)
  private readonly mat = emberMaterial()
  private readonly head = new THREE.Group()
  private readonly jaw = new THREE.Mesh(buildDemonJaw(), this.mat)
  private readonly skull = new THREE.Mesh(buildDemonGeometry(), this.mat)

  constructor(private readonly scene: THREE.Scene) {
    this.jaw.position.set(0, -0.42, 0.25)
    this.head.add(this.skull, this.jaw)
    this.head.rotation.order = 'YXZ'
    this.skull.onBeforeRender = (_r, _s, camera) => {
      const e = camera.matrixWorld.elements
      this.faceYaw = Math.atan2(e[12] - this.head.position.x, e[14] - this.head.position.z)
    }
    park(scene, this.head, this.wall)
  }

  /** `radius` is the reach of the roar: the ring of fire runs out to it. */
  start(follow: THREE.Object3D, size: number, radius: number): void {
    this.active = true
    this.elapsed = 0
    this.follow = follow
    this.size = size
    this.radius = radius
    this.origin.copy(follow.position)
    this.head.visible = this.wall.visible = true
    this.update(0)
  }

  update(dt: number): void {
    if (!this.active || !this.follow) return
    this.elapsed += dt
    const t = this.elapsed
    if (t >= DEMON_SEC) {
      this.stop()
      return
    }
    const p = this.follow.position
    const rise = easeOut(t / 0.3)
    const roar = clamp01((t - 0.14) / 0.12)
    const fade = 1 - clamp01((t - 0.7) / (DEMON_SEC - 0.7))
    // It climbs out beyond Bram, high enough to clear him, and sweeps its roar from side to side
    this.head.position.set(
      p.x - Math.sin(this.faceYaw) * 1.3,
      p.y + 0.3 + 3.3 * rise + 0.6 * (1 - fade),
      p.z - Math.cos(this.faceYaw) * 1.3,
    )
    this.head.rotation.set(-0.12 - 0.12 * roar + Math.sin(t * 55) * 0.03 * roar, this.faceYaw + Math.sin((t - 0.1) * 7.5) * 0.5, Math.sin(t * 7) * 0.08)
    this.head.scale.setScalar(this.size * (0.3 + 0.7 * rise + 0.12 * roar))
    this.jaw.rotation.x = 0.1 + 0.8 * roar * (0.85 + 0.15 * Math.sin(t * 60))
    const u = this.mat.uniforms
    u.uTime.value = t
    u.uOpacity.value = Math.min(1, t * 9) * fade * 0.94
    u.uHeat.value = 0.7 * Math.exp(-t * 9) + (1 - fade) * 0.4

    // The roar itself: a wall of blood fire that runs out to the edge of the hit area
    const run = easeOut((t - 0.1) / 0.45)
    const dying = 1 - clamp01((t - 0.4) / 0.35)
    for (let i = 0; i < WALL_FLAMES; i++) {
      const a = (i / WALL_FLAMES) * Math.PI * 2
      const r = 0.6 + (this.radius - 0.6) * run
      const x = this.origin.x + Math.sin(a) * r
      const z = this.origin.z + Math.cos(a) * r
      _d.position.set(x, getWalkableHeight(x, z) - 0.05, z)
      _d.rotation.set(0, a, 0)
      const w = 0.9 + run * 2
      _d.scale.set(w, (1.1 + (i % 3) * 0.45) * dying, w)
      _d.updateMatrix()
      this.wall.setMatrixAt(i, t > 0.1 && dying > 0 ? _d.matrix : _hidden)
    }
    this.wall.instanceMatrix.needsUpdate = true
    this.wallMat.uniforms.uTime.value = t
    this.wallMat.uniforms.uOpacity.value = 0.85 * dying
    this.wallMat.uniforms.uBlood.value = 0.6
  }

  stop(): void {
    this.active = false
    this.follow = null
    this.head.visible = this.wall.visible = false
  }

  dispose(): void {
    this.scene.remove(this.head, this.wall)
    this.wall.geometry.dispose()
    this.wall.dispose()
    this.wallMat.dispose()
    this.jaw.geometry.dispose()
    this.skull.geometry.dispose()
    this.mat.dispose()
  }
}

// --- Rage aura: burning axe (Blood Howl) and flaming horns (Berserk) ------------------------------

const RING_FLAMES = 12
const AXE_FLAMES = 4
/** Distance of the axe head from the hand slot, in model units along the grip */
const AXE_HEAD_AT = 0.95

class RageAura {
  private time = 0
  private howl = 0
  private berserk = 0
  private wantHowl = false
  private wantBerserk = false
  private follow: THREE.Object3D | null = null
  private model: THREE.Object3D | null = null
  private hand: THREE.Object3D | null = null
  private skull: THREE.Object3D | null = null
  private readonly flameMat = flameMaterial()
  private readonly hornMat = emberMaterial()
  private readonly flames = new THREE.InstancedMesh(buildFlameGeometry(), this.flameMat, RING_FLAMES + AXE_FLAMES)
  private readonly horns = new THREE.Mesh(merge([...buildHorn(-1, 0.52, 0.2, 0, 0), ...buildHorn(1, 0.52, 0.2, 0, 0)]), this.hornMat)

  constructor(private readonly scene: THREE.Scene) {
    park(scene, this.flames, this.horns)
  }

  get active(): boolean {
    return this.howl > 0 || this.berserk > 0
  }

  sync(follow: THREE.Object3D, howl: boolean, berserk: boolean): void {
    this.wantHowl = howl
    this.wantBerserk = berserk
    if (!howl && !berserk) return
    this.follow = follow
    // The body is rebuilt on class or gear changes: find its bones again
    const model = follow.children[0] ?? null
    if (model !== this.model) {
      this.model = model
      this.hand = model?.getObjectByName('handslotr') ?? model?.getObjectByName('handslot.r') ?? null
      this.skull = model?.getObjectByName('mixamorigHead') ?? null
    }
  }

  update(dt: number): void {
    const ease = (v: number, on: boolean) => clamp01(v + (on ? dt * 5 : -dt * 3))
    this.howl = ease(this.howl, this.wantHowl)
    this.berserk = ease(this.berserk, this.wantBerserk)
    const on = this.active && this.follow !== null
    this.flames.visible = on
    this.horns.visible = on && this.berserk > 0
    if (!on || !this.follow) {
      this.model = this.hand = this.skull = null
      return
    }
    this.time += dt
    const p = this.follow.position
    const level = Math.max(this.howl * 0.55, this.berserk)
    for (let i = 0; i < RING_FLAMES; i++) {
      const a = (i / RING_FLAMES) * Math.PI * 2 + this.time * 0.6
      const beat = 0.7 + 0.3 * Math.sin(this.time * 7 + i * 2.4)
      _d.position.set(p.x + Math.sin(a) * 0.72, p.y - 0.03, p.z + Math.cos(a) * 0.72)
      _d.rotation.set(0, a, 0)
      _d.scale.set(0.8, (0.95 + 0.75 * this.berserk) * beat * (0.4 + 0.6 * level), 0.8)
      _d.updateMatrix()
      this.flames.setMatrixAt(i, _d.matrix)
    }
    for (let i = 0; i < AXE_FLAMES; i++) {
      if (!this.hand) {
        this.flames.setMatrixAt(RING_FLAMES + i, _hidden)
        continue
      }
      _d.position.set(((i % 2) - 0.5) * 0.3, AXE_HEAD_AT - 0.12 + (i >> 1) * 0.24, 0)
      this.hand.localToWorld(_d.position)
      _d.position.y -= 0.12
      _d.rotation.set(0, i, 0)
      _d.scale.set(1.2, 0.75 + 0.35 * this.berserk, 1.2)
      _d.updateMatrix()
      this.flames.setMatrixAt(RING_FLAMES + i, _d.matrix)
    }
    this.flames.instanceMatrix.needsUpdate = true
    this.flameMat.uniforms.uTime.value = this.time
    this.flameMat.uniforms.uOpacity.value = 0.7 * Math.min(1, level * 1.6)
    this.flameMat.uniforms.uBlood.value = this.berserk

    if (this.horns.visible) {
      if (this.skull) this.skull.getWorldPosition(this.horns.position)
      else this.horns.position.set(p.x, p.y + 1.5, p.z)
      this.horns.position.y += 0.52
      this.horns.rotation.y = this.follow.rotation.y
      this.horns.scale.setScalar(0.3 + 0.7 * easeOut(this.berserk))
      const h = this.hornMat.uniforms
      h.uTime.value = this.time
      h.uOpacity.value = this.berserk * 0.95
      h.uHeat.value = 0.3 + 0.12 * Math.sin(this.time * 10) + 0.6 * (1 - this.berserk)
    }
  }

  stop(): void {
    this.howl = this.berserk = 0
    this.wantHowl = this.wantBerserk = false
    this.follow = this.model = this.hand = this.skull = null
    this.flames.visible = this.horns.visible = false
  }

  dispose(): void {
    this.scene.remove(this.flames, this.horns)
    this.flames.geometry.dispose()
    this.flames.dispose()
    this.horns.geometry.dispose()
    this.flameMat.dispose()
    this.hornMat.dispose()
  }
}

// --- R: Worldsplitter -----------------------------------------------------------------------------

const RIFT_ACROSS = 4
const RIFT_ALONG = 24
const SLABS = 22
const RIFT_FLAMES = 16
const RIFT_OPEN_SEC = 0.32
const RIFT_COOL_SEC = 0.9
const ERUPT_SEC = 0.75

class LavaRift {
  active = false
  private elapsed = 0
  private hold = 5
  private length = 10
  /** Seconds since it was set off; negative while it only burns */
  private erupt = -1
  private readonly start = new THREE.Vector3()
  private readonly dir = new THREE.Vector3()
  private readonly mat: THREE.ShaderMaterial
  private readonly flameMat = flameMaterial()
  private readonly rockMat = new THREE.MeshStandardMaterial({
    color: 0x4d474b,
    roughness: 0.9,
    flatShading: true,
    emissive: 0xff4a10,
    emissiveIntensity: 0,
  })
  private readonly strip: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private readonly slabs: THREE.InstancedMesh
  private readonly flames: THREE.InstancedMesh
  private readonly slabAt = Array.from({ length: SLABS }, () => ({ along: 0, x: 0, y: 0, z: 0, yaw: 0, lean: 0, w: 1, h: 1 }))
  private readonly flameAt = Array.from({ length: RIFT_FLAMES }, () => ({ along: 0, x: 0, y: 0, z: 0, seed: 0 }))

  constructor(private readonly scene: THREE.Scene) {
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uGrow: { value: 0 },
        uHeat: { value: 0 },
        uOpacity: { value: 0 },
        uLength: { value: 10 },
        uSeed: { value: 0 },
      },
      vertexShader: UV_VERTEX,
      fragmentShader: RIFT_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
    this.strip = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, RIFT_ACROSS, RIFT_ALONG), this.mat)
    const slab = loft([[-0.5, 0.42, 0.3], [0.35, 0.4, 0.26], [0.8, 0.2, 0.12], [1, 0, 0]], 0xffffff)
    this.slabs = new THREE.InstancedMesh(slab, this.rockMat, SLABS)
    this.flames = new THREE.InstancedMesh(buildFlameGeometry(), this.flameMat, RIFT_FLAMES)
    park(scene, this.strip, this.slabs, this.flames)
  }

  open(from: THREE.Vector3, yaw: number, length: number, halfWidth: number, hold: number): void {
    this.active = true
    this.elapsed = 0
    this.erupt = -1
    this.hold = hold
    this.length = length
    this.start.copy(from)
    this.dir.set(Math.sin(yaw), 0, Math.cos(yaw))
    const { dir } = this
    const lift = (x: number, z: number) => getWalkableHeight(from.x + x, from.z + z) - from.y

    this.strip.position.copy(from)
    const attr = this.strip.geometry.attributes.position as THREE.BufferAttribute
    const uv = this.strip.geometry.attributes.uv as THREE.BufferAttribute
    for (let i = 0; i < attr.count; i++) {
      const along = uv.getY(i) * length
      const across = (uv.getX(i) - 0.5) * 2 * halfWidth
      const x = dir.x * along + dir.z * across
      const z = dir.z * along - dir.x * across
      attr.setXYZ(i, x, lift(x, z) + 0.12, z)
    }
    attr.needsUpdate = true
    this.mat.uniforms.uLength.value = length
    this.mat.uniforms.uSeed.value = Math.random() * 20

    this.slabAt.forEach((s, i) => {
      const side = i % 2 ? 1 : -1
      const f = (Math.floor(i / 2) + 0.5) / (SLABS / 2)
      s.along = f * 0.94 + 0.03
      const along = s.along * length + (Math.random() - 0.5) * 0.4
      const across = side * halfWidth * (0.68 + Math.random() * 0.2) * (f > 0.8 ? 0.7 : 1)
      s.x = from.x + dir.x * along + dir.z * across
      s.z = from.z + dir.z * along - dir.x * across
      s.y = getWalkableHeight(s.x, s.z)
      s.yaw = yaw + (Math.random() - 0.5) * 0.7
      s.lean = -side * (0.45 + Math.random() * 0.4)
      s.w = 0.75 + Math.random() * 0.55
      s.h = (0.7 + Math.random() * 0.75) * (0.75 + 0.6 * Math.sin(f * Math.PI))
    })
    this.flameAt.forEach((s, i) => {
      s.along = (i + 0.5) / RIFT_FLAMES
      const along = s.along * length
      const across = (Math.random() - 0.5) * halfWidth * 0.5
      s.x = from.x + dir.x * along + dir.z * across
      s.z = from.z + dir.z * along - dir.x * across
      s.y = getWalkableHeight(s.x, s.z)
      s.seed = Math.random() * 6
    })
    this.strip.visible = this.slabs.visible = this.flames.visible = true
    this.update(0)
  }

  /** Every flame becomes a pillar and the rift burns itself out. */
  setOff(): void {
    if (this.active && this.erupt < 0) this.erupt = 0
  }

  update(dt: number): void {
    if (!this.active) return
    this.elapsed += dt
    if (this.erupt >= 0) this.erupt += dt
    const t = this.elapsed
    const grow = clamp01(t / RIFT_OPEN_SEC)
    const over = this.erupt >= 0 ? this.erupt - ERUPT_SEC : t - this.hold
    const cool = 1 - clamp01(over / RIFT_COOL_SEC)
    if (cool <= 0) {
      this.stop()
      return
    }
    const blast = this.erupt >= 0 ? Math.sin(clamp01(this.erupt / ERUPT_SEC) * Math.PI) : 0
    const u = this.mat.uniforms
    u.uTime.value = t
    u.uGrow.value = grow * 1.17
    u.uHeat.value = 0.9 * Math.exp(-t * 4) + blast * 0.8
    u.uOpacity.value = cool

    this.rockMat.emissiveIntensity = 0.4 * Math.exp(-t * 2.5) + blast * 0.2
    this.slabAt.forEach((s, i) => {
      const since = t - s.along * RIFT_OPEN_SEC
      // punches up past its height, settles, and sinks back when the rift cools
      const up = since <= 0 ? 0 : easeOut(since / 0.16) + Math.exp(-since * 9) * Math.sin(since * 26) * 0.2
      _d.position.set(s.x, s.y - 0.95 * (1 - up * cool), s.z)
      _d.rotation.set(0, s.yaw, s.lean * up, 'YXZ')
      _d.scale.set(s.w, s.h * (0.3 + 0.7 * up), s.w)
      _d.updateMatrix()
      this.slabs.setMatrixAt(i, since <= 0 ? _hidden : _d.matrix)
    })
    this.slabs.instanceMatrix.needsUpdate = true

    this.flameAt.forEach((s, i) => {
      const since = t - s.along * RIFT_OPEN_SEC
      const burst = since > 0 ? Math.exp(-since * 5) : 0
      const lick = 0.5 + 0.5 * Math.sin(t * 3.1 + s.seed)
      const wave = this.erupt >= 0 ? Math.sin(clamp01((this.erupt - s.along * 0.18) / (ERUPT_SEC - 0.18)) * Math.PI) : 0
      const h = 0.35 + lick * 0.7 + burst * 2.6 + wave * 4.6
      const w = 1 + burst * 1.4 + wave * 2.2
      _d.position.set(s.x, s.y, s.z)
      _d.rotation.set(0, s.seed, 0)
      _d.scale.set(w, h * cool, w)
      _d.updateMatrix()
      this.flames.setMatrixAt(i, since <= 0 ? _hidden : _d.matrix)
    })
    this.flames.instanceMatrix.needsUpdate = true
    this.flameMat.uniforms.uTime.value = t
    this.flameMat.uniforms.uOpacity.value = 0.8 * cool
  }

  stop(): void {
    this.active = false
    this.strip.visible = this.slabs.visible = this.flames.visible = false
  }

  dispose(): void {
    this.scene.remove(this.strip, this.slabs, this.flames)
    for (const m of [this.strip, this.slabs, this.flames]) m.geometry.dispose()
    this.slabs.dispose()
    this.flames.dispose()
    this.mat.dispose()
    this.flameMat.dispose()
    this.rockMat.dispose()
  }
}

// --- Fire waves thrown by basic attacks during Blood Howl -------------------------------------------

export const EMBER_WAVES = 4

/** One flying crescent. The skill code owns its flight, so the picture and the hit never part. */
class EmberWave {
  private readonly mat = crescentMaterial()
  private readonly root = new THREE.Group()
  private readonly geo: THREE.BufferGeometry

  constructor(private readonly scene: THREE.Scene) {
    // laid flat, middle of the arc toward +Z
    this.geo = buildArcRibbon(0.7, 2.3, -1.45, 1.45).applyMatrix4(
      new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)),
    )
    // Two blades reared up toward the camera behind the player: laid flat they would show edge-on
    for (const pitch of [-0.6, -1.05]) {
      const m = new THREE.Mesh(this.geo, this.mat)
      m.rotation.x = pitch
      this.root.add(m)
    }
    this.root.rotation.order = 'YXZ'
    park(scene, this.root)
  }

  place(x: number, z: number, yaw: number, roll: number, size: number, age: number, fade: number): void {
    this.root.visible = true
    this.root.position.set(x - Math.sin(yaw) * size, getWalkableHeight(x, z) + 0.35, z - Math.cos(yaw) * size)
    this.root.rotation.set(0, yaw, roll)
    this.root.scale.setScalar(size * (0.6 + 0.4 * easeOut(age / 0.12)))
    this.mat.uniforms.uTime.value = age
    this.mat.uniforms.uOpacity.value = 0.95 * fade
  }

  hide(): void {
    this.root.visible = false
  }

  dispose(): void {
    this.scene.remove(this.root)
    this.geo.dispose()
    this.mat.dispose()
  }
}

/** Everything the Berserker's skills draw, except the particle bursts VfxManager adds on top. */
export class BerserkerVfx {
  readonly chain: HellChain
  readonly axe: EmberAxe
  readonly demon: DemonHowl
  readonly aura: RageAura
  readonly rift: LavaRift
  readonly waves: EmberWave[]
  private readonly cracks: GroundCrack[]

  constructor(scene: THREE.Scene) {
    this.chain = new HellChain(scene)
    this.axe = new EmberAxe(scene)
    this.demon = new DemonHowl(scene)
    this.aura = new RageAura(scene)
    this.rift = new LavaRift(scene)
    this.waves = Array.from({ length: EMBER_WAVES }, () => new EmberWave(scene))
    this.cracks = [new GroundCrack(scene), new GroundCrack(scene), new GroundCrack(scene)]
  }

  crack(pos: THREE.Vector3, radius: number, power = 0): void {
    const free = this.cracks.find((c) => !c.active) ?? this.cracks.reduce((a, b) => (a.elapsed > b.elapsed ? a : b))
    free.start(pos, radius, power)
  }

  private get oneShots() {
    return [this.chain, this.axe, this.demon, this.rift, ...this.cracks]
  }

  hasActive(): boolean {
    return this.oneShots.some((o) => o.active)
  }

  update(dt: number): void {
    this.chain.update(dt)
    this.axe.update(dt)
    this.demon.update(dt)
    this.rift.update(dt)
    for (const c of this.cracks) c.update(dt)
    this.aura.update(dt)
  }

  stop(): void {
    for (const o of this.oneShots) o.stop()
    for (const w of this.waves) w.hide()
    this.aura.stop()
  }

  dispose(): void {
    this.stop()
    for (const o of this.oneShots) o.dispose()
    for (const w of this.waves) w.dispose()
    this.aura.dispose()
  }
}
