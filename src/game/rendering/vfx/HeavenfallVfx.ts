import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { getWalkableHeight } from '@/game/world/Heightmap'

/**
 * Knight R "Heavenfall": sun sigils open in the sky, a giant light sword drops point-first,
 * cracks the ground, stands in the holy field, then shatters.
 *
 * Every geometry, material and instance buffer is built once and recycled, and the first
 * strike is parked (hidden) in the scene so the boot-time `renderer.compile` warms its shaders.
 */

export type HeavenfallRank = 1 | 2 | 3

export const HEAVENFALL_SUMMON_SEC = 0.5
export const HEAVENFALL_DROP_SEC = 0.14
const IMPACT_AT = HEAVENFALL_SUMMON_SEC + HEAVENFALL_DROP_SEC
const SHATTER_SEC = 0.9

const MAX_STRIKES = 2
/** Low enough that the third-person camera sees the seals and the whole hilt */
const SKY_Y = 7
const SWORD_SCALE = 0.98
export const SWORD_LEN = 8.4
/** How deep the tip sits in the ground */
const SINK = 0.85
const ROCKS = 18
const SHARDS = 40
const FALLEN = 4
const ORBIT = 8
const CRACK_SEGS = 18

export const ENERGY_VERTEX = /* glsl */ `
  varying vec3 vColor;
  varying vec3 vNormalV;
  varying vec3 vViewDir;
  varying float vY;
  void main() {
    vec4 p = vec4(position, 1.0);
    vec3 n = normal;
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
      n = mat3(instanceMatrix) * n;
    #endif
    vec4 mv = modelViewMatrix * p;
    vColor = color;
    vY = position.y;
    vNormalV = normalize(normalMatrix * n);
    vViewDir = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`

export const ENERGY_FRAGMENT = /* glsl */ `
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
    float facing = abs(dot(n, normalize(vViewDir)));
    float rim = pow(1.0 - facing, 2.0);
    float key = 0.4 + 0.62 * clamp(dot(n, normalize(vec3(0.75, 0.4, 0.5))), 0.0, 1.0);
    // light running up the blade
    float sweep = pow(0.5 + 0.5 * sin(vY * 1.3 - uTime * 5.0), 8.0);
    vec3 col = vColor * key + vec3(1.0, 0.78, 0.32) * (rim * 0.7 + sweep * 0.4);
    col = mix(col, vec3(1.8, 1.65, 1.25), uHeat);
    gl_FragColor = vec4(col, uOpacity);
  }
`

const HALO_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
    float a = exp(-p.x * p.x * 7.0) * (1.0 - smoothstep(0.75, 1.0, abs(p.x)));
    a *= smoothstep(0.0, 0.18, p.y) * (1.0 - smoothstep(0.6, 1.0, p.y)) * uOpacity;
    if (a < 0.01) discard;
    gl_FragColor = vec4(1.0, 0.68, 0.2, a);
  }
`

export const UV_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

/** Rotating sun seal: rings, tick marks, an eight-point star and rays, drawn on by angle. */
const SIGIL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uReveal;
  uniform vec3 uColor;
  varying vec2 vUv;
  const float PI = 3.14159265;
  float line(float d, float w) { return 1.0 - smoothstep(w * 0.45, w, abs(d)); }
  float square(vec2 p, float a, float s) {
    float c = cos(a), n = sin(a);
    p = abs(vec2(p.x * c - p.y * n, p.x * n + p.y * c));
    return line(max(p.x, p.y) - s, 0.018);
  }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float a = atan(p.y, p.x);
    float t = uTime * 0.7;
    float m = line(r - 0.95, 0.03) + line(r - 0.8, 0.018) + line(r - 0.3, 0.022);
    float ticks = step(0.55, abs(sin((a + t) * 18.0)));
    m += ticks * step(0.83, r) * step(r, 0.91) * 0.8;
    m += square(p, t, 0.555) + square(p, t + PI * 0.25, 0.555);
    float rays = pow(abs(cos((a - t * 1.6) * 4.0)), 26.0);
    m += rays * smoothstep(0.3, 0.36, r) * (1.0 - smoothstep(0.55, 0.78, r)) * 0.9;
    m += (1.0 - smoothstep(0.0, 0.26, r)) * 0.8;
    m += (1.0 - r) * 0.12;
    float drawn = step((a + PI) / (2.0 * PI), uReveal);
    float alpha = clamp(m, 0.0, 1.2) * drawn * uOpacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.97, 0.85), clamp(m - 0.5, 0.0, 0.6)) * 1.3, alpha);
  }
`

