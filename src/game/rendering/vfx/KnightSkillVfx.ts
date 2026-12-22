import * as THREE from 'three'
import { getWalkableHeight } from '@/game/world/Heightmap'
import { ENERGY_FRAGMENT, ENERGY_VERTEX, UV_VERTEX, clamp01, easeOut, loft, merge, paint } from './HeavenfallVfx'

/**
 * Knight Q "Lion Charge" (a lion head of light rides ahead of the shield, then roars) and
 * E "Sunwall" (a faceted light dome with orbiting shields that bursts when it ends).
 *
 * There is one player, so each effect is a single set of objects built once, parked hidden in
 * the scene and restarted on every cast: no GPU allocations while playing.
 */

const energyMaterial = (side: THREE.Side = THREE.FrontSide) =>
  new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uHeat: { value: 0 } },
    vertexShader: ENERGY_VERTEX,
    fragmentShader: ENERGY_FRAGMENT,
    vertexColors: true,
    transparent: true,
    side,
  })

const MANE_OUTER = 0xe8590c
const MANE_MID = 0xf59f1a
const FACE = 0xffc24d
const MUZZLE = 0xffecc2

/** Leaping body behind the head: the gameplay camera sees the lion from the back. */
function buildLionBody(): THREE.BufferGeometry[] {
  // `angle` turns a loft from +Y: PI/2 points it forward (+Z), -PI/2 backward
  const limb = (sections: [number, number, number][], color: number, angle: number, x: number, y: number, z: number) => {
    const g = loft(sections, color)
    g.rotateX(angle)
    g.translate(x, y, z)
    return g
  }
  const parts = [
    limb([[0, 0.36, 0.4], [0.7, 0.38, 0.42], [1.35, 0.25, 0.3], [1.85, 0.34, 0.36], [2.15, 0.12, 0.14]], MANE_MID, -Math.PI / 2, 0, -0.12, 0),
    limb([[0, 0.12, 0.1], [0.9, 0.16, 0.12], [1.9, 0.13, 0.1], [2.1, 0, 0]], MUZZLE, -Math.PI / 2, 0, 0.27, 0),
    limb([[0, 0.07, 0.07], [0.75, 0.05, 0.05]], FACE, -0.95, 0, 0, -2.05),
    limb([[0, 0.05, 0.05], [0.4, 0.05, 0.05]], FACE, -0.25, 0, 0.43, -2.66),
    limb([[0, 0.04, 0.04], [0.22, 0.17, 0.17], [0.7, 0, 0]], MANE_OUTER, 0.1, 0, 0.78, -2.76),
  ]
  for (const side of [-1, 1]) {
    for (const [z, thigh, shin, bulk] of [
      [-0.35, 2.05, 1.65, 0.15],
      [-1.75, -2.45, -1.75, 0.2],
    ]) {
      const x = side * 0.3
      const len = 0.6
      const kneeY = -0.25 + Math.cos(thigh) * len
      const kneeZ = z + Math.sin(thigh) * len
      parts.push(limb([[-0.1, bulk * 0.6, bulk * 0.8], [0.15, bulk, bulk * 1.3], [len, 0.09, 0.1]], FACE, thigh, x, -0.25, z))
      parts.push(limb([[-0.04, 0.09, 0.1], [0.5, 0.07, 0.07], [0.56, 0.12, 0.09], [0.74, 0.06, 0.03]], MUZZLE, shin, x, kneeY, kneeZ))
    }
  }
  return parts
}

