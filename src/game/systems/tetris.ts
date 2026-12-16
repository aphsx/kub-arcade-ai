import { RARITY_ORDER } from '@/game/data/rarity'
import type { ItemInstance } from '@/game/types'

export const GRID_COLS = 8
export const GRID_ROWS = 6
export const CELL_PX = 64
export const TOTAL_CELLS = GRID_COLS * GRID_ROWS

export interface StorageTierInfo {
  level: number
  cols: number
  rows: number
  cells: number
  /** Gold cost to upgrade from this level to the next (0 if max level). */
  upgradeCost: number
  label: string
}

export const STORAGE_TIERS: StorageTierInfo[] = [
  { level: 1, cols: 8, rows: 6, cells: 48, upgradeCost: 250, label: 'หีบไม้ (8×6)' },
  { level: 2, cols: 8, rows: 8, cells: 64, upgradeCost: 600, label: 'หีบเสริมเหล็ก (8×8)' },
  { level: 3, cols: 8, rows: 10, cells: 80, upgradeCost: 1200, label: 'คลังศิลารูน (8×10)' },
  { level: 4, cols: 10, rows: 10, cells: 100, upgradeCost: 0, label: 'คลังหลวงมิธริล (10×10)' },
]

export function getStorageTier(level: number): StorageTierInfo {
  const clamped = Math.max(1, Math.min(STORAGE_TIERS.length, Math.floor(level) || 1))
  return STORAGE_TIERS[clamped - 1]
}

export interface GridDims {
  w: number
  h: number
}

export interface GridSpot {
  gx: number
  gy: number
  rotated: boolean
}

export interface AddGridResult {
  ok: boolean
  stacked?: boolean
  reason?: 'invalid' | 'full'
  item?: ItemInstance
}

export function getDims(
  item: Pick<ItemInstance, 'w' | 'h' | 'rotated'> | null | undefined,
  rotated?: boolean,
): GridDims {
  if (!item) return { w: 1, h: 1 }
  const isRot = rotated === undefined ? Boolean(item.rotated) : Boolean(rotated)
  const baseW = Math.max(1, Math.floor(item.w) || 1)
  const baseH = Math.max(1, Math.floor(item.h) || 1)
  return isRot ? { w: baseH, h: baseW } : { w: baseW, h: baseH }
}

export function canPlace(
  gridItems: ItemInstance[],
  item: Pick<ItemInstance, 'uid' | 'w' | 'h' | 'rotated'>,
  gx: number,
  gy: number,
  rotated?: boolean,
  ignoreUid?: string | null,
  cols = GRID_COLS,
  rows = GRID_ROWS,
): boolean {
  const x = Math.floor(gx)
  const y = Math.floor(gy)
  const dims = getDims(item, rotated)

  if (x < 0 || y < 0 || x + dims.w > cols || y + dims.h > rows) {
    return false
  }

  for (const other of gridItems) {
    if (!other || other === item) continue
    if (ignoreUid != null && other.uid === ignoreUid) continue

    const od = getDims(other, other.rotated)
    const overlaps =
      x < other.gx + od.w &&
      x + dims.w > other.gx &&
      y < other.gy + od.h &&
      y + dims.h > other.gy

    if (overlaps) return false
  }
  return true
}

export function findFreeSpot(
  gridItems: ItemInstance[],
  item: Pick<ItemInstance, 'uid' | 'w' | 'h' | 'rotated'>,
  cols = GRID_COLS,
  rows = GRID_ROWS,
): GridSpot | null {
  const baseW = Math.max(1, Math.floor(item.w) || 1)
  const baseH = Math.max(1, Math.floor(item.h) || 1)
  const rotations = baseW !== baseH ? [false, true] : [false]

  for (const rot of rotations) {
    const dims = getDims(item, rot)
    for (let gy = 0; gy <= rows - dims.h; gy++) {
      for (let gx = 0; gx <= cols - dims.w; gx++) {
        if (canPlace(gridItems, item, gx, gy, rot, item.uid, cols, rows)) {
          return { gx, gy, rotated: rot }
        }
      }
    }
  }
  return null
}

export function addItemToGrid(
  gridItems: ItemInstance[],
  item: ItemInstance,
  cols = GRID_COLS,
  rows = GRID_ROWS,
): AddGridResult {
  if (!Array.isArray(gridItems) || !item) {
    return { ok: false, reason: 'invalid' }
  }

  if (item.stackable) {
    let addQty = Math.max(1, Math.floor(item.qty) || 1)
    for (const existing of gridItems) {
      if (!existing || !existing.stackable) continue
      if (existing.templateId && existing.templateId === item.templateId) {
        const maxStack = existing.maxStack || item.maxStack || 99
        const curQty = Math.max(1, Math.floor(existing.qty) || 1)
        if (curQty < maxStack) {
          const room = maxStack - curQty
          if (addQty <= room) {
            existing.qty = curQty + addQty
            return { ok: true, stacked: true, item: existing }
          }
          existing.qty = maxStack
          addQty -= room
          item.qty = addQty
        }
      }
    }
  }

  const spot = findFreeSpot(gridItems, item, cols, rows)
  if (!spot) {
    return { ok: false, reason: 'full' }
  }

  item.gx = spot.gx
  item.gy = spot.gy
  item.rotated = spot.rotated
  gridItems.push(item)
  return { ok: true, stacked: false, item }
}

export function autoPackGrid(
  gridItems: ItemInstance[],
  cols = GRID_COLS,
  rows = GRID_ROWS,
): boolean {
  if (!Array.isArray(gridItems) || gridItems.length === 0) return true

  const sorted = gridItems.slice().sort((a, b) => {
    const areaA = (a.w || 1) * (a.h || 1)
    const areaB = (b.w || 1) * (b.h || 1)
    if (areaB !== areaA) return areaB - areaA

    const rarA = RARITY_ORDER[a.rarity] || 1
    const rarB = RARITY_ORDER[b.rarity] || 1
    if (rarB !== rarA) return rarB - rarA

    const maxSideA = Math.max(a.w || 1, a.h || 1)
    const maxSideB = Math.max(b.w || 1, b.h || 1)
    if (maxSideB !== maxSideA) return maxSideB - maxSideA

    return String(a.name || '').localeCompare(String(b.name || ''))
  })

  const placed: ItemInstance[] = []
  const assignments: Array<{ item: ItemInstance; spot: GridSpot }> = []

  for (const item of sorted) {
    const probe: ItemInstance = { ...item, rotated: false }
    const spot = findFreeSpot(placed, probe, cols, rows)
    if (!spot) return false
    probe.gx = spot.gx
    probe.gy = spot.gy
    probe.rotated = spot.rotated
    placed.push(probe)
    assignments.push({ item, spot })
  }

  for (const { item, spot } of assignments) {
    item.gx = spot.gx
    item.gy = spot.gy
    item.rotated = spot.rotated
  }
  return true
}

export function countUsedCells(gridItems: ItemInstance[]): number {
  if (!Array.isArray(gridItems)) return 0
  return gridItems.reduce(
    (sum, it) => sum + Math.max(1, Math.floor(it.w) || 1) * Math.max(1, Math.floor(it.h) || 1),
    0,
  )
}
