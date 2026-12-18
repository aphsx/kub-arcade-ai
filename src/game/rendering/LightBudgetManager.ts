import * as THREE from 'three'

export interface VirtualPointLight {
  x: number
  y: number
  z: number
  color: number
  baseIntensity: number
  distance: number
  decay: number
  priority: number
  flickerPhase: number | null
}

interface RankedCandidate {
  entry: VirtualPointLight
  dist: number
  score: number
}

const POOL_SIZE = 6
const FADE_BAND = 10 // Smoothly fade intensity over outer 10u so lights never pop

/**
 * Fixed-pool PointLight manager (ZERO runtime shader recompiles):
 * - Owns a FIXED pool of 6 THREE.PointLights added to `scene` ONCE at boot with `visible = true` permanently.
 * - Absorbs world/citadel PointLights into lightweight virtual descriptors and removes the raw scene lights.
 * - Dynamically assigns the closest <= 6 virtual lights within range (`<= 58u`), smoothly fading over the outer 10u.
 * - Unused slots have `intensity = 0` while keeping `visible = true` so `#define NUM_POINT_LIGHTS` stays locked at 6 forever.
 */
export class LightBudgetManager {
  private readonly pool: THREE.PointLight[] = []
  private readonly activeSlots: Array<VirtualPointLight | null> = []
  private readonly activeFade: number[] = []
  private readonly virtualLights: VirtualPointLight[] = []
  private readonly candidatesScratch: RankedCandidate[] = []
  private readonly tmpPos = new THREE.Vector3()
  private readonly maxDist: number
  private readonly maxDistSq: number
  private lastAssignAt = 0
  private lastPlayerX = Number.NaN
  private lastPlayerZ = Number.NaN
  private attachedScene: THREE.Scene | null = null

  constructor(maxDist = 58) {
    this.maxDist = maxDist
    this.maxDistSq = maxDist * maxDist
    for (let i = 0; i < POOL_SIZE; i++) {
      const pl = new THREE.PointLight(0xffffff, 0, 18, 1.6)
      pl.castShadow = false
      pl.visible = true // PERMANENTLY true — never toggled!
      pl.name = `pooled_point_light_${i}`
      this.pool.push(pl)
      this.activeSlots.push(null)
      this.activeFade.push(0)
    }
  }

  /** Attaches the 6 permanent pool PointLights to the scene once at boot. */
  public attachToScene(scene: THREE.Scene): void {
    if (this.attachedScene === scene) return
    this.attachedScene = scene
    for (const pl of this.pool) {
      scene.add(pl)
    }
  }

  public addVirtualLight(desc: VirtualPointLight): void {
    this.virtualLights.push(desc)
  }

  /**
   * Absorbs all non-pool THREE.PointLights under `root` into virtual descriptors
   * and detaches the original PointLight nodes from the scene so Three.js only ever
   * sees the 6 fixed pool lights.
   */
  public absorbFromSubtree(
    root: THREE.Object3D,
    flickerPhaseByLight?: WeakMap<THREE.Object3D, number>,
    priority = 0,
  ): number {
    const toRemove: THREE.PointLight[] = []
    const poolSet = new Set<THREE.Object3D>(this.pool)

    root.traverse((obj) => {
      if ((obj as THREE.PointLight).isPointLight && !poolSet.has(obj)) {
        toRemove.push(obj as THREE.PointLight)
      }
    })

    for (const pl of toRemove) {
      pl.updateWorldMatrix(true, false)
      pl.getWorldPosition(this.tmpPos)
      const baseI = (pl.userData.baseI as number | undefined) ?? pl.intensity
      const fPhase = flickerPhaseByLight?.get(pl) ?? null
      this.virtualLights.push({
        x: this.tmpPos.x,
        y: this.tmpPos.y,
        z: this.tmpPos.z,
        color: pl.color.getHex(),
        baseIntensity: baseI,
        distance: pl.distance > 0 ? pl.distance : 18,
        decay: pl.decay,
        priority,
        flickerPhase: fPhase,
      })
      pl.parent?.remove(pl)
    }
    return toRemove.length
  }

  /**
   * Updates pool assignments (~100ms throttle or >1.5u movement) and applies
   * lightweight flicker ONLY on the <= 6 active pool slots.
   */
  public update(playerX: number, playerZ: number, nowMs: number, tSec: number, force = false): void {
    if (this.virtualLights.length === 0) return

    const movedSq = Number.isNaN(this.lastPlayerX)
      ? Infinity
      : (playerX - this.lastPlayerX) ** 2 + (playerZ - this.lastPlayerZ) ** 2

    if (force || movedSq >= 2.25 || nowMs - this.lastAssignAt >= 100) {
      this.lastAssignAt = nowMs
      this.lastPlayerX = playerX
      this.lastPlayerZ = playerZ

      const cands = this.candidatesScratch
      cands.length = 0
      for (let i = 0; i < this.virtualLights.length; i++) {
        const v = this.virtualLights[i]
        const dx = v.x - playerX
        const dz = v.z - playerZ
        const dSq = dx * dx + dz * dz
        if (dSq <= this.maxDistSq) {
          cands.push({
            entry: v,
            dist: Math.sqrt(dSq),
            score: dSq - v.priority * 100,
          })
        }
      }
      cands.sort((a, b) => a.score - b.score)

      const fadeStart = Math.max(1, this.maxDist - FADE_BAND)
      for (let i = 0; i < POOL_SIZE; i++) {
        const pl = this.pool[i]
        if (i < cands.length) {
          const { entry, dist } = cands[i]
          const fade = dist <= fadeStart ? 1 : Math.max(0, 1 - (dist - fadeStart) / FADE_BAND)
          this.activeSlots[i] = entry
          this.activeFade[i] = fade
          pl.position.set(entry.x, entry.y, entry.z)
          pl.color.setHex(entry.color)
          pl.distance = entry.distance
          pl.decay = entry.decay
          if (entry.flickerPhase === null) {
            pl.intensity = entry.baseIntensity * fade
          }
        } else {
          this.activeSlots[i] = null
          this.activeFade[i] = 0
          pl.intensity = 0 // Keep visible = true permanently!
        }
      }
    }

    // Lightweight per-frame flicker ONLY for active flickering pool slots
    for (let i = 0; i < POOL_SIZE; i++) {
      const slot = this.activeSlots[i]
      if (!slot || slot.flickerPhase === null) continue
      const ph = slot.flickerPhase
      const flicker =
        0.72 + 0.22 * Math.sin(tSec * 11 + ph) + 0.12 * Math.sin(tSec * 23.7 + ph * 1.7)
      this.pool[i].intensity = slot.baseIntensity * this.activeFade[i] * flicker
    }
  }

  public getStats(): { poolSize: number; virtualCount: number } {
    return { poolSize: POOL_SIZE, virtualCount: this.virtualLights.length }
  }

  public clear(): void {
    this.virtualLights.length = 0
    this.candidatesScratch.length = 0
    for (let i = 0; i < POOL_SIZE; i++) {
      this.activeSlots[i] = null
      this.activeFade[i] = 0
      this.pool[i].intensity = 0
    }
    this.attachedScene = null
  }
}
