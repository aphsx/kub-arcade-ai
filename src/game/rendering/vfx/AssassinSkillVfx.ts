import * as THREE from 'three'
import { getWalkableHeight } from '@/game/world/Heightmap'
import { FLAME_VERTEX, buildArcRibbon, buildFlameGeometry, park } from './BerserkerSkillVfx'
import { UV_VERTEX, clamp01, easeOut } from './HeavenfallVfx'

/**
 * Assassin effects: ink shadow and a magenta moon (gold belongs to the Knight, ember to the Berserker).
 * Moon cuts are the blades' own crescents, cut lines are wounds that hang in the air until they
 * burst, ink pools and wisps mark the living shadow, and the night dome is R "Thousand Cuts".
 *
 * Everything is built once, parked hidden so boot warms its shaders, and restarted per use.
 */

/** Shared by every shader here: value noise */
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

// --- Moon cuts: one crescent per blade stroke -----------------------------------------------------

/** uv.x runs along the arc, uv.y from inside to the cutting edge. Ink body, magenta blade, white edge. */
const CUT_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uHead;
  uniform float uTail;
  uniform float uInk;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    float span = smoothstep(uTail, uTail + 0.3, vUv.x) * (1.0 - smoothstep(uHead - 0.02, uHead, vUv.x));
    float ends = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159);
    float n = noise(vec2(vUv.x * 18.0, vUv.y * 2.0 + uTime * 6.0));
    float body = smoothstep(1.0 - ends, 1.0 - 0.45 * ends, vUv.y + (n - 0.5) * 0.22);
    float a = span * body * (1.0 - smoothstep(0.96, 1.0, vUv.y));
    if (a < 0.02) discard;
    vec3 col = mix(vec3(0.07, 0.03, 0.16), vec3(0.9, 0.02, 0.34), smoothstep(0.42, 0.74, vUv.y) * (1.0 - 0.75 * uInk));
    col = mix(col, mix(vec3(1.7, 1.25, 1.5), vec3(0.75, 0.3, 1.3), uInk), smoothstep(0.87, 0.95, vUv.y));
    gl_FragColor = vec4(col, a * 0.95);
  }
`
const CUTS = 10

class MoonCut {
  active = false
  elapsed = 0
  private sec = 0.2
  private readonly root = new THREE.Group()
  private readonly mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uHead: { value: 0 }, uTail: { value: 0 }, uInk: { value: 0 } },
    vertexShader: UV_VERTEX,
    fragmentShader: CUT_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  private readonly mesh: THREE.Mesh

  constructor(private readonly scene: THREE.Scene, geo: THREE.BufferGeometry) {
    this.mesh = new THREE.Mesh(geo, this.mat)
    this.root.add(this.mesh)
    this.root.rotation.order = 'YXZ'
    park(scene, this.root)
  }

  start(pos: THREE.Vector3, yaw: number, o: MoonCutOptions): void {
    this.active = true
    this.elapsed = 0
    this.sec = o.sec ?? 0.24
    this.root.position.copy(pos)
    // tipped toward the camera behind the player: a flat arc would show edge-on
    this.root.rotation.set(-0.32, yaw, o.roll ?? 0)
    this.root.scale.set((o.flip ? -1 : 1) * o.radius, o.radius, o.radius)
    this.mat.uniforms.uInk.value = o.ink ? 1 : 0
    this.root.visible = true
    this.update(0)
  }

  update(dt: number): void {
    if (!this.active) return
    this.elapsed += dt
    const t = this.elapsed / this.sec
    if (t >= 1) {
      this.stop()
      return
    }
    const u = this.mat.uniforms
    u.uTime.value = this.elapsed
    u.uHead.value = 1.05 * easeOut(t / 0.4)
    u.uTail.value = -0.35 + 1.4 * clamp01((t - 0.3) / 0.7)
  }

  stop(): void {
    this.active = false
    this.root.visible = false
  }

  dispose(): void {
    this.scene.remove(this.root)
    this.mat.dispose()
  }
}

export interface MoonCutOptions {
  radius: number
  roll?: number
  flip?: boolean
  /** The shadow's own strokes are ink and violet */
  ink?: boolean
  sec?: number
}

// --- Cut lines ------------------------------------------------------------------------------------

const LINES = 24
const LINE_BURST_SEC = 0.32

/** A needle between two points that always turns its width to the camera. */
const LINE_VERTEX = /* glsl */ `
  attribute vec3 aFrom;
  attribute vec3 aTo;
  attribute vec3 aLife; // born, bursts at, width
  uniform float uTime;
  varying vec2 vUv;
  varying float vHeat;
  varying float vFade;
  void main() {
    vUv = uv;
    float age = uTime - aLife.x;
    float after = uTime - aLife.y;
    float grow = clamp(age / 0.07, 0.0, 1.0);
    float bang = after > 0.0 ? exp(-after * 9.0) : 0.0;
    vHeat = max(exp(-age * 9.0), bang);
    vFade = age < 0.0 ? 0.0 : 1.0 - smoothstep(0.0, ${LINE_BURST_SEC}, after);
    float width = aLife.z * (0.4 + 1.1 * exp(-age * 12.0) + 3.4 * bang) * (vFade > 0.0 ? 1.0 : 0.0);
    vec4 a = modelViewMatrix * vec4(aFrom, 1.0);
    vec4 b = modelViewMatrix * vec4(aTo, 1.0);
    vec4 p = mix(a, b, uv.x * grow);
    vec3 side = normalize(cross(b.xyz - a.xyz, p.xyz) + vec3(0.0, 0.0001, 0.0));
    p.xyz += side * (uv.y - 0.5) * width * sin(clamp(uv.x, 0.02, 0.98) * 3.14159);
    gl_Position = projectionMatrix * p;
  }
