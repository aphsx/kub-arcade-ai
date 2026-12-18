import * as THREE from 'three'
import type { VfxManager } from '@/game/rendering/vfx/VfxManager'
import { VfxTextureBank } from '@/game/rendering/vfx/VfxTextureBank'
import { getWalkableHeight } from '@/game/world/Heightmap'

interface TransientVfx {
  mesh: THREE.Object3D
  life: number
  maxLife: number
  kind: 'ring' | 'sphere' | 'pillar' | 'xslash' | 'rain'
  startScale: number
  endScale: number
  vy?: number
  spinY?: number
}

/**
 * Zero-infra procedural 3D Combat & Boss VFX Manager (60 FPS, auto-disposing):
 * - Expanding shockwave rings (crits, Frost Nova, War Cry, Earthshatter, Consecration, Boss slams)
 * - Explosive fire/arcane/smoke spheres (Fireball, Dragon Meteor, Smoke Veil)
 * - Golden Level-Up & Holy Judgement pillars
 * - Shadow X-Slash & Storm of Arrows rain streaks
 * - Persistent 3D Aegis Shield Dome around player while shieldHp > 0
 */
export class CombatVfxManager {
  private readonly scene: THREE.Scene
  private readonly vfxManager?: VfxManager
  private readonly active: TransientVfx[] = []
  private readonly shieldDome: THREE.Group
  private readonly shieldOuterRing: THREE.Mesh

