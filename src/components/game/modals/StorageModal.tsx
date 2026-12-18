'use client'

import {
  ArrowLeft,
  ArrowRight,
  Coins,
  Home,
  PackageCheck,
  Sparkles,
  Store,
  TrendingUp,
  Warehouse,
} from 'lucide-react'
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { npcSalvageGold } from '@/config/economy'
import { ItemIcon } from '@/components/game/ItemIcon'
import { ITEM_TEMPLATES } from '@/game/data/catalog'
import { RARITY_STYLE } from '@/game/data/rarity'
import { formatItemSpecLine } from '@/game/systems/stats'
import {
  canPlace,
  countUsedCells,
  getDims,
  getStorageTier,
  GRID_COLS,
  GRID_ROWS,
  STORAGE_TIERS,
  TOTAL_CELLS,
} from '@/game/systems/tetris'
import type { GameUISnapshot, ItemCategory, ItemInstance } from '@/game/types'
import { ModalFrame } from './ModalFrame'

interface StorageModalProps {
  open: boolean
  snapshot: GameUISnapshot
  onClose: () => void
  onDepositItem: (uid: string, gx?: number, gy?: number, rotated?: boolean) => void
  onWithdrawItem: (uid: string, gx?: number, gy?: number, rotated?: boolean) => void
  onMovePackItem?: (uid: string, gx: number, gy: number, rotated: boolean) => void
  onMoveStorageItem?: (uid: string, gx: number, gy: number, rotated: boolean) => void
  onDepositAll: (keepConsumables: boolean) => void
  onDepositAllMaterials?: () => void
  onWithdrawAll: () => void
  onAutoPackPack: () => void
  onAutoPackStorage: () => void
  onUpgradeStorage: () => void
  onRestAtHome: () => void
  onDepositGold: (amount: number) => void
  onWithdrawGold: (amount: number) => void
  onSalvageItem?: (uid: string) => void
  onSellItem?: (uid: string) => void
}

type StorageFilter = 'all' | 'weapon' | 'armor' | 'consumable' | 'goods'

const FILTER_OPTIONS: Array<{ id: StorageFilter; label: string }> = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'weapon', label: 'อาวุธ' },
  { id: 'armor', label: 'เกราะ/ประดับ' },
  { id: 'consumable', label: 'ยา' },
  { id: 'goods', label: 'ของฟาร์ม' },
]

function matchesFilter(item: ItemInstance, filter: StorageFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'armor') {
    return (
      item.category === 'armor' ||
      item.category === 'offhand' ||
      item.category === 'accessory'
    )
  }
  return item.category === (filter as ItemCategory)
}