`
const LINE_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  varying float vHeat;
  varying float vFade;
  void main() {
    float d = abs(vUv.y - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.55, 1.0, d)) * vFade;
    if (a < 0.01) discard;
    vec3 col = mix(vec3(1.6, 1.2, 1.45), vec3(1.0, 0.08, 0.45), smoothstep(0.1 + 0.4 * vHeat, 0.45 + 0.4 * vHeat, d));
    col = mix(col, vec3(0.16, 0.02, 0.2), smoothstep(0.75, 1.0, d) * (1.0 - vHeat));
    gl_FragColor = vec4(col, a);
  }
`

class CutLines {
  private time = 0
  private next = 0
  /** When the last line is gone */
  private until = -1
  private readonly geo = new THREE.InstancedBufferGeometry()
  private readonly from = new THREE.InstancedBufferAttribute(new Float32Array(LINES * 3), 3)
  private readonly to = new THREE.InstancedBufferAttribute(new Float32Array(LINES * 3), 3)
  private readonly life = new THREE.InstancedBufferAttribute(new Float32Array(LINES * 3).fill(-10), 3)
  private readonly mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: LINE_VERTEX,
    fragmentShader: LINE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  private readonly mesh: THREE.Mesh

  constructor(private readonly scene: THREE.Scene) {
    const plane = new THREE.PlaneGeometry(1, 1, 12, 1)
    this.geo.index = plane.index
    this.geo.setAttribute('position', plane.attributes.position)
    this.geo.setAttribute('uv', plane.attributes.uv)
    this.geo.setAttribute('aFrom', this.from)
    this.geo.setAttribute('aTo', this.to)
    this.geo.setAttribute('aLife', this.life)
    this.geo.instanceCount = LINES
    this.mesh = new THREE.Mesh(this.geo, this.mat)
    this.mesh.renderOrder = 3
    park(scene, this.mesh)
  }

  get active(): boolean {
    return this.time < this.until
  }

  /** The line hangs for `hold` seconds, then flares and is gone. */
  add(a: THREE.Vector3, b: THREE.Vector3, hold: number, width: number): void {
    if (!this.active) this.time = 0
    const i = this.next++ % LINES
    this.from.setXYZ(i, a.x, a.y, a.z)
    this.to.setXYZ(i, b.x, b.y, b.z)
    this.life.setXYZ(i, this.time, this.time + hold, width)
    this.until = Math.max(this.until < 0 ? 0 : this.until, this.time + hold + LINE_BURST_SEC)
    this.from.needsUpdate = this.to.needsUpdate = this.life.needsUpdate = true
    this.mesh.visible = true
    this.mat.uniforms.uTime.value = this.time
  }

