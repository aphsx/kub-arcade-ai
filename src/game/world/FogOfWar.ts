import * as THREE from 'three'
import { TOWN_CENTER, WORLD_HALF } from '@/game/data/zones'

export const FOG_GRID_SIZE = 128
const TOTAL_CELLS = FOG_GRID_SIZE * FOG_GRID_SIZE
const WORLD_SPAN = WORLD_HALF * 2
const STORAGE_PREFIX = 'vr_fog_v1_'

/**
 * Path-of-Exile-style persistent Fog of War.
 * Tracks a 128x128 visibility grid (0 = shrouded darkness, 255 = fully explored)
 * and maintains a lazily-updated offscreen canvas so minimap & world atlas
 * incur zero per-frame pixel-loop overhead.
 */
export class FogOfWar {
  private readonly cells = new Uint8Array(TOTAL_CELLS)
  private canvas: HTMLCanvasElement | null = null
  private imageData: ImageData | null = null
  private threeTex: THREE.DataTexture | null = null
  private threeTexData: Uint8Array | null = null
  private canvasDirty = true
  private texDirty = true
  private storageDirty = false
  private exploredCount = 0
  private lastSaveAt = 0
  private fullBright = false
  private storageKey = `${STORAGE_PREFIX}guest`

  constructor() {
    this.reset()
  }

  public reset(): void {
    this.cells.fill(0)
    this.exploredCount = 0
    this.canvasDirty = true
    this.texDirty = true
    this.storageDirty = false
    // Sunhaven Citadel starts revealed so the safe town is always visible
    this.reveal(TOWN_CENTER.x, TOWN_CENTER.z, 40, false)
  }

  public bindAccount(walletAddress: string | null): void {
    const nextKey = `${STORAGE_PREFIX}${(walletAddress || 'guest').toLowerCase()}`
    if (nextKey === this.storageKey) return
    if (this.storageDirty) this.saveToStorage(true)
    this.storageKey = nextKey
    this.loadFromStorage()
  }

  public loadFromStorage(): void {
    this.reset()
    if (typeof window === 'undefined') return
    try {
      const raw = window.localStorage.getItem(this.storageKey)
      if (!raw) return
      const bin = window.atob(raw)
      const expectedBytes = TOTAL_CELLS >> 3
      if (bin.length !== expectedBytes) return
      let count = 0
      for (let byteIdx = 0; byteIdx < expectedBytes; byteIdx++) {
        const b = bin.charCodeAt(byteIdx)
        if (b === 0) continue
        const base = byteIdx << 3
        for (let bit = 0; bit < 8; bit++) {
          if ((b & (1 << bit)) !== 0) {
            this.cells[base + bit] = 255
            count++
          }
        }
      }
      this.exploredCount = count
      // Ensure town is always revealed
      this.reveal(TOWN_CENTER.x, TOWN_CENTER.z, 40, false)
      this.canvasDirty = true
      this.texDirty = true
      this.storageDirty = false
    } catch {
      // Ignore malformed storage data
    }
  }

  public saveToStorage(force = false): void {
    if (typeof window === 'undefined') return
    if (!this.storageDirty) return
    const now = Date.now()
    if (!force && now - this.lastSaveAt < 4500) return
    this.lastSaveAt = now
    this.storageDirty = false
    try {
      const byteLen = TOTAL_CELLS >> 3
      const bytes = new Uint8Array(byteLen)
      for (let i = 0; i < TOTAL_CELLS; i++) {
        if (this.cells[i] >= 96) {
          bytes[i >> 3] |= 1 << (i & 7)
        }
      }
      let bin = ''
      for (let i = 0; i < byteLen; i++) {
        bin += String.fromCharCode(bytes[i])
      }
      window.localStorage.setItem(this.storageKey, window.btoa(bin))
    } catch {
      // Ignore quota / storage errors
    }
  }

  /** Reveals a soft-edged circular region around world position (wx, wz). */
  public reveal(wx: number, wz: number, radius = 19, markStorageDirty = true): boolean {
    const cx = ((wx + WORLD_HALF) / WORLD_SPAN) * FOG_GRID_SIZE
    const cy = ((wz + WORLD_HALF) / WORLD_SPAN) * FOG_GRID_SIZE
    const cellRadius = (radius / WORLD_SPAN) * FOG_GRID_SIZE
    const innerRadius = cellRadius * 0.56
    const featherSpan = Math.max(0.5, cellRadius - innerRadius)

    const minX = Math.max(0, Math.floor(cx - cellRadius))
    const maxX = Math.min(FOG_GRID_SIZE - 1, Math.ceil(cx + cellRadius))
    const minY = Math.max(0, Math.floor(cy - cellRadius))
    const maxY = Math.min(FOG_GRID_SIZE - 1, Math.ceil(cy + cellRadius))

    let changed = false
    for (let y = minY; y <= maxY; y++) {
      const dy = y + 0.5 - cy
      const rowOffset = y * FOG_GRID_SIZE
      for (let x = minX; x <= maxX; x++) {
        const dx = x + 0.5 - cx
        const dist = Math.hypot(dx, dy)
        if (dist > cellRadius) continue
        const nextVal =
          dist <= innerRadius
            ? 255
            : Math.round(255 * Math.max(0, 1 - (dist - innerRadius) / featherSpan))
        const idx = rowOffset + x
        const prev = this.cells[idx]
        if (nextVal > prev) {
          if (prev < 96 && nextVal >= 96) {
            this.exploredCount++
          }
          this.cells[idx] = nextVal
          changed = true
        }
      }
    }

    if (changed) {
      this.canvasDirty = true
      this.texDirty = true
      if (markStorageDirty) this.storageDirty = true
    }
    return changed
  }