function formatRestTime(sec: number): string {
  const s = Math.max(0, Math.ceil(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${r.toString().padStart(2, '0')}`
}

interface DragState {
  source: 'pack' | 'storage'
  item: ItemInstance
  rotated: boolean
  startX: number
  startY: number
  curX: number
  curY: number
  active: boolean
  cellW: number
  cellH: number
  targetBoard: 'pack' | 'storage' | null
  targetGx: number
  targetGy: number
  targetValid: boolean
}

interface GridBoardProps {
  boardRef: RefObject<HTMLDivElement | null>
  items: ItemInstance[]
  cols: number
  rows: number
  selectedUid: string | null
  draggingUid: string | null
  dropPreview: { gx: number; gy: number; w: number; h: number; valid: boolean } | null
  filter?: StorageFilter
  emptyText: string
  onSelect: (uid: string) => void
  onDoubleClickItem: (uid: string) => void
  onStartDrag: (item: ItemInstance, e: React.PointerEvent) => void
}

function TetrisReadoutGrid({
  boardRef,
  items,
  cols,
  rows,
  selectedUid,
  draggingUid,
  dropPreview,
  filter = 'all',
  emptyText,
  onSelect,
  onDoubleClickItem,
  onStartDrag,
}: GridBoardProps) {
  return (
    <div className="w-full">
      <div
        ref={boardRef}
        style={{
          aspectRatio: `${cols} / ${rows}`,
          touchAction: 'none',
        }}
        className="relative w-full select-none rounded-[9px] border-[3px] border-[#161820] bg-[#1f232d] shadow-[inset_0_4px_10px_rgba(0,0,0,0.55)] overflow-hidden"
      >
        {/* Background grid cells */}
        <div
          className="absolute inset-0 grid pointer-events-none"
          style={{
            gridTemplateColumns: `repeat(${cols}, 1fr)`,
            gridTemplateRows: `repeat(${rows}, 1fr)`,
          }}
        >
          {Array.from({ length: cols * rows }).map((_, idx) => (
            <div
              key={idx}
              className="border border-[#161820]/65 bg-[#252a36]/75 shadow-[inset_0_2px_4px_rgba(0,0,0,0.35)]"
            />
          ))}
        </div>

        {/* Live Drop Preview Highlight */}
        {dropPreview && (
          <div
            style={{
              left: `${(dropPreview.gx / cols) * 100}%`,
              top: `${(dropPreview.gy / rows) * 100}%`,
              width: `${(dropPreview.w / cols) * 100}%`,
              height: `${(dropPreview.h / rows) * 100}%`,
            }}
            className={`pointer-events-none absolute z-30 rounded-[6px] border-2 transition-[left,top] duration-75 ${
              dropPreview.valid
                ? 'border-[#4ade80] bg-[#22c55e]/30'
                : 'border-[#fb7185] bg-[#ef4444]/30'
            }`}
          />
        )}

        {items.length === 0 && !dropPreview && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-bold text-[#9aa5bd]">
            {emptyText}
          </div>
        )}

        <div className="absolute inset-0">
          {items.map((item) => {
            const dims = getDims(item, item.rotated)
            const rStyle = RARITY_STYLE[item.rarity] || RARITY_STYLE.common
            const isSelected = selectedUid === item.uid
            const isDragging = draggingUid === item.uid
            const dimmed = !matchesFilter(item, filter)
            const large = dims.w >= 2 && dims.h >= 2

            return (
              <button
                key={item.uid}
                type="button"
                onPointerDown={(e) => {
                  if (e.button !== 0) return
                  onStartDrag(item, e)
                }}
                onClick={() => onSelect(item.uid)}
                onDoubleClick={() => onDoubleClickItem(item.uid)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  onDoubleClickItem(item.uid)
                }}
                title={`${item.name}${item.plus > 0 ? ` +${item.plus}` : ''} — ลากวางเพื่อย้ายช่อง/ข้ามคลัง (กด R หมุน) หรือดับเบิลคลิกเพื่อย้ายทันที`}
                style={{
                  left: `${(item.gx / cols) * 100}%`,
                  top: `${(item.gy / rows) * 100}%`,
                  width: `${(dims.w / cols) * 100}%`,
                  height: `${(dims.h / rows) * 100}%`,
                }}
                className={`absolute p-[2px] select-none cursor-grab active:cursor-grabbing transition-[filter,opacity] ${
                  isDragging ? 'opacity-25' : dimmed ? 'opacity-25' : 'opacity-100'
                }`}
              >
                <div
                  className={`stud-card relative w-full h-full flex flex-col items-center justify-center overflow-hidden px-1 ${
                    isSelected ? 'ring-2 ring-[#ffe600] z-20 brightness-110' : 'z-10 hover:brightness-110'
                  }`}
                  style={{ background: rStyle.studBg }}
                >
                  <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                  {item.plus > 0 && (
                    <span className="absolute top-0.5 right-0.5 z-20 font-mono-code text-[8.5px] font-extrabold px-1 rounded-[4px] bg-[#ffd624] border-2 border-[#161820] text-white stud-text-stroke-sm leading-tight pointer-events-none">
                      +{item.plus}
                    </span>
                  )}
                  <ItemIcon
                    item={item}
                    showBurst
                    imgClassName={
                      large
                        ? 'w-10 h-10 object-contain pointer-events-none'
                        : 'w-7 h-7 object-contain pointer-events-none'
                    }
                    emojiClassName={
                      large
                        ? 'text-2xl leading-none drop-shadow pointer-events-none'
                        : 'text-lg leading-none drop-shadow pointer-events-none'
                    }
                  />
                  {item.qty > 1 && (
                    <span className="absolute bottom-0.5 right-0.5 z-20 font-mono-code text-[8.5px] font-extrabold px-1 rounded-[4px] bg-[#222631] border-2 border-[#161820] text-white leading-tight pointer-events-none">
                      ×{item.qty}
                    </span>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

const EMPTY_ITEMS: ItemInstance[] = []

export function StorageModal({
  open,
  snapshot,
  onClose,
  onDepositItem,
  onWithdrawItem,
  onMovePackItem,
  onMoveStorageItem,
  onDepositAll,
  onDepositAllMaterials,
  onWithdrawAll,
  onAutoPackPack,
  onAutoPackStorage,
  onUpgradeStorage,
  onRestAtHome,
  onDepositGold,
  onWithdrawGold,
  onSalvageItem,
  onSellItem,
}: StorageModalProps) {
  const [selected, setSelected] = useState<{
    source: 'pack' | 'storage'
    uid: string
  } | null>(null)
  const [filter, setFilter] = useState<StorageFilter>('all')
  const [drag, setDrag] = useState<DragState | null>(null)
  const packBoardRef = useRef<HTMLDivElement | null>(null)
  const storageBoardRef = useRef<HTMLDivElement | null>(null)

  const gridItems = snapshot.gridItems ?? EMPTY_ITEMS
  const storageItems = snapshot.storageItems ?? EMPTY_ITEMS
  const vaultGold = snapshot.vaultGold ?? 0
  const restBuffTime = snapshot.restBuffTime ?? 0
  const tier = getStorageTier(snapshot.storageLevel ?? 1)
  const nextTier = STORAGE_TIERS[tier.level] ?? null
  const packUsed = useMemo(() => countUsedCells(gridItems), [gridItems])
  const storageUsed = useMemo(() => countUsedCells(storageItems), [storageItems])
  const hasDrag = drag !== null

  const startDrag = (source: 'pack' | 'storage', item: ItemInstance, e: React.PointerEvent) => {
    const boardEl = source === 'pack' ? packBoardRef.current : storageBoardRef.current
    const rect = boardEl?.getBoundingClientRect()
    const cols = source === 'pack' ? GRID_COLS : tier.cols
    const rows = source === 'pack' ? GRID_ROWS : tier.rows
    const cellW = rect ? rect.width / cols : 48
    const cellH = rect ? rect.height / rows : 48
    setSelected({ source, uid: item.uid })
    setDrag({
      source,
      item,
      rotated: item.rotated,
      startX: e.clientX,
      startY: e.clientY,
      curX: e.clientX,
      curY: e.clientY,
      active: false,
      cellW,
      cellH,
      targetBoard: null,
      targetGx: item.gx,
      targetGy: item.gy,
      targetValid: false,
    })
  }

  useEffect(() => {
    if (!hasDrag) return

    const computeDropTarget = (
      clientX: number,
      clientY: number,
      item: ItemInstance,
      source: 'pack' | 'storage',
      rotated: boolean,
    ) => {
      const dims = getDims(item, rotated)
      const checkBoard = (
        board: 'pack' | 'storage',
        el: HTMLDivElement | null,
        itemsList: ItemInstance[],
        cols: number,
        rows: number,
      ) => {
        if (!el) return null
        const r = el.getBoundingClientRect()
        if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) {
          return null
        }
        const cw = r.width / cols
        const ch = r.height / rows
        const rawGx = Math.round((clientX - r.left) / cw - dims.w / 2)
        const rawGy = Math.round((clientY - r.top) / ch - dims.h / 2)
        const gx = Math.max(0, Math.min(cols - dims.w, rawGx))
        const gy = Math.max(0, Math.min(rows - dims.h, rawGy))
        const ignoreUid = source === board ? item.uid : undefined
        const valid = canPlace(itemsList, item, gx, gy, rotated, ignoreUid, cols, rows)
        return { board, gx, gy, valid }
      }

      return (
        checkBoard('pack', packBoardRef.current, gridItems, GRID_COLS, GRID_ROWS) ??
        checkBoard('storage', storageBoardRef.current, storageItems, tier.cols, tier.rows)
      )
    }

    const onMove = (e: PointerEvent) => {
      setDrag((prev) => {
        if (!prev) return null
        const active =
          prev.active || Math.hypot(e.clientX - prev.startX, e.clientY - prev.startY) > 5
        if (!active) return { ...prev, curX: e.clientX, curY: e.clientY }
        const hit = computeDropTarget(e.clientX, e.clientY, prev.item, prev.source, prev.rotated)
        return {
          ...prev,
          active: true,
          curX: e.clientX,
          curY: e.clientY,
          targetBoard: hit?.board ?? null,
          targetGx: hit?.gx ?? prev.targetGx,
          targetGy: hit?.gy ?? prev.targetGy,
          targetValid: hit?.valid ?? false,
        }
      })
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'r' || e.key === 'R') {
        setDrag((prev) => {
          if (!prev || !prev.active) return prev
          const nextRot = !prev.rotated
          const hit = computeDropTarget(prev.curX, prev.curY, prev.item, prev.source, nextRot)
          return {
            ...prev,
            rotated: nextRot,
            targetBoard: hit?.board ?? null,
            targetGx: hit?.gx ?? prev.targetGx,
            targetGy: hit?.gy ?? prev.targetGy,
            targetValid: hit?.valid ?? false,
          }
        })
      }
    }

    const onUp = (e: PointerEvent) => {
      setDrag((prev) => {
        if (!prev) return null
        if (prev.active) {
          const hit = computeDropTarget(e.clientX, e.clientY, prev.item, prev.source, prev.rotated)
          if (hit) {
            if (hit.board === prev.source) {
              if (hit.valid) {
                if (prev.source === 'pack') {
                  onMovePackItem?.(prev.item.uid, hit.gx, hit.gy, prev.rotated)
                } else {
                  onMoveStorageItem?.(prev.item.uid, hit.gx, hit.gy, prev.rotated)
                }
              }
            } else if (prev.source === 'pack' && hit.board === 'storage') {
              onDepositItem(
                prev.item.uid,
                hit.valid ? hit.gx : undefined,
                hit.valid ? hit.gy : undefined,
                prev.rotated,
              )
              setSelected({ source: 'storage', uid: prev.item.uid })
            } else if (prev.source === 'storage' && hit.board === 'pack') {
              onWithdrawItem(
                prev.item.uid,
                hit.valid ? hit.gx : undefined,
                hit.valid ? hit.gy : undefined,
                prev.rotated,
              )
              setSelected({ source: 'pack', uid: prev.item.uid })
            }
          }
        }
        return null
      })
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [
    hasDrag,
    gridItems,
    storageItems,
    tier.cols,
    tier.rows,
    onDepositItem,
    onWithdrawItem,
    onMovePackItem,
    onMoveStorageItem,
  ])

  const resolvedSelected = useMemo(() => {
    if (selected?.source === 'pack') {
      const it = gridItems.find((x) => x.uid === selected.uid)
      if (it) return { source: 'pack' as const, item: it }
    } else if (selected?.source === 'storage') {
      const it = storageItems.find((x) => x.uid === selected.uid)
      if (it) return { source: 'storage' as const, item: it }
    }
    if (gridItems.length > 0) {
      return { source: 'pack' as const, item: gridItems[0] }
    }
    if (storageItems.length > 0) {
      return { source: 'storage' as const, item: storageItems[0] }
    }
    return null
  }, [selected, gridItems, storageItems])

  const selectedRarity = resolvedSelected
    ? RARITY_STYLE[resolvedSelected.item.rarity] || RARITY_STYLE.common
    : null

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="บ้านพัก & คลังเก็บของ Sunhaven"
      subtitle={`คลังส่วนตัว Lv.${tier.level} ${tier.label} · ลากวางเพื่อย้ายช่อง/ข้ามคลัง (กด R หมุน) · ดับเบิลคลิกเพื่อฝาก/เบิกทันที`}
      icon={<Home className="h-4 w-4 text-[#ffd624]" />}
      headerGradient="linear-gradient(180deg, #f59e0b 0%, #b45309 100%)"
      maxWidthClass="max-w-[1020px]"
      heightClass="h-[min(88vh,760px,calc(100dvh-1.5rem))]"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto lg:overflow-hidden p-3 sm:p-3.5 bg-[#2f3442]/90">
        {/* Top Home Services Strip: Rest Buff + Gold Safe + Vault Upgrade */}
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-3 items-stretch shrink-0">
          {/* Rest at Home */}
          <div className="rpg-slot p-2.5 flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-display text-xs font-extrabold text-[#4ade80] stud-text-stroke-sm">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#ffd624]" />
                <span>พักผ่อนที่บ้าน</span>
              </div>
              <div className="text-[10.5px] text-[#cfd7e8] mt-0.5 leading-snug">
                {restBuffTime > 0
                  ? `Well-Rested เหลือ ${formatRestTime(restBuffTime)} (+15% XP, +10% SPD)`
                  : 'ฮีลเต็ม 100% + บัฟ +15% XP & +10% ความเร็ว 5 นาที'}
              </div>
            </div>
            <button
              type="button"
              onClick={onRestAtHome}
              className="stud-btn stud-btn-green shrink-0 px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm"
            >
              พักผ่อน
            </button>
          </div>

          {/* Safe Gold Vault */}
          <div className="rpg-slot p-2.5 flex flex-col justify-between gap-1.5">
            <div className="flex items-center justify-between text-xs font-extrabold">
              <span className="flex items-center gap-1.5 font-display text-[#ffd624] stud-text-stroke-sm">
                <Coins className="h-3.5 w-3.5" />
                ตู้นิรภัย Gold
              </span>
              <span className="font-mono-code text-[10.5px] font-bold px-2 py-0.5 rounded-[5px] bg-[#222631] border-2 border-[#161820] text-white">
                <span className="text-[#ffd624]">{vaultGold.toLocaleString()} G</span>
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                disabled={snapshot.gold < 100}
                onClick={() => onDepositGold(100)}
                className="stud-btn stud-btn-blue py-1 text-[10px] font-extrabold stud-text-stroke-sm"
              >
                ฝาก 100
              </button>
              <button
                type="button"
                disabled={snapshot.gold <= 0}
                onClick={() => onDepositGold(snapshot.gold)}
                className="stud-btn stud-btn-blue py-1 text-[10px] font-extrabold stud-text-stroke-sm truncate px-1"
                title={`ฝากหมด (${snapshot.gold} G)`}
              >
                ฝากหมด
              </button>
              <button
                type="button"
                disabled={vaultGold < 100}
                onClick={() => onWithdrawGold(100)}
                className="stud-btn stud-btn-slate py-1 text-[10px] font-extrabold stud-text-stroke-sm"
              >
                ถอน 100
              </button>
              <button
                type="button"
                disabled={vaultGold <= 0}
                onClick={() => onWithdrawGold(vaultGold)}
                className="stud-btn stud-btn-slate py-1 text-[10px] font-extrabold stud-text-stroke-sm"
              >
                ถอนหมด
              </button>
            </div>
          </div>

          {/* Upgrade Vault */}
          <div className="rpg-slot p-2.5 flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-display text-xs font-extrabold text-[#ffd624] stud-text-stroke-sm">
                <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                <span>ขยายคลังเก็บของ</span>
              </div>
              <div className="text-[10.5px] text-[#cfd7e8] mt-0.5 leading-snug">
                {nextTier
                  ? `ถัดไป: ${nextTier.label} (${nextTier.cells} ช่อง)`
                  : 'อัปเกรดคลังถึงระดับสูงสุดแล้ว (100 ช่อง)'}
              </div>
            </div>
            {nextTier ? (
              <button
                type="button"
                disabled={snapshot.gold < tier.upgradeCost}
                onClick={onUpgradeStorage}
                className="stud-btn stud-btn-gold shrink-0 px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm"
              >
                {tier.upgradeCost} G
              </button>
            ) : (
              <span className="rounded-[6px] border-2 border-[#161820] bg-[#16a34a] px-2.5 py-1 font-mono-code text-[10px] font-extrabold text-white stud-text-stroke-sm">
                MAX
              </span>
            )}
          </div>
        </div>

        {/* Side-by-side Backpack & Home Storage Grids */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:flex-1 lg:min-h-0">
          {/* LEFT: Backpack */}
          <div className="rpg-slot flex flex-col gap-2 p-2.5 lg:min-h-0 lg:overflow-hidden">
            <div className="flex items-center justify-between gap-1.5 shrink-0 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="font-display text-xs font-extrabold uppercase tracking-wider whitespace-nowrap stud-text-stroke-sm">
                  กระเป๋า ({GRID_COLS}×{GRID_ROWS})
                </h2>
                <span className="font-mono-code text-[10px] font-bold px-1.5 py-0.5 rounded-[5px] bg-[#222631] border-2 border-[#161820] text-white whitespace-nowrap shrink-0">
                  {packUsed}/{TOTAL_CELLS} · {gridItems.length} ชิ้น
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {onDepositAllMaterials && (
                  <button
                    type="button"
                    onClick={onDepositAllMaterials}
                    disabled={gridItems.length === 0}
                    className="stud-btn stud-btn-gold px-2 py-1 text-[10px] font-extrabold whitespace-nowrap stud-text-stroke-sm cursor-pointer"
                    title="ย้ายแร่และวัตถุดิบที่ปลดล็อกแล้วทั้งหมดเข้าคลังบ้าน (รวม stack อัตโนมัติ)"
                  >
                    เก็บแร่ทั้งหมดเข้าคลัง
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDepositAll(true)}
                  disabled={gridItems.length === 0}
                  className="stud-btn stud-btn-blue px-2 py-1 text-[10px] font-extrabold whitespace-nowrap stud-text-stroke-sm"
                  title="ฝากของทั้งหมดเข้าคลัง ยกเว้นยาฟื้นเลือด"
                >
                  ฝาก (เว้นยา)
                </button>
                <button
                  type="button"
                  onClick={() => onDepositAll(false)}
                  disabled={gridItems.length === 0}
                  className="stud-btn stud-btn-gold px-2 py-1 text-[10px] font-extrabold whitespace-nowrap stud-text-stroke-sm"
                >
                  ฝากหมด
                </button>
                <button
                  type="button"
                  onClick={onAutoPackPack}
                  className="stud-btn stud-btn-slate px-2 py-1 text-[10px] font-extrabold whitespace-nowrap stud-text-stroke-sm"
                >
                  จัดเรียง
                </button>
              </div>
            </div>

            <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto pr-0.5">
              <TetrisReadoutGrid
                boardRef={packBoardRef}
                items={gridItems}
                cols={GRID_COLS}
                rows={GRID_ROWS}
                selectedUid={
                  selected?.source === 'pack'
                    ? selected.uid
                    : resolvedSelected?.source === 'pack'
                      ? resolvedSelected.item.uid
                      : null
                }
                draggingUid={drag?.active && drag.source === 'pack' ? drag.item.uid : null}
                dropPreview={
                  drag?.active && drag.targetBoard === 'pack'
                    ? {
                        gx: drag.targetGx,
                        gy: drag.targetGy,
                        ...getDims(drag.item, drag.rotated),
                        valid: drag.targetValid,
                      }
                    : null
                }
                emptyText="กระเป๋าว่างเปล่า"
                onSelect={(uid) => setSelected({ source: 'pack', uid })}
                onDoubleClickItem={(uid) => onDepositItem(uid)}
                onStartDrag={(item, e) => startDrag('pack', item, e)}
              />
            </div>
          </div>

          {/* RIGHT: Home Storage Vault */}
          <div className="rpg-slot flex flex-col gap-2 p-2.5 lg:min-h-0 lg:overflow-hidden">
            <div className="flex items-center justify-between gap-1.5 shrink-0 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="flex items-center gap-1.5 font-display text-xs font-extrabold uppercase tracking-wider text-[#ffd624] whitespace-nowrap stud-text-stroke-sm">
                  <Warehouse className="h-3.5 w-3.5 shrink-0" />
                  คลังบ้าน Lv.{tier.level} ({tier.cols}×{tier.rows})
                </h2>
                <span className="font-mono-code text-[10px] font-bold px-1.5 py-0.5 rounded-[5px] bg-[#222631] border-2 border-[#161820] text-white whitespace-nowrap shrink-0">
                  {storageUsed}/{tier.cells} · {storageItems.length} ชิ้น
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onWithdrawAll}
                  disabled={storageItems.length === 0}
                  className="stud-btn stud-btn-blue px-2 py-1 text-[10px] font-extrabold whitespace-nowrap stud-text-stroke-sm"
                  title="เบิกของจากคลังใส่กระเป๋าให้มากที่สุดเท่าที่ช่องว่างพอ"
                >
                  เบิกทั้งหมด
                </button>
                <button
                  type="button"
                  onClick={onAutoPackStorage}
                  className="stud-btn stud-btn-slate px-2 py-1 text-[10px] font-extrabold whitespace-nowrap stud-text-stroke-sm"
                >
                  จัดเรียงคลัง
                </button>
              </div>
            </div>

            {/* Category filter pills */}
            <div className="flex items-center gap-1 shrink-0 overflow-x-auto">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilter(opt.id)}
                  className={`stud-btn px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap shrink-0 stud-text-stroke-sm ${
                    filter === opt.id ? 'stud-btn-gold' : 'stud-btn-slate opacity-85 hover:opacity-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto pr-0.5">
              <TetrisReadoutGrid
                boardRef={storageBoardRef}
                items={storageItems}
                cols={tier.cols}
                rows={tier.rows}
                selectedUid={
                  selected?.source === 'storage'
                    ? selected.uid
                    : resolvedSelected?.source === 'storage'
                      ? resolvedSelected.item.uid
                      : null
                }
                draggingUid={drag?.active && drag.source === 'storage' ? drag.item.uid : null}
                dropPreview={
                  drag?.active && drag.targetBoard === 'storage'
                    ? {
                        gx: drag.targetGx,
                        gy: drag.targetGy,
                        ...getDims(drag.item, drag.rotated),
                        valid: drag.targetValid,
                      }
                    : null
                }
                filter={filter}
                emptyText="ยังไม่มีของในคลัง — กดฝากหรือลากจากกระเป๋ามาวางได้เลย"
                onSelect={(uid) => setSelected({ source: 'storage', uid })}
                onDoubleClickItem={(uid) => onWithdrawItem(uid)}
                onStartDrag={(item, e) => startDrag('storage', item, e)}
              />
            </div>
          </div>
        </div>

        {/* Bottom Selected Item Inspector & Transfer CTA */}
        <div className="rpg-slot relative z-10 shrink-0 px-3 py-2.5 flex items-center justify-between gap-3 min-w-0">
          {resolvedSelected && selectedRarity ? (
            <>
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="stud-card relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden"
                  style={{ background: selectedRarity.studBg }}
                >
                  <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                  <ItemIcon
                    item={resolvedSelected.item}
                    showBurst
                    imgClassName="w-9 h-9 object-contain pointer-events-none"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="truncate font-display text-sm font-extrabold stud-text-stroke-sm">
                      {resolvedSelected.item.name}
                      {resolvedSelected.item.plus > 0 ? ` +${resolvedSelected.item.plus}` : ''}
                    </span>
                    <span
                      className="font-display text-[9.5px] font-extrabold uppercase px-2 py-0.5 rounded-[5px] border-2 border-[#161820] text-white stud-text-stroke-sm"
                      style={{ background: selectedRarity.studBadgeBg }}
                    >
                      {selectedRarity.label}
                    </span>
                    <span className="rounded-[5px] border-2 border-[#161820] bg-[#222631] px-2 py-0.5 text-[9.5px] font-bold text-[#cfd7e8]">
                      {resolvedSelected.source === 'pack' ? 'อยู่ในกระเป๋า' : 'อยู่ในคลังที่บ้าน'}
                    </span>
                  </div>
                  <div className="truncate font-mono-code text-[10.5px] text-[#b4bed4] mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span>{formatItemSpecLine(resolvedSelected.item)}</span>
                    {resolvedSelected.item.quality !== undefined && resolvedSelected.item.slot && (
                      <span className="text-[#ffd624] font-bold">Q{resolvedSelected.item.quality}%</span>
                    )}
                    {resolvedSelected.item.slot && (
                      <span className="text-[#9aa5bd]">
                        Req. Lv.{resolvedSelected.item.reqLevel ?? ITEM_TEMPLATES[resolvedSelected.item.templateId]?.reqLevel ?? 1}
                      </span>
                    )}
                    {resolvedSelected.item.affixes?.map((af, idx) => (
                      <span
                        key={`${af.stat}-${idx}`}
                        className={af.tier >= 3 ? 'text-[#ffd624]' : af.tier === 2 ? 'text-[#38bdf8]' : 'text-[#cbd5e1]'}
                      >
                        {af.label}
                      </span>
                    ))}
                    {resolvedSelected.item.mythicPassive && (
                      <span className="text-[#fbbf24] font-bold">· {resolvedSelected.item.mythicPassive}</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {onSalvageItem && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(null)
                      onSalvageItem(resolvedSelected.item.uid)
                    }}
                    className="stud-btn stud-btn-gold inline-flex items-center gap-1.5 px-3 py-2 text-xs font-extrabold whitespace-nowrap stud-text-stroke-sm"
                    title="ขายเป็น Gold + รับ Arcane Dust"
                  >
                    <Coins className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      ขาย +
                      {npcSalvageGold(
                        resolvedSelected.item.rarity,
                        resolvedSelected.item.plus,
                        resolvedSelected.item.qty,
                      )}{' '}
                      G
                    </span>
                  </button>
                )}
                {onSellItem && resolvedSelected.item.tradable && (
                  <button
                    type="button"
                    onClick={() => onSellItem(resolvedSelected.item.uid)}
                    className="stud-btn stud-btn-green inline-flex items-center gap-1.5 px-3 py-2 text-xs font-extrabold whitespace-nowrap stud-text-stroke-sm"
                    title={
                      resolvedSelected.source === 'storage'
                        ? 'เบิกเข้ากระเป๋าอัตโนมัติแล้วเปิดหน้าตั้งขายตลาด KUB'
                        : 'ตั้งขายบนตลาด KUB'
                    }
                  >
                    <Store className="h-3.5 w-3.5 shrink-0" />
                    <span>ขายตลาด KUB</span>
                  </button>
                )}
                {resolvedSelected.source === 'pack' ? (
                  <button
                    type="button"
                    onClick={() => onDepositItem(resolvedSelected.item.uid)}
                    className="stud-btn stud-btn-blue inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-extrabold whitespace-nowrap stud-text-stroke-sm"
                  >
                    <PackageCheck className="h-4 w-4 shrink-0" />
                    <span>ฝากเข้าคลัง</span>
                    <ArrowRight className="h-4 w-4 shrink-0" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onWithdrawItem(resolvedSelected.item.uid)}
                    className="stud-btn stud-btn-blue inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-extrabold whitespace-nowrap stud-text-stroke-sm"
                  >
                    <ArrowLeft className="h-4 w-4 shrink-0" />
                    <span>เบิกใส่กระเป๋า</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="text-xs font-bold text-[#9aa5bd]">
              เลือกไอเทมจากกระเป๋าหรือคลังเก็บของเพื่อดูรายละเอียดและย้ายของ
            </div>
          )}
        </div>
      </div>

      {/* Floating Drag Ghost */}
      {drag?.active &&
        typeof document !== 'undefined' &&
        createPortal(
          (() => {
            const dims = getDims(drag.item, drag.rotated)
            const rStyle = RARITY_STYLE[drag.item.rarity] || RARITY_STYLE.common
            const w = Math.max(36, dims.w * drag.cellW)
            const h = Math.max(36, dims.h * drag.cellH)
            return (
              <div
                style={{
                  position: 'fixed',
                  left: drag.curX - w / 2,
                  top: drag.curY - h / 2,
                  width: w,
                  height: h,
                  zIndex: 9999,
                  pointerEvents: 'none',
                }}
              >
                <div
                  className="stud-card relative w-full h-full flex items-center justify-center overflow-hidden shadow-[0_8px_20px_rgba(0,0,0,0.6)] ring-2 ring-[#ffe600]"
                  style={{ background: rStyle.studBg }}
                >
                  <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                  <ItemIcon
                    item={drag.item}
                    showBurst
                    imgClassName="w-10 h-10 object-contain pointer-events-none"
                  />
                </div>
              </div>
            )
          })(),
          document.body,
        )}
    </ModalFrame>
  )
}
