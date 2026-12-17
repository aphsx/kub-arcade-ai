import * as THREE from 'three'
import type { EnemyEntity } from '@/game/types'

export const CHUNK_SIZE = 80
export const CHUNK_GRID_HALF = 3 // 7x7 grid (-3..+3) = 560x560 world coverage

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

export function worldToChunk(x: number, z: number): { cx: number; cz: number } {
  return {
    cx: Math.max(-CHUNK_GRID_HALF, Math.min(CHUNK_GRID_HALF, Math.floor((x + CHUNK_SIZE * 0.5) / CHUNK_SIZE))),
    cz: Math.max(-CHUNK_GRID_HALF, Math.min(CHUNK_GRID_HALF, Math.floor((z + CHUNK_SIZE * 0.5) / CHUNK_SIZE))),
  }
}

/**
 * 7x7 spatial chunk manager (80x80 units per chunk).
 * Controls chunk visibility culling (3x3 normal, 5x5 when zoomed out > 22)
 * and chunk-based enemy sleep/wake gating.
 */
export class ChunkManager {
  private readonly chunks = new Map<string, ChunkRecord>()
  private lastPlayerCx = Number.NaN
  private lastPlayerCz = Number.NaN
  private lastRadius = -1

  constructor() {
    for (let cz = -CHUNK_GRID_HALF; cz <= CHUNK_GRID_HALF; cz++) {
      for (let cx = -CHUNK_GRID_HALF; cx <= CHUNK_GRID_HALF; cx++) {
        const key = chunkKey(cx, cz)
        this.chunks.set(key, {
          key,
          cx,
          cz,
          centerX: cx * CHUNK_SIZE,
          centerZ: cz * CHUNK_SIZE,
          active: true,
          group: null,
        })
      }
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
  public updateActiveChunks(playerX: number, playerZ: number, cameraZoom = 20): boolean {
    const { cx, cz } = worldToChunk(playerX, playerZ)
    const radius = cameraZoom > 22 ? 2 : 1 // 5x5 when zoomed out, 3x3 normally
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