  private readonly ringGeo = new THREE.RingGeometry(0.65, 1.0, 28)
  private readonly sphereGeo = new THREE.IcosahedronGeometry(1, 1)
  private readonly pillarGeo = new THREE.CylinderGeometry(1.1, 1.35, 6.5, 16, 1, true)
  private readonly arrowStreakGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.2, 5)

  constructor(scene: THREE.Scene, vfxManager?: VfxManager) {
    this.scene = scene
    this.vfxManager = vfxManager
    this.ringGeo.rotateX(-Math.PI / 2)

    // Persistent textured 3D Aegis Shield Dome (Kenney CC0 ringHalo + magicHoly)
    this.shieldDome = new THREE.Group()
    const domeCore = new THREE.Mesh(
      new THREE.SphereGeometry(1.38, 18, 14),
      new THREE.MeshBasicMaterial({
        map: VfxTextureBank.get('ringHalo'),
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    const groundHaloGeo = new THREE.PlaneGeometry(3.2, 3.2)
    groundHaloGeo.rotateX(-Math.PI / 2)
    this.shieldOuterRing = new THREE.Mesh(
      groundHaloGeo,
      new THREE.MeshBasicMaterial({
        map: VfxTextureBank.get('magicHoly'),
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    this.shieldOuterRing.position.y = -0.95
    this.shieldDome.add(domeCore, this.shieldOuterRing)
    this.shieldDome.visible = false
    this.scene.add(this.shieldDome)
  }

  /** Expanding ground shockwave ring snapped cleanly to terrain elevation. */
  public spawnShockwave(
    x: number,
    z: number,
    colorHex: number,
    maxRadius: number,
    duration = 0.42,
  ): void {
    const y = getWalkableHeight(x, z)
    if (this.vfxManager) {
      this.vfxManager.spawnShockwave(new THREE.Vector3(x, y, z), maxRadius, colorHex, duration)
      return
    }
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(this.ringGeo, mat)
    mesh.position.set(x, getWalkableHeight(x, z) + 0.14, z)
    mesh.scale.setScalar(0.4)
    this.scene.add(mesh)
    this.active.push({
      mesh,
      life: duration,
      maxLife: duration,
      kind: 'ring',
      startScale: 0.4,
      endScale: maxRadius,
      spinY: 1.8,
    })
  }

  /** Expanding fiery/arcane/smoke explosion sphere. */
  public spawnExplosion(
    x: number,
    z: number,
    colorHex: number,
    maxRadius: number,
    duration = 0.36,
    yOffset = 1.0,
  ): void {
    const y = getWalkableHeight(x, z)
    if (this.vfxManager) {
      const pos = new THREE.Vector3(x, y, z)
      if (colorHex === 0x38bdf8 || colorHex === 0x7dd3fc) {
        this.vfxManager.spawnFrostNova(pos, maxRadius)
      } else if (colorHex === 0x64748b || colorHex === 0x475569) {
        this.vfxManager.spawnSmokeVeil(pos, maxRadius)
      } else {
        this.vfxManager.spawnFireballExplosion(pos, maxRadius)
      }
      return
    }
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.72,
      wireframe: false,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(this.sphereGeo, mat)
    mesh.position.set(x, getWalkableHeight(x, z) + yOffset, z)
    mesh.scale.setScalar(0.35)
    this.scene.add(mesh)
    this.active.push({
      mesh,
      life: duration,
      maxLife: duration,
      kind: 'sphere',
      startScale: 0.35,
      endScale: maxRadius,
      spinY: 3.5,
    })
    this.spawnShockwave(x, z, colorHex, maxRadius * 1.25, duration * 1.15)
  }

  /** Vertical radiant pillar (Level-Up, Judgement Consecration, Boss Enrage). */
  public spawnPillar(
    x: number,
    z: number,
    colorHex: number,
    radius = 1.6,
    duration = 0.85,
  ): void {
    const y = getWalkableHeight(x, z)
    if (this.vfxManager) {
      if (colorHex === 0xfbbf24 || colorHex === 0xfde047) {
        this.vfxManager.spawnLevelUp(new THREE.Vector3(x, y, z))
      } else {
        this.vfxManager.spawnHolyZone(new THREE.Vector3(x, y, z), Math.max(2.2, radius), duration)
      }
      return
    }
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(this.pillarGeo, mat)
    mesh.position.set(x, getWalkableHeight(x, z) + 3.25, z)
    mesh.scale.set(radius, 0.4, radius)
    this.scene.add(mesh)
    this.active.push({
      mesh,
      life: duration,
      maxLife: duration,
      kind: 'pillar',
      startScale: radius * 0.7,
      endScale: radius * 1.35,
      spinY: 2.4,
    })
  }

  /** Rogue Shadow X-Slash cross effect. */
  public spawnXSlash(x: number, z: number, colorHex: number, radius = 2.4): void {
    if (this.vfxManager) {
      const pos = new THREE.Vector3(x, getWalkableHeight(x, z) + 1.15, z)
      this.vfxManager.spawnSlashArc(pos, {
        style: 'dagger',
        radius,
        arcAngle: Math.PI * 0.7,
        roll: 0.55,
        color: colorHex,
      })
      this.vfxManager.spawnSlashArc(pos, {
        style: 'dagger',
        radius,
        arcAngle: Math.PI * 0.7,
        roll: -0.55,
        flip: true,
        color: colorHex,
      })
      return
    }
    const g = new THREE.Group()
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const bladeGeo = new THREE.PlaneGeometry(radius * 2, 0.32)
    const b1 = new THREE.Mesh(bladeGeo, mat)
    b1.rotation.z = Math.PI / 4
    const b2 = new THREE.Mesh(bladeGeo, mat)
    b2.rotation.z = -Math.PI / 4
    g.add(b1, b2)
    g.position.set(x, getWalkableHeight(x, z) + 1.25, z)
    g.rotation.x = -Math.PI / 2.4
    this.scene.add(g)
    this.active.push({
      mesh: g,
      life: 0.24,
      maxLife: 0.24,
      kind: 'xslash',
      startScale: 0.65,
      endScale: 1.3,
    })
  }

  /** Ranger Storm of Arrows / Mage Meteor Storm raining streaks in an area. */
  public spawnSkyVolley(
    cx: number,
    cz: number,
    radius: number,
    colorHex: number,
    count = 14,
  ): void {
    const groundY = getWalkableHeight(cx, cz)
    if (this.vfxManager) {
      const pos = new THREE.Vector3(cx, groundY, cz)
      if (colorHex === 0xf97316 || colorHex === 0xef4444) {
        this.vfxManager.spawnMeteorImpact(pos, radius)
      } else {
        this.vfxManager.spawnArrowRainZone(pos, radius, 0.9)
      }
      return
    }
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const r = Math.sqrt(Math.random()) * radius
      const sx = cx + Math.cos(a) * r
      const sz = cz + Math.sin(a) * r
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      })
      const streak = new THREE.Mesh(this.arrowStreakGeo, mat)
      streak.position.set(sx, groundY + 7 + Math.random() * 5, sz)
      this.scene.add(streak)
      this.active.push({
        mesh: streak,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.55,
        kind: 'rain',
        startScale: 1,
        endScale: 1,
        vy: -22,
      })
    }
    this.spawnShockwave(cx, cz, colorHex, radius, 0.7)
  }

  /** Updates persistent Aegis Shield Dome & all active transient combat VFX. */
  public update(dt: number, playerPos: THREE.Vector3, shieldHp: number): void {
    if (shieldHp > 0) {
      this.shieldDome.visible = true
      this.shieldDome.position.set(playerPos.x, playerPos.y + 1.15, playerPos.z)
      this.shieldDome.rotation.y += dt * 1.4
      this.shieldOuterRing.rotation.y -= dt * 2.6
    } else {
      this.shieldDome.visible = false
    }

    for (let i = this.active.length - 1; i >= 0; i--) {
      const v = this.active[i]
      v.life -= dt
      if (v.life <= 0) {
        this.scene.remove(v.mesh)
        v.mesh.traverse((o) => {
          const m = o as THREE.Mesh
          if (m.isMesh && m.material) {
            if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose())
            else m.material.dispose()
          }
        })
        this.active.splice(i, 1)
        continue
      }

      const t = 1 - v.life / v.maxLife
      const sc = v.startScale + (v.endScale - v.startScale) * t
      if (v.kind === 'pillar') {
        v.mesh.scale.set(sc, 0.5 + t * 0.9, sc)
      } else if (v.kind === 'rain') {
        v.mesh.position.y += (v.vy ?? -20) * dt
      } else {
        v.mesh.scale.setScalar(sc)
      }
      if (v.spinY) v.mesh.rotation.y += dt * v.spinY

      const fade = Math.max(0, 1 - t)
      v.mesh.traverse((o) => {
        const m = o as THREE.Mesh
        if (m.isMesh && m.material && !Array.isArray(m.material)) {
          const mat = m.material as THREE.MeshBasicMaterial
          if (mat.transparent) mat.opacity = fade * (v.kind === 'pillar' ? 0.45 : 0.85)
        }
      })
    }
  }

  public dispose(): void {
    for (const v of this.active) {
      this.scene.remove(v.mesh)
    }
    this.active.length = 0
    this.scene.remove(this.shieldDome)
    this.ringGeo.dispose()
    this.sphereGeo.dispose()
    this.pillarGeo.dispose()
    this.arrowStreakGeo.dispose()
  }
}
