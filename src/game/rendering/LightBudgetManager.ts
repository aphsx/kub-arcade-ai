import * as THREE from 'three'

export interface ManagedPointLight {
  light: THREE.PointLight
  worldX: number
  worldZ: number
  priority: number
}

/**
 * Enforces a strict GPU budget on dynamic world/citadel PointLights:
 * activates ONLY the closest `maxActive` (<= 6) lights within `maxDist` (<= 55u),
 * re-evaluating every ~200ms or whenever the player moves > 4u.
 */
export class LightBudgetManager {
  private readonly lights: ManagedPointLight[] = []
  private readonly tracked = new WeakSet<THREE.PointLight>()
  private readonly maxActive: number
  private readonly maxDistSq: number
  private readonly tmpPos = new THREE.Vector3()
  private lastCheckAt = 0
  private lastPlayerX = Number.NaN
  private lastPlayerZ = Number.NaN

  constructor(maxActive = 6, maxDist = 55) {
    this.maxActive = maxActive
    this.maxDistSq = maxDist * maxDist
  }

  public registerLight(light: THREE.PointLight, priority = 0): void {
    if (this.tracked.has(light)) return
    this.tracked.add(light)
    light.updateWorldMatrix(true, false)
    light.getWorldPosition(this.tmpPos)
    light.visible = false
    this.lights.push({
      light,
      worldX: this.tmpPos.x,
      worldZ: this.tmpPos.z,
      priority,
    })
  }

  public registerFromSubtree(root: THREE.Object3D, priority = 0): number {
    let added = 0
    root.traverse((obj) => {
      if ((obj as THREE.PointLight).isPointLight) {
        const pl = obj as THREE.PointLight
        if (!this.tracked.has(pl)) {
          this.registerLight(pl, priority)
          added += 1
        }
      }
    })
    return added
  }

  public update(playerX: number, playerZ: number, nowMs: number, force = false): void {
    if (this.lights.length === 0) return
    const movedSq =
      Number.isNaN(this.lastPlayerX)
        ? Infinity
        : (playerX - this.lastPlayerX) ** 2 + (playerZ - this.lastPlayerZ) ** 2

    if (!force && movedSq < 16 && nowMs - this.lastCheckAt < 200) {
      return
    }
    this.lastCheckAt = nowMs
    this.lastPlayerX = playerX
    this.lastPlayerZ = playerZ

    const candidates: Array<{ entry: ManagedPointLight; score: number }> = []
    for (const entry of this.lights) {
      const dx = entry.worldX - playerX
      const dz = entry.worldZ - playerZ
      const distSq = dx * dx + dz * dz
      if (distSq <= this.maxDistSq) {
        // Lower score = higher preference (priority offsets effective distance)
        candidates.push({ entry, score: distSq - entry.priority * 100 })
      } else {
        entry.light.visible = false
      }
    }

    candidates.sort((a, b) => a.score - b.score)
    for (let i = 0; i < candidates.length; i++) {
      candidates[i].entry.light.visible = i < this.maxActive
    }
  }

  public getStats(): { total: number; maxActive: number } {
    return { total: this.lights.length, maxActive: this.maxActive }
  }

  public clear(): void {
    this.lights.length = 0
  }
}
