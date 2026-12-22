import * as THREE from 'three'
import {
  ApplyForce,
  BatchedRenderer,
  Bezier,
  CircleEmitter,
  ColorOverLife,
  ColorRange,
  ConeEmitter,
  ConstantColor,
  ConstantValue,
  DonutEmitter,
  Gradient,
  HemisphereEmitter,
  IntervalValue,
  ParticleSystem,
  PiecewiseBezier,
  PointEmitter,
  RenderMode,
  RotationOverLife,
  SizeOverLife,
  SphereEmitter,
  Vector3 as QVector3,
  Vector4 as QVector4,
} from 'three.quarks'
import { getEnhanceAuraColor } from '@/game/economy/EnhancementSystem'
import type { Rarity } from '@/game/types'
import { getWalkableHeight } from '@/game/world/Heightmap'
import { HeavenfallVfx, type HeavenfallRank } from './HeavenfallVfx'
import { BerserkerVfx, type ChainTarget } from './BerserkerSkillVfx'
import { MageVfx, type StarTarget } from './MageSkillVfx'
import { RangerVfx, type Prey } from './RangerSkillVfx'
import { SummonVfx } from './SummonSkillVfx'
import { AssassinVfx, type MoonCutOptions } from './AssassinSkillVfx'
import { LionChargeVfx, SunwallVfx } from './KnightSkillVfx'
import { KnightSunVfx } from './KnightSunVfx'
import { JADE, STARLIGHT, SUN, type Tint } from './RangerWindVfx'
import { BasicAttackVfx, SPIRIT } from './BasicAttackVfx'
import { drapeTerrainPlane } from './terrainDecal'
import { VfxTextureBank, type VfxTextureKey } from './VfxTextureBank'

export type SlashStyle = 'sword' | 'axe' | 'dagger' | 'finisher' | 'boss'
export type StatusVfxKind = 'burn' | 'bleed' | 'freeze' | 'slow' | 'stun' | 'armor_break'
export type EnhanceOutcomeVfx = 'charge' | 'success' | 'mythic' | 'fail' | 'destroy'

export interface SlashArcOptions {
  style?: SlashStyle
  radius?: number
  arcAngle?: number
  yaw?: number
  roll?: number
  flip?: boolean
  color?: number
  duration?: number
}

export interface HitImpactOptions {
  crit?: boolean
  heavy?: boolean
  color?: number
}

interface ManagedBurst {
  system: ParticleSystem
  life: number
  followTarget?: THREE.Object3D | null
}

interface ActiveSlashMesh {
  mesh: THREE.Mesh
  mat: THREE.ShaderMaterial
  /** false = geometry comes from slashGeoCache and must not be disposed */
  ownsGeo: boolean
  life: number
  maxLife: number
}

type DecalMesh = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>

interface ActiveShockwaveMesh {
  mesh: DecalMesh
  mat: THREE.ShaderMaterial
  life: number
  maxLife: number
  startRadius: number
  endRadius: number
}

interface ActiveGroundSprite {
  mesh: DecalMesh
  mat: THREE.ShaderMaterial
  life: number
  maxLife: number
  startRatio: number
  endRatio: number
  angle: number
  spinSpeed: number
  maxOpacity: number
  pulse: boolean
}

interface ActiveFallingMeteor {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  startPos: THREE.Vector3
  endPos: THREE.Vector3
  elapsed: number
  duration: number
  radius: number
  onImpact?: () => void
}

interface EnhanceAuraHandle {
  target: THREE.Object3D
  plusLevel: number
  system: ParticleSystem
  glowMesh: THREE.Mesh
  phase: number
}

const MAX_CONCURRENT_BURSTS = 68
const MAX_ACTIVE_PARTICLES = 1800

const SLASH_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const SLASH_FRAGMENT = /* glsl */ `
  uniform float uProgress;
  uniform vec3 uColor;
  uniform vec3 uEdgeColor;
  uniform float uFlip;
  varying vec2 vUv;

  void main() {
    float u = uFlip > 0.5 ? (1.0 - vUv.x) : vUv.x;
    float head = smoothstep(uProgress - 0.52, uProgress + 0.04, u);
    float tail = 1.0 - smoothstep(uProgress - 0.02, uProgress + 0.14, u);
    float band = head * tail;

    // Taper width cleanly at start/end of crescent
    float edgeTaper = sin(vUv.x * 3.14159265);
    float radialCore = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.65, 1.0, vUv.y));
    float leadGlow = smoothstep(0.68, 1.0, vUv.y) * smoothstep(uProgress - 0.14, uProgress, u);

    float alpha = band * (radialCore * 0.82 + leadGlow * 0.95) * (0.3 + 0.7 * edgeTaper);
    alpha *= (1.0 - smoothstep(0.72, 1.0, uProgress));
    if (alpha < 0.015) discard;

    vec3 col = mix(uColor, uEdgeColor, clamp(leadGlow + vUv.y * 0.45, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.4, alpha);
  }
`

const SHOCKWAVE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const SHOCKWAVE_FRAGMENT = /* glsl */ `
  uniform float uProgress;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float ringPos = mix(0.12, 0.94, uProgress);
    float width = mix(0.14, 0.055, uProgress);
    float ring = exp(-pow((r - ringPos) / max(0.01, width), 2.0));
    float outerFade = 1.0 - smoothstep(0.88, 1.0, r);
    float alpha = ring * outerFade * (1.0 - smoothstep(0.45, 1.0, uProgress)) * 0.92;
    if (alpha < 0.015) discard;
    vec3 col = mix(uColor, vec3(1.0), ring * 0.35);
    gl_FragColor = vec4(col * 1.35, alpha);
  }
`

const GROUND_SPRITE_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uAngle;
  uniform float uScale;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) / max(0.05, uScale);
    float c = cos(uAngle);
    float s = sin(uAngle);
    vec2 rot = vec2(p.x * c - p.y * s, p.x * s + p.y * c) + 0.5;
    if (rot.x < 0.0 || rot.x > 1.0 || rot.y < 0.0 || rot.y > 1.0) discard;
    vec4 tex = texture2D(uMap, rot);
    float alpha = tex.a * uOpacity;
    if (alpha < 0.015) discard;
    gl_FragColor = vec4(tex.rgb * uColor, alpha);
  }
