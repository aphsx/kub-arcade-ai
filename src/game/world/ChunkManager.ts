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

export interface CullableLandmark {
  group: THREE.Object3D
  centerX: number
  centerZ: number
  cullRadiusSq: number
}

export type LazyTerrainChunkBuilder = (cx: number, cz: number) => THREE.Mesh | null

/**
 * 12x12 spatial chunk manager (80x80 units per chunk = 960x960 world).
 * Enforces strict 3x3 active rendered chunks at default zoom (widens to 5x5 only if cameraZoom > 34),
 * lazy on-demand terrain chunk mesh construction, coarse landmark distance culling,
 * and chunk-based enemy sleep/wake gating.
 */
export class ChunkManager {
  private readonly chunks = new Map<string, ChunkRecord>()
  private readonly builtTerrainChunks = new Set<string>()
  private readonly pendingTerrainQueue: Array<{ cx: number; cz: number }> = []
  private readonly cullableLandmarks: CullableLandmark[] = []
  private terrainScene: THREE.Scene | null = null
  private lazyTerrainBuilder: LazyTerrainChunkBuilder | null = null
  private lastPlayerCx = Number.NaN
  private lastPlayerCz = Number.NaN
  private lastRadius = -1
  private lastCullX = Number.NaN
  private lastCullZ = Number.NaN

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
    if (rec.group && rec.group !== group) {
      rec.group.add(group)
      return
    }
    rec.group = group
    group.visible = rec.active
  }

  public getChunk(cx: number, cz: number): ChunkRecord | undefined {
    return this.chunks.get(chunkKey(cx, cz))
  }

  public getAllChunks(): IterableIterator<ChunkRecord> {
    return this.chunks.values()
  }

  public registerLazyTerrainBuilder(
    scene: THREE.Scene,
    builder: LazyTerrainChunkBuilder,
    alreadyBuiltKeys?: Iterable<string>,
  ): void {
    this.terrainScene = scene
    this.lazyTerrainBuilder = builder
    this.builtTerrainChunks.clear()
    this.pendingTerrainQueue.length = 0
    if (alreadyBuiltKeys) {
      for (const k of alreadyBuiltKeys) this.builtTerrainChunks.add(k)
    }
    // Sort remaining chunks nearest-to-origin first for smooth background trickle
    const remaining: Array<{ cx: number; cz: number; distSq: number }> = []
    for (let cz = CHUNK_MIN; cz <= CHUNK_MAX; cz++) {
      for (let cx = CHUNK_MIN; cx <= CHUNK_MAX; cx++) {
        const k = chunkKey(cx, cz)
        if (!this.builtTerrainChunks.has(k)) {
          remaining.push({ cx, cz, distSq: cx * cx + cz * cz })
        }
      }
    }
    remaining.sort((a, b) => a.distSq - b.distSq)
    for (const item of remaining) {
      this.pendingTerrainQueue.push({ cx: item.cx, cz: item.cz })
    }
  }

  public ensureChunkTerrain(cx: number, cz: number): void {
    if (!this.lazyTerrainBuilder || !this.terrainScene) return
    const key = chunkKey(cx, cz)
    if (this.builtTerrainChunks.has(key)) return
    this.builtTerrainChunks.add(key)
    const mesh = this.lazyTerrainBuilder(cx, cz)
    if (!mesh) return
    // Terrain never moves: compose its matrix once instead of every frame (hidden chunks included)
    mesh.updateMatrix()
    mesh.matrixAutoUpdate = false
    const g = this.getOrCreateChunkGroup(this.terrainScene, cx, cz)
    if (g) g.add(mesh)
    else this.terrainScene.add(mesh)
  }

  /** Builds up to `maxCount` unbuilt terrain chunks during idle frames. Returns remaining count. */
  public trickleBuildPendingTerrain(maxCount = 2): number {
    if (!this.lazyTerrainBuilder || !this.terrainScene) return 0
    let built = 0
    while (built < maxCount && this.pendingTerrainQueue.length > 0) {
      const next = this.pendingTerrainQueue.shift()!
      const key = chunkKey(next.cx, next.cz)
      if (this.builtTerrainChunks.has(key)) continue
      this.ensureChunkTerrain(next.cx, next.cz)
      built += 1
    }
    return this.pendingTerrainQueue.length
  }

  public getBuiltTerrainChunkCount(): number {
    return this.builtTerrainChunks.size
  }

  public registerCullableGroup(
    group: THREE.Object3D,
    centerX: number,
    centerZ: number,
    cullRadius: number,
  ): void {
    this.cullableLandmarks.push({
      group,
      centerX,
      centerZ,
      cullRadiusSq: cullRadius * cullRadius,
    })
  }

  public getCullableGroupCount(): number {
    return this.cullableLandmarks.length
  }

  /**
   * Updates active flags, lazy chunk terrain, coarse landmark culling, and group visibility around the player.
   * Uses ~7u chunk-border hysteresis so walking along a chunk edge never oscillates chunks on/off.
   * Returns true if the active chunk set changed this frame.
   */
  public updateActiveChunks(playerX: number, playerZ: number, cameraZoom = 26): boolean {
    // Update coarse landmark culling whenever player moves > 6u
    if (
      this.cullableLandmarks.length > 0 &&
      (Number.isNaN(this.lastCullX) ||
        (playerX - this.lastCullX) ** 2 + (playerZ - this.lastCullZ) ** 2 > 36)
    ) {
      this.lastCullX = playerX
      this.lastCullZ = playerZ
      for (const lm of this.cullableLandmarks) {
        const dx = playerX - lm.centerX
        const dz = playerZ - lm.centerZ
        lm.group.visible = dx * dx + dz * dz <= lm.cullRadiusSq
      }
    }

    const radius = cameraZoom > 34 ? 2 : 1 // Strict 3x3 at default zoom; 5x5 only when zoomed out > 34
    const raw = worldToChunk(playerX, playerZ)
    let cx = raw.cx
    let cz = raw.cz

    // Border hysteresis (~7u margin) prevents oscillation when walking along a chunk boundary
    if (!Number.isNaN(this.lastPlayerCx) && radius === this.lastRadius) {
      const HYST = 7
      const prevCenterX = chunkCenter(this.lastPlayerCx)
      const prevCenterZ = chunkCenter(this.lastPlayerCz)
      const halfChunk = CHUNK_SIZE * 0.5
      if (Math.abs(playerX - prevCenterX) < halfChunk + HYST) {
        cx = this.lastPlayerCx
      }
      if (Math.abs(playerZ - prevCenterZ) < halfChunk + HYST) {
        cz = this.lastPlayerCz
      }
    }

    if (cx === this.lastPlayerCx && cz === this.lastPlayerCz && radius === this.lastRadius) {
      return false
    }
    this.lastPlayerCx = cx
    this.lastPlayerCz = cz
    this.lastRadius = radius

    for (const rec of this.chunks.values()) {
      const active = Math.abs(rec.cx - cx) <= radius && Math.abs(rec.cz - cz) <= radius
      if (active) {
        this.ensureChunkTerrain(rec.cx, rec.cz)
      }
      rec.active = active
      if (rec.group) {
        rec.group.visible = active
      }
    }
    return true
  }

  public getCullableLandmarks(): readonly CullableLandmark[] {
    return this.cullableLandmarks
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