/** Lion facing +Z with its head at the origin, about 2 units across the mane. The jaw is a separate mesh. */
function buildLionGeometry(): THREE.BufferGeometry {
  const parts = buildLionBody()
  // three rings of flame locks swept backward
  for (const [count, len, width, sweep, z, color] of [
    [15, 1.15, 0.2, 0.95, -0.3, MANE_OUTER],
    [13, 0.95, 0.19, 0.6, -0.08, MANE_MID],
    [11, 0.62, 0.17, 0.3, 0.12, 0xffd166],
  ]) {
    for (let i = 0; i < count; i++) {
      const long = len * (i % 2 ? 0.82 : 1.08)
      const lock = loft([[0, width * 0.6, 0.1], [long * 0.4, width, 0.12], [long, 0, 0]], color)
      lock.rotateX(-sweep)
      lock.translate(0, 0.42, z)
      lock.rotateZ((i / count) * Math.PI * 2)
      parts.push(lock)
    }
  }
  const skull = new THREE.IcosahedronGeometry(0.62, 1)
  skull.scale(1, 0.96, 0.85)
  parts.push(paint(skull, FACE))

  const bridge = new THREE.CylinderGeometry(0.13, 0.2, 0.62, 5)
  bridge.rotateX(Math.PI / 2 + 0.28)
  bridge.translate(0, 0.1, 0.58)
  parts.push(paint(bridge, 0xffb52e))
  const muzzle = new THREE.CylinderGeometry(0.21, 0.36, 0.42, 7)
  muzzle.rotateX(Math.PI / 2)
  muzzle.scale(1, 0.72, 1)
  muzzle.translate(0, -0.16, 0.68)
  parts.push(paint(muzzle, MUZZLE))
  const nose = new THREE.OctahedronGeometry(0.13, 0)
  nose.scale(1.25, 0.8, 0.8)
  nose.translate(0, -0.02, 0.92)
  parts.push(paint(nose, 0x6b2410))

  for (const side of [-1, 1]) {
    const brow = loft([[-0.2, 0.03, 0.05], [0.02, 0.09, 0.1], [0.24, 0.02, 0.04]], MANE_OUTER)
    brow.rotateZ(side * -1.15)
    brow.translate(side * 0.27, 0.27, 0.5)
    parts.push(brow)
    const eye = new THREE.OctahedronGeometry(0.1, 0)
    eye.scale(1.35, 0.75, 0.7)
    eye.rotateZ(side * 0.35)
    eye.translate(side * 0.26, 0.13, 0.53)
    parts.push(paint(eye, 0xc8f1ff))
    const ear = new THREE.ConeGeometry(0.17, 0.34, 5)
    ear.rotateZ(side * -0.5)
    ear.translate(side * 0.46, 0.62, 0.12)
    parts.push(paint(ear, FACE))
    const fang = new THREE.ConeGeometry(0.055, 0.26, 4)
    fang.rotateX(Math.PI)
    fang.translate(side * 0.15, -0.42, 0.78)
    parts.push(paint(fang, 0xffffff))
  }
  return merge(parts)
}

/** Lower jaw with its hinge at the origin. */
function buildJawGeometry(): THREE.BufferGeometry {
  const jaw = new THREE.CylinderGeometry(0.15, 0.3, 0.6, 6)
  jaw.rotateX(Math.PI / 2)
  jaw.scale(1, 0.4, 1)
  jaw.translate(0, -0.06, 0.32)
  const parts = [paint(jaw, FACE)]
  for (const side of [-1, 1]) {
    const fang = new THREE.ConeGeometry(0.05, 0.2, 4)
    fang.translate(side * 0.12, 0.12, 0.5)
    parts.push(paint(fang, 0xffffff))
  }
  return merge(parts)
}

/** Three burning claw furrows that follow the charge and cool down behind it. */
const CLAW_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  uniform float uGrow;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    if (vUv.y > uGrow) discard;
    float behind = (uGrow - vUv.y);
    float m = 0.0;
    for (int i = -1; i <= 1; i++) {
      float f = float(i);
      float x = vUv.x - 0.5 - f * 0.24 - sin(vUv.y * 9.0 + f * 2.0) * 0.012;
      float ends = smoothstep(0.0, 0.12 + abs(f) * 0.08, vUv.y);
      float w = 0.05 * ends * (0.8 + 0.2 * sin(vUv.y * 60.0 + f * 5.0));
      m = max(m, 1.0 - smoothstep(w * 0.35, w + 0.001, abs(x)));
      m = max(m, (1.0 - smoothstep(0.0, 0.13, abs(x))) * 0.35 * ends);
    }
    float flicker = 0.85 + 0.15 * sin(uTime * 22.0 + vUv.y * 30.0);
    float a = m * uOpacity * flicker;
    if (a < 0.01) discard;
    vec3 col = mix(vec3(1.4, 1.15, 0.6), vec3(1.0, 0.36, 0.05), clamp(behind * 1.4 + uTime * 0.7, 0.0, 1.0));
    gl_FragColor = vec4(col, a);
  }