const BEAM_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float streak = 0.6 + 0.4 * sin(vUv.x * 62.8318 + sin(vUv.y * 5.0 - uTime * 7.0) * 1.5);
    float fade = smoothstep(0.0, 0.04, vUv.y) * pow(1.0 - vUv.y, 1.3);
    float a = streak * fade * uOpacity;
    if (a < 0.01) discard;
    gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.35) * 1.25, a);
  }
`

/** Glowing fissures that race outward from the blade and cool from white to ember. */
export const CRACK_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  uniform float uGrow;
  uniform float uHeat;
  uniform float uSeed;
  varying vec2 vUv;
  const float PI = 3.14159265;
  float hash(float n) { return fract(sin(n * 91.345 + uSeed) * 47453.5453); }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > uGrow) discard;
    float a = atan(p.y, p.x);
    float glow = 0.0;
    float core = 0.0;
    for (int i = 0; i < 11; i++) {
      float f = float(i);
      float reach = 0.55 + 0.45 * hash(f + 3.0);
      float start = mod(f, 3.0) > 1.5 ? 0.28 : 0.0;
      float dir = (f + hash(f) * 0.8) / 11.0 * 2.0 * PI - PI;
      // jagged path: the branch angle jumps between fixed radii
      float seg = r * 9.0;
      float k = floor(seg);
      float bend = mix(hash(k + f * 17.0), hash(k + 1.0 + f * 17.0), fract(seg)) - 0.5;
      float d = a - dir - bend * 0.3;
      d = abs(atan(sin(d), cos(d))) * r;
      float w = 0.026 * (1.0 - r / reach) * step(start, r) * step(r, reach);
      if (w <= 0.0) continue;
      core = max(core, 1.0 - smoothstep(w * 0.5, w, d));
      glow = max(glow, (1.0 - smoothstep(0.0, w * 5.0, d)) * 0.4);
    }
    float centre = (1.0 - smoothstep(0.0, 0.16, r)) * 0.8;
    float m = max(max(core, glow), centre);
    float alpha = m * uOpacity;
    if (alpha < 0.01) discard;
    vec3 col = mix(vec3(1.0, 0.5, 0.1), vec3(1.5, 1.3, 0.8), clamp(core * 0.5 + uHeat, 0.0, 1.0));
    gl_FragColor = vec4(col, alpha);
  }
`

type Section = [y: number, halfWidth: number, halfThickness: number]

/** Lofts a diamond cross-section along +Y with flat facets and one vertex colour. */
export function loft(sections: Section[], color: number): THREE.BufferGeometry {
  const pos: number[] = []
  const corner = ([y, w, t]: Section, i: number): [number, number, number] =>
    i === 0 ? [w, y, 0] : i === 1 ? [0, y, t] : i === 2 ? [-w, y, 0] : [0, y, -t]
  for (let s = 0; s < sections.length - 1; s++) {
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      const a = corner(sections[s], i)
      const b = corner(sections[s], j)
      const c = corner(sections[s + 1], i)
      const d = corner(sections[s + 1], j)
      pos.push(...a, ...c, ...b, ...b, ...c, ...d)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.computeVertexNormals()
  return paint(geo, color)
}

export function paint(geo: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const c = new THREE.Color(color)
  const n = geo.attributes.position.count
  const arr = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) c.toArray(arr, i * 3)
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  return geo
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p
    g.deleteAttribute('uv')
    return g
  })
  const out = mergeGeometries(flat)
  for (const p of new Set([...parts, ...flat])) p.dispose()
  return out
}

const GOLD = 0xf5a524
const PALE = 0xffe9b0
const BLUE = 0x5fb8ff