  /** Every hanging wound opens now. */
  burst(): void {
    for (let i = 0; i < LINES; i++) if (this.life.getY(i) > this.time) this.life.setY(i, this.time)
    this.life.needsUpdate = true
    this.until = this.time + LINE_BURST_SEC
  }

  update(dt: number): void {
    if (!this.mesh.visible) return
    this.time += dt
    this.mat.uniforms.uTime.value = this.time
    if (!this.active) this.stop()
  }

  stop(): void {
    this.mesh.visible = false
    this.until = -1
    this.time = 0
    ;(this.life.array as Float32Array).fill(-10)
    this.life.needsUpdate = true
  }

  dispose(): void {
    this.scene.remove(this.mesh)
    this.geo.dispose()
    this.mat.dispose()
  }
}

// --- Ink pools on the ground ----------------------------------------------------------------------

/** Spilled ink with a ragged magenta lip; the lip burns down like a fuse when `uFuse` is under 1. */
const POOL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uGrow;
  uniform float uOpacity;
  uniform float uFuse;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float ang = atan(p.x, p.y);
    float ragged = (noise(p * 5.0 + uTime * 0.35) - 0.5) * 0.24 + (noise(p * 13.0 - uTime * 0.5) - 0.5) * 0.08;
    float edge = 0.84 * uGrow + ragged * uGrow;
    float body = 1.0 - smoothstep(edge - 0.02, edge, r);
    float swirl = noise(vec2(ang * 1.6 + r * 5.0 - uTime * 1.4, r * 5.0 + uTime * 0.4));
    float lip = smoothstep(edge - 0.1, edge - 0.02, r) * body * step(ang / 6.28318 + 0.5, uFuse);
    vec3 col = mix(vec3(0.03, 0.015, 0.08), vec3(0.09, 0.012, 0.15), smoothstep(0.5, 0.85, swirl));
    col = mix(col, vec3(1.25, 0.12, 0.6), lip);
    float a = body * uOpacity * mix(0.8, 1.0, lip);
    if (a < 0.01) discard;
    gl_FragColor = vec4(col, a);
  }
`
const POOLS = 3
const POOL_SEGS = 12

class InkPool {
  active = false
  elapsed = 0
  private hold = 1
  private readonly mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2, POOL_SEGS, POOL_SEGS),
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uGrow: { value: 0 }, uOpacity: { value: 0 }, uFuse: { value: 1 } },
      vertexShader: UV_VERTEX,
      fragmentShader: POOL_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  )
  private fuse = false

  constructor(private readonly scene: THREE.Scene) {
    park(scene, this.mesh)
  }

  /** `fuse`: the lip burns down over `hold`, showing how long the shadow has left. */
  start(pos: THREE.Vector3, radius: number, hold: number, fuse: boolean): void {
    this.active = true
    this.elapsed = 0
    this.hold = hold
    this.fuse = fuse
    this.move(pos, radius)
    this.mesh.visible = true
    this.update(0)
  }

  move(pos: THREE.Vector3, radius: number): void {
    this.mesh.position.copy(pos)
    const attr = this.mesh.geometry.attributes.position as THREE.BufferAttribute
    const uv = this.mesh.geometry.attributes.uv as THREE.BufferAttribute
    for (let i = 0; i < attr.count; i++) {
      const x = (uv.getX(i) * 2 - 1) * radius
      const z = (uv.getY(i) * 2 - 1) * radius
      attr.setXYZ(i, x, getWalkableHeight(pos.x + x, pos.z + z) - pos.y + 0.12, z)
    }
    attr.needsUpdate = true
  }

  end(): void {
    this.hold = Math.min(this.hold, this.elapsed)
  }

  update(dt: number): void {
    if (!this.active) return
    this.elapsed += dt
    const over = clamp01((this.elapsed - this.hold) / 0.35)
    if (over >= 1) {
      this.stop()
      return
    }
    const u = this.mesh.material.uniforms
    u.uTime.value = this.elapsed
    u.uGrow.value = easeOut(this.elapsed / 0.25) * (1 - 0.5 * over)
    u.uOpacity.value = 0.92 * (1 - over)
    u.uFuse.value = this.fuse ? 1 - this.elapsed / this.hold : 1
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

// --- Ink wisps: stealth on the player, and the living shadow ----------------------------------------

const WISP_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying float vH;
  varying float vFacing;
  varying float vSeed;
  void main() {
    float a = uOpacity * (1.0 - smoothstep(0.45, 1.0, vH)) * smoothstep(0.05, 0.6, vFacing);
    if (a < 0.01) discard;
    vec3 col = mix(vec3(0.05, 0.02, 0.12), vec3(0.3, 0.06, 0.45), smoothstep(0.0, 0.5, vH));
    gl_FragColor = vec4(mix(col, vec3(1.0, 0.12, 0.5), smoothstep(0.55, 0.95, vH + vSeed * 0.15)), a);
  }
`
const WISPS_EACH = 9

