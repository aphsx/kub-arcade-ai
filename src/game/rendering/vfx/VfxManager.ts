import * as THREE from 'three'
import {
  BatchedRenderer,
  Bezier,
  ColorOverLife,
  ColorRange,
  ConeEmitter,
  ConstantColor,
  ConstantValue,
  DonutEmitter,
  Gradient,
  IntervalValue,
  ParticleSystem,
  PiecewiseBezier,
  PointEmitter,
  RenderMode,
  SizeOverLife,
  SphereEmitter,
  Vector3 as QVector3,
  Vector4 as QVector4,
} from 'three.quarks'
import { getEnhanceAuraColor } from '@/game/economy/EnhancementSystem'
import type { Rarity } from '@/game/types'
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
  life: number
  maxLife: number
}

interface ActiveShockwaveMesh {
  mesh: THREE.Mesh
  mat: THREE.ShaderMaterial
  life: number
  maxLife: number
  startRadius: number
  endRadius: number
}

interface EnhanceAuraHandle {
  target: THREE.Object3D
  plusLevel: number
  system: ParticleSystem
  glowMesh: THREE.Mesh
  phase: number
}

const MAX_CONCURRENT_BURSTS = 45
const MAX_ACTIVE_PARTICLES = 1200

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
    float ringPos = mix(0.2, 0.96, uProgress);
    float width = mix(0.18, 0.06, uProgress);
    float ring = exp(-pow((r - ringPos) / max(0.01, width), 2.0));
    float outerFade = 1.0 - smoothstep(0.88, 1.0, r);
    float alpha = ring * outerFade * (1.0 - smoothstep(0.45, 1.0, uProgress)) * 0.9;
    if (alpha < 0.015) discard;
    vec3 col = mix(uColor, vec3(1.0), ring * 0.35);
    gl_FragColor = vec4(col * 1.35, alpha);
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
export class VfxManager {
  private readonly scene: THREE.Scene
  private readonly batchedRenderer: BatchedRenderer
  private readonly bursts: ManagedBurst[] = []
  private readonly slashes: ActiveSlashMesh[] = []
  private readonly shockwaves: ActiveShockwaveMesh[] = []
  private readonly auras = new Map<THREE.Object3D, EnhanceAuraHandle>()
  private readonly materialCache = new Map<string, THREE.MeshBasicMaterial>()
  private readonly shockwaveGeo: THREE.PlaneGeometry
  private readonly glowGeo: THREE.SphereGeometry
  private readonly tempPos = new THREE.Vector3()
  private disposed = false