/** Point at y = 0, pommel at y = SWORD_LEN, flat side facing +Z. */
export function buildSwordGeometry(): THREE.BufferGeometry {
  const parts = [
    // broad gold edge, then a thicker pale core standing proud of it
    loft([[0, 0, 0], [1.1, 0.52, 0.07], [4.6, 0.64, 0.09], [5.7, 0.74, 0.1], [6.05, 0.4, 0.1]], 0xf0901a),
    loft([[0.35, 0, 0], [1.3, 0.34, 0.15], [4.6, 0.42, 0.2], [5.7, 0.48, 0.22], [6.05, 0.3, 0.2]], PALE),
    // raised blue fuller
    loft([[1.3, 0, 0.13], [1.9, 0.11, 0.22], [5.2, 0.15, 0.28], [5.75, 0, 0.24]], BLUE),
    // grip and pommel
    loft([[6.2, 0.15, 0.15], [7.6, 0.13, 0.13]], 0x2f5d9e),
    loft([[7.5, 0.1, 0.1], [7.85, 0.32, 0.24], [SWORD_LEN, 0, 0]], GOLD),
  ]
  for (const side of [-1, 1]) {
    // swept crossguard horn, then a shorter one above it
    for (const [len, tilt, y, w] of [[1.95, 1.2, 6.05, 0.27], [1.15, 0.75, 6.2, 0.17]]) {
      const horn = loft([[-0.1, w, 0.26], [len * 0.55, w * 0.8, 0.17], [len, 0, 0]], GOLD)
      horn.rotateZ(-side * tilt)
      horn.translate(0, y, 0)
      parts.push(horn)
    }
  }
  const gem = new THREE.OctahedronGeometry(0.34, 0)
  gem.scale(0.9, 1.15, 1.05)
  gem.translate(0, 6.12, 0)
  parts.push(paint(gem, 0x9fe0ff))
  return merge(parts)
}

/** Two crossed quads, so the soft glow reads from every camera angle. */
function buildHaloGeometry(): THREE.BufferGeometry {
  const quads = [0, Math.PI / 2].map((yaw) => {
    const q = new THREE.PlaneGeometry(5.6, SWORD_LEN + 1.6)
    q.translate(0, SWORD_LEN / 2, 0)
    q.rotateY(yaw)
    return q
  })
  const out = mergeGeometries(quads)
  for (const q of quads) q.dispose()
  return out
}

/** Two fans of light feathers sprouting from the crossguard (rank 3). */
function buildWingGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const len = 4.6 - i * 0.48
      const feather = loft([[0.25, 0.05, 0.02], [len * 0.62, 0.3 - i * 0.015, 0.05], [len, 0, 0]], i % 2 ? PALE : 0xffc95c)
      feather.rotateZ(-side * (0.5 + i * 0.25))
      feather.translate(side * 0.35, 6.1, -0.35 - i * 0.03)
      parts.push(feather)
    }
  }
  return merge(parts)
}

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
export const easeOut = (v: number) => 1 - Math.pow(1 - clamp01(v), 3)

interface Chunk {
  pos: THREE.Vector3
  vel: THREE.Vector3
  spin: THREE.Vector3
  scale: number
}

const makeChunks = (n: number): Chunk[] =>
  Array.from({ length: n }, () => ({
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    spin: new THREE.Vector3(),
    scale: 1,
  }))

const _dummy = new THREE.Object3D()

interface SharedParts {
  sword: THREE.BufferGeometry
  halo: THREE.BufferGeometry
  wings: THREE.BufferGeometry
  disc: THREE.PlaneGeometry
  beam: THREE.CylinderGeometry
  rock: THREE.BufferGeometry
  shard: THREE.BufferGeometry
  rockMat: THREE.MeshStandardMaterial
}

class HeavenfallStrike {
  public readonly root = new THREE.Group()
  public active = false
  public elapsed = 0
  private struck = false
  private shattered = false
  private hold = 6
  private rank: HeavenfallRank = 1
  private onImpact: (() => void) | null = null
  private onShatter: (() => void) | null = null

  private readonly swordGroup = new THREE.Group()
  private readonly swordMat: THREE.ShaderMaterial
  private readonly smallMat: THREE.ShaderMaterial
  private readonly wingMat: THREE.ShaderMaterial
  private readonly shardMat: THREE.ShaderMaterial
  private readonly haloMat: THREE.ShaderMaterial
  private readonly sigilMat: THREE.ShaderMaterial
  private readonly beamMat: THREE.ShaderMaterial
  private readonly crackMat: THREE.ShaderMaterial
  private readonly sigils: THREE.Mesh[]
  private readonly beam: THREE.Mesh
  private readonly wings: THREE.Mesh
  private readonly crack: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private readonly small: THREE.InstancedMesh
  private readonly rocks: THREE.InstancedMesh
  private readonly shards: THREE.InstancedMesh
  private readonly rockChunks = makeChunks(ROCKS)
  private readonly shardChunks = makeChunks(SHARDS)
  private readonly fallenY = new Float32Array(FALLEN)