`

function hexToRgb01(hex: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]
}

function buildCurvedSlashGeometry(radius: number, arcAngle: number, thickness: number): THREE.BufferGeometry {
  const segs = 20
  const innerR = Math.max(0.25, radius - thickness)
  const outerR = radius
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    const ang = -arcAngle * 0.5 + arcAngle * t
    const ca = Math.cos(ang)
    const sa = Math.sin(ang)
    const taper = Math.sin(t * Math.PI)
    const rIn = innerR + (outerR - innerR) * (1 - taper) * 0.45

    positions.push(sa * rIn, 0, ca * rIn)
    uvs.push(t, 0)
    positions.push(sa * outerR, 0, ca * outerR)
    uvs.push(t, 1)

    if (i < segs) {
      const a = i * 2
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  return geo
}

/**
 * Unified 60 FPS VFX Manager powered by ONE shared three.quarks BatchedRenderer
 * + custom GLSL slash ribbons & ground shockwaves.
 * Hard budget: <= 45 concurrent bursts, <= 1,200 active particles.
 */
/** Per-style slash arc look; built once instead of on every swing. */
const SLASH_DEFAULTS: Record<SlashStyle, { r: number; arc: number; thick: number; col: number; edge: number; dur: number }> = {
  sword: { r: 2.5, arc: Math.PI * 0.8, thick: 0.85, col: 0x38bdf8, edge: 0xffffff, dur: 0.18 },
  axe: { r: 3.1, arc: Math.PI * 1.05, thick: 1.15, col: 0xf97316, edge: 0xfef08a, dur: 0.24 },
  dagger: { r: 1.9, arc: Math.PI * 0.55, thick: 0.55, col: 0xc084fc, edge: 0xf5d0fe, dur: 0.14 },
  finisher: { r: 3.3, arc: Math.PI * 1.15, thick: 1.25, col: 0xfbbf24, edge: 0xffffff, dur: 0.26 },
  boss: { r: 4.0, arc: Math.PI * 1.2, thick: 1.35, col: 0xf43f5e, edge: 0xfecdd3, dur: 0.28 },
}

function createSlashMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uColor: { value: new THREE.Color() },
      uEdgeColor: { value: new THREE.Color() },
      uFlip: { value: 0 },
    },
    vertexShader: SLASH_VERTEX,
    fragmentShader: SLASH_FRAGMENT,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
}

export class VfxManager {
  private readonly scene: THREE.Scene
  private readonly batchedRenderer: BatchedRenderer
  private readonly bursts: ManagedBurst[] = []
  private readonly slashes: ActiveSlashMesh[] = []
  private readonly shockwaves: ActiveShockwaveMesh[] = []
  private readonly groundSprites: ActiveGroundSprite[] = []
  private readonly decalPool = new Map<string, DecalMesh[]>()
  private readonly fallingMeteors: ActiveFallingMeteor[] = []
  private readonly auras = new Map<THREE.Object3D, EnhanceAuraHandle>()
  private readonly materialCache = new Map<string, THREE.MeshBasicMaterial>()
  private readonly shockwaveGeo: THREE.PlaneGeometry
  private readonly glowGeo: THREE.SphereGeometry
  private readonly meteorGeo: THREE.IcosahedronGeometry
  /** One material for every falling meteor core (constant colour, never changed per meteor). */
  private readonly meteorMat = new THREE.MeshBasicMaterial({ color: 0xffedd5 })
  /** Hidden slash kept in the scene so boot compiles the slash shader (no hitch on the first swing). */
  private readonly slashWarm: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly heavenfall: HeavenfallVfx
  private readonly sun: KnightSunVfx
  /** The lions that run beside the first when he charges from inside Heavenfall */
  private readonly pride: LionChargeVfx[]
  private readonly lion: LionChargeVfx
  private readonly sunwall: SunwallVfx
  private readonly berserker: BerserkerVfx
  private readonly assassin: AssassinVfx
  private readonly mage: MageVfx
  private readonly ranger: RangerVfx
  private readonly summon: SummonVfx
  private readonly basics: BasicAttackVfx
  private readonly tempPos = new THREE.Vector3()
  // Melee swings fire several times per second: reuse ribbon geometry per (radius, arc, thickness)
  // and recycle finished ribbon materials instead of allocating both on every swing.
  private readonly slashGeoCache = new Map<string, THREE.BufferGeometry>()
  private readonly slashMatPool: THREE.ShaderMaterial[] = []
  private disposed = false

  constructor(scene: THREE.Scene) {
    this.scene = scene
    this.batchedRenderer = new BatchedRenderer()
    this.batchedRenderer.frustumCulled = false
    this.scene.add(this.batchedRenderer)

    this.shockwaveGeo = new THREE.PlaneGeometry(2, 2)
    this.shockwaveGeo.rotateX(-Math.PI / 2)
    this.glowGeo = new THREE.SphereGeometry(0.18, 10, 8)
    this.meteorGeo = new THREE.IcosahedronGeometry(0.65, 1)

    this.heavenfall = new HeavenfallVfx(scene)
    this.sun = new KnightSunVfx(scene)
    this.pride = [new LionChargeVfx(scene), new LionChargeVfx(scene)]
    this.lion = new LionChargeVfx(scene)
    this.sunwall = new SunwallVfx(scene)
    this.berserker = new BerserkerVfx(scene)
    this.assassin = new AssassinVfx(scene)
    this.mage = new MageVfx(scene)
    this.ranger = new RangerVfx(scene)
    this.basics = new BasicAttackVfx(scene)
    this.summon = new SummonVfx(scene, () => this.mage.bolt(0.5, 0.01, 0))

    // Boot compiles whatever is in the scene: one decal of each kind saves the first hit from a hitch
    const warmD = SLASH_DEFAULTS.sword
    const warmKey = `${warmD.r}|${warmD.arc}|${warmD.thick}`
    const warmGeo = buildCurvedSlashGeometry(warmD.r, warmD.arc, warmD.thick)
    this.slashGeoCache.set(warmKey, warmGeo)
    this.slashWarm = new THREE.Mesh(warmGeo, createSlashMaterial())
    this.slashWarm.position.set(0, -500, 0)
    this.slashWarm.visible = false
    scene.add(this.slashWarm)
    for (const kind of ['wave', 'sprite'] as const) {
      for (const segs of [8, 12]) this.returnDecal(this.takeDecal(kind, 0, 0, 1, segs, 0))
    }

    VfxTextureBank.preloadAll()
    // Particle batches too: one speck far below the world for each texture and way of drawing it
    const speck = (texKey: VfxTextureKey, mode?: { stretched?: boolean; horizontal?: boolean; vertical?: boolean }) =>
      this.spawnQuarksBurst({ pos: new THREE.Vector3(0, -500, 0), texKey, count: 1, life: [0.05, 0.05], speed: [0, 0], size: [0.01, 0.01], colorA: 0, ...mode })
    for (const texKey of ['star', 'fire', 'smoke', 'magic', 'spark'] as const) speck(texKey)
    for (const mode of [{ stretched: true }, { horizontal: true }, { vertical: true }]) speck('spark', mode)
  }

  private getParticleMaterial(texKey: VfxTextureKey, additive = true): THREE.MeshBasicMaterial {
    const cacheKey = `${texKey}_${additive ? 'add' : 'norm'}`
    const cached = this.materialCache.get(cacheKey)
    if (cached) return cached
    const mat = new THREE.MeshBasicMaterial({
      map: VfxTextureBank.get(texKey),
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    this.materialCache.set(cacheKey, mat)
    return mat
  }

  /**
   * True while a one-shot effect is still playing (bursts, slashes, shockwaves, ground sprites,
   * meteors). Persistent weapon auras are not counted.
   */
  public hasActiveOneShotEffects(): boolean {
    return (
      this.bursts.length > 0 ||
      this.slashes.length > 0 ||
      this.shockwaves.length > 0 ||
      this.groundSprites.length > 0 ||
      this.fallingMeteors.length > 0 ||
      this.heavenfall.hasActive() ||
      this.sun.hasActive() ||
      this.pride.some((l) => l.hasActive()) ||
      this.lion.hasActive() ||
      this.sunwall.hasActive() ||
      this.berserker.hasActive() ||
      this.assassin.hasActive() ||
      this.mage.hasActive() ||
      this.ranger.hasActive() ||
      this.summon.hasActive() ||
      this.basics.hasActive()
    )
  }

  private getActiveParticleCount(): number {
    let total = 0
    for (let i = 0; i < this.bursts.length; i++) {
      total += this.bursts[i].system.particleNum
    }
    for (const a of this.auras.values()) {
      total += a.system.particleNum
    }
    return total
  }

  private enforceBudget(): void {
    while (
      this.bursts.length >= MAX_CONCURRENT_BURSTS ||
      (this.bursts.length > 0 && this.getActiveParticleCount() >= MAX_ACTIVE_PARTICLES)
    ) {
      const oldest = this.bursts.shift()
      if (!oldest) break
      this.destroySystem(oldest.system)
    }
  }

  private destroySystem(system: ParticleSystem): void {
    this.batchedRenderer.deleteSystem(system)
    if (system.emitter.parent) {
      system.emitter.parent.remove(system.emitter)
    }
    system.dispose()
  }

  /** Decals lying on the ground. Used ones wait hidden in the scene: one free list per kind and grid size. */
  private takeDecal(kind: 'wave' | 'sprite', x: number, z: number, radius: number, segs: number, lift: number): DecalMesh {
    const key = `${kind}${segs}`
    let free = this.decalPool.get(key)
    if (!free) this.decalPool.set(key, (free = []))
    let mesh = free.pop()
    if (!mesh) {
      const mat = new THREE.ShaderMaterial({
        uniforms:
          kind === 'wave'
            ? { uProgress: { value: 0 }, uColor: { value: new THREE.Color() } }
            : { uMap: { value: null }, uColor: { value: new THREE.Color() }, uOpacity: { value: 0 }, uAngle: { value: 0 }, uScale: { value: 1 } },
        vertexShader: SHOCKWAVE_VERTEX,
        fragmentShader: kind === 'wave' ? SHOCKWAVE_FRAGMENT : GROUND_SPRITE_FRAGMENT,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        side: THREE.DoubleSide,
      })
      mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, segs, segs), mat)
      mesh.userData.free = free
      mesh.geometry.boundingSphere = new THREE.Sphere()
      this.scene.add(mesh)
    }
    const baseY = drapeTerrainPlane(mesh.geometry, x, z, radius, segs, lift)
    mesh.geometry.computeBoundingSphere()
    mesh.position.set(x, baseY, z)
    mesh.visible = true
    return mesh
  }

  private returnDecal(mesh: DecalMesh): void {
    mesh.visible = false
    ;(mesh.userData.free as DecalMesh[]).push(mesh)
  }

  private spawnGroundSprite(opts: {
    pos: THREE.Vector3
    texKey: VfxTextureKey
    color: number
    startRadius: number
    endRadius?: number
    duration: number
    spinSpeed?: number
    opacity?: number
    additive?: boolean
    pulse?: boolean
    yOffset?: number
  }): void {
    if (this.disposed) return
    const endR = opts.endRadius ?? opts.startRadius
    const maxR = Math.max(0.5, opts.startRadius, endR)
    const segs = maxR >= 4.5 ? 12 : 8
    const startAngle = Math.random() * Math.PI * 2
    const startRatio = Math.max(0.08, opts.startRadius / maxR)
    const endRatio = Math.max(0.08, endR / maxR)
    const mesh = this.takeDecal('sprite', opts.pos.x, opts.pos.z, maxR, segs, Math.max(0.14, (opts.yOffset ?? 0.08) + 0.08))
    const mat = mesh.material
    mat.uniforms.uMap.value = VfxTextureBank.get(opts.texKey)
    mat.uniforms.uColor.value.set(opts.color)
    mat.uniforms.uOpacity.value = opts.opacity ?? 0.85
    mat.uniforms.uAngle.value = startAngle
    mat.uniforms.uScale.value = startRatio
    mat.blending = opts.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending
    this.groundSprites.push({
      mesh,
      mat,
      life: opts.duration,
      maxLife: opts.duration,
      startRatio,
      endRatio,
      angle: startAngle,
      spinSpeed: opts.spinSpeed ?? 0.9,
      maxOpacity: opts.opacity ?? 0.85,
      pulse: opts.pulse ?? false,
    })
  }

  private spawnQuarksBurst(opts: {
    pos: THREE.Vector3
    texKey: VfxTextureKey
    additive?: boolean
    count: number
    life: [number, number]
    speed: [number, number]
    size: [number, number]
    colorA: number
    colorB?: number
    shape?: 'sphere' | 'donut' | 'cone' | 'point' | 'circle' | 'hemisphere'
    radius?: number
    coneAngle?: number
    duration?: number
    emissionOverTime?: number
    looping?: boolean
    followTarget?: THREE.Object3D | null
    worldSpace?: boolean
    gravity?: number
    spin?: number
    stretched?: boolean
    horizontal?: boolean
    vertical?: boolean
    rotationX?: number
    rotationY?: number
  }): ParticleSystem | null {
    if (this.disposed) return null
    this.enforceBudget()

    const [rA, gA, bA] = hexToRgb01(opts.colorA)
    const [rB, gB, bB] = hexToRgb01(opts.colorB ?? opts.colorA)
    const shape =
      opts.shape === 'donut'
        ? new DonutEmitter({ radius: opts.radius ?? 1.2, donutRadius: 0.18 })
        : opts.shape === 'cone'
          ? new ConeEmitter({ radius: opts.radius ?? 0.25, angle: opts.coneAngle ?? 0.55 })
          : opts.shape === 'circle'
            ? new CircleEmitter({ radius: opts.radius ?? 1.5, thickness: 1 })
            : opts.shape === 'hemisphere'
              ? new HemisphereEmitter({ radius: opts.radius ?? 0.6, thickness: 1 })
              : opts.shape === 'point'
                ? new PointEmitter()
                : new SphereEmitter({ radius: opts.radius ?? 0.35, thickness: 1 })

    const behaviors: Array<SizeOverLife | ColorOverLife | ApplyForce | RotationOverLife> = [
      new SizeOverLife(new PiecewiseBezier([[new Bezier(1, 0.9, 0.45, 0.05), 0]])),
      new ColorOverLife(
        new Gradient(
          [
            [new QVector3(rA, gA, bA), 0],
            [new QVector3(rB, gB, bB), 1],
          ],
          [
            [1, 0],
            [0.85, 0.45],
            [0, 1],
          ],
        ),
      ),
    ]
    if (opts.gravity && opts.gravity !== 0) {
      behaviors.push(new ApplyForce(new QVector3(0, opts.gravity > 0 ? 1 : -1, 0), new ConstantValue(Math.abs(opts.gravity))))
    }
    if (opts.spin && opts.spin !== 0) {
      behaviors.push(new RotationOverLife(new IntervalValue(-opts.spin, opts.spin)))
    }

    const renderMode = opts.stretched
      ? RenderMode.StretchedBillBoard
      : opts.horizontal
        ? RenderMode.HorizontalBillBoard
        : opts.vertical
          ? RenderMode.VerticalBillBoard
          : RenderMode.BillBoard

    const dur = opts.duration ?? Math.max(0.35, opts.life[1] + 0.15)
    const system = new ParticleSystem({
      duration: dur,
      looping: opts.looping ?? false,
      autoDestroy: false,
      worldSpace: opts.worldSpace ?? true,
      startLife: new IntervalValue(opts.life[0], opts.life[1]),
      startSpeed: new IntervalValue(opts.speed[0], opts.speed[1]),
      startSize: new IntervalValue(opts.size[0], opts.size[1]),
      startRotation: opts.stretched ? new ConstantValue(0) : new IntervalValue(0, Math.PI * 2),
      startColor: new ColorRange(new QVector4(rA, gA, bA, 1), new QVector4(rB, gB, bB, 1)),
      emissionOverTime: new ConstantValue(opts.emissionOverTime ?? 0),
      emissionBursts:
        opts.count > 0
          ? [{ time: 0, count: new ConstantValue(opts.count), cycle: 1, interval: 0.01, probability: 1 }]
          : [],
      shape,
      material: this.getParticleMaterial(opts.texKey, opts.additive ?? true),
      renderMode,
      rendererEmitterSettings: opts.stretched ? { speedFactor: 0.14, lengthFactor: 2.0 } : undefined,
      behaviors,
    })

    system.emitter.position.copy(opts.pos)
    if (opts.rotationY !== undefined) system.emitter.rotation.y = opts.rotationY
    if (opts.rotationX !== undefined) system.emitter.rotation.x = opts.rotationX
    this.scene.add(system.emitter)
    this.batchedRenderer.addSystem(system)

    if (!opts.looping) {
      this.bursts.push({
        system,
        life: dur + opts.life[1] + 0.1,
        followTarget: opts.followTarget ?? null,
      })
    }
    return system
  }

  // =========================================================================
  // 1. GLSL 3D CURVED SLASH RIBBON
  // =========================================================================
  public spawnSlashArc(pos: THREE.Vector3, opts: SlashArcOptions = {}): void {
    if (this.disposed) return
    const style = opts.style ?? 'sword'
    const d = SLASH_DEFAULTS[style]
    const radius = opts.radius ?? d.r
    const arcAngle = opts.arcAngle ?? d.arc
    const dur = opts.duration ?? d.dur

    const geoKey = `${radius}|${arcAngle}|${d.thick}`
    let geo = this.slashGeoCache.get(geoKey)
    let ownsGeo = false
    if (!geo) {
      geo = buildCurvedSlashGeometry(radius, arcAngle, d.thick)
      // Bounded: unusual one-off radii stay uncached and are disposed after the swing
      if (this.slashGeoCache.size < 48) this.slashGeoCache.set(geoKey, geo)
      else ownsGeo = true
    }
    const mat = this.slashMatPool.pop() ?? createSlashMaterial()
    mat.uniforms.uProgress.value = 0
    ;(mat.uniforms.uColor.value as THREE.Color).setHex(opts.color ?? d.col)
    ;(mat.uniforms.uEdgeColor.value as THREE.Color).setHex(d.edge)
    mat.uniforms.uFlip.value = opts.flip ? 1.0 : 0.0

    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.copy(pos)
    mesh.rotation.order = 'YXZ'
    mesh.rotation.y = opts.yaw ?? 0
    mesh.rotation.z = opts.roll ?? (opts.flip ? -0.22 : 0.22)
    this.scene.add(mesh)
    this.slashes.push({ mesh, mat, ownsGeo, life: dur, maxLife: dur })

    if (style === 'finisher' || style === 'axe' || style === 'boss') {
      this.spawnQuarksBurst({
        pos,
        texKey: 'spark',
        count: style === 'finisher' ? 14 : 10,
        life: [0.16, 0.3],
        speed: [3.2, 6.5],
        size: [0.22, 0.42],
        colorA: opts.color ?? d.col,
        colorB: d.edge,
        radius: radius * 0.45,
      })
    }
  }

  // =========================================================================
  // 2. GLSL EXPANDING SHOCKWAVE
  // =========================================================================
  public spawnShockwave(
    pos: THREE.Vector3,
    radius = 4.0,
    color = 0xfbbf24,
    duration = 0.42,
  ): void {
    if (this.disposed) return
    const segs = radius >= 4.5 ? 12 : 8
    const mesh = this.takeDecal('wave', pos.x, pos.z, Math.max(0.6, radius), segs, 0.18)
    const mat = mesh.material
    mat.uniforms.uProgress.value = 0
    mat.uniforms.uColor.value.set(color)
    this.shockwaves.push({
      mesh,
      mat,
      life: duration,
      maxLife: duration,
      startRadius: 1,
      endRadius: 1,
    })

    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.2, pos.z),
      texKey: 'smoke',
      additive: false,
      count: 8,
      life: [0.28, 0.48],
      speed: [1.5, 3.8],
      size: [0.45, 0.85],
      colorA: color,
      colorB: 0x94a3b8,
      shape: 'donut',
      radius: Math.max(0.6, radius * 0.35),
    })
  }

  // =========================================================================
  // 3. 3D WEAPON PRESTIGE AURAS (+7, +10, +12, +15)
  // =========================================================================
  public attachEnhanceAura(target: THREE.Object3D, plusLevel: number): void {
    this.detachEnhanceAura(target)
    if (this.disposed || plusLevel < 7) return

    const auraHex = getEnhanceAuraColor(plusLevel) ?? 0x38bdf8
    const isPrismatic = plusLevel >= 15
    const isCrimson = plusLevel >= 12 && plusLevel < 15
    const isGold = plusLevel >= 10 && plusLevel < 12

    const [r, g, b] = hexToRgb01(auraHex)
    const texKey: VfxTextureKey = isPrismatic || isCrimson ? 'flame' : isGold ? 'star' : 'spark'

    const system = new ParticleSystem({
      duration: 2.0,
      looping: true,
      autoDestroy: false,
      worldSpace: true,
      startLife: new IntervalValue(0.35, 0.65),
      startSpeed: new IntervalValue(0.4, 1.3),
      startSize: new IntervalValue(isPrismatic ? 0.24 : 0.16, isPrismatic ? 0.44 : 0.3),
      startRotation: new IntervalValue(0, Math.PI * 2),
      startColor: new ConstantColor(new QVector4(r, g, b, 0.95)),
      emissionOverTime: new ConstantValue(isPrismatic ? 20 : isCrimson ? 15 : isGold ? 12 : 8),
      shape: new SphereEmitter({ radius: 0.25, thickness: 1 }),
      material: this.getParticleMaterial(texKey, true),
      renderMode: RenderMode.BillBoard,
      behaviors: [
        new SizeOverLife(new PiecewiseBezier([[new Bezier(1, 0.8, 0.3, 0), 0]])),
      ],
    })

    target.getWorldPosition(this.tempPos)
    system.emitter.position.copy(this.tempPos)
    this.scene.add(system.emitter)
    this.batchedRenderer.addSystem(system)

    const glowMat = new THREE.MeshBasicMaterial({
      color: auraHex,
      transparent: true,
      opacity: isPrismatic ? 0.42 : 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const glowMesh = new THREE.Mesh(this.glowGeo, glowMat)
    glowMesh.userData.isEquipAttachment = true
    target.add(glowMesh)

    this.auras.set(target, { target, plusLevel, system, glowMesh, phase: 0 })
  }

  public detachEnhanceAura(target: THREE.Object3D): void {
    const existing = this.auras.get(target)
    if (!existing) return
    this.destroySystem(existing.system)
    if (existing.glowMesh.parent) existing.glowMesh.parent.remove(existing.glowMesh)
    ;(existing.glowMesh.material as THREE.Material).dispose()
    this.auras.delete(target)
  }

  public updateEnhanceAura(dt: number): void {
    for (const [target, aura] of this.auras.entries()) {
      if (!target.parent) {
        this.detachEnhanceAura(target)
        continue
      }
      target.getWorldPosition(this.tempPos)
      aura.system.emitter.position.copy(this.tempPos)
      aura.phase += dt * 3.2
      const pulse = 0.85 + Math.sin(aura.phase) * 0.22
      aura.glowMesh.scale.setScalar(pulse)
      if (aura.plusLevel >= 15) {
        const mat = aura.glowMesh.material as THREE.MeshBasicMaterial
        mat.color.setHSL((aura.phase * 0.14) % 1, 0.95, 0.65)
      }
    }
  }

  // =========================================================================
  // 4. COMBAT, SKILL, STATUS & WORLD PRESETS
  // =========================================================================
  public spawnHitImpact(pos: THREE.Vector3, opts: HitImpactOptions = {}): void {
    const crit = Boolean(opts.crit)
    const heavy = Boolean(opts.heavy)
    const color = opts.color ?? (crit ? 0xfbbf24 : heavy ? 0xf97316 : 0xffffff)
    this.spawnQuarksBurst({
      pos,
      texKey: crit ? 'star' : 'spark',
      count: crit ? 18 : heavy ? 14 : 9,
      life: [0.16, crit ? 0.38 : 0.28],
      speed: [3.0, crit ? 8.5 : 5.5],
      size: [crit ? 0.28 : 0.18, crit ? 0.58 : 0.36],
      colorA: color,
      colorB: crit ? 0xfef08a : 0xe2e8f0,
      radius: 0.2,
    })
    if (crit || heavy) {
      this.spawnQuarksBurst({
        pos,
        texKey: 'flare',
        count: 1,
        life: [0.1, 0.16],
        speed: [0, 0.1],
        size: [crit ? 1.4 : 1.0, crit ? 1.8 : 1.3],
        colorA: color,
        colorB: 0xffffff,
        shape: 'point',
      })
    }
  }

  public spawnMuzzleFlash(pos: THREE.Vector3, dir: THREE.Vector3, color = 0x38bdf8): void {
    const yaw = Math.atan2(dir.x, dir.z)
    this.spawnQuarksBurst({
      pos,
      texKey: 'muzzle',
      count: 6,
      life: [0.09, 0.18],
      speed: [2.2, 5.4],
      size: [0.28, 0.58],
      colorA: color,
      colorB: 0xffffff,
      shape: 'cone',
      radius: 0.12,
      coneAngle: 0.42,
      rotationY: yaw,
      stretched: true,
    })
    this.spawnQuarksBurst({
      pos,
      texKey: 'flare',
      count: 1,
      life: [0.08, 0.14],
      speed: [0, 0.1],
      size: [0.65, 0.9],
      colorA: color,
      colorB: 0xffffff,
      shape: 'point',
    })
  }

  public spawnProjectileTrail(
    obj: THREE.Object3D,
    color = 0x38bdf8,
    texKey: VfxTextureKey = 'trace',
  ): void {
    obj.getWorldPosition(this.tempPos)
    this.spawnQuarksBurst({
      pos: this.tempPos.clone(),
      texKey,
      count: 0,
      emissionOverTime: 28,
      duration: 0.85,
      life: [0.14, 0.26],
      speed: [0.2, 0.8],
      size: [0.22, 0.42],
      colorA: color,
      colorB: 0xffffff,
      shape: 'point',
      followTarget: obj,
      stretched: true,
    })
  }

  public spawnFireballTrail(obj: THREE.Object3D): void {
    obj.getWorldPosition(this.tempPos)
    this.spawnQuarksBurst({
      pos: this.tempPos.clone(),
      texKey: 'fire',
      count: 0,
      emissionOverTime: 32,
      duration: 0.95,
      life: [0.18, 0.34],
      speed: [0.4, 1.4],
      size: [0.55, 1.05],
      colorA: 0xf97316,
      colorB: 0xfef08a,
      shape: 'sphere',
      radius: 0.18,
      followTarget: obj,
      gravity: 2.2,
      spin: 3.5,
    })
    this.spawnQuarksBurst({
      pos: this.tempPos.clone(),
      texKey: 'spark',
      count: 0,
      emissionOverTime: 22,
      duration: 0.95,
      life: [0.14, 0.28],
      speed: [1.0, 2.8],
      size: [0.18, 0.32],
      colorA: 0xfef08a,
      colorB: 0xf97316,
      shape: 'point',
      followTarget: obj,
      stretched: true,
    })
  }

  public spawnMotionTrail(pos: THREE.Vector3, dir: THREE.Vector3, color = 0x38bdf8): void {
    const yaw = Math.atan2(-dir.x, -dir.z)
    this.spawnQuarksBurst({
      pos,
      texKey: 'traceStreak',
      count: 4,
      life: [0.12, 0.22],
      speed: [1.5, 4.2],
      size: [0.28, 0.55],
      colorA: color,
      colorB: 0xffffff,
      shape: 'cone',
      radius: 0.22,
      coneAngle: 0.42,
      rotationY: yaw,
      stretched: true,
    })
  }

  public spawnDashBurst(pos: THREE.Vector3, dir: THREE.Vector3, isPerfectDodge = false): void {
    const yaw = Math.atan2(-dir.x, -dir.z)
    this.spawnQuarksBurst({
      pos,
      texKey: isPerfectDodge ? 'starBurst' : 'traceStreak',
      additive: true,
      count: isPerfectDodge ? 22 : 12,
      life: [0.18, isPerfectDodge ? 0.48 : 0.32],
      speed: [3.2, isPerfectDodge ? 8.0 : 6.0],
      size: [0.25, isPerfectDodge ? 0.62 : 0.48],
      colorA: isPerfectDodge ? 0xfbbf24 : 0x7dd3fc,
      colorB: 0xffffff,
      shape: 'cone',
      radius: 0.25,
      coneAngle: 0.55,
      rotationY: yaw,
      stretched: true,
    })
    if (isPerfectDodge) {
      this.spawnShockwave(pos, 3.6, 0xfbbf24, 0.38)
      this.spawnGroundSprite({
        pos,
        texKey: 'ringGlow',
        color: 0xfbbf24,
        startRadius: 0.8,
        endRadius: 3.4,
        duration: 0.36,
        spinSpeed: 3.5,
        opacity: 0.85,
      })
    }
  }

  public spawnPoiseBreak(pos: THREE.Vector3): void {
    this.spawnShockwave(pos, 4.4, 0xfbbf24, 0.48)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 1.1, pos.z),
      texKey: 'starBurst',
      count: 24,
      life: [0.28, 0.55],
      speed: [4.5, 10.0],
      size: [0.32, 0.68],
      colorA: 0xfbbf24,
      colorB: 0xffffff,
      radius: 0.4,
      stretched: true,
    })
  }

  // =========================================================================
  // KNIGHT SKILLS (Q: Lion Charge, E: Sunwall, R: Heavenfall)
  // =========================================================================
  /** Called every frame for the Knight: the Valor swords at his back. */
  public syncValor(knight: THREE.Object3D, valor: number, dt: number): void {
    if (!this.disposed) this.sun.sync(knight, valor, dt)
  }

  /** A giant blade of light follows his own through a basic swing. */
  public swingSunblade(knight: THREE.Object3D, step: 0 | 1 | 2, reach: number): void {
    if (!this.disposed) this.sun.slash(knight, step, reach)
  }

  /** Third swing: blades of light break out of the ground one after another. */
  public spawnBladeWave(pos: THREE.Vector3, yaw: number, from: number, to: number): void {
    if (this.disposed) return
    const n = 6
    for (let i = 0; i < n; i++) {
      const d = from + ((to - from) * i) / (n - 1)
      const side = (i % 2 ? 0.35 : -0.35) * (i ? 1 : 0)
      const x = pos.x + Math.sin(yaw) * d + Math.cos(yaw) * side
      const z = pos.z + Math.cos(yaw) * d - Math.sin(yaw) * side
      this.sun.blades.add(x, z, 2.6 + i * 0.4, yaw, 0.35, 0.42, i * 0.03, false)
    }
    this.spawnWindRing(new THREE.Vector3(pos.x + Math.sin(yaw) * from, pos.y + 0.25, pos.z + Math.cos(yaw) * from), 2.4, yaw, true, 0.4, SUN)
  }

  /** A sword of the Valor falls on the field. `i` picks where. */
  public dropValorSword(pos: THREE.Vector3, radius: number, i: number): void {
    if (this.disposed) return
    for (let k = 0; k < 4; k++) {
      const a = i * 0.7 + (k / 4) * Math.PI * 2
      const r = radius * (0.42 + 0.14 * i)
      const x = pos.x + Math.sin(a) * r
      const z = pos.z + Math.cos(a) * r
      this.sun.blades.add(x, z, 4.4, a, 0.16, 1.1, k * 0.03, true)
      if (k % 2 === 0) this.spawnWindRing(new THREE.Vector3(x, getWalkableHeight(x, z) + 0.3, z), 2.2, 0, true, 0.45, SUN)
    }
    this.spawnShockwave(pos, radius * 0.8, 0xffb020, 0.35)
  }

  /** The field gives out its last light. */
  public burstHeavenfall(pos: THREE.Vector3, radius: number): void {
    if (this.disposed) return
    this.sun.cathedral.end()
    this.sun.blades.end()
    this.spawnUpdraft(pos, radius * 0.75, 17, 0.95, SUN)
    this.sun.novas.start(new THREE.Vector3(pos.x, pos.y + 3, pos.z), radius * 1.1, 0.5)
    for (const [y, k, sec] of [[0.4, 1.7, 0.6], [2.6, 1.2, 0.7]]) {
      this.spawnWindRing(new THREE.Vector3(pos.x, pos.y + y, pos.z), radius * k, 0, true, sec, SUN)
    }
  }

  public clearKnight(): void {
    this.sun.stop()
    for (const l of [this.lion, ...this.pride]) l.stop()
  }

  /** A lion of light runs ahead of `follow` until `spawnLionRoar`; `pride` sends two more. */
  public spawnLionCharge(follow: THREE.Object3D, yaw: number, distance: number, rank: HeavenfallRank, pride: boolean): void {
    if (this.disposed) return
    const size = 1.15 + rank * 0.15
    this.lion.spawn(follow, yaw, distance, size)
    if (pride) this.pride.forEach((l, i) => l.spawn(follow, yaw, distance, size * 0.85, i ? -2.7 : 2.7))
    this.sun.seals.open(new THREE.Vector3(follow.position.x + Math.sin(yaw) * 0.9, follow.position.y + 1.5, follow.position.z + Math.cos(yaw) * 0.9), 1.7, 0.06, yaw)
    this.spawnDashBurst(follow.position, new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)))
  }

  public spawnLionRoar(pos: THREE.Vector3, yaw: number, radius: number): void {
    if (this.disposed) return
    this.lion.startRoar()
    for (const l of this.pride) l.startRoar()
    this.spawnShockwave(pos, radius, 0xffa020, 0.36)
    // the roar itself: hoops rolling out of its jaws
    for (const i of [0, 1, 2]) {
      const d = 2.4 + i * 1.7
      this.spawnWindRing(new THREE.Vector3(pos.x + Math.sin(yaw) * d, pos.y + 1.9, pos.z + Math.cos(yaw) * d), 2 + i * 1.1, yaw, false, 0.34 + i * 0.1, SUN)
    }
    this.spawnWindRing(new THREE.Vector3(pos.x, pos.y + 0.3, pos.z), radius * 1.2, yaw, true, 0.5, SUN)
    for (let i = 0; i < 9; i++) {
      const a = yaw + (i - 4) * 0.36
      this.sun.blades.add(pos.x + Math.sin(a) * radius * 0.82, pos.z + Math.cos(a) * radius * 0.82, 2.6 - Math.abs(i - 4) * 0.2, a, 0.5, 0.4, Math.abs(i - 4) * 0.02, false)
    }
    const mouth = new THREE.Vector3(pos.x + Math.sin(yaw), pos.y + 1.15, pos.z + Math.cos(yaw))
    this.spawnQuarksBurst({
      pos: mouth,
      texKey: 'muzzleCone',
      count: 14,
      life: [0.2, 0.36],
      speed: [8, 15],
      size: [0.5, 1.1],
      colorA: 0xffc24a,
      colorB: 0xfff3cf,
      shape: 'cone',
      radius: 0.4,
      coneAngle: 0.6,
      rotationY: yaw,
      stretched: true,
    })
    this.spawnQuarksBurst({
      pos: mouth,
      texKey: 'sparkBurst',
      count: 20,
      life: [0.25, 0.5],
      speed: [5, 12],
      size: [0.26, 0.55],
      colorA: 0xffffff,
      colorB: 0xf97316,
      shape: 'cone',
      radius: 0.3,
      coneAngle: 0.85,
      rotationY: yaw,
      stretched: true,
    })
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.3, pos.z),
      texKey: 'smokePuff',
      additive: false,
      count: 12,
      life: [0.4, 0.75],
      speed: [3, 6],
      size: [0.7, 1.3],
      colorA: 0xe7d3a8,
      colorB: 0x8b7a62,
      shape: 'donut',
      radius: 1,
      rotationX: Math.PI / 2,
    })
  }

  public spawnSunwall(pos: THREE.Vector3, hp: number): void {
    if (this.disposed) return
    this.sunwall.spawn(pos, hp)
    this.sun.fan(0.7)
    this.spawnUpdraft(pos, 2.1, 8, 0.6, SUN)
    this.sun.seals.open(new THREE.Vector3(pos.x, pos.y + 0.14, pos.z), 3.6, 0.7, 0, -Math.PI / 2)
    this.spawnGroundSprite({
      pos,
      texKey: 'magicHoly',
      color: 0xfbbf24,
      startRadius: 0.6,
      endRadius: 2.6,
      duration: 0.65,
      spinSpeed: 2.4,
      opacity: 0.9,
    })
  }

  /** Keeps the dome on the player; it drops quietly if the shield is gone without a burst. */
  public syncSunwall(pos: THREE.Vector3, hp: number): void {
    if (hp > 0) this.sunwall.sync(pos, hp)
    else this.sunwall.cancel()
  }

  /** `power` 0..1 is how much damage the dome soaked. */
  public spawnSunwallBurst(pos: THREE.Vector3, radius: number, power: number): void {
    if (this.disposed) return
    this.sunwall.burst(radius)
    this.spawnShockwave(pos, radius * 1.1, 0xffa020, 0.4)
    this.sun.novas.start(new THREE.Vector3(pos.x, pos.y + 1.4, pos.z), radius * (0.9 + 0.4 * power), 0.42)
    this.spawnUpdraft(pos, radius * 0.5, 11 + 5 * power, 0.75, SUN)
    this.spawnWindRing(new THREE.Vector3(pos.x, pos.y + 0.5, pos.z), radius * 1.45, 0, true, 0.55, SUN)
    this.spawnWindRing(new THREE.Vector3(pos.x, pos.y + 2, pos.z), radius, 0, true, 0.65, SUN)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      this.sun.blades.add(pos.x + Math.sin(a) * radius * 0.72, pos.z + Math.cos(a) * radius * 0.72, 2.6 + power, a, 0.55, 0.45, (i % 2) * 0.05, false)
    }
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.9, pos.z),
      texKey: 'sparkBurst',
      count: 18 + Math.round(power * 22),
      life: [0.3, 0.6],
      speed: [7, 14],
      size: [0.3, 0.65],
      colorA: 0xffffff,
      colorB: 0xf59e0b,
      shape: 'sphere',
      radius: 0.8,
      stretched: true,
    })
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 1.1, pos.z),
      texKey: 'softGlow',
      count: 1,
      life: [0.14, 0.18],
      speed: [0, 0.1],
      size: [4 + power * 2, 5 + power * 2],
      colorA: 0xfff7d6,
      colorB: 0xfbbf24,
      shape: 'point',
    })
  }

  /** Shatters a standing Heavenfall sword and clears its holy field from the ground. */
  public breakHeavenfall(pos: THREE.Vector3, radius: number): void {
    if (this.disposed) return
    this.heavenfall.breakAt(pos.x, pos.z)
    this.burstHeavenfall(pos, radius)
    const near = (o: THREE.Object3D) => Math.hypot(o.position.x - pos.x, o.position.z - pos.z) < 0.5
    for (const gs of this.groundSprites) if (near(gs.mesh)) gs.life = Math.min(gs.life, 0.25)
    for (const b of this.bursts) if (b.life > 1.2 && near(b.system.emitter)) b.life = 0.25
    this.spawnHeavenfallImpact(pos, radius)
  }

  /** Giant light sword from the sky. `onImpact` fires when the blade hits the ground. */
  public spawnHeavenfall(
    pos: THREE.Vector3,
    yaw: number,
    opts: { radius: number; hold: number; rank: HeavenfallRank; onImpact: () => void },
  ): void {
    if (this.disposed) return
    const { radius, hold } = opts
    this.sun.fan(0.85)
    this.sun.cathedral.start(pos.x, pos.z, radius * 2, hold + 0.6)
    // a sun rises behind the falling sword
    this.sun.seals.open(new THREE.Vector3(pos.x + Math.sin(yaw) * 2.5, pos.y + 5.4, pos.z + Math.cos(yaw) * 2.5), 5, 1.7, yaw)
    this.spawnGroundSprite({
      pos,
      texKey: 'magicHoly',
      color: 0xfacc15,
      startRadius: radius * 0.75,
      endRadius: radius * 0.35,
      duration: 0.7,
      spinSpeed: 3.5,
      opacity: 0.8,
    })
    this.heavenfall.spawn({
      pos,
      yaw,
      radius,
      hold,
      rank: opts.rank,
      onImpact: () => {
        this.spawnHeavenfallImpact(pos, radius)
        this.spawnHolyZone(pos, radius, hold)
        this.spawnUpdraft(pos, radius * 0.55, 18, 0.9, SUN)
        this.sun.novas.start(new THREE.Vector3(pos.x, pos.y + 2, pos.z), radius * 1.15, 0.45)
        this.spawnWindRing(new THREE.Vector3(pos.x, pos.y + 0.5, pos.z), radius * 1.9, 0, true, 0.6, SUN)
        this.spawnWindRing(new THREE.Vector3(pos.x, pos.y + 2.4, pos.z), radius * 1.3, 0, true, 0.7, SUN)
        // a ring of swords salutes around the field while it lasts
        for (let i = 0; i < 14; i++) {
          const a = yaw + (i / 14) * Math.PI * 2
          this.sun.blades.add(pos.x + Math.sin(a) * radius, pos.z + Math.cos(a) * radius, 3.4, a, 0.12, hold, 0.05 + (i % 7) * 0.03, false)
        }
        opts.onImpact()
      },
      onShatter: () => {
        this.spawnShockwave(pos, radius * 0.8, 0xfde68a, 0.45)
        this.spawnQuarksBurst({
          pos: new THREE.Vector3(pos.x, pos.y + 3, pos.z),
          texKey: 'starBurst',
          count: 26,
          life: [0.5, 1.0],
          speed: [1.5, 5],
          size: [0.25, 0.6],
          colorA: 0xffffff,
          colorB: 0xfbbf24,
          shape: 'sphere',
          radius: 1.4,
          gravity: 1.5,
          spin: 3,
        })
      },
    })
  }

  private spawnHeavenfallImpact(pos: THREE.Vector3, radius: number): void {
    this.spawnShockwave(pos, radius * 1.35, 0xffffff, 0.34)
    this.spawnGroundSprite({
      pos,
      texKey: 'scorchCrater',
      color: 0x1c1410,
      startRadius: 2.6,
      endRadius: 2.7,
      duration: 5,
      spinSpeed: 0,
      opacity: 0.7,
      additive: false,
      yOffset: 0.05,
    })
    // one-frame white bloom at the point of impact
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 1.4, pos.z),
      texKey: 'softGlow',
      count: 1,
      life: [0.16, 0.2],
      speed: [0, 0.1],
      size: [8, 9],
      colorA: 0xfff7d6,
      colorB: 0xfbbf24,
      shape: 'point',
    })
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.4, pos.z),
      texKey: 'sparkBurst',
      count: 34,
      life: [0.3, 0.65],
      speed: [8, 17],
      size: [0.3, 0.7],
      colorA: 0xffffff,
      colorB: 0xf59e0b,
      shape: 'hemisphere',
      radius: 0.6,
      rotationX: -Math.PI / 2,
      stretched: true,
    })
    // dust wall rolling outward
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.35, pos.z),
      texKey: 'smokePuff',
      additive: false,
      count: 22,
      life: [0.5, 0.95],
      speed: [5, 9],
      size: [1.0, 1.9],
      colorA: 0xe7d3a8,
      colorB: 0x8b7a62,
      shape: 'donut',
      radius: 1.6,
      rotationX: Math.PI / 2,
    })
  }

  public spawnHolyZone(pos: THREE.Vector3, radius: number, duration: number): void {
    this.spawnShockwave(pos, radius, 0xfde047, 0.58)
    // Persistent rotating holy consecration rune & outer halo on ground
    this.spawnGroundSprite({
      pos,
      texKey: 'magicHoly',
      color: 0xfacc15,
      startRadius: radius * 0.92,
      endRadius: radius * 0.96,
      duration,
      spinSpeed: 0.55,
      opacity: 0.72,
      pulse: true,
      yOffset: 0.08,
    })
    this.spawnGroundSprite({
      pos,
      texKey: 'ringHalo',
      color: 0xfef08a,
      startRadius: radius * 0.98,
      endRadius: radius * 1.04,
      duration,
      spinSpeed: -0.4,
      opacity: 0.62,
      pulse: true,
      yOffset: 0.1,
    })
    // Vertical holy light beam burst on cast
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 2.4, pos.z),
      texKey: 'lightBeam',
      count: 6,
      life: [0.45, 0.75],
      speed: [0.3, 1.0],
      size: [2.4, 3.8],
      colorA: 0xfde047,
      colorB: 0xffffff,
      shape: 'circle',
      radius: radius * 0.3,
      vertical: true,
    })
    // Rising golden motes for full duration
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.25, pos.z),
      texKey: 'starBurst',
      count: 14,
      emissionOverTime: 18,
      duration,
      life: [0.65, 1.15],
      speed: [0.4, 1.2],
      size: [0.28, 0.58],
      colorA: 0xfef08a,
      colorB: 0x4ade80,
      shape: 'circle',
      radius: radius * 0.82,
      rotationX: Math.PI / 2,
      gravity: 3.2,
      spin: 2.0,
    })
  }

  public spawnHolyZoneTick(pos: THREE.Vector3, radius: number): void {
    this.spawnShockwave(pos, radius * 0.92, 0xfde047, 0.42)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.4, pos.z),
      texKey: 'magic',
      count: 12,
      life: [0.35, 0.65],
      speed: [0.8, 2.4],
      size: [0.36, 0.68],
      colorA: 0xfde047,
      colorB: 0x86efac,
      shape: 'donut',
      radius: radius * 0.65,
      rotationX: Math.PI / 2,
      gravity: 4.0,
    })
  }

  // =========================================================================
  // BARBARIAN SKILLS (Q: Whirlwind, E: War Cry, R: Earthshatter)
  // =========================================================================
  public spawnWhirlwindBurst(pos: THREE.Vector3, radius: number): void {
    // Dual counter-angled full-circle axe slashes
    this.spawnSlashArc(new THREE.Vector3(pos.x, pos.y + 1.15, pos.z), {
      style: 'axe',
      radius,
      arcAngle: Math.PI * 1.9,
      roll: 0.16,
      color: 0xf97316,
      duration: 0.34,
    })
    this.spawnSlashArc(new THREE.Vector3(pos.x, pos.y + 0.9, pos.z), {
      style: 'finisher',
      radius: radius * 0.84,
      arcAngle: Math.PI * 1.85,
      yaw: Math.PI,
      roll: -0.18,
      flip: true,
      color: 0xfef08a,
      duration: 0.3,
    })
    // Rotating wind/fire vortex decal
    this.spawnGroundSprite({
      pos,
      texKey: 'twirlVortex',
      color: 0xf97316,
      startRadius: radius * 0.55,
      endRadius: radius * 1.05,
      duration: 0.44,
      spinSpeed: 8.5,
      opacity: 0.85,
    })
    this.spawnShockwave(pos, radius, 0xf97316, 0.4)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.9, pos.z),
      texKey: 'flameAlt',
      count: 20,
      life: [0.24, 0.46],
      speed: [4.2, 8.5],
      size: [0.42, 0.82],
      colorA: 0xf97316,
      colorB: 0xfef08a,
      shape: 'donut',
      radius: radius * 0.55,
      rotationX: Math.PI / 2,
      spin: 5.0,
    })
  }

  public spawnWarCry(pos: THREE.Vector3, radius: number): void {
    this.spawnShockwave(pos, radius, 0xef4444, 0.48)
    this.spawnShockwave(pos, radius * 0.68, 0xf97316, 0.32)
    this.spawnGroundSprite({
      pos,
      texKey: 'ringGlow',
      color: 0xef4444,
      startRadius: 1.0,
      endRadius: radius,
      duration: 0.45,
      spinSpeed: -3.2,
      opacity: 0.85,
    })
    // Roaring upward rage flames & red sparks around Barbarian
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.4, pos.z),
      texKey: 'flame',
      count: 24,
      life: [0.35, 0.7],
      speed: [2.5, 6.2],
      size: [0.48, 0.98],
      colorA: 0xef4444,
      colorB: 0xf97316,
      shape: 'donut',
      radius: 1.1,
      rotationX: Math.PI / 2,
      gravity: 6.5,
      spin: 3.0,
    })
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 1.2, pos.z),
      texKey: 'sparkBurst',
      count: 20,
      life: [0.25, 0.48],
      speed: [5.5, 11.0],
      size: [0.28, 0.58],
      colorA: 0xfef08a,
      colorB: 0xef4444,
      shape: 'sphere',
      radius: 0.5,
      stretched: true,
    })
  }

  // =========================================================================
  // BERSERKER SKILLS (Q: Hell Chain, E: Blood Howl, R: Worldsplitter)
  // =========================================================================
  /** The hook leaves the hand now and reaches full length after CHAIN_FLY_SEC. */
  public spawnHellChain(follow: THREE.Object3D, yaw: number, reach: number): void {
    if (this.disposed) return
    this.berserker.chain.start(follow, yaw, reach)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(follow.position.x + Math.sin(yaw), follow.position.y + 1.1, follow.position.z + Math.cos(yaw)),
      texKey: 'sparkBurst',
      count: 14,
      life: [0.15, 0.32],
      speed: [8, 16],
      size: [0.2, 0.45],
      colorA: 0xffd28a,
      colorB: 0xf4511e,
      shape: 'cone',
      radius: 0.2,
      coneAngle: 0.35,
      rotationY: yaw,
      stretched: true,
    })
  }

  /** The hook bites `target` and stays in it, or comes home empty. */
  public biteHellChain(target: ChainTarget | null): void {
    if (this.disposed) return
    this.berserker.chain.bite(target)
    if (!target) return
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(target.x, getWalkableHeight(target.x, target.z) + 1, target.z),
      texKey: 'sparkBurst',
      count: 20,
      life: [0.2, 0.45],
      speed: [5, 12],
      size: [0.25, 0.55],
      colorA: 0xfff0c0,
      colorB: 0xf4511e,
      shape: 'sphere',
      radius: 0.3,
      stretched: true,
    })
  }

  /** A giant ember axe rises over the shoulder and lands `windup` seconds from now. */
  public swingEmberAxe(follow: THREE.Object3D, yaw: number, size: number, windup: number, tilt: number): void {
    if (!this.disposed) this.berserker.axe.start(follow, yaw, size, windup, tilt)
  }

  /** `power` scales the rocks and fire thrown up. */
  public spawnEmberSlam(pos: THREE.Vector3, radius: number, power = 1): void {
    if (this.disposed) return
    this.berserker.crack(pos, radius, power)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.3, pos.z),
      texKey: 'dirtChunk',
      additive: false,
      count: 16,
      life: [0.45, 0.8],
      speed: [5, 10],
      size: [0.25, 0.55],
      colorA: 0x5b4640,
      colorB: 0x2b2124,
      shape: 'hemisphere',
      radius: radius * 0.25,
      rotationX: -Math.PI / 2,
      gravity: -20,
      spin: 6,
    })
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.3, pos.z),
      texKey: 'sparkBurst',
      count: 22,
      life: [0.25, 0.55],
      speed: [6, 14],
      size: [0.22, 0.5],
      colorA: 0xffe0a0,
      colorB: 0xf4511e,
      shape: 'hemisphere',
      radius: 0.5,
      rotationX: -Math.PI / 2,
      stretched: true,
    })
  }

  /** A horned demon climbs out over `follow` and its roar runs out as a wall of fire. */
  public spawnBloodHowl(follow: THREE.Object3D, radius: number): void {
    if (this.disposed) return
    const pos = follow.position.clone()
    this.berserker.demon.start(follow, 1.2, radius)
    this.berserker.crack(pos, radius)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.3, pos.z),
      texKey: 'flame',
      count: 22,
      life: [0.35, 0.7],
      speed: [2, 5],
      size: [0.5, 1.0],
      colorA: 0xff6a1a,
      colorB: 0xb91c1c,
      shape: 'donut',
      radius: 1.5,
      rotationX: Math.PI / 2,
      gravity: 7,
      spin: 3,
    })
  }

  /** The rage meter filled: a column of blood fire. The aura itself comes from `syncRageAura`. */
  public igniteBerserk(pos: THREE.Vector3): void {
    if (this.disposed) return
    this.berserker.crack(pos, 4, 1)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.2, pos.z),
      texKey: 'flame',
      count: 30,
      life: [0.4, 0.85],
      speed: [1, 3],
      size: [0.6, 1.2],
      colorA: 0xff7a2a,
      colorB: 0x991b1b,
      shape: 'donut',
      radius: 0.9,
      rotationX: Math.PI / 2,
      gravity: 12,
      spin: 3,
    })
  }

  /** Draws fire wave `slot` (below EMBER_WAVES) where the skill code says it is; null hides it. */
  public setEmberWave(
    slot: number,
    at: { x: number; z: number; yaw: number; roll: number; size: number; age: number; fade: number } | null,
  ): void {
    const wave = this.berserker.waves[slot]
    if (at) wave.place(at.x, at.z, at.yaw, at.roll, at.size, at.age, at.fade)
    else wave.hide()
  }

  /** Call every frame: Blood Howl sets the axe alight, Berserk adds horns and a tall blood flame. */
  public syncRageAura(follow: THREE.Object3D, howl: boolean, berserk: boolean): void {
    this.berserker.aura.sync(follow, howl, berserk)
  }

  /** Splits the ground from `from` into a lava rift that burns for `hold` seconds. */
  public spawnWorldsplit(from: THREE.Vector3, yaw: number, length: number, halfWidth: number, hold: number): void {
    if (this.disposed) return
    this.berserker.rift.open(from, yaw, length, halfWidth, hold)
    for (const f of [0.25, 0.6, 0.9]) {
      const x = from.x + Math.sin(yaw) * length * f
      const z = from.z + Math.cos(yaw) * length * f
      const y = getWalkableHeight(x, z)
      this.spawnQuarksBurst({
        pos: new THREE.Vector3(x, y + 0.3, z),
        texKey: 'dirtChunk',
        additive: false,
        count: 14,
        life: [0.5, 0.95],
        speed: [6, 12],
        size: [0.3, 0.7],
        colorA: 0x5b4640,
        colorB: 0x2b2124,
        shape: 'hemisphere',
        radius: 0.7,
        rotationX: -Math.PI / 2,
        gravity: -20,
        spin: 6,
      })
      this.spawnQuarksBurst({
        pos: new THREE.Vector3(x, y + 0.3, z),
        texKey: 'smokePuff',
        additive: false,
        count: 7,
        life: [0.6, 1.1],
        speed: [1.5, 3.5],
        size: [1.0, 1.9],
        colorA: 0x6b5450,
        colorB: 0x2f2628,
        shape: 'hemisphere',
        radius: 1,
        rotationX: -Math.PI / 2,
      })
    }
  }

  /** Blood Howl over an open rift: it blows up in a wave of lava pillars. */
  public eruptWorldsplit(ax: number, az: number, bx: number, bz: number): void {
    if (this.disposed) return
    this.berserker.rift.setOff()
    for (let i = 0; i < 3; i++) {
      const f = (i + 0.5) / 3
      const x = ax + (bx - ax) * f
      const z = az + (bz - az) * f
      const pos = new THREE.Vector3(x, getWalkableHeight(x, z), z)
      this.spawnQuarksBurst({
        pos: new THREE.Vector3(x, pos.y + 0.4, z),
        texKey: 'fireAlt',
        count: 14,
        life: [0.5, 0.95],
        speed: [8, 14],
        size: [0.5, 1.1],
        colorA: 0xffb347,
        colorB: 0xdc2626,
        shape: 'cone',
        coneAngle: 0.35,
        radius: 0.6,
        rotationX: -Math.PI / 2,
        gravity: -14,
        spin: 3,
      })
    }
  }

  /** Basic swings: the axe tears a wall of fire open, and the third blow splits the ground. */
  public swingFireAxe(pos: THREE.Vector3, yaw: number, step: 0 | 1 | 2, reach: number, raging: boolean): void {
    if (!this.disposed) this.basics.axeSweep(pos, yaw, step, reach, raging)
  }

  /** Death or a class change: nothing keeps burning. */
  public clearBerserker(): void {
    this.berserker.stop()
    this.basics.stop()
  }

  // =========================================================================
  // ASSASSIN (moon cuts, Q: Moon Fang, E: Shadow Swap, R: Thousand Cuts)
  // =========================================================================

  /** One blade stroke. */
  public spawnMoonCut(pos: THREE.Vector3, yaw: number, opts: MoonCutOptions): void {
    if (!this.disposed) this.assassin.cut(pos, yaw, opts)
  }

  /** A wound hanging in the air: it flares open after `hold` seconds, or when the wounds burst. */
  public spawnCutLine(a: THREE.Vector3, b: THREE.Vector3, hold: number, width = 0.16): void {
    if (!this.disposed) this.assassin.lines.add(a, b, hold, width)
  }

  /** Petals of ink and magenta where a wound opens. */
  public spawnWoundBurst(pos: THREE.Vector3, power = 1): void {
    if (this.disposed) return
    this.spawnQuarksBurst({
      pos,
      texKey: 'sparkBurst',
      count: Math.round(12 * power),
      life: [0.18, 0.42],
      speed: [6 * power, 13 * power],
      size: [0.22, 0.5],
      colorA: 0xffd0e8,
      colorB: 0xec1f7a,
      shape: 'sphere',
      radius: 0.25,
      stretched: true,
    })
    this.spawnQuarksBurst({
      pos,
      texKey: 'smokeDark',
      additive: false,
      count: Math.round(5 * power),
      life: [0.3, 0.6],
      speed: [1.5, 4],
      size: [0.5, 1.1],
      colorA: 0x4a1450,
      colorB: 0x140a28,
      radius: 0.3,
      spin: 3,
    })
  }

  /** The shadow rises: an ink pool whose rim burns down with its life, and a gout of ink. */
  public spawnLivingShadow(pos: THREE.Vector3, sec: number): void {
    if (this.disposed) return
    this.assassin.pool(pos, 1.9, sec, true)
    this.spawnInkGout(pos, 1.2)
  }

  public moveLivingShadow(pos: THREE.Vector3): void {
    if (!this.disposed) this.assassin.moveShadowPool(pos, 1.9)
  }

  public endLivingShadow(pos: THREE.Vector3): void {
    if (this.disposed) return
    this.assassin.endShadowPool()
    this.spawnInkGout(pos, 0.7)
  }

  public spawnInkGout(pos: THREE.Vector3, power: number): void {
    if (this.disposed) return
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.6, pos.z),
      texKey: 'smokeDark',
      additive: false,
      count: Math.round(16 * power),
      life: [0.35, 0.75],
      speed: [2, 5.5],
      size: [0.7, 1.4],
      colorA: 0x3b1460,
      colorB: 0x0f0a20,
      radius: 0.5,
      gravity: 1.5,
      spin: 3,
    })
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.8, pos.z),
      texKey: 'sparkBurst',
      count: Math.round(12 * power),
      life: [0.2, 0.45],
      speed: [4, 9],
      size: [0.18, 0.4],
      colorA: 0xffb0dc,
      colorB: 0xc0187a,
      shape: 'sphere',
      radius: 0.4,
      stretched: true,
    })
  }

  /** Called every frame for the Assassin: ink licks at whoever is hidden, and at the living shadow. */
  public syncInkWisps(player: THREE.Vector3 | null, shadow: THREE.Vector3 | null): void {
    if (!this.disposed) this.assassin.wisps.sync(player, shadow)
  }

  /** Night falls over the circle until `breakNightDome`. */
  public spawnNightDome(pos: THREE.Vector3, radius: number): void {
    if (this.disposed) return
    this.assassin.pool(pos, radius * 1.05, 6, false)
    this.assassin.dome.start(pos, radius * 1.15)
    this.spawnInkGout(pos, 1.4)
  }

  /** Every hanging wound opens, the moon splits and the night falls apart. */
  public breakNightDome(): void {
    if (this.disposed) return
    this.assassin.lines.burst()
    this.assassin.dome.shatter()
    this.assassin.endFloors()
  }

  /** Death or a class change. */
  public clearAssassin(): void {
    this.assassin.stop()
  }

  // =========================================================================
  // MAGE (star bolts, Q: Comet Lance, E: Mirror Rift, R: Falling Sky)
  // =========================================================================

  /** The body of a star projectile, tail and all. Shares its GPU resources. */
  public makeStarBolt(size: number, tail: number, yaw: number): THREE.Mesh {
    return this.mage.bolt(size, tail, yaw)
  }

  /** Called every frame for the Mage: the stars she has gathered circle her. */
  public syncOrbitStars(at: THREE.Vector3, count: number, dt: number): void {
    if (!this.disposed) this.mage.syncOrbit(at, count, dt)
  }

  public launchStar(i: number, from: THREE.Vector3, to: StarTarget, sec: number): void {
    if (!this.disposed) this.mage.seek(i, from, to, sec)
  }

  /** Splinters of starlight where a star lands. */
  public spawnStarBurst(pos: THREE.Vector3, power = 1, flash = true): void {
    if (this.disposed) return
    if (flash) this.mage.burstStar(pos, 2.6 * power)
    this.spawnQuarksBurst({
      pos,
      texKey: 'sparkBurst',
      count: Math.round(12 * power),
      life: [0.18, 0.45],
      speed: [5 * power, 11 * power],
      size: [0.2, 0.46],
      colorA: 0xd6f4ff,
      colorB: 0x3b6bff,
      shape: 'sphere',
      radius: 0.25,
      stretched: true,
    })
  }

  /** The comet's cannon: gates of starlight one behind the other, wider the further out. */
  public spawnStarGates(pos: THREE.Vector3, yaw: number): void {
    if (this.disposed) return
    for (const i of [0, 1, 2]) {
      const d = 1.8 + i * 2.1
      const at = new THREE.Vector3(pos.x + Math.sin(yaw) * d, pos.y + 1.45, pos.z + Math.cos(yaw) * d)
      this.mage.seals.open(at, 1.5 + i * 0.6, 0.32 + i * 0.06, yaw)
    }
  }

  /** Her astrolabe opens over her head while she casts. */
  public openAstralHalo(mage: THREE.Object3D, size: number, sec: number): void {
    if (!this.disposed) this.mage.seals.wear(mage, size, sec, 3.1)
  }

  /** Where a comet's flight ends, or a big star bursts: hoops and ice. */
  public spawnStarNova(pos: THREE.Vector3, radius: number): void {
    if (this.disposed) return
    this.mage.burstStar(new THREE.Vector3(pos.x, pos.y + 1.2, pos.z), radius * 1.6)
    this.spawnWindRing(new THREE.Vector3(pos.x, pos.y + 0.4, pos.z), radius * 1.25, 0, true, 0.45, STARLIGHT)
    this.spawnIceBloom(pos, radius, 0.5, 10)
  }

  /** The crystal flower left by the fallen star breaks apart. */
  public breakStarBloom(pos: THREE.Vector3, radius: number): void {
    if (this.disposed) return
    this.mage.burstStar(new THREE.Vector3(pos.x, pos.y + 2.2, pos.z), radius * 1.5)
    this.spawnUpdraft(pos, radius * 0.6, 14, 0.8, STARLIGHT)
    for (const [y, k, sec] of [[0.5, 1.6, 0.55], [2.6, 1.1, 0.65]]) {
      this.spawnWindRing(new THREE.Vector3(pos.x, pos.y + y, pos.z), radius * k, 0, true, sec, STARLIGHT)
    }
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 1.8, pos.z),
      texKey: 'sparkBolt',
      additive: false,
      count: 34,
      life: [0.45, 0.9],
      speed: [7, 16],
      size: [0.3, 0.7],
      colorA: 0xd6f4ff,
      colorB: 0x3b6bff,
      shape: 'sphere',
      radius: 1.2,
      gravity: -10,
      stretched: true,
    })
  }

  /** A pair of ice spikes left in a comet's wake. */
  public spawnFrostWake(x: number, z: number, yaw: number): void {
    if (this.disposed) return
    for (const side of [-1, 1]) {
      const off = 0.35 + Math.random() * 0.35
      this.mage.ice.grow(
        x + Math.cos(yaw) * off * side, z - Math.sin(yaw) * off * side,
        1.2 + Math.random() * 1.1, yaw + side * 1.1, 0.35 + Math.random() * 0.25, 0.7 + Math.random() * 0.3,
      )
    }
  }

  /** Spikes pushing outward in rings. */
  public spawnIceBloom(pos: THREE.Vector3, radius: number, hold: number, count = 22): void {
    if (this.disposed) return
    for (let i = 0; i < count; i++) {
      const a = i * 2.39996
      const k = Math.sqrt((i + 1) / count)
      this.mage.ice.grow(
        pos.x + Math.sin(a) * radius * 0.86 * k, pos.z + Math.cos(a) * radius * 0.86 * k,
        (1.9 - 0.8 * k) * (0.8 + Math.random() * 0.4), a, 0.25 + 0.4 * k, hold, k * 0.12,
      )
    }
  }

  public openNightMirror(pos: THREE.Vector3, yaw: number, sec: number): void {
    if (this.disposed) return
    this.mage.mirror.start(pos, yaw, sec)
    this.mage.chart(pos, 3.2, sec)
    this.spawnUpdraft(pos, 1.5, 7, 0.6, STARLIGHT)
    this.mage.seals.open(new THREE.Vector3(pos.x, pos.y + 1.9, pos.z), 2.3, 0.5, yaw)
    this.spawnStarBurst(new THREE.Vector3(pos.x, pos.y + 1.3, pos.z), 0.9, false)
  }

  public flashNightMirror(): void {
    if (!this.disposed) this.mage.mirror.shine()
  }

  /** The mirror shatters into ice. */
  public breakNightMirror(pos: THREE.Vector3, radius: number, hold: number): void {
    if (this.disposed) return
    this.mage.mirror.stop()
    this.spawnShockwave(pos, radius, 0x2f7dff, 0.4)
    this.spawnIceBloom(pos, radius, hold)
    // a crown of tall crystals in the middle
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2
      this.mage.ice.grow(pos.x + Math.sin(a) * 0.7, pos.z + Math.cos(a) * 0.7, 3 + (i % 3) * 0.5, a, 0.42, hold, 0.03 * i)
    }
    this.spawnUpdraft(pos, radius * 0.5, 10, 0.7, STARLIGHT)
    this.spawnWindRing(new THREE.Vector3(pos.x, pos.y + 0.5, pos.z), radius * 1.5, 0, true, 0.5, STARLIGHT)
    this.spawnWindRing(new THREE.Vector3(pos.x, pos.y + 2, pos.z), radius, 0, true, 0.6, STARLIGHT)
    this.spawnStarBurst(new THREE.Vector3(pos.x, pos.y + 1.4, pos.z), 1.8)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 1.4, pos.z),
      texKey: 'sparkBolt',
      additive: false,
      count: 20,
      life: [0.35, 0.7],
      speed: [5, 11],
      size: [0.25, 0.55],
      colorA: 0xc9f1ff,
      colorB: 0x4f7bff,
      shape: 'sphere',
      radius: 0.7,
      gravity: -9,
      stretched: true,
    })
  }

  /** The night opens on the ground and a star comes down into it, from beyond the target. */
  public spawnFallingStar(pos: THREE.Vector3, radius: number, sec: number, dirX: number, dirZ: number, night: number): void {
    if (this.disposed) return
    this.mage.night.start(pos.x, pos.z, radius * 1.9, night)
    // small stars come down first, all around the mark
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4
      const r = radius * (0.35 + 0.1 * i)
      const to = { x: pos.x + Math.sin(a) * r, z: pos.z + Math.cos(a) * r }
      this.mage.shoot(new THREE.Vector3(to.x + dirX * 14, pos.y + 15, to.z + dirZ * 14), to, 0.32 + i * 0.12, i, 1.7)
    }
    this.mage.chart(pos, radius, sec + 0.35, true)
    this.mage.dropStar(
      new THREE.Vector3(pos.x + dirX * 30 - dirZ * 11, pos.y + 15, pos.z + dirZ * 30 + dirX * 11),
      new THREE.Vector3(pos.x, pos.y + 0.8, pos.z),
      sec,
    )
  }

  public landFallingStar(pos: THREE.Vector3, radius: number, hold: number): void {
    if (this.disposed) return
    this.mage.burstStar(new THREE.Vector3(pos.x, pos.y + 1.6, pos.z), radius * 1.7)
    this.spawnShockwave(pos, radius * 1.1, 0x3b5bff, 0.5)
    this.spawnUpdraft(pos, radius * 0.5, 20, 1, STARLIGHT)
    for (const [y, k, sec] of [[0.5, 1.8, 0.6], [2.6, 1.25, 0.7], [5, 0.9, 0.8]]) {
      this.spawnWindRing(new THREE.Vector3(pos.x, pos.y + y, pos.z), radius * k, 0, true, sec, STARLIGHT)
    }
    // the star freezes into a flower of crystal
    for (const [n, r, size, lean] of [[5, 0.5, 5.2, 0.24], [9, 1.7, 3.8, 0.55], [13, 3.4, 2.4, 0.8]]) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + r
        this.mage.ice.grow(pos.x + Math.sin(a) * r, pos.z + Math.cos(a) * r, size * (0.88 + 0.24 * Math.random()), a, lean, hold, r * 0.03)
      }
    }
    for (const [count, speed, size] of [[26, 17, 0.6], [16, 8, 0.9]]) {
      this.spawnQuarksBurst({
        pos: new THREE.Vector3(pos.x, pos.y + 0.6, pos.z),
        texKey: 'sparkBurst',
        count,
        life: [0.3, 0.75],
        speed: [speed * 0.45, speed],
        size: [size * 0.5, size],
        colorA: 0xdff6ff,
        colorB: 0x5b4bff,
        shape: 'sphere',
        radius: 0.8,
        gravity: -6,
        stretched: true,
      })
    }
  }

  public startStarHail(pos: THREE.Vector3, radius: number, sec: number): void {
    if (this.disposed) return
    this.mage.chart(pos, radius, sec)
    this.mage.startHail(pos, radius, sec)
  }

  /** Death or a class change. */
  // =========================================================================
  // SUMMONER (Nimbi, Mossback, Astraeon)
  // =========================================================================

  /** Cyan starlight: a fox appears or bites, the dragon lands. */
  public spawnSummonSparks(x: number, y: number, z: number, count = 12, speed = 6, size = 0.5): void {
    if (!this.disposed) this.summon.burst('star', x, y, z, count, speed, 2.5, size)
  }

  /** Leaves and petals shaken off Mossback. */
  public spawnLeafBurst(x: number, y: number, z: number, count = 18, speed = 5): void {
    if (this.disposed) return
    this.summon.burst('leaf', x, y, z, count, speed, 5, 0.34)
    this.summon.burst('petal', x, y, z, Math.ceil(count / 5), speed * 0.7, 6, 0.22)
  }

  /** A fox spirit for one basic shot. */
  public makeSpiritFox(size: number, tail: number, yaw: number): THREE.Mesh {
    return this.basics.spirit(size, tail, yaw)
  }

  /** The gate a spirit leaps out of, standing in front of the staff. */
  public openSpiritGate(pos: THREE.Vector3, yaw: number, size: number): void {
    if (!this.disposed) this.basics.lotus(pos, size, 0.3, yaw, false)
  }

  /** A spirit lands; the third one opens a lotus on the ground. */
  public landSpirit(x: number, y: number, z: number, big: boolean): void {
    if (this.disposed) return
    this.summon.burst('star', x, y, z, big ? 12 : 5, big ? 7 : 4, 2.5, big ? 0.5 : 0.36)
    if (!big) {
      this.spawnWindRing(new THREE.Vector3(x, y, z), 0.95, 0, true, 0.3, SPIRIT)
      return
    }
    const ground = getWalkableHeight(x, z)
    this.basics.lotus(new THREE.Vector3(x, ground + 0.3, z), 2.7, 0.7, 0, true)
    this.spawnWindRing(new THREE.Vector3(x, ground + 0.6, z), 3, 0, true, 0.45, SPIRIT)
    this.spawnLeafBurst(x, y, z, 10, 5)
  }

  public spawnStarfire(x: number, y: number, z: number, yaw: number, range: number, spread: number): void {
    if (!this.disposed) this.summon.breath(x, y, z, yaw, range, spread)
  }

  public clearSummon(): void {
    this.summon.stop()
    this.basics.stop()
  }

  public clearMage(): void {
    this.mage.stop()
  }

  // =========================================================================
  // RANGER (wind arrows, Q: Gale Volley, E: Hawk Vault, R: Stormwing)
  // =========================================================================

  /** The body of an arrow and its streak of wind. Shares its GPU resources. */
  public makeWindArrow(size: number, streak: number, yaw: number): THREE.Mesh {
    return this.ranger.arrow(size, streak, yaw)
  }

  /** Called every frame for the Ranger: who the hawk has marked, and how much of the mark is left (1..0). */
  public syncHawkMark(prey: Prey | null, left: number): void {
    if (!this.disposed) this.ranger.syncMark(prey, left)
  }

  public diveHawk(from: THREE.Vector3, prey: Prey, sec: number): void {
    if (!this.disposed) this.ranger.hawk.dive(from, prey, sec)
  }

  /** Wings of wind open on the wearer's back for `sec` seconds. */
  public openWindWings(wearer: THREE.Object3D, size: number, sec: number): void {
    if (!this.disposed) this.ranger.wings.open(wearer, size, sec)
  }

  /** Three talons raked across the target. */
  public spawnClawMark(pos: THREE.Vector3, size: number, roll = 0.5): void {
    if (!this.disposed) this.ranger.claws.start(pos, size, 0.42, { roll })
  }

  /** A hoop of wind standing across `yaw`, or lying flat. */
  public spawnWindRing(pos: THREE.Vector3, size: number, yaw: number, flat = false, sec = 0.4, tint: Tint = JADE): void {
    if (!this.disposed) this.ranger.rings.start(pos, size, sec, { yaw, pitch: flat ? -Math.PI / 2 : 0, tint })
  }

  public spawnUpdraft(pos: THREE.Vector3, radius: number, height: number, sec = 0.7, tint: Tint = JADE): void {
    if (!this.disposed) this.ranger.pillars.start(pos, radius, sec, { height, tint })
  }

  /** The storm hawk strikes: claw, gouged ground, an updraft and hoops running out. */
  public spawnStormStrike(pos: THREE.Vector3, yaw: number, radius: number): void {
    if (this.disposed) return
    this.ranger.tear(pos.x, pos.z, yaw, radius * 0.95)
    this.spawnClawMark(new THREE.Vector3(pos.x, pos.y + 2, pos.z), radius * 0.95, 0.35)
    this.spawnUpdraft(pos, radius * 0.6, 13, 0.8)
    this.spawnWindRing(new THREE.Vector3(pos.x, pos.y + 0.6, pos.z), radius * 1.5, yaw, true, 0.55)
    this.spawnWindRing(new THREE.Vector3(pos.x, pos.y + 2.2, pos.z), radius, yaw, true, 0.7)
    this.spawnShockwave(pos, radius * 1.3, 0x34d399, 0.5)
    this.spawnFeatherBurst(new THREE.Vector3(pos.x, pos.y + 1.2, pos.z), 2.8)
  }

  /** The gale bursts: everything it carried is thrown out. */
  public burstGale(pos: THREE.Vector3, radius: number): void {
    if (this.disposed) return
    this.spawnUpdraft(pos, radius * 0.9, 15, 0.9)
    for (const [y, k, sec] of [[0.5, 2, 0.6], [2.4, 1.5, 0.7], [4.6, 1.1, 0.8]]) {
      this.spawnWindRing(new THREE.Vector3(pos.x, pos.y + y, pos.z), radius * k, 0, true, sec)
    }
    this.spawnShockwave(pos, radius * 1.4, 0x34d399, 0.5)
    this.spawnFeatherBurst(new THREE.Vector3(pos.x, pos.y + 1.5, pos.z), 3.4)
  }

  /** White and jade feathers knocked loose, with a snap of wind. */
  public spawnFeatherBurst(pos: THREE.Vector3, power = 1): void {
    if (this.disposed) return
    this.spawnQuarksBurst({
      pos,
      texKey: 'sparkBolt',
      additive: false,
      count: Math.round(9 * power),
      life: [0.35, 0.8],
      speed: [2.5 * power, 6 * power],
      size: [0.16, 0.36],
      colorA: 0xf4fff8,
      colorB: 0x34d399,
      shape: 'sphere',
      radius: 0.3,
      gravity: -4,
      stretched: true,
    })
    this.spawnQuarksBurst({
      pos,
      texKey: 'sparkBurst',
      count: Math.round(8 * power),
      life: [0.12, 0.3],
      speed: [6 * power, 12 * power],
      size: [0.16, 0.38],
      colorA: 0xe6fff2,
      colorB: 0x22c55e,
      shape: 'sphere',
      radius: 0.2,
      stretched: true,
    })
  }

  /** The storm hawk skims from `low` to `end` metres ahead of (x, z), reaching `low` after `wait` seconds. */
  public flyStormHawk(pos: THREE.Vector3, yaw: number, low: number, end: number, speed: number, wait: number): void {
    if (!this.disposed) this.ranger.storm.fly(pos.x, pos.z, yaw, low, end, speed, wait)
  }

  public startGaleAround(prey: Prey, radius: number, sec: number): void {
    if (!this.disposed) this.ranger.gale.around(prey, radius, sec)
  }

  public startGaleLane(pos: THREE.Vector3, yaw: number, length: number, halfWidth: number, sec: number): void {
    if (!this.disposed) this.ranger.gale.along(pos.x, pos.z, yaw, length, halfWidth, sec)
  }

  /** Death or a class change. */
  public clearRanger(): void {
    this.ranger.stop()
  }

  public spawnEarthshatter(pos: THREE.Vector3, radius: number): void {
    this.spawnShockwave(pos, radius, 0xf59e0b, 0.55)
    this.spawnShockwave(pos, radius * 0.72, 0xef4444, 0.38)
    // Persistent cracked ground crater decals
    this.spawnGroundSprite({
      pos,
      texKey: 'scorchCrack',
      color: 0x1c1917,
      startRadius: radius * 0.85,
      endRadius: radius * 0.95,
      duration: 2.2,
      spinSpeed: 0,
      opacity: 0.78,
      additive: false,
      yOffset: 0.06,
    })
    this.spawnGroundSprite({
      pos,
      texKey: 'scorchCrater',
      color: 0xf97316,
      startRadius: radius * 0.78,
      endRadius: radius * 0.9,
      duration: 1.35,
      spinSpeed: 0,
      opacity: 0.9,
      yOffset: 0.09,
    })
    // Flying rock/dirt debris with real gravity arc
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.35, pos.z),
      texKey: 'dirtChunk',
      additive: false,
      count: 26,
      life: [0.45, 0.85],
      speed: [5.5, 11.5],
      size: [0.35, 0.75],
      colorA: 0x78350f,
      colorB: 0x44403c,
      shape: 'hemisphere',
      radius: radius * 0.32,
      gravity: -20,
      spin: 6.5,
    })
    // Fiery eruption burst
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.45, pos.z),
      texKey: 'fireAlt',
      count: 22,
      life: [0.3, 0.6],
      speed: [3.5, 8.5],
      size: [0.65, 1.35],
      colorA: 0xf97316,
      colorB: 0xfef08a,
      shape: 'hemisphere',
      radius: radius * 0.3,
      gravity: 4.0,
      spin: 3.5,
    })
  }

  // =========================================================================
  // MAGE SKILLS (Q: Arcane Fireball, E: Frost Nova + Blink, R: Meteor Storm)
  // =========================================================================
  public spawnFireballCast(pos: THREE.Vector3, yaw: number): void {
    this.spawnQuarksBurst({
      pos,
      texKey: 'magicArcane',
      count: 6,
      life: [0.16, 0.28],
      speed: [1.0, 2.8],
      size: [0.45, 0.85],
      colorA: 0xf97316,
      colorB: 0xfef08a,
      shape: 'cone',
      radius: 0.15,
      coneAngle: 0.45,
      rotationY: yaw,
      spin: 4.5,
    })
    this.spawnQuarksBurst({
      pos,
      texKey: 'flare',
      count: 1,
      life: [0.1, 0.16],
      speed: [0, 0.1],
      size: [1.1, 1.4],
      colorA: 0xf97316,
      colorB: 0xffffff,
      shape: 'point',
    })
  }

  public spawnFireballExplosion(pos: THREE.Vector3, radius: number): void {
    this.spawnShockwave(pos, radius, 0xf97316, 0.44)
    this.spawnGroundSprite({
      pos,
      texKey: 'scorchCrater',
      color: 0xf97316,
      startRadius: radius * 0.72,
      endRadius: radius * 0.88,
      duration: 0.85,
      spinSpeed: 0,
      opacity: 0.75,
    })
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.85, pos.z),
      texKey: 'fire',
      count: 24,
      life: [0.28, 0.56],
      speed: [3.2, 8.2],
      size: [0.65, 1.35],
      colorA: 0xf97316,
      colorB: 0xfef08a,
      radius: radius * 0.32,
      gravity: 3.0,
      spin: 3.5,
    })
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.9, pos.z),
      texKey: 'spark',
      count: 18,
      life: [0.2, 0.42],
      speed: [5.5, 11.0],
      size: [0.22, 0.45],
      colorA: 0xfef08a,
      colorB: 0xf97316,
      radius: radius * 0.2,
      stretched: true,
      gravity: -8.0,
    })
  }

  public spawnFrostNova(pos: THREE.Vector3, radius: number): void {
    this.spawnShockwave(pos, radius, 0x38bdf8, 0.5)
    // Crisp frost crystal sigil on ground
    this.spawnGroundSprite({
      pos,
      texKey: 'magicFrost',
      color: 0x7dd3fc,
      startRadius: radius * 0.35,
      endRadius: radius * 0.98,
      duration: 1.15,
      spinSpeed: 0.75,
      opacity: 0.88,
    })
    this.spawnGroundSprite({
      pos,
      texKey: 'ringGlow',
      color: 0xe0f2fe,
      startRadius: radius * 0.25,
      endRadius: radius * 1.05,
      duration: 0.55,
      spinSpeed: -1.4,
      opacity: 0.8,
    })
    // Outward icy shards (stretched)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.75, pos.z),
      texKey: 'sparkBolt',
      count: 24,
      life: [0.28, 0.52],
      speed: [5.5, 10.5],
      size: [0.28, 0.56],
      colorA: 0x38bdf8,
      colorB: 0xe0f2fe,
      shape: 'donut',
      radius: radius * 0.28,
      rotationX: Math.PI / 2,
      stretched: true,
    })
    // Cold drifting frost mist
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.45, pos.z),
      texKey: 'smokePuff',
      additive: false,
      count: 14,
      life: [0.5, 0.95],
      speed: [1.4, 3.8],
      size: [0.7, 1.35],
      colorA: 0xbae6fd,
      colorB: 0xe0f2fe,
      shape: 'circle',
      radius: radius * 0.55,
      rotationX: Math.PI / 2,
      gravity: 0.8,
    })
  }

  public spawnArcaneBlink(from: THREE.Vector3, to: THREE.Vector3): void {
    this.spawnQuarksBurst({
      pos: from,
      texKey: 'magicArcane',
      count: 12,
      life: [0.24, 0.42],
      speed: [1.2, 3.4],
      size: [0.4, 0.75],
      colorA: 0x38bdf8,
      colorB: 0xc084fc,
      radius: 0.45,
      spin: 5.0,
    })
    this.spawnQuarksBurst({
      pos: to,
      texKey: 'twirlSwirl',
      count: 14,
      life: [0.22, 0.4],
      speed: [2.0, 5.2],
      size: [0.35, 0.7],
      colorA: 0x7dd3fc,
      colorB: 0xffffff,
      radius: 0.4,
      spin: 6.0,
    })
  }

  /** Spawns a ground warning sigil + plummeting blazing meteor that explodes on impact. */
  public spawnMeteorStrike(
    pos: THREE.Vector3,
    radius: number,
    fallDuration = 0.48,
    onImpact?: () => void,
  ): void {
    if (this.disposed) return
    // Telegraph warning rune on ground
    this.spawnGroundSprite({
      pos,
      texKey: 'magicRune',
      color: 0xf97316,
      startRadius: radius * 0.92,
      endRadius: radius * 0.92,
      duration: fallDuration + 0.1,
      spinSpeed: 2.6,
      opacity: 0.78,
      pulse: true,
    })
    this.spawnGroundSprite({
      pos,
      texKey: 'ringThin',
      color: 0xef4444,
      startRadius: radius * 0.98,
      endRadius: radius * 0.98,
      duration: fallDuration + 0.1,
      spinSpeed: -1.8,
      opacity: 0.85,
    })

    // Plummeting fiery meteor core from sky
    const startPos = new THREE.Vector3(pos.x - 4.2, pos.y + 15.5, pos.z - 2.6)
    const mat = this.meteorMat
    const mesh = new THREE.Mesh(this.meteorGeo, mat)
    mesh.position.copy(startPos)
    this.scene.add(mesh)

    this.spawnQuarksBurst({
      pos: startPos.clone(),
      texKey: 'fire',
      count: 0,
      emissionOverTime: 44,
      duration: fallDuration,
      life: [0.2, 0.36],
      speed: [0.6, 2.0],
      size: [0.85, 1.55],
      colorA: 0xf97316,
      colorB: 0xfef08a,
      shape: 'sphere',
      radius: 0.35,
      followTarget: mesh,
      spin: 4.0,
    })
    this.spawnQuarksBurst({
      pos: startPos.clone(),
      texKey: 'traceStreak',
      count: 0,
      emissionOverTime: 30,
      duration: fallDuration,
      life: [0.16, 0.28],
      speed: [0.5, 1.5],
      size: [0.45, 0.85],
      colorA: 0xc084fc,
      colorB: 0xf97316,
      shape: 'point',
      followTarget: mesh,
      stretched: true,
    })

    this.fallingMeteors.push({
      mesh,
      mat,
      startPos,
      endPos: pos.clone(),
      elapsed: 0,
      duration: fallDuration,
      radius,
      onImpact,
    })
  }

  public spawnMeteorImpact(pos: THREE.Vector3, radius: number): void {
    this.spawnFireballExplosion(pos, radius)
    this.spawnGroundSprite({
      pos,
      texKey: 'scorchCrack',
      color: 0x1c1917,
      startRadius: radius * 0.82,
      endRadius: radius * 0.9,
      duration: 1.8,
      spinSpeed: 0,
      opacity: 0.72,
      additive: false,
      yOffset: 0.06,
    })
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.3, pos.z),
      texKey: 'smokeDark',
      additive: false,
      count: 16,
      life: [0.5, 0.95],
      speed: [1.8, 5.0],
      size: [0.85, 1.65],
      colorA: 0x475569,
      colorB: 0x1e293b,
      radius: radius * 0.32,
      gravity: 2.0,
    })
  }

  // =========================================================================
  // RANGER SKILLS (Q: Volley Fan, E: Caltrop Vault, R: Storm of Arrows)
  // =========================================================================
  public spawnVolleyMuzzle(pos: THREE.Vector3, yaw: number): void {
    this.spawnShockwave(new THREE.Vector3(pos.x, pos.y - 1.1, pos.z), 2.6, 0x4ade80, 0.26)
    this.spawnQuarksBurst({
      pos,
      texKey: 'muzzle',
      count: 12,
      life: [0.12, 0.24],
      speed: [5.5, 11.0],
      size: [0.35, 0.7],
      colorA: 0x4ade80,
      colorB: 0xfef08a,
      shape: 'cone',
      radius: 0.18,
      coneAngle: 0.78,
      rotationY: yaw,
      stretched: true,
    })
  }

  public spawnArrowRainZone(pos: THREE.Vector3, radius: number, duration: number): void {
    this.spawnShockwave(pos, radius, 0x4ade80, 0.55)
    // Target zone ring & rune on ground
    this.spawnGroundSprite({
      pos,
      texKey: 'ringHalo',
      color: 0x4ade80,
      startRadius: radius * 0.96,
      endRadius: radius * 1.0,
      duration,
      spinSpeed: 0.9,
      opacity: 0.7,
      pulse: true,
    })
    this.spawnGroundSprite({
      pos,
      texKey: 'magicRune',
      color: 0xfacc15,
      startRadius: radius * 0.72,
      endRadius: radius * 0.75,
      duration,
      spinSpeed: -0.65,
      opacity: 0.48,
    })
    // Actual downward-falling stretched arrow rain streaks from sky!
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 8.5, pos.z),
      texKey: 'traceArrow',
      count: 16,
      emissionOverTime: 36,
      duration,
      life: [0.42, 0.58],
      speed: [0.2, 0.8],
      size: [0.35, 0.65],
      colorA: 0x4ade80,
      colorB: 0xfef08a,
      shape: 'circle',
      radius: radius * 0.88,
      rotationX: Math.PI / 2,
      gravity: -38,
      stretched: true,
    })
  }

  public spawnArrowRainTick(pos: THREE.Vector3, radius: number): void {
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.25, pos.z),
      texKey: 'sparkBurst',
      count: 14,
      life: [0.18, 0.34],
      speed: [2.5, 6.2],
      size: [0.24, 0.48],
      colorA: 0xfacc15,
      colorB: 0x4ade80,
      shape: 'circle',
      radius: radius * 0.85,
      rotationX: Math.PI / 2,
      gravity: -10,
      stretched: true,
    })
  }

  public spawnCaltropBurst(pos: THREE.Vector3, vaultPos?: THREE.Vector3): void {
    this.spawnShockwave(pos, 4.4, 0xa3e635, 0.42)
    // Persistent caltrop hazard area on ground (3.5s matching Slow duration)
    this.spawnGroundSprite({
      pos,
      texKey: 'scorchCrack',
      color: 0x84cc16,
      startRadius: 3.4,
      endRadius: 3.6,
      duration: 3.4,
      spinSpeed: 0,
      opacity: 0.58,
      yOffset: 0.07,
    })
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.35, pos.z),
      texKey: 'sparkBurst',
      count: 20,
      life: [0.3, 0.55],
      speed: [3.5, 7.5],
      size: [0.22, 0.46],
      colorA: 0xa3e635,
      colorB: 0xfef08a,
      shape: 'hemisphere',
      radius: 1.0,
      gravity: -16,
      stretched: true,
    })
    if (vaultPos) {
      this.spawnQuarksBurst({
        pos: new THREE.Vector3(vaultPos.x, vaultPos.y + 0.7, vaultPos.z),
        texKey: 'twirl',
        count: 10,
        life: [0.22, 0.4],
        speed: [1.8, 4.2],
        size: [0.42, 0.78],
        colorA: 0x4ade80,
        colorB: 0xd1fae5,
        radius: 0.45,
        spin: 6.0,
      })
    }
  }

  // =========================================================================
  // ROGUE SKILLS (Q: Shadow Strike, E: Smoke Veil, R: Phantom Flurry)
  // =========================================================================
  public spawnSmokeVeil(pos: THREE.Vector3, radius: number): void {
    // Ninja smoke bomb flash ring
    this.spawnGroundSprite({
      pos,
      texKey: 'ringGlow',
      color: 0xa855f7,
      startRadius: 0.6,
      endRadius: radius * 1.15,
      duration: 0.36,
      spinSpeed: 4.0,
      opacity: 0.85,
    })
    // Layered dark smoke bomb cloud
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.75, pos.z),
      texKey: 'smokeDark',
      additive: false,
      count: 24,
      life: [0.65, 1.2],
      speed: [1.6, 4.4],
      size: [0.95, 1.85],
      colorA: 0x4c1d95,
      colorB: 0x1e293b,
      radius: radius * 0.42,
      gravity: 0.9,
      spin: 2.2,
    })
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.9, pos.z),
      texKey: 'twirlSwirl',
      count: 14,
      life: [0.4, 0.75],
      speed: [1.4, 3.8],
      size: [0.5, 0.95],
      colorA: 0xc084fc,
      colorB: 0xec4899,
      radius: radius * 0.35,
      spin: 5.5,
    })
  }

  public spawnShadowBlink(from: THREE.Vector3, to: THREE.Vector3): void {
    const dx = to.x - from.x
    const dz = to.z - from.z
    const yaw = Math.atan2(dx, dz)
    const mid = new THREE.Vector3((from.x + to.x) * 0.5, (from.y + to.y) * 0.5, (from.z + to.z) * 0.5)

    // Vanish shadow vortex at origin
    this.spawnQuarksBurst({
      pos: from,
      texKey: 'twirlVortex',
      count: 12,
      life: [0.22, 0.38],
      speed: [1.5, 4.0],
      size: [0.42, 0.8],
      colorA: 0xa855f7,
      colorB: 0x3b0764,
      radius: 0.4,
      spin: 6.5,
    })
    // Crisscrossing phantom slash arc across blink path
    this.spawnSlashArc(mid, {
      style: 'dagger',
      radius: 3.4,
      arcAngle: Math.PI * 0.8,
      yaw,
      roll: (Math.random() - 0.5) * 1.1,
      flip: Math.random() > 0.5,
      color: 0xf43f5e,
      duration: 0.18,
    })
    // High-speed stretched blink streak + impact burst
    this.spawnQuarksBurst({
      pos: mid,
      texKey: 'traceStreak',
      count: 10,
      life: [0.14, 0.26],
      speed: [6.0, 12.0],
      size: [0.32, 0.62],
      colorA: 0xf43f5e,
      colorB: 0xf5d0fe,
      shape: 'cone',
      radius: 0.2,
      coneAngle: 0.28,
      rotationY: yaw,
      stretched: true,
    })
    this.spawnQuarksBurst({
      pos: to,
      texKey: 'slashAlt',
      count: 10,
      life: [0.16, 0.3],
      speed: [2.8, 6.0],
      size: [0.45, 0.85],
      colorA: 0xd946ef,
      colorB: 0xffffff,
      radius: 0.45,
      stretched: true,
    })
  }

  public spawnStatusTick(pos: THREE.Vector3, status: StatusVfxKind): void {
    const cfg: Record<StatusVfxKind, { tex: VfxTextureKey; colA: number; colB: number }> = {
      burn: { tex: 'flame', colA: 0xf97316, colB: 0xfef08a },
      bleed: { tex: 'spark', colA: 0xef4444, colB: 0x991b1b },
      freeze: { tex: 'magic', colA: 0x38bdf8, colB: 0xe0f2fe },
      slow: { tex: 'ring', colA: 0x60a5fa, colB: 0x93c5fd },
      stun: { tex: 'star', colA: 0xfacc15, colB: 0xffffff },
      armor_break: { tex: 'scorch', colA: 0xfb7185, colB: 0xfbbf24 },
    }
    const c = cfg[status]
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 1.1, pos.z),
      texKey: c.tex,
      count: 7,
      life: [0.22, 0.42],
      speed: [0.8, 2.2],
      size: [0.22, 0.42],
      colorA: c.colA,
      colorB: c.colB,
      radius: 0.35,
    })
  }

  public spawnLootBeamParticles(pos: THREE.Vector3, rarity: Rarity): void {
    const colMap: Record<Rarity, number> = {
      common: 0xcbd5e1,
      uncommon: 0x4ade80,
      rare: 0x38bdf8,
      epic: 0xc084fc,
      mythic: 0xfbbf24,
    }
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.4, pos.z),
      texKey: rarity === 'mythic' ? 'star' : 'spark',
      count: rarity === 'mythic' ? 20 : rarity === 'epic' ? 14 : 8,
      life: [0.45, 0.85],
      speed: [1.2, 3.4],
      size: [0.22, 0.48],
      colorA: colMap[rarity],
      colorB: 0xffffff,
      radius: 0.4,
    })
  }

  public spawnEnhanceResult(pos: THREE.Vector3, outcome: EnhanceOutcomeVfx): void {
    const map: Record<EnhanceOutcomeVfx, { tex: VfxTextureKey; colA: number; colB: number; shock: boolean }> = {
      charge: { tex: 'magic', colA: 0x38bdf8, colB: 0x7dd3fc, shock: false },
      success: { tex: 'star', colA: 0x4ade80, colB: 0xfef08a, shock: true },
      mythic: { tex: 'star', colA: 0xfbbf24, colB: 0xe879f9, shock: true },
      fail: { tex: 'smoke', colA: 0x94a3b8, colB: 0x475569, shock: false },
      destroy: { tex: 'fire', colA: 0xef4444, colB: 0x7f1d1d, shock: true },
    }
    const c = map[outcome]
    if (c.shock) this.spawnShockwave(pos, outcome === 'mythic' ? 5.0 : 3.2, c.colA, 0.48)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 1.0, pos.z),
      texKey: c.tex,
      additive: outcome !== 'fail',
      count: outcome === 'mythic' ? 30 : 18,
      life: [0.3, 0.65],
      speed: [2.5, 6.8],
      size: [0.28, 0.62],
      colorA: c.colA,
      colorB: c.colB,
      radius: 0.45,
    })
  }

  public spawnLevelUp(pos: THREE.Vector3): void {
    this.spawnShockwave(pos, 5.2, 0xfbbf24, 0.6)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.4, pos.z),
      texKey: 'star',
      count: 28,
      life: [0.55, 1.05],
      speed: [2.2, 5.8],
      size: [0.3, 0.62],
      colorA: 0xfbbf24,
      colorB: 0xffffff,
      shape: 'donut',
      radius: 1.1,
    })
  }

  public spawnPortalSwirl(pos: THREE.Vector3, color = 0xc084fc): void {
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 1.2, pos.z),
      texKey: 'twirl',
      count: 16,
      life: [0.45, 0.85],
      speed: [1.0, 2.8],
      size: [0.4, 0.85],
      colorA: color,
      colorB: 0xffffff,
      shape: 'donut',
      radius: 1.4,
    })
  }

  // =========================================================================
  // 5. PER-FRAME UPDATE & CLEAN DISPOSE
  // =========================================================================
  public update(dt: number): void {
    if (this.disposed) return
    const clampedDt = Math.min(0.05, Math.max(0, dt))

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i]
      if (b.followTarget && b.followTarget.parent) {
        b.followTarget.getWorldPosition(this.tempPos)
        b.system.emitter.position.copy(this.tempPos)
      }
      b.life -= clampedDt
      if (b.life <= 0) {
        this.destroySystem(b.system)
        this.bursts.splice(i, 1)
      }
    }

    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i]
      s.life -= clampedDt
      if (s.life <= 0) {
        this.scene.remove(s.mesh)
        if (s.ownsGeo) s.mesh.geometry.dispose()
        if (this.slashMatPool.length < 16) this.slashMatPool.push(s.mat)
        else s.mat.dispose()
        this.slashes.splice(i, 1)
        continue
      }
      s.mat.uniforms.uProgress.value = 1 - s.life / s.maxLife
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i]
      sw.life -= clampedDt
      if (sw.life <= 0) {
        this.returnDecal(sw.mesh)
        this.shockwaves.splice(i, 1)
        continue
      }
      const p = 1 - sw.life / sw.maxLife
      sw.mat.uniforms.uProgress.value = p
    }

    for (let i = this.groundSprites.length - 1; i >= 0; i--) {
      const gs = this.groundSprites[i]
      gs.life -= clampedDt
      if (gs.life <= 0) {
        this.returnDecal(gs.mesh)
        this.groundSprites.splice(i, 1)
        continue
      }
      const p = 1 - gs.life / gs.maxLife
      const fadeIn = Math.min(1, p * 7)
      const fadeOut = Math.min(1, (1 - p) * 3.5)
      const pulseMul = gs.pulse ? 0.85 + 0.15 * Math.sin(p * gs.maxLife * 7.0) : 1.0
      gs.angle += gs.spinSpeed * clampedDt
      gs.mat.uniforms.uOpacity.value = gs.maxOpacity * fadeIn * fadeOut * pulseMul
      gs.mat.uniforms.uAngle.value = gs.angle
      gs.mat.uniforms.uScale.value = gs.startRatio + (gs.endRatio - gs.startRatio) * p
    }

    for (let i = this.fallingMeteors.length - 1; i >= 0; i--) {
      const fm = this.fallingMeteors[i]
      fm.elapsed += clampedDt
      const t = Math.min(1, fm.elapsed / fm.duration)
      const eased = t * t
      fm.mesh.position.lerpVectors(fm.startPos, fm.endPos, eased)
      fm.mesh.rotation.x += clampedDt * 8.0
      fm.mesh.rotation.z += clampedDt * 6.0
      if (t >= 1) {
        this.scene.remove(fm.mesh)
        this.fallingMeteors.splice(i, 1)
        this.spawnMeteorImpact(fm.endPos, fm.radius)
        fm.onImpact?.()
      }
    }

    this.heavenfall.update(clampedDt)
    this.sun.update(clampedDt)
    for (const l of this.pride) l.update(clampedDt)
    this.lion.update(clampedDt)
    this.sunwall.update(clampedDt)
    this.berserker.update(clampedDt)
    this.assassin.update(clampedDt)
    this.mage.update(clampedDt)
    this.ranger.update(clampedDt)
    this.summon.update(clampedDt)
    this.basics.update(clampedDt)
    this.updateEnhanceAura(clampedDt)
    this.batchedRenderer.update(clampedDt)
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const b of this.bursts) {
      this.destroySystem(b.system)
    }
    this.bursts.length = 0
    for (const target of Array.from(this.auras.keys())) {
      this.detachEnhanceAura(target)
    }
    for (const s of this.slashes) {
      this.scene.remove(s.mesh)
      if (s.ownsGeo) s.mesh.geometry.dispose()
      s.mat.dispose()
    }
    this.slashes.length = 0
    for (const g of this.slashGeoCache.values()) g.dispose()
    this.slashGeoCache.clear()
    for (const m of this.slashMatPool) m.dispose()
    this.slashMatPool.length = 0
    for (const d of [...this.shockwaves, ...this.groundSprites]) this.returnDecal(d.mesh)
    this.shockwaves.length = 0
    this.groundSprites.length = 0
    for (const free of this.decalPool.values()) {
      for (const mesh of free) {
        this.scene.remove(mesh)
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    }
    this.decalPool.clear()
    for (const fm of this.fallingMeteors) {
      this.scene.remove(fm.mesh)
    }
    this.meteorMat.dispose()
    this.scene.remove(this.slashWarm)
    this.slashWarm.material.dispose()
    this.fallingMeteors.length = 0
    this.heavenfall.dispose()
    this.sun.dispose()
    for (const l of this.pride) l.dispose()
    this.lion.dispose()
    this.sunwall.dispose()
    this.berserker.dispose()
    this.assassin.dispose()
    this.summon.dispose()
    this.basics.dispose()
    this.mage.dispose()
    this.ranger.dispose()
    this.scene.remove(this.batchedRenderer)
    this.shockwaveGeo.dispose()
    this.glowGeo.dispose()
    this.meteorGeo.dispose()
    for (const mat of this.materialCache.values()) {
      mat.dispose()
    }
    this.materialCache.clear()
  }
}