  constructor(scene: THREE.Scene) {
    this.scene = scene
    this.batchedRenderer = new BatchedRenderer()
    this.batchedRenderer.frustumCulled = false
    this.scene.add(this.batchedRenderer)

    this.shockwaveGeo = new THREE.PlaneGeometry(2, 2)
    this.shockwaveGeo.rotateX(-Math.PI / 2)
    this.glowGeo = new THREE.SphereGeometry(0.18, 10, 8)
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
    shape?: 'sphere' | 'donut' | 'cone' | 'point'
    radius?: number
    duration?: number
    emissionOverTime?: number
    looping?: boolean
    followTarget?: THREE.Object3D | null
    worldSpace?: boolean
  }): ParticleSystem | null {
    if (this.disposed) return null
    this.enforceBudget()

    const [rA, gA, bA] = hexToRgb01(opts.colorA)
    const [rB, gB, bB] = hexToRgb01(opts.colorB ?? opts.colorA)
    const shape =
      opts.shape === 'donut'
        ? new DonutEmitter({ radius: opts.radius ?? 1.2, donutRadius: 0.15 })
        : opts.shape === 'cone'
          ? new ConeEmitter({ radius: opts.radius ?? 0.25, angle: 0.55 })
          : opts.shape === 'point'
            ? new PointEmitter()
            : new SphereEmitter({ radius: opts.radius ?? 0.35, thickness: 1 })

    const dur = opts.duration ?? Math.max(0.35, opts.life[1] + 0.15)
    const system = new ParticleSystem({
      duration: dur,
      looping: opts.looping ?? false,
      autoDestroy: false,
      worldSpace: opts.worldSpace ?? true,
      startLife: new IntervalValue(opts.life[0], opts.life[1]),
      startSpeed: new IntervalValue(opts.speed[0], opts.speed[1]),
      startSize: new IntervalValue(opts.size[0], opts.size[1]),
      startRotation: new IntervalValue(0, Math.PI * 2),
      startColor: new ColorRange(new QVector4(rA, gA, bA, 1), new QVector4(rB, gB, bB, 1)),
      emissionOverTime: new ConstantValue(opts.emissionOverTime ?? 0),
      emissionBursts:
        opts.count > 0
          ? [{ time: 0, count: new ConstantValue(opts.count), cycle: 1, interval: 0.01, probability: 1 }]
          : [],
      shape,
      material: this.getParticleMaterial(opts.texKey, opts.additive ?? true),
      renderMode: RenderMode.BillBoard,
      behaviors: [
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
      ],
    })

    system.emitter.position.copy(opts.pos)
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
    const defaults: Record<SlashStyle, { r: number; arc: number; thick: number; col: number; edge: number; dur: number }> = {
      sword: { r: 2.5, arc: Math.PI * 0.8, thick: 0.85, col: 0x38bdf8, edge: 0xffffff, dur: 0.18 },
      axe: { r: 3.1, arc: Math.PI * 1.05, thick: 1.15, col: 0xf97316, edge: 0xfef08a, dur: 0.24 },
      dagger: { r: 1.9, arc: Math.PI * 0.55, thick: 0.55, col: 0xc084fc, edge: 0xf5d0fe, dur: 0.14 },
      finisher: { r: 3.3, arc: Math.PI * 1.15, thick: 1.25, col: 0xfbbf24, edge: 0xffffff, dur: 0.26 },
      boss: { r: 4.0, arc: Math.PI * 1.2, thick: 1.35, col: 0xf43f5e, edge: 0xfecdd3, dur: 0.28 },
    }
    const d = defaults[style]
    const radius = opts.radius ?? d.r
    const arcAngle = opts.arcAngle ?? d.arc
    const dur = opts.duration ?? d.dur

    const geo = buildCurvedSlashGeometry(radius, arcAngle, d.thick)
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uProgress: { value: 0 },
        uColor: { value: new THREE.Color(opts.color ?? d.col) },
        uEdgeColor: { value: new THREE.Color(d.edge) },
        uFlip: { value: opts.flip ? 1.0 : 0.0 },
      },
      vertexShader: SLASH_VERTEX,
      fragmentShader: SLASH_FRAGMENT,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })

    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.copy(pos)
    mesh.rotation.order = 'YXZ'
    mesh.rotation.y = opts.yaw ?? 0
    mesh.rotation.z = opts.roll ?? (opts.flip ? -0.22 : 0.22)
    this.scene.add(mesh)
    this.slashes.push({ mesh, mat, life: dur, maxLife: dur })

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
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uProgress: { value: 0 },
        uColor: { value: new THREE.Color(color) },
      },
      vertexShader: SHOCKWAVE_VERTEX,
      fragmentShader: SHOCKWAVE_FRAGMENT,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const mesh = new THREE.Mesh(this.shockwaveGeo, mat)
    mesh.position.set(pos.x, pos.y + 0.12, pos.z)
    mesh.scale.setScalar(0.5)
    this.scene.add(mesh)
    this.shockwaves.push({
      mesh,
      mat,
      life: duration,
      maxLife: duration,
      startRadius: 0.45,
      endRadius: radius,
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

  public spawnMuzzleFlash(pos: THREE.Vector3, _dir: THREE.Vector3, color = 0x38bdf8): void {
    this.spawnQuarksBurst({
      pos,
      texKey: 'flare',
      count: 6,
      life: [0.08, 0.16],
      speed: [1.5, 4.0],
      size: [0.25, 0.55],
      colorA: color,
      colorB: 0xffffff,
      shape: 'cone',
      radius: 0.15,
    })
  }

  public spawnProjectileTrail(obj: THREE.Object3D, color = 0x38bdf8): void {
    obj.getWorldPosition(this.tempPos)
    this.spawnQuarksBurst({
      pos: this.tempPos.clone(),
      texKey: 'trace',
      count: 0,
      emissionOverTime: 24,
      duration: 0.65,
      life: [0.14, 0.24],
      speed: [0.2, 0.6],
      size: [0.18, 0.34],
      colorA: color,
      colorB: 0xffffff,
      shape: 'point',
      followTarget: obj,
    })
  }

  public spawnDashBurst(pos: THREE.Vector3, _dir: THREE.Vector3, isPerfectDodge = false): void {
    this.spawnQuarksBurst({
      pos,
      texKey: isPerfectDodge ? 'star' : 'smoke',
      additive: isPerfectDodge,
      count: isPerfectDodge ? 22 : 10,
      life: [0.22, isPerfectDodge ? 0.52 : 0.38],
      speed: [2.2, isPerfectDodge ? 7.0 : 4.2],
      size: [0.25, isPerfectDodge ? 0.6 : 0.55],
      colorA: isPerfectDodge ? 0xfbbf24 : 0x7dd3fc,
      colorB: 0xffffff,
      radius: 0.35,
    })
    if (isPerfectDodge) {
      this.spawnShockwave(pos, 3.2, 0xfbbf24, 0.36)
    }
  }

  public spawnPoiseBreak(pos: THREE.Vector3): void {
    this.spawnShockwave(pos, 4.2, 0xfbbf24, 0.48)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 1.1, pos.z),
      texKey: 'star',
      count: 24,
      life: [0.28, 0.55],
      speed: [4.0, 9.5],
      size: [0.3, 0.65],
      colorA: 0xfbbf24,
      colorB: 0xffffff,
      radius: 0.4,
    })
  }

  public spawnHolyZone(pos: THREE.Vector3, radius: number, duration: number): void {
    this.spawnShockwave(pos, radius, 0xfde047, 0.55)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.3, pos.z),
      texKey: 'magic',
      count: 14,
      emissionOverTime: 16,
      duration,
      life: [0.5, 0.9],
      speed: [0.8, 2.2],
      size: [0.32, 0.6],
      colorA: 0xfef08a,
      colorB: 0x4ade80,
      shape: 'donut',
      radius: radius * 0.72,
    })
  }

  public spawnWhirlwindBurst(pos: THREE.Vector3, radius: number): void {
    this.spawnSlashArc(new THREE.Vector3(pos.x, pos.y + 1.1, pos.z), {
      style: 'axe',
      radius,
      arcAngle: Math.PI * 1.85,
      color: 0xf97316,
      duration: 0.28,
    })
    this.spawnShockwave(pos, radius, 0xf97316, 0.4)
  }

  public spawnEarthshatter(pos: THREE.Vector3, radius: number): void {
    this.spawnShockwave(pos, radius, 0xf59e0b, 0.52)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.4, pos.z),
      texKey: 'scorch',
      count: 22,
      life: [0.35, 0.65],
      speed: [4.0, 9.0],
      size: [0.45, 0.95],
      colorA: 0xf97316,
      colorB: 0x78350f,
      radius: radius * 0.35,
    })
  }

  public spawnFireballExplosion(pos: THREE.Vector3, radius: number): void {
    this.spawnShockwave(pos, radius, 0xf97316, 0.44)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.9, pos.z),
      texKey: 'fire',
      count: 24,
      life: [0.28, 0.55],
      speed: [3.0, 8.0],
      size: [0.55, 1.25],
      colorA: 0xf97316,
      colorB: 0xfef08a,
      radius: radius * 0.32,
    })
  }

  public spawnFrostNova(pos: THREE.Vector3, radius: number): void {
    this.spawnShockwave(pos, radius, 0x38bdf8, 0.5)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.5, pos.z),
      texKey: 'magic',
      count: 24,
      life: [0.35, 0.7],
      speed: [3.2, 7.5],
      size: [0.35, 0.75],
      colorA: 0x38bdf8,
      colorB: 0xe0f2fe,
      shape: 'donut',
      radius: radius * 0.4,
    })
  }

  public spawnMeteorImpact(pos: THREE.Vector3, radius: number): void {
    this.spawnFireballExplosion(pos, radius)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.3, pos.z),
      texKey: 'smoke',
      additive: false,
      count: 14,
      life: [0.45, 0.85],
      speed: [1.5, 4.5],
      size: [0.7, 1.4],
      colorA: 0x475569,
      colorB: 0x1e293b,
      radius: radius * 0.3,
    })
  }

  public spawnArrowRainZone(pos: THREE.Vector3, radius: number, duration: number): void {
    this.spawnShockwave(pos, radius, 0x4ade80, 0.55)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 2.8, pos.z),
      texKey: 'trace',
      count: 12,
      emissionOverTime: 22,
      duration,
      life: [0.22, 0.38],
      speed: [6.0, 10.0],
      size: [0.25, 0.45],
      colorA: 0x4ade80,
      colorB: 0xfef08a,
      shape: 'donut',
      radius: radius * 0.65,
    })
  }

  public spawnCaltropBurst(pos: THREE.Vector3): void {
    this.spawnShockwave(pos, 4.0, 0xa3e635, 0.4)
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.3, pos.z),
      texKey: 'spark',
      count: 16,
      life: [0.25, 0.45],
      speed: [2.5, 5.5],
      size: [0.2, 0.4],
      colorA: 0xa3e635,
      colorB: 0xd9f99d,
      radius: 1.2,
    })
  }

  public spawnSmokeVeil(pos: THREE.Vector3, radius: number): void {
    this.spawnQuarksBurst({
      pos: new THREE.Vector3(pos.x, pos.y + 0.7, pos.z),
      texKey: 'smoke',
      additive: false,
      count: 20,
      life: [0.55, 1.05],
      speed: [1.2, 3.5],
      size: [0.85, 1.6],
      colorA: 0x64748b,
      colorB: 0x1e293b,
      radius: radius * 0.4,
    })
  }

  public spawnShadowBlink(from: THREE.Vector3, to: THREE.Vector3): void {
    this.spawnQuarksBurst({
      pos: from,
      texKey: 'twirl',
      count: 12,
      life: [0.2, 0.36],
      speed: [1.5, 4.0],
      size: [0.35, 0.65],
      colorA: 0xa855f7,
      colorB: 0x3b0764,
      radius: 0.4,
    })
    this.spawnQuarksBurst({
      pos: to,
      texKey: 'slashHeavy',
      count: 10,
      life: [0.16, 0.3],
      speed: [2.5, 5.5],
      size: [0.4, 0.75],
      colorA: 0xd946ef,
      colorB: 0xffffff,
      radius: 0.45,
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
        s.mesh.geometry.dispose()
        s.mat.dispose()
        this.slashes.splice(i, 1)
        continue
      }
      s.mat.uniforms.uProgress.value = 1 - s.life / s.maxLife
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i]
      sw.life -= clampedDt
      if (sw.life <= 0) {
        this.scene.remove(sw.mesh)
        sw.mat.dispose()
        this.shockwaves.splice(i, 1)
        continue
      }
      const p = 1 - sw.life / sw.maxLife
      sw.mat.uniforms.uProgress.value = p
      sw.mesh.scale.setScalar(sw.startRadius + (sw.endRadius - sw.startRadius) * p)
    }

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
      s.mesh.geometry.dispose()
      s.mat.dispose()
    }
    this.slashes.length = 0
    for (const sw of this.shockwaves) {
      this.scene.remove(sw.mesh)
      sw.mat.dispose()
    }
    this.shockwaves.length = 0
    this.scene.remove(this.batchedRenderer)
    this.shockwaveGeo.dispose()
    this.glowGeo.dispose()
    for (const mat of this.materialCache.values()) {
      mat.dispose()
    }
    this.materialCache.clear()
  }
}