`

const TRAIL_SEGS = 16
const TRAIL_HALF_WIDTH = 1.05
const ROAR_SEC = 0.55
/** Head distance ahead of the knight, so the whole body runs in front of the shield. */
const LEAD = 2.6
const TRAIL_SEC = 2.4

export class LionChargeVfx {
  private readonly head = new THREE.Group()
  private readonly jaw: THREE.Mesh
  private readonly mat = energyMaterial(THREE.DoubleSide)
  private readonly trail: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private readonly geos: THREE.BufferGeometry[]
  private follow: THREE.Object3D | null = null
  private readonly start = new THREE.Vector3()
  private readonly dir = new THREE.Vector3()
  private readonly side = new THREE.Vector3()
  private distance = 1
  private size = 1
  private elapsed = 0
  /** Seconds since the roar began; negative while charging. */
  private roar = -1
  private active = false

  constructor(private readonly scene: THREE.Scene) {
    const lion = buildLionGeometry()
    const jaw = buildJawGeometry()
    this.jaw = new THREE.Mesh(jaw, this.mat)
    this.jaw.position.set(0, -0.34, 0.3)
    this.head.add(new THREE.Mesh(lion, this.mat), this.jaw)

    const strip = new THREE.PlaneGeometry(1, 1, 2, TRAIL_SEGS)
    this.trail = new THREE.Mesh(
      strip,
      new THREE.ShaderMaterial({
        uniforms: { uOpacity: { value: 0 }, uGrow: { value: 0 }, uTime: { value: 0 } },
        vertexShader: UV_VERTEX,
        fragmentShader: CLAW_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    )
    this.geos = [lion, jaw, strip]
    for (const o of [this.head, this.trail]) {
      o.visible = false
      o.traverse((c) => {
        c.frustumCulled = false
      })
      scene.add(o)
    }
  }

  public hasActive(): boolean {
    return this.active
  }

  /** `side` metres to the left of the knight: a pride runs beside the first lion. */
  public spawn(follow: THREE.Object3D, yaw: number, distance: number, size: number, side = 0): void {
    this.active = true
    this.follow = follow
    this.start.copy(follow.position)
    this.dir.set(Math.sin(yaw), 0, Math.cos(yaw))
    this.side.set(Math.cos(yaw) * side, 0, -Math.sin(yaw) * side)
    this.start.add(this.side)
    this.distance = distance
    this.size = size
    this.elapsed = 0
    this.roar = -1
    this.head.rotation.set(0, yaw, 0)
    this.head.visible = true
    this.trail.visible = true
    this.drapeTrail()
    this.update(0)
  }

  /** The charge landed: the head tears loose, opens its jaws and lunges on. */
  public startRoar(): void {
    if (this.active && this.roar < 0) this.roar = 0
  }

  private drapeTrail(): void {
    const attr = this.trail.geometry.attributes.position as THREE.BufferAttribute
    const uv = this.trail.geometry.attributes.uv as THREE.BufferAttribute
    this.trail.position.copy(this.start)
    for (let i = 0; i < attr.count; i++) {
      const along = uv.getY(i) * this.distance
      const across = (uv.getX(i) - 0.5) * 2 * TRAIL_HALF_WIDTH
      const x = this.dir.x * along + this.dir.z * across
      const z = this.dir.z * along - this.dir.x * across
      attr.setXYZ(i, x, getWalkableHeight(this.start.x + x, this.start.z + z) - this.start.y + 0.1, z)
    }
    attr.needsUpdate = true
  }

  public update(dt: number): void {
    if (!this.active) return
    this.elapsed += dt
    if (this.roar >= 0) this.roar += dt
    // safety net: a charge that never reports its arrival still ends
    else if (this.elapsed > 1) this.roar = 0

    if (this.roar < 0 && this.follow) {
      const p = this.follow.position
      // bounds up over the shield, so the knight does not hide it from the camera
      const leap = 1.35 + 1.4 * easeOut(this.elapsed / 0.2)
      this.head.position.set(p.x + this.side.x + this.dir.x * LEAD, p.y + leap, p.z + this.side.z + this.dir.z * LEAD)
      const gone = Math.hypot(p.x + this.side.x - this.start.x, p.z + this.side.z - this.start.z)
      this.trail.material.uniforms.uGrow.value = clamp01(gone / this.distance)
    }

    const r = Math.max(0, this.roar)
    const form = easeOut(this.elapsed / 0.14)
    const lunge = easeOut(r / 0.22)
    const fade = 1 - clamp01((r - 0.2) / (ROAR_SEC - 0.2))
    if (this.roar >= 0 && fade > 0) {
      this.head.position.addScaledVector(this.dir, 11 * (1 - clamp01(r / 0.35)) * dt)
      this.head.position.y -= dt * 0.8
    }
    this.head.visible = fade > 0
    this.head.scale.setScalar(this.size * (0.35 + 0.65 * form + 0.4 * lunge))
    this.jaw.rotation.x = 0.18 + 0.75 * lunge
    this.head.rotation.x = 0.1 * Math.sin(this.elapsed * 18) * (1 - lunge) - 0.22 * lunge
    const u = this.mat.uniforms
    u.uTime.value = this.elapsed
    u.uOpacity.value = form * fade * 0.92
    u.uHeat.value = Math.max(0, 0.5 - this.elapsed * 7) + (this.roar >= 0 ? 0.08 * Math.exp(-r * 12) : 0)

    const t = this.trail.material.uniforms
    t.uTime.value = this.elapsed
    t.uOpacity.value = 1 - clamp01((r - 0.5) / (TRAIL_SEC - 0.5))
    if (r >= TRAIL_SEC) this.stop()
  }

  public stop(): void {
    this.active = false
    this.follow = null
    this.head.visible = false
    this.trail.visible = false
  }

  public dispose(): void {
    this.stop()
    this.scene.remove(this.head, this.trail)
    for (const g of this.geos) g.dispose()
    this.mat.dispose()
    this.trail.material.dispose()
  }
}

const DOME_VERTEX = /* glsl */ `
  attribute vec3 aBary;
  attribute float aFace;
  varying vec3 vBary;
  varying float vFace;
  varying float vHeight;
  varying float vRim;
  void main() {
    vBary = aBary;
    vFace = aFace;
    vHeight = position.y;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vRim = 1.0 - abs(dot(normalize(normalMatrix * position), normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }
`

/** Glass facets: bright seams, a glowing silhouette, and panes that shimmer on their own beat. */
const DOME_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uReveal;
  uniform float uHit;
  uniform float uPower;
  varying vec3 vBary;
  varying float vFace;
  varying float vHeight;
  varying float vRim;
  void main() {
    float top = uReveal * 2.2 - 1.1;
    if (vHeight > top) discard;
    float d = min(vBary.x, min(vBary.y, vBary.z));
    float seam = 1.0 - smoothstep(0.015, 0.055, d);
    float pane = pow(0.5 + 0.5 * sin(uTime * 2.6 + vFace * 40.0), 6.0);
    float front = (1.0 - smoothstep(0.0, 0.16, top - vHeight)) * step(uReveal, 0.999);
    float rim = pow(vRim, 2.4);
    float a = seam * (0.5 + 0.35 * rim) + pane * 0.13 + rim * 0.42 + 0.03 + front;
    a += uHit * (0.18 + 0.5 * step(0.55, fract(vFace * 7.3)));
    vec3 gold = mix(vec3(1.0, 0.42, 0.12), vec3(1.0, 0.62, 0.1), uPower);
    vec3 col = 1.25 * mix(gold, vec3(1.0, 0.94, 0.74), clamp(seam * 0.3 + uHit * 0.35 + front, 0.0, 1.0));
    a *= uOpacity;
    if (a < 0.01) discard;
    gl_FragColor = vec4(col, a);
  }
`

function buildDomeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 2)
  const n = geo.attributes.position.count
  const bary = new Float32Array(n * 3)
  const face = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    bary[i * 3 + (i % 3)] = 1
    face[i] = (Math.floor(i / 3) * 0.6180339887) % 1
  }
  geo.setAttribute('aBary', new THREE.BufferAttribute(bary, 3))
  geo.setAttribute('aFace', new THREE.BufferAttribute(face, 1))
  geo.deleteAttribute('uv')
  return geo
}