  constructor(parts: SharedParts) {
    const energy = (side: THREE.Side = THREE.FrontSide) =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uHeat: { value: 0 } },
        vertexShader: ENERGY_VERTEX,
        fragmentShader: ENERGY_FRAGMENT,
        vertexColors: true,
        transparent: true,
        side,
      })
    const additive = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({
        uniforms: { uOpacity: { value: 0 }, ...uniforms },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })

    this.swordMat = energy()
    this.smallMat = energy()
    this.shardMat = energy(THREE.DoubleSide)
    this.wingMat = energy(THREE.DoubleSide)
    this.wingMat.depthWrite = false
    this.wingMat.blending = THREE.AdditiveBlending
    this.haloMat = additive(UV_VERTEX, HALO_FRAGMENT, {})
    this.sigilMat = additive(UV_VERTEX, SIGIL_FRAGMENT, {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uColor: { value: new THREE.Color(0xffb52e) },
    })
    this.beamMat = additive(UV_VERTEX, BEAM_FRAGMENT, {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xffc24a) },
    })
    this.crackMat = additive(UV_VERTEX, CRACK_FRAGMENT, {
      uGrow: { value: 0 },
      uHeat: { value: 0 },
      uSeed: { value: 0 },
    })
    this.crackMat.polygonOffset = true
    this.crackMat.polygonOffsetFactor = -3
    this.crackMat.polygonOffsetUnits = -3

    this.wings = new THREE.Mesh(parts.wings, this.wingMat)
    this.swordGroup.add(new THREE.Mesh(parts.sword, this.swordMat), new THREE.Mesh(parts.halo, this.haloMat), this.wings)
    this.sigils = [2.9, 1.9, 1.1].map((radius, i) => {
      const m = new THREE.Mesh(parts.disc, this.sigilMat)
      m.scale.setScalar(radius)
      m.position.y = SKY_Y - i * 0.8
      m.userData.radius = radius
      return m
    })
    this.beam = new THREE.Mesh(parts.beam, this.beamMat)

    const crackGeo = new THREE.PlaneGeometry(2, 2, CRACK_SEGS, CRACK_SEGS)
    crackGeo.rotateX(-Math.PI / 2)
    this.crack = new THREE.Mesh(crackGeo, this.crackMat)

    this.small = new THREE.InstancedMesh(parts.sword, this.smallMat, FALLEN + ORBIT)
    this.rocks = new THREE.InstancedMesh(parts.rock, parts.rockMat, ROCKS)
    this.shards = new THREE.InstancedMesh(parts.shard, this.shardMat, SHARDS)

    this.root.add(this.swordGroup, ...this.sigils, this.beam, this.crack, this.small, this.rocks, this.shards)
    // Bounds change every frame, so skip culling for this short-lived centre-screen effect
    this.root.traverse((o) => {
      o.frustumCulled = false
    })
    this.root.visible = false
  }

  public start(
    pos: THREE.Vector3,
    yaw: number,
    radius: number,
    hold: number,
    rank: HeavenfallRank,
    onImpact: () => void,
    onShatter: () => void,
  ): void {
    this.active = true
    this.struck = false
    this.shattered = false
    this.elapsed = 0
    this.hold = hold
    this.rank = rank
    this.onImpact = onImpact
    this.onShatter = onShatter
    this.root.position.copy(pos)
    this.swordGroup.rotation.set(0, yaw, 0)
    this.wings.visible = rank >= 3
    this.small.count = rank >= 3 ? FALLEN + ORBIT : rank === 2 ? FALLEN : 0
    this.small.visible = rank >= 2
    this.rocks.visible = false
    this.shards.visible = false
    this.crackMat.uniforms.uSeed.value = Math.random() * 10
    this.drapeCrack(pos, radius)
    for (let i = 0; i < FALLEN; i++) {
      const a = this.fallenAngle(i)
      const d = radius * 0.62
      this.fallenY[i] = getWalkableHeight(pos.x + Math.cos(a) * d, pos.z + Math.sin(a) * d) - pos.y
    }
    this.fallenDist = radius * 0.62
    this.root.visible = true
    this.update(0)
  }

  private fallenDist = 4
  private fallenAngle(i: number): number {
    return (i / FALLEN) * Math.PI * 2 + Math.PI / 4
  }

  /** Rewrites the pooled decal's vertices so the cracks hug the terrain at `pos`. */
  private drapeCrack(pos: THREE.Vector3, radius: number): void {
    const attr = this.crack.geometry.attributes.position as THREE.BufferAttribute
    for (let i = 0; i <= CRACK_SEGS; i++) {
      for (let j = 0; j <= CRACK_SEGS; j++) {
        const x = ((j / CRACK_SEGS) * 2 - 1) * radius
        const z = ((i / CRACK_SEGS) * 2 - 1) * radius
        attr.setXYZ(i * (CRACK_SEGS + 1) + j, x, getWalkableHeight(pos.x + x, pos.z + z) - pos.y + 0.15, z)
      }
    }
    attr.needsUpdate = true
  }

  public update(dt: number): void {
    this.elapsed += dt
    const t = this.elapsed
    const since = t - IMPACT_AT
    const left = this.hold - since // time until the sword shatters

    if (since >= 0 && !this.struck) {
      this.struck = true
      this.launchRocks()
      this.onImpact?.()
      this.onImpact = null
    }
    if (left <= 0 && !this.shattered) {
      this.shattered = true
      this.launchShards()
      this.onShatter?.()
      this.onShatter = null
    }
    if (left <= -SHATTER_SEC) {
      this.stop()
      return
    }

    this.updateSky(t, since)
    this.updateSword(t, since, left)
    this.updateSmallSwords(t, since, left)
    this.updateCrack(since, left)
    if (this.rocks.visible) this.updateRocks(dt, since)
    if (this.shards.visible) this.updateShards(dt, -left)
  }

  private updateSky(t: number, since: number): void {
    const open = easeOut(t / 0.38)
    const close = 1 - clamp01((since - 0.12) / 0.5)
    const u = this.sigilMat.uniforms
    u.uTime.value = t * 2.2
    u.uReveal.value = clamp01(t / 0.3)
    u.uOpacity.value = close * 0.7
    for (const s of this.sigils) {
      s.visible = close > 0
      s.scale.setScalar((s.userData.radius as number) * (0.35 + 0.65 * open + (1 - close) * 0.5))
    }

    // thin aiming ray while summoning, wide pillar on impact
    const b = this.beamMat.uniforms
    b.uTime.value = t
    if (since < 0) {
      this.beam.scale.set(0.16 + 0.12 * open, SKY_Y, 0.16 + 0.12 * open)
      b.uOpacity.value = open * 0.6
    } else {
      const p = clamp01(since / 0.7)
      const w = 0.5 + 1.9 * easeOut(p * 2.2)
      this.beam.scale.set(w, SKY_Y * 2.4, w)
      b.uOpacity.value = Math.pow(1 - p, 1.6) * 0.85
    }
    this.beam.visible = b.uOpacity.value > 0.01
  }

  private updateSword(t: number, since: number, left: number): void {
    this.swordGroup.visible = left > 0
    if (left <= 0) return
    const form = easeOut((t - 0.12) / 0.34)
    let y: number
    if (since < 0) {
      const drop = clamp01((t - HEAVENFALL_SUMMON_SEC) / HEAVENFALL_DROP_SEC)
      const hover = 1.9 + 0.8 * form // rises slightly: the wind-up
      y = hover + (-SINK - hover) * drop * drop
    } else {
      y = -SINK
    }
    this.swordGroup.position.y = y
    const settle = since > 0 ? Math.exp(-since * 9) * Math.sin(since * 55) * 0.05 : 0
    this.swordGroup.rotation.z = settle + (since > 0 ? 0.05 : 0)
    this.swordGroup.scale.setScalar(SWORD_SCALE * (0.6 + 0.4 * form))

    const lastGasp = left < 0.45 ? 1 - left / 0.45 : 0 // whitens just before it breaks
    const heat = since < 0 ? 0.75 - 0.35 * form : Math.max(Math.exp(-since * 5), lastGasp)
    const u = this.swordMat.uniforms
    u.uTime.value = t
    u.uHeat.value = heat
    u.uOpacity.value = form
    this.haloMat.uniforms.uOpacity.value = form * (0.34 + 0.06 * Math.sin(t * 4) + heat * 0.4)
    if (this.wings.visible) {
      const spread = easeOut((since - 0.1) / 0.4)
      const w = this.wingMat.uniforms
      w.uTime.value = t
      w.uOpacity.value = spread * 0.42
      this.wings.scale.x = 0.15 + 0.85 * spread + 0.03 * Math.sin(t * 2.4)
    }
  }

  private updateSmallSwords(t: number, since: number, left: number): void {
    if (!this.small.visible) return
    const u = this.smallMat.uniforms
    const fadeOut = clamp01(left / 0.3)
    u.uTime.value = t
    u.uOpacity.value = clamp01(since / 0.1) * fadeOut
    u.uHeat.value = since > 0 ? Math.exp(-since * 2) * 0.6 : 0
    for (let i = 0; i < FALLEN; i++) {
      const p = clamp01((since - 0.12 - i * 0.09) / 0.16)
      const a = this.fallenAngle(i)
      _dummy.position.set(
        Math.cos(a) * this.fallenDist,
        this.fallenY[i] - 0.35 + (1 - p * p) * 11,
        Math.sin(a) * this.fallenDist,
      )
      _dummy.rotation.set(0, Math.PI / 2 - a, 0.12)
      _dummy.scale.setScalar(p > 0 ? 0.3 : 0)
      _dummy.updateMatrix()
      this.small.setMatrixAt(i, _dummy.matrix)
    }
    for (let i = 0; i < this.small.count - FALLEN; i++) {
      const p = easeOut((since - 0.45) / 0.45)
      const a = (i / ORBIT) * Math.PI * 2 + t * 1.7
      const r = 0.6 + 1.9 * p
      _dummy.position.set(Math.cos(a) * r, 2.2 + Math.sin(t * 2 + i * 1.6) * 0.18, Math.sin(a) * r)
      _dummy.rotation.set(0, Math.PI / 2 - a, 0)
      _dummy.scale.setScalar(0.17 * p)
      _dummy.updateMatrix()
      this.small.setMatrixAt(FALLEN + i, _dummy.matrix)
    }
    this.small.instanceMatrix.needsUpdate = true
  }

  private updateCrack(since: number, left: number): void {
    this.crack.visible = since >= 0
    if (since < 0) return
    const u = this.crackMat.uniforms
    const heat = Math.exp(-since * 1.8)
    u.uGrow.value = easeOut(since / 0.28)
    u.uHeat.value = heat
    u.uOpacity.value = (0.5 + 0.5 * heat) * clamp01((left + SHATTER_SEC) / SHATTER_SEC)
  }

  private launchRocks(): void {
    this.rocks.visible = true
    this.rockChunks.forEach((c, i) => {
      const a = (i / ROCKS) * Math.PI * 2 + Math.random() * 0.4
      const out = 3 + Math.random() * 5
      c.pos.set(Math.cos(a) * 0.9, 0.2, Math.sin(a) * 0.9)
      c.vel.set(Math.cos(a) * out, 6 + Math.random() * 7, Math.sin(a) * out)
      c.spin.set(Math.random() * 9, Math.random() * 9, Math.random() * 9)
      c.scale = 0.14 + Math.random() * 0.26
    })
  }

  private updateRocks(dt: number, since: number): void {
    const shrink = 1 - clamp01((since - 1.1) / 0.5)
    if (shrink <= 0) {
      this.rocks.visible = false
      return
    }
    this.stepChunks(this.rocks, this.rockChunks, dt, since, 24, 0.08, shrink)
  }

  private launchShards(): void {
    this.shards.visible = true
    this.shardChunks.forEach((c, i) => {
      const a = Math.random() * Math.PI * 2
      const out = 1.5 + Math.random() * 5
      c.pos.set(Math.cos(a) * 0.4, 0.3 + (i / SHARDS) * (SWORD_LEN * SWORD_SCALE - SINK), Math.sin(a) * 0.4)
      c.vel.set(Math.cos(a) * out, 0.5 + Math.random() * 4, Math.sin(a) * out)
      c.spin.set(Math.random() * 8, Math.random() * 8, Math.random() * 8)
      c.scale = 0.16 + Math.random() * 0.34
    })
  }

  private updateShards(dt: number, age: number): void {
    const p = clamp01(age / SHATTER_SEC)
    this.shardMat.uniforms.uTime.value = this.elapsed
    this.shardMat.uniforms.uHeat.value = 1 - p
    this.shardMat.uniforms.uOpacity.value = 1 - p * p
    this.stepChunks(this.shards, this.shardChunks, dt, age, 5, -10, 1 - p * 0.6)
  }

  private stepChunks(
    mesh: THREE.InstancedMesh,
    chunks: Chunk[],
    dt: number,
    age: number,
    gravity: number,
    floor: number,
    scale: number,
  ): void {
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i]
      c.vel.y -= gravity * dt
      c.pos.addScaledVector(c.vel, dt)
      if (c.pos.y < floor) {
        c.pos.y = floor
        c.vel.set(c.vel.x * 0.5, Math.abs(c.vel.y) * 0.25, c.vel.z * 0.5)
      }
      _dummy.position.copy(c.pos)
      _dummy.rotation.set(c.spin.x * age, c.spin.y * age, c.spin.z * age)
      _dummy.scale.setScalar(c.scale * scale)
      _dummy.updateMatrix()
      mesh.setMatrixAt(i, _dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }

  /** Breaks a standing sword on the next update. */
  public breakNow(): boolean {
    if (!this.active || !this.struck || this.shattered) return false
    this.hold = Math.max(0, this.elapsed - IMPACT_AT)
    return true
  }

  public stop(): void {
    this.active = false
    this.root.visible = false
    this.onImpact = null
    this.onShatter = null
  }

  public dispose(): void {
    this.stop()
    this.crack.geometry.dispose()
    this.small.dispose()
    this.rocks.dispose()
    this.shards.dispose()
    for (const m of [
      this.swordMat,
      this.smallMat,
      this.wingMat,
      this.shardMat,
      this.haloMat,
      this.sigilMat,
      this.beamMat,
      this.crackMat,
    ]) {
      m.dispose()
    }
  }
}