class InkWisps {
  private time = 0
  /** 0..1 per wearer: the player, then the shadow */
  private readonly level = [0, 0]
  private readonly at: Array<{ x: number; y: number; z: number } | null> = [null, null]
  private readonly want = [false, false]
  private readonly mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.65 } },
    vertexShader: FLAME_VERTEX,
    fragmentShader: WISP_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  private readonly mesh = new THREE.InstancedMesh(buildFlameGeometry(), this.mat, WISPS_EACH * 2)

  constructor(private readonly scene: THREE.Scene) {
    park(scene, this.mesh)
  }

  sync(player: THREE.Vector3 | null, shadow: THREE.Vector3 | null): void {
    this.want[0] = player !== null
    this.want[1] = shadow !== null
    if (player) this.at[0] = player
    if (shadow) this.at[1] = shadow
  }

  update(dt: number): void {
    this.time += dt
    let any = false
    for (let w = 0; w < 2; w++) {
      const level = (this.level[w] = clamp01(this.level[w] + (this.want[w] ? dt * 6 : -dt * 4)))
      const p = this.at[w]
      if (level > 0 && p) any = true
      for (let i = 0; i < WISPS_EACH; i++) {
        const slot = w * WISPS_EACH + i
        if (level <= 0 || !p) {
          this.mesh.setMatrixAt(slot, _hidden)
          continue
        }
        const a = (i / WISPS_EACH) * Math.PI * 2 - this.time * 1.8
        const r = 0.62 + 0.12 * Math.sin(this.time * 3 + i)
        _d.position.set(p.x + Math.sin(a) * r, p.y - 0.02, p.z + Math.cos(a) * r)
        _d.rotation.set(0, a, 0)
        _d.scale.set(1, (1.15 + 0.75 * Math.sin(this.time * 4 + i * 2.1) ** 2) * level, 1)
        _d.updateMatrix()
        this.mesh.setMatrixAt(slot, _d.matrix)
      }
    }
    this.mesh.visible = any
    if (!any) return
    this.mesh.instanceMatrix.needsUpdate = true
    this.mat.uniforms.uTime.value = this.time * 0.6
  }

  stop(): void {
    this.level.fill(0)
    this.want.fill(false)
    this.mesh.visible = false
  }

  dispose(): void {
    this.scene.remove(this.mesh)
    this.mesh.geometry.dispose()
    this.mesh.dispose()
    this.mat.dispose()
  }
}

// --- R: the night dome and its moon ---------------------------------------------------------------

/** Only the far inside wall is drawn, so the fight stays in plain view in front of a night sky. */
const DOME_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uBreak;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    float h = vUv.y;
    vec3 col = mix(vec3(0.2, 0.012, 0.12), vec3(0.012, 0.008, 0.05), smoothstep(0.0, 0.42, h));
    float cloud = noise(vec2(vUv.x * 26.0 + uTime * 0.5, h * 6.0)) * 0.6 + noise(vec2(vUv.x * 60.0 - uTime * 0.7, h * 14.0)) * 0.4;
    col += vec3(0.2, 0.012, 0.14) * smoothstep(0.5, 0.9, cloud) * (1.0 - h) * 0.7;
    vec2 cell = vec2(vUv.x * 90.0, h * 26.0);
    float star = step(0.965, hash(floor(cell))) * (1.0 - smoothstep(0.08, 0.3, length(fract(cell) - 0.5)));
    col += vec3(1.0, 0.75, 1.0) * star * smoothstep(0.2, 0.5, h);
    // it breaks into shards along straight seams
    float shard = hash(floor(vec2(vUv.x * 22.0 + h * 6.0, h * 9.0 - vUv.x * 8.0)));
    float a = uOpacity * step(uBreak, shard) * smoothstep(0.0, 0.06, h);
    if (a < 0.01) discard;
    col += vec3(1.0, 0.2, 0.6) * smoothstep(0.12, 0.0, shard - uBreak) * step(0.001, uBreak);
    gl_FragColor = vec4(col, a);
  }
