export interface SpatialPoint {
  x: number
  z: number
  r?: number
}

/**
 * O(1) 2D Spatial Hash Grid (8x8 world-unit cells) replacing linear O(N) obstacle/enemy scans.
 */
export class SpatialHashGrid<T extends SpatialPoint> {
  private readonly cellSize: number
  private readonly cells = new Map<string, T[]>()

  constructor(cellSize = 8) {
    this.cellSize = cellSize
  }

  private key(cx: number, cz: number): string {
    return `${cx},${cz}`
  }

  public clear(): void {
    this.cells.clear()
  }

  public insert(item: T): void {
    const r = item.r ?? 0
    const minX = Math.floor((item.x - r) / this.cellSize)
    const maxX = Math.floor((item.x + r) / this.cellSize)
    const minZ = Math.floor((item.z - r) / this.cellSize)
    const maxZ = Math.floor((item.z + r) / this.cellSize)

    for (let cx = minX; cx <= maxX; cx++) {
      for (let cz = minZ; cz <= maxZ; cz++) {
        const k = this.key(cx, cz)
        let bucket = this.cells.get(k)
        if (!bucket) {
          bucket = []
          this.cells.set(k, bucket)
        }
        bucket.push(item)
      }
    }
  }

  /**
   * Returns all items in cells overlapping the bounding box around (x, z, radius).
   * Uses a Set only when radius spans multiple cells to avoid duplicate checks.
   */
  public queryRadius(x: number, z: number, radius: number): T[] {
    const minX = Math.floor((x - radius) / this.cellSize)
    const maxX = Math.floor((x + radius) / this.cellSize)
    const minZ = Math.floor((z - radius) / this.cellSize)
    const maxZ = Math.floor((z + radius) / this.cellSize)

    if (minX === maxX && minZ === maxZ) {
      return this.cells.get(this.key(minX, minZ)) ?? []
    }

    const seen = new Set<T>()
    const result: T[] = []
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cz = minZ; cz <= maxZ; cz++) {
        const bucket = this.cells.get(this.key(cx, cz))
        if (!bucket) continue
        for (let i = 0; i < bucket.length; i++) {
          const it = bucket[i]
          if (!seen.has(it)) {
            seen.add(it)
            result.push(it)
          }
        }
      }
    }
    return result
  }
}