export class HeavenfallVfx {
  private readonly parts: SharedParts
  private readonly strikes: HeavenfallStrike[] = []

  constructor(private readonly scene: THREE.Scene) {
    const disc = new THREE.PlaneGeometry(2, 2)
    disc.rotateX(-Math.PI / 2)
    const beam = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true)
    beam.translate(0, 0.5, 0)
    this.parts = {
      sword: buildSwordGeometry(),
      halo: buildHaloGeometry(),
      wings: buildWingGeometry(),
      disc,
      beam,
      rock: new THREE.DodecahedronGeometry(1, 0),
      shard: loft([[-1, 0, 0], [0.1, 0.32, 0.12], [1, 0, 0]], PALE),
      rockMat: new THREE.MeshStandardMaterial({ color: 0x8a7a66, roughness: 0.95, flatShading: true }),
    }
    this.addStrike()
  }

  private addStrike(): HeavenfallStrike {
    const s = new HeavenfallStrike(this.parts)
    this.strikes.push(s)
    this.scene.add(s.root)
    return s
  }

  public hasActive(): boolean {
    return this.strikes.some((s) => s.active)
  }

  public spawn(opts: {
    pos: THREE.Vector3
    yaw: number
    radius: number
    hold: number
    rank: HeavenfallRank
    onImpact: () => void
    onShatter: () => void
  }): void {
    let s = this.strikes.find((x) => !x.active)
    if (!s) {
      s =
        this.strikes.length < MAX_STRIKES
          ? this.addStrike()
          : this.strikes.reduce((a, b) => (a.elapsed > b.elapsed ? a : b))
    }
    s.start(opts.pos, opts.yaw, opts.radius, opts.hold, opts.rank, opts.onImpact, opts.onShatter)
  }

  /** Shatters the sword standing at (x, z) early. */
  public breakAt(x: number, z: number): void {
    for (const s of this.strikes) {
      if (Math.hypot(s.root.position.x - x, s.root.position.z - z) < 0.5) s.breakNow()
    }
  }

  public update(dt: number): void {
    for (const s of this.strikes) if (s.active) s.update(dt)
  }

  public dispose(): void {
    for (const s of this.strikes) {
      this.scene.remove(s.root)
      s.dispose()
    }
    this.strikes.length = 0
    const { rockMat, ...geos } = this.parts
    rockMat.dispose()
    for (const g of Object.values(geos)) g.dispose()
  }
}