`

/** One half of a crescent: from the middle of its back to the upper tip. */
function buildHalfMoon(): THREE.BufferGeometry {
  const INNER = 0.8
  const SHIFT = 0.42
  const tipX = (1 - INNER * INNER + SHIFT * SHIFT) / (2 * SHIFT)
  const tipY = Math.sqrt(1 - tipX * tipX)
  const pts: THREE.Vector2[] = []
  const N = 18
  const outerEnd = Math.atan2(tipY, tipX)
  for (let i = 0; i <= N; i++) {
    const a = Math.PI + (outerEnd - Math.PI) * (i / N)
    pts.push(new THREE.Vector2(Math.cos(a), Math.sin(a)))
  }
  const innerStart = Math.atan2(tipY, tipX - SHIFT)
  for (let i = 1; i <= N; i++) {
    const a = innerStart + (Math.PI - innerStart) * (i / N)
    pts.push(new THREE.Vector2(SHIFT + Math.cos(a) * INNER, Math.sin(a) * INNER))
  }
  return new THREE.ShapeGeometry(new THREE.Shape(pts))
}

const DOME_IN_SEC = 0.22
const DOME_OUT_SEC = 0.55

class NightDome {
  active = false
  private elapsed = 0
  private radius = 6
  /** Seconds since the moon was cut; negative while the night holds */
  private broken = -1
  private readonly toCamera = new THREE.Vector3(0, 0, 1)
  /** The camera has been seen since the cast, so the moon knows where to hang */
  private sighted = false
  private readonly facing = new THREE.Quaternion()
  private readonly center = new THREE.Vector3()
  private readonly domeMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uBreak: { value: 0 } },
    vertexShader: UV_VERTEX,
    fragmentShader: DOME_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
  })
  private readonly dome = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 12, 0, Math.PI * 2, 0, Math.PI / 2), this.domeMat)
  private readonly moonMat = new THREE.MeshBasicMaterial({ color: 0xff5fa8, transparent: true, side: THREE.DoubleSide, depthWrite: false })
  private readonly moon = new THREE.Group()
  private readonly halves: [THREE.Mesh, THREE.Mesh]

  constructor(private readonly scene: THREE.Scene) {
    const geo = buildHalfMoon()
    this.halves = [new THREE.Mesh(geo, this.moonMat), new THREE.Mesh(geo, this.moonMat)]
    this.halves[1].scale.y = -1
    this.moon.add(...this.halves)
    this.dome.renderOrder = 1
    for (const h of this.halves) h.renderOrder = 2
    this.dome.onBeforeRender = (_r, _s, camera) => {
      this.facing.setFromRotationMatrix(camera.matrixWorld)
      const e = camera.matrixWorld.elements
      this.sighted = true
      this.toCamera.set(e[12] - this.center.x, 0, e[14] - this.center.z).normalize()
    }
    park(scene, this.dome, this.moon)
  }

  start(pos: THREE.Vector3, radius: number): void {
    this.active = true
    this.elapsed = 0
    this.broken = -1
    this.sighted = false
    this.radius = radius
    this.center.copy(pos)
    this.dome.position.set(pos.x, pos.y - 0.3, pos.z)
    this.dome.visible = this.moon.visible = true
    this.update(0)
  }

  shatter(): void {
    if (this.active && this.broken < 0) this.broken = 0
  }

  update(dt: number): void {
    if (!this.active) return
    this.elapsed += dt
    if (this.broken >= 0) this.broken += dt
    // the skill always breaks it; this only guards against one that never came
    if (this.broken > DOME_OUT_SEC || this.elapsed > 6) {
      this.stop()
      return
    }
    const rise = easeOut(this.elapsed / DOME_IN_SEC)
    const out = clamp01(this.broken / DOME_OUT_SEC)
    this.dome.scale.setScalar(this.radius * (0.35 + 0.65 * rise + 0.12 * easeOut(out)))
    const u = this.domeMat.uniforms
    u.uTime.value = this.elapsed
    u.uOpacity.value = 0.9 * Math.min(1, rise * 1.4)
    u.uBreak.value = out
    // the moon hangs at the far side, whichever way the camera looks
    this.moon.position.copy(this.center).addScaledVector(this.toCamera, -this.radius * 0.8)
    this.moon.position.y += this.radius * (0.12 + 0.34 * rise)
    this.moon.visible = this.sighted
    this.moon.quaternion.copy(this.facing)
    this.moon.rotateZ(-0.5)
    this.moon.scale.setScalar(this.radius * 0.24 * (0.6 + 0.4 * rise))
    const slide = easeOut(out) * 0.55
    this.halves[0].position.set(slide, slide * 0.35, 0)
    this.halves[1].position.set(-slide, -slide * 0.35, 0)
    this.moonMat.opacity = rise * (1 - out * out)
    const glow = this.broken >= 0 ? 1 + 1.2 * Math.exp(-this.broken * 9) : 1
    this.moonMat.color.setRGB(1 * glow, 0.12 * glow + (glow - 1) * 0.5, 0.42 * glow)
  }

  stop(): void {
    this.active = false
    this.dome.visible = this.moon.visible = false
  }

  dispose(): void {
    this.scene.remove(this.dome, this.moon)
    this.dome.geometry.dispose()
    this.halves[0].geometry.dispose()
    this.domeMat.dispose()
    this.moonMat.dispose()
  }
}

/** Everything the Assassin draws, except the particle bursts VfxManager adds on top. */
export class AssassinVfx {
  readonly lines: CutLines
  readonly wisps: InkWisps
  readonly dome: NightDome
  private readonly cutGeo: THREE.BufferGeometry
  private readonly cuts: MoonCut[]
  private readonly pools: InkPool[]

  constructor(scene: THREE.Scene) {
    // unit radius, laid flat, middle of the arc toward +Z
    this.cutGeo = buildArcRibbon(0.52, 1, -1.35, 1.35).applyMatrix4(
      new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)),
    )
    this.cuts = Array.from({ length: CUTS }, () => new MoonCut(scene, this.cutGeo))
    this.pools = Array.from({ length: POOLS }, () => new InkPool(scene))
    this.lines = new CutLines(scene)
    this.wisps = new InkWisps(scene)
    this.dome = new NightDome(scene)
  }

  cut(pos: THREE.Vector3, yaw: number, o: MoonCutOptions): void {
    oldest(this.cuts).start(pos, yaw, o)
  }

  /** Slot 0 belongs to the living shadow; the others are free for floors and landings. */
  pool(pos: THREE.Vector3, radius: number, hold: number, shadow = false): void {
    const p = shadow ? this.pools[0] : oldest(this.pools.slice(1))
    p.start(pos, radius, hold, shadow)
  }

  moveShadowPool(pos: THREE.Vector3, radius: number): void {
    if (this.pools[0].active) this.pools[0].move(pos, radius)
  }

  endShadowPool(): void {
    this.pools[0].end()
  }

  endFloors(): void {
    for (const p of this.pools.slice(1)) p.end()
  }

  hasActive(): boolean {
    return this.dome.active || this.lines.active || this.cuts.some((c) => c.active) || this.pools.some((p) => p.active)
  }

  update(dt: number): void {
    for (const c of this.cuts) c.update(dt)
    for (const p of this.pools) p.update(dt)
    this.lines.update(dt)
    this.wisps.update(dt)
    this.dome.update(dt)
  }

  stop(): void {
    for (const c of this.cuts) c.stop()
    for (const p of this.pools) p.stop()
    this.lines.stop()
    this.wisps.stop()
    this.dome.stop()
  }

  dispose(): void {
    this.stop()
    for (const c of this.cuts) c.dispose()
    for (const p of this.pools) p.dispose()
    this.cutGeo.dispose()
    this.lines.dispose()
    this.wisps.dispose()
    this.dome.dispose()
  }
}

function oldest<T extends { active: boolean; elapsed: number }>(pool: T[]): T {
  return pool.find((o) => !o.active) ?? pool.reduce((a, b) => (a.elapsed > b.elapsed ? a : b))
}