  /** Temporarily renders the entire map fully bright without overwriting saved exploration. */
  public setFullBright(enabled: boolean): void {
    if (this.fullBright === enabled) return
    this.fullBright = enabled
    this.canvasDirty = true
    this.texDirty = true
    this.syncThreeTexture()
  }

  /** Returns true if world position (wx, wz) has been uncovered past the fog threshold. */
  public isExplored(wx: number, wz: number, threshold = 72): boolean {
    if (this.fullBright) return true
    const gx = Math.floor(((wx + WORLD_HALF) / WORLD_SPAN) * FOG_GRID_SIZE)
    const gy = Math.floor(((wz + WORLD_HALF) / WORLD_SPAN) * FOG_GRID_SIZE)
    if (gx < 0 || gx >= FOG_GRID_SIZE || gy < 0 || gy >= FOG_GRID_SIZE) return false
    return this.cells[gy * FOG_GRID_SIZE + gx] >= threshold
  }

  public getExploredPercent(): number {
    return Math.min(100, Math.round((this.exploredCount / TOTAL_CELLS) * 100))
  }

  /**
   * Returns a cached 128x128 dark-shroud canvas (alpha = 0 where explored,
   * deep POE charcoal-black where unexplored). Only repaints when new cells are uncovered.
   */
  public getFogCanvas(): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null
    if (!this.canvas) {
      this.canvas = document.createElement('canvas')
      this.canvas.width = FOG_GRID_SIZE
      this.canvas.height = FOG_GRID_SIZE
    }
    if (!this.canvasDirty) return this.canvas

    const ctx = this.canvas.getContext('2d')
    if (!ctx) return this.canvas
    if (!this.imageData) {
      this.imageData = ctx.createImageData(FOG_GRID_SIZE, FOG_GRID_SIZE)
    }

    const data = this.imageData.data
    // Deep POE-style dark shroud (#090b10, max alpha ~91% so unexplored areas feel dark & mysterious)
    for (let i = 0; i < TOTAL_CELLS; i++) {
      const p = i * 4
      const v = this.fullBright ? 255 : this.cells[i]
      data[p] = 9
      data[p + 1] = 11
      data[p + 2] = 16
      data[p + 3] = v >= 255 ? 0 : Math.round((1 - v / 255) * 234)
    }
    ctx.putImageData(this.imageData, 0, 0)
    this.canvasDirty = false
    return this.canvas
  }

  /**
   * Returns a GPU-smoothed 128x128 RGBA DataTexture (R = visibility 0..1)
   * shared by the 3D terrain shader and floating 3D mist veil.
   */
  public getThreeTexture(): THREE.DataTexture {
    if (!this.threeTex) {
      const buf = new Uint8Array(TOTAL_CELLS * 4)
      const tex = new THREE.DataTexture(buf, FOG_GRID_SIZE, FOG_GRID_SIZE, THREE.RGBAFormat)
      tex.magFilter = THREE.LinearFilter
      tex.minFilter = THREE.LinearFilter
      tex.wrapS = THREE.ClampToEdgeWrapping
      tex.wrapT = THREE.ClampToEdgeWrapping
      tex.flipY = false
      tex.generateMipmaps = false
      this.threeTexData = buf
      this.threeTex = tex
      this.texDirty = true
    }
    this.syncThreeTexture()
    return this.threeTex
  }

  public syncThreeTexture(): void {
    if (!this.texDirty || !this.threeTex || !this.threeTexData) return
    const buf = this.threeTexData
    for (let i = 0; i < TOTAL_CELLS; i++) {
      const v = this.fullBright ? 255 : this.cells[i]
      const p = i * 4
      buf[p] = v
      buf[p + 1] = v
      buf[p + 2] = v
      buf[p + 3] = 255
    }
    this.threeTex.needsUpdate = true
    this.texDirty = false
  }

  public dispose(): void {
    if (this.threeTex) {
      this.threeTex.dispose()
      this.threeTex = null
      this.threeTexData = null
    }
  }
}