/** Kite shield of light, face toward +Z. */
function buildPlateGeometry(): THREE.BufferGeometry {
  const back = loft([[-0.62, 0, 0], [-0.05, 0.36, 0.05], [0.36, 0.42, 0.06], [0.5, 0.26, 0.03]], MANE_MID)
  const front = loft([[-0.46, 0, 0], [-0.03, 0.26, 0.1], [0.3, 0.31, 0.12], [0.4, 0.18, 0.05]], MUZZLE)
  const boss = new THREE.OctahedronGeometry(0.13, 0)
  boss.translate(0, 0.1, 0.1)
  return merge([back, front, paint(boss, 0x5fb8ff)])
}

const DOME_RADIUS = 1.85
const PLATES = 6
const BURST_SEC = 0.5
const _dummy = new THREE.Object3D()

export class SunwallVfx {
  private readonly root = new THREE.Group()
  private readonly dome: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly plates: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private state: 'off' | 'up' | 'burst' | 'fade' = 'off'
  private elapsed = 0
  private since = 0
  private hp = 0
  private maxHp = 1
  private hit = 0
  private burstRadius = 5

  constructor(private readonly scene: THREE.Scene) {
    this.dome = new THREE.Mesh(
      buildDomeGeometry(),
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0 },
          uReveal: { value: 0 },
          uHit: { value: 0 },
          uPower: { value: 1 },
        },
        vertexShader: DOME_VERTEX,
        fragmentShader: DOME_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    )
    this.dome.position.y = 0.95
    this.plates = new THREE.InstancedMesh(buildPlateGeometry(), energyMaterial(), PLATES)
    this.root.add(this.dome, this.plates)
    this.root.traverse((o) => {
      o.frustumCulled = false
    })
    this.root.visible = false
    scene.add(this.root)
  }

  public hasActive(): boolean {
    return this.state !== 'off'
  }

  public spawn(pos: THREE.Vector3, hp: number): void {
    this.state = 'up'
    this.elapsed = 0
    this.since = 0
    this.hit = 0
    this.hp = this.maxHp = Math.max(1, hp)
    this.root.position.copy(pos)
    this.root.visible = true
    this.update(0)
  }

  /** Follows the player and flashes whenever the dome soaks a hit. */
  public sync(pos: THREE.Vector3, hp: number): void {
    if (this.state !== 'up') return
    this.root.position.copy(pos)
    if (hp < this.hp) this.hit = 1
    this.hp = hp
  }

  public burst(radius: number): void {
    if (this.state === 'off') return
    this.state = 'burst'
    this.since = 0
    this.burstRadius = radius
  }

  /** Drops the dome without a burst (death, new run). */
  public cancel(): void {
    if (this.state !== 'up') return
    this.state = 'fade'
    this.since = 0
  }

  public update(dt: number): void {
    if (this.state === 'off') return
    this.elapsed += dt
    this.hit = Math.max(0, this.hit - dt * 4.5)
    const ending = this.state !== 'up'
    if (ending) {
      this.since += dt
      if (this.since >= BURST_SEC) {
        this.stop()
        return
      }
    }
    const p = this.since / BURST_SEC
    const out = this.state === 'burst' ? easeOut(p * 1.3) : 0
    const fade = ending ? Math.pow(1 - p, 1.5) : 1
    const rise = easeOut(this.elapsed / 0.35)

    const u = this.dome.material.uniforms
    u.uTime.value = this.elapsed
    u.uReveal.value = rise
    u.uHit.value = Math.max(this.hit, out * 0.6)
    u.uPower.value = clamp01(this.hp / this.maxHp)
    u.uOpacity.value = fade
    this.dome.rotation.y = this.elapsed * 0.35
    this.dome.scale.setScalar(DOME_RADIUS + (this.burstRadius - DOME_RADIUS) * out + this.hit * 0.06)

    const m = this.plates.material.uniforms
    m.uTime.value = this.elapsed
    m.uOpacity.value = rise * fade * 0.9
    m.uHeat.value = Math.max(0, 0.8 - this.elapsed * 2.5) + this.hit * 0.4 + out * 0.5
    for (let i = 0; i < PLATES; i++) {
      const a = (i / PLATES) * Math.PI * 2 + this.elapsed * 1.5
      const r = DOME_RADIUS * (1.6 - 0.35 * rise) + (this.burstRadius - DOME_RADIUS) * out
      _dummy.position.set(Math.sin(a) * r, 0.95 + Math.sin(this.elapsed * 2.2 + i * 2.1) * 0.1 + out * 0.5, Math.cos(a) * r)
      _dummy.rotation.set(-out * 1.2, a, 0, 'YXZ')
      _dummy.scale.setScalar((0.4 + 0.6 * rise) * 1.45)
      _dummy.updateMatrix()
      this.plates.setMatrixAt(i, _dummy.matrix)
    }
    this.plates.instanceMatrix.needsUpdate = true
  }

  public stop(): void {
    this.state = 'off'
    this.root.visible = false
  }

  public dispose(): void {
    this.stop()
    this.scene.remove(this.root)
    this.dome.geometry.dispose()
    this.dome.material.dispose()
    this.plates.geometry.dispose()
    this.plates.material.dispose()
    this.plates.dispose()
  }
}
