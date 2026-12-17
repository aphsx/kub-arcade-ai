import * as THREE from 'three'
import type { EnemyEntity } from '@/game/types'

export const CHUNK_SIZE = 80
export const CHUNK_COUNT = 12
export const CHUNK_MIN = -6 // 12x12 grid (-6..+5) = 960x960 world coverage (-480..+480)
export const CHUNK_MAX = 5

export interface ChunkRecord {
  key: string
  cx: number
  cz: number
  centerX: number
  centerZ: number
  active: boolean
  group: THREE.Group | null
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`
}

export function chunkCenter(c: number): number {
  return (c + 0.5) * CHUNK_SIZE
}

export function worldToChunk(x: number, z: number): { cx: number; cz: number } {
  return {
    cx: Math.max(CHUNK_MIN, Math.min(CHUNK_MAX, Math.floor(x / CHUNK_SIZE))),
    cz: Math.max(CHUNK_MIN, Math.min(CHUNK_MAX, Math.floor(z / CHUNK_SIZE))),
  }
}

/**
 * 12x12 spatial chunk manager (80x80 units per chunk = 960x960 world).
 * Enforces strict 3x3 active rendered chunks at default zoom (widens to 5x5 only if cameraZoom > 34)
 * and chunk-based enemy sleep/wake gating.
 */
export class ChunkManager {
  private readonly chunks = new Map<string, ChunkRecord>()
  private lastPlayerCx = Number.NaN
  private lastPlayerCz = Number.NaN
  private lastRadius = -1

  constructor() {
    for (let cz = CHUNK_MIN; cz <= CHUNK_MAX; cz++) {
      for (let cx = CHUNK_MIN; cx <= CHUNK_MAX; cx++) {
        const key = chunkKey(cx, cz)
        this.chunks.set(key, {
          key,
          cx,
          cz,
          centerX: chunkCenter(cx),
          centerZ: chunkCenter(cz),
          active: true,
          group: null,
        })
      }
    }
  }

  public getOrCreateChunkGroup(scene: THREE.Scene, cx: number, cz: number): THREE.Group | null {
    const rec = this.chunks.get(chunkKey(cx, cz))
    if (!rec) return null
    if (!rec.group) {
      const g = new THREE.Group()
      g.name = `chunk_${rec.key}`
      g.visible = rec.active
      scene.add(g)
      rec.group = g
    }
    return rec.group
  }

  public attachObjectToChunk(scene: THREE.Scene, obj: THREE.Object3D, x: number, z: number): void {
    const { cx, cz } = worldToChunk(x, z)
    const group = this.getOrCreateChunkGroup(scene, cx, cz)
    if (group) {
      group.add(obj)
    } else {
      scene.add(obj)
    }
  }

  public attachChunkGroup(cx: number, cz: number, group: THREE.Group): void {
    const rec = this.chunks.get(chunkKey(cx, cz))
    if (!rec) return
    rec.group = group
    group.visible = rec.active
  }

  public getChunk(cx: number, cz: number): ChunkRecord | undefined {
    return this.chunks.get(chunkKey(cx, cz))
  }

  public getAllChunks(): IterableIterator<ChunkRecord> {
    return this.chunks.values()
  }

  /**
   * Updates active flags and group visibility around the player.
   * Returns true if the active chunk set changed this frame.
   */
  public updateActiveChunks(playerX: number, playerZ: number, cameraZoom = 26): boolean {
    const { cx, cz } = worldToChunk(playerX, playerZ)
    const radius = cameraZoom > 34 ? 2 : 1 // Strict 3x3 at default zoom; 5x5 only when zoomed out > 34
    if (cx === this.lastPlayerCx && cz === this.lastPlayerCz && radius === this.lastRadius) {
      return false
    }
    this.lastPlayerCx = cx
    this.lastPlayerCz = cz
    this.lastRadius = radius

    for (const rec of this.chunks.values()) {
      const active = Math.abs(rec.cx - cx) <= radius && Math.abs(rec.cz - cz) <= radius
      rec.active = active
      if (rec.group) {
        rec.group.visible = active
      }
    }
    return true
  }

  public isWorldPointActive(x: number, z: number): boolean {
    const { cx, cz } = worldToChunk(x, z)
    return this.chunks.get(chunkKey(cx, cz))?.active ?? false
  }

  /**
   * Determines whether an enemy should run full AI/physics this frame.
   * Keeps bosses, active combat mobs, and mobs within active chunks / wakeRadius awake.
   */
  public isEnemyAwake(e: EnemyEntity, playerX: number, playerZ: number, wakeRadius = 95): boolean {
    if (e.role === 'boss' || e.isRift || e.isEvent) return true
    if (e.aiState === 'chase' || e.aiState === 'attack' || e.aiState === 'windup' || e.aiState === 'return') {
      return true
    }
    const dx = playerX - e.x
    const dz = playerZ - e.z
    if (dx * dx + dz * dz <= wakeRadius * wakeRadius) return true
    return this.isWorldPointActive(e.x, e.z)
  }
}
