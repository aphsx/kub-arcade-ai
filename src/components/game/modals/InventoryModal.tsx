'use client'

import { Backpack } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { npcSalvageGold, shortAddress } from '@/config/economy'
import { ItemIcon } from '@/components/game/ItemIcon'
import { CLASSES } from '@/game/data/catalog'
import {
  CLASS_LABELS,
  hexToRgba,
  LEFT_EQUIP_SLOTS,
  RARITY_STYLE,
  RIGHT_EQUIP_SLOTS,
  SLOT_META,
} from '@/game/data/rarity'
import type { PreviewHelpers } from '@/game/engine/GameEngine'
import { CharacterPreview3D } from '@/game/rendering/characterPreview3D'
import { extractItemStats, isItemConsumable } from '@/game/systems/stats'
import {
  canPlace,
  CELL_PX,
  countUsedCells,
  getDims,
  GRID_COLS,
  GRID_ROWS,
  TOTAL_CELLS,
} from '@/game/systems/tetris'
import type { EquipmentSlotId, GameUISnapshot, ItemInstance, StatKey } from '@/game/types'
import { ModalFrame } from './ModalFrame'

interface InventoryModalProps {
  open: boolean
  snapshot: GameUISnapshot
  previewHelpers: PreviewHelpers | null
  onClose: () => void
  onEquipFromGrid: (itemUid: string, targetSlot?: EquipmentSlotId) => void
  onUnequipToGrid: (
    slotId: EquipmentSlotId,
    targetGx?: number,
    targetGy?: number,
    rotated?: boolean,
  ) => void
  onMoveGridItem: (itemUid: string, gx: number, gy: number, rotated: boolean) => void
  onAutoPack: () => void
  onUseItem: (itemUid: string) => void
  onDropItem: (itemUid: string) => void
  onSalvageItem: (itemUid: string) => void
  onSellItem: (itemUid: string) => void
  onAllocateStat: (key: StatKey) => void
  onOpenMarket: () => void
}

type SelectedRef =
  | { source: 'grid'; uid: string }
  | { source: 'equip'; slotId: EquipmentSlotId }
  | null

type DropTarget =
  | { type: 'equip'; slotId: EquipmentSlotId; valid: boolean }
  | { type: 'grid'; gx: number; gy: number; rotated: boolean; valid: boolean }
  | null

interface ActiveDragState {
  source: 'grid' | 'equip'
  sourceSlot: EquipmentSlotId | null
  item: ItemInstance
  rotated: boolean
  startX: number
  startY: number
  clientX: number
  clientY: number
  cellW: number
  cellH: number
  active: boolean
  dropTarget: DropTarget
}

const DRAG_THRESHOLD = 4

function StatDeltaPill({
  label,
  val,
  delta,
  suffix = '',
}: {
  label: string
  val: number | string
  delta: number
  suffix?: string
}) {
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-[#120f0c] border border-[#b89862]/25 font-mono-code text-[10px] text-[#e6dccb]">
      <span className="text-[#9e9384]">{label}</span>
      <span className="font-bold text-[#f3ead8]">
        {val}
        {suffix}
      </span>
      {delta > 0 && (
        <span className="text-[#4ade80]">
          (+{delta}
          {suffix})
        </span>
      )}
      {delta < 0 && (
        <span className="text-[#f87171]">
          ({delta}
          {suffix})
        </span>
      )}
    </span>
  )
}

export function InventoryModal({
  open,
  snapshot,
  previewHelpers,
  onClose,
  onEquipFromGrid,
  onUnequipToGrid,
  onMoveGridItem,
  onAutoPack,
  onUseItem,
  onDropItem,
  onSalvageItem,
  onSellItem,
  onAllocateStat,
  onOpenMarket,
}: InventoryModalProps) {
  const [selectedRef, setSelectedRef] = useState<SelectedRef>(null)
  const [pendingDiscardUid, setPendingDiscardUid] = useState<string | null>(null)
  const [dragVisual, setDragVisual] = useState<ActiveDragState | null>(null)

  const dragRef = useRef<ActiveDragState | null>(null)
  const boardRef = useRef<HTMLDivElement | null>(null)
  const equipSlotRefs = useRef<Partial<Record<EquipmentSlotId, HTMLDivElement | null>>>({})
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const previewRef = useRef<CharacterPreview3D | null>(null)
  const previewClassRef = useRef<string | null>(null)

  const snapshotRef = useRef(snapshot)
  useEffect(() => {
    snapshotRef.current = snapshot
  }, [snapshot])

  const handleClose = useCallback(() => {
    dragRef.current = null
    setDragVisual(null)
    setPendingDiscardUid(null)
    onClose()
  }, [onClose])

  // Resolve currently selected item with graceful fallback
  const resolvedSelection = useMemo(() => {
    const { equipment, gridItems } = snapshot
    if (selectedRef?.source === 'grid') {
      const found = gridItems.find((i) => i.uid === selectedRef.uid)
      if (found) return { source: 'grid' as const, item: found, slotId: null }
    } else if (selectedRef?.source === 'equip') {
      const found = equipment[selectedRef.slotId]
      if (found) return { source: 'equip' as const, item: found, slotId: selectedRef.slotId }
    }
    if (equipment.weapon) {
      return { source: 'equip' as const, item: equipment.weapon, slotId: 'weapon' as const }
    }
    if (gridItems.length > 0) {
      return { source: 'grid' as const, item: gridItems[0], slotId: null }
    }
    return null
  }, [selectedRef, snapshot])

  // Mount & dispose 3D Character Preview on modal open/close
  useEffect(() => {
    if (!open || !canvasRef.current || !previewHelpers) {
      if (previewRef.current) {
        previewRef.current.dispose()
        previewRef.current = null
        previewClassRef.current = null
      }
      return
    }

    const preview = new CharacterPreview3D(canvasRef.current, {
      autoRotate: false,
      bgAlpha: true,
      cameraZ: 3.9,
      cameraY: 1.4,
      lookY: 1.0,
      pedestal: true,
    })
    previewRef.current = preview

    const cls = CLASSES[snapshotRef.current.classId] || CLASSES.ranger
    previewClassRef.current = cls.modelKey
    preview.setCharacter(
      cls.modelKey,
      snapshotRef.current.equipment,
      previewHelpers.cloneChar,
      previewHelpers.cloneWeaponModel,
      previewHelpers.sharedRigAnimations,
    )
    preview.resize()
    preview.start()

    return () => {
      preview.dispose()
      if (previewRef.current === preview) {
        previewRef.current = null
        previewClassRef.current = null
      }
    }
  }, [open, previewHelpers])

  // Live-update 3D preview equipment without resetting rotation
  useEffect(() => {
    if (!open || !previewRef.current || !previewHelpers) return
    const cls = CLASSES[snapshot.classId] || CLASSES.ranger
    if (previewClassRef.current !== cls.modelKey) {
      previewClassRef.current = cls.modelKey
      previewRef.current.setCharacter(
        cls.modelKey,
        snapshot.equipment,
        previewHelpers.cloneChar,
        previewHelpers.cloneWeaponModel,
        previewHelpers.sharedRigAnimations,
      )
    } else {
      previewRef.current.updateEquipment(snapshot.equipment, previewHelpers.cloneWeaponModel)
    }
  }, [open, snapshot.classId, snapshot.equipment, previewHelpers])

  const computeDropTarget = useCallback(
    (drag: ActiveDragState, clientX: number, clientY: number): DropTarget => {
      const slots = Object.keys(SLOT_META) as EquipmentSlotId[]
      for (const sid of slots) {
        const el = equipSlotRefs.current[sid]
        if (!el) continue
        const r = el.getBoundingClientRect()
        if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
          return {
            type: 'equip',
            slotId: sid,
            valid: drag.item.slot === sid,
          }
        }
      }

      const boardEl = boardRef.current
      if (boardEl) {
        const rect = boardEl.getBoundingClientRect()
        if (
          clientX >= rect.left &&
          clientX <= rect.right &&
          clientY >= rect.top &&
          clientY <= rect.bottom
        ) {
          const cellW = rect.width / GRID_COLS
          const cellH = rect.height / GRID_ROWS
          const dims = getDims(drag.item, drag.rotated)
          const relX = (clientX - rect.left) / cellW
          const relY = (clientY - rect.top) / cellH
          const gx = Math.max(0, Math.min(GRID_COLS - dims.w, Math.round(relX - dims.w / 2)))
          const gy = Math.max(0, Math.min(GRID_ROWS - dims.h, Math.round(relY - dims.h / 2)))
          const ignoreUid = drag.source === 'grid' ? drag.item.uid : null
          const valid = canPlace(
            snapshotRef.current.gridItems,
            drag.item,
            gx,
            gy,
            drag.rotated,
            ignoreUid,
          )
          return { type: 'grid', gx, gy, rotated: drag.rotated, valid }
        }
      }
      return null
    },
    [],
  )

  const endDrag = useCallback(
    (cancel: boolean) => {
      const current = dragRef.current
      if (!current) return
      dragRef.current = null
      setDragVisual(null)

      if (cancel) return

      if (!current.active) {
        if (current.source === 'grid') {
          setSelectedRef({ source: 'grid', uid: current.item.uid })
        } else if (current.source === 'equip' && current.sourceSlot) {
          setSelectedRef({ source: 'equip', slotId: current.sourceSlot })
        }
        setPendingDiscardUid(null)
        return
      }

      const target = current.dropTarget
      if (!target || !target.valid) return

      if (target.type === 'equip') {
        if (current.source === 'grid') {
          setSelectedRef({ source: 'equip', slotId: target.slotId })
          onEquipFromGrid(current.item.uid, target.slotId)
        }
      } else if (target.type === 'grid') {
        if (current.source === 'grid') {
          setSelectedRef({ source: 'grid', uid: current.item.uid })
          onMoveGridItem(current.item.uid, target.gx, target.gy, target.rotated)
        } else if (current.source === 'equip' && current.sourceSlot) {
          setSelectedRef({ source: 'grid', uid: current.item.uid })
          onUnequipToGrid(current.sourceSlot, target.gx, target.gy, target.rotated)
        }
      }
    },
    [onEquipFromGrid, onMoveGridItem, onUnequipToGrid],
  )

  // Window drag listeners while modal is open
  useEffect(() => {
    if (!open) {
      dragRef.current = null
      return
    }

    const onPointerMove = (ev: PointerEvent) => {
      const drag = dragRef.current
      if (!drag) return
      drag.clientX = ev.clientX
      drag.clientY = ev.clientY

      if (!drag.active) {
        if (Math.hypot(ev.clientX - drag.startX, ev.clientY - drag.startY) < DRAG_THRESHOLD) return
        drag.active = true
      }

      drag.dropTarget = computeDropTarget(drag, ev.clientX, ev.clientY)
      setDragVisual({ ...drag })
    }

    const onPointerUp = (ev: PointerEvent) => {
      const drag = dragRef.current
      if (!drag) return
      if (drag.active) {
        drag.dropTarget = computeDropTarget(drag, ev.clientX, ev.clientY)
      }
      endDrag(false)
    }

    const onPointerCancel = () => {
      endDrag(true)
    }

    const toggleRotation = () => {
      const drag = dragRef.current
      if (!drag || !drag.active) return
      if (drag.item.w === drag.item.h) return
      drag.rotated = !drag.rotated
      drag.dropTarget = computeDropTarget(drag, drag.clientX, drag.clientY)
      setDragVisual({ ...drag })
    }

    const onKeyDown = (ev: KeyboardEvent) => {
      const drag = dragRef.current
      if (!drag || !drag.active) return
      const key = ev.key.toLowerCase()
      if (key === 'r') {
        ev.preventDefault()
        ev.stopPropagation()
        toggleRotation()
      } else if (key === 'escape') {
        ev.preventDefault()
        ev.stopPropagation()
        endDrag(true)
      }
    }

    const onContextMenu = (ev: MouseEvent) => {
      const drag = dragRef.current
      if (!drag || !drag.active) return
      ev.preventDefault()
      toggleRotation()
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('contextmenu', onContextMenu)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('contextmenu', onContextMenu)
    }
  }, [open, computeDropTarget, endDrag])

  const startDrag = (
    ev: React.PointerEvent,
    source: 'grid' | 'equip',
    item: ItemInstance,
    sourceSlot: EquipmentSlotId | null,
  ) => {
    if (ev.button !== 0) return
    ev.preventDefault()
    const rect = boardRef.current?.getBoundingClientRect()
    const cellW = (rect?.width || GRID_COLS * CELL_PX) / GRID_COLS
    const cellH = (rect?.height || GRID_ROWS * CELL_PX) / GRID_ROWS
    dragRef.current = {
      source,
      sourceSlot,
      item,
      rotated: Boolean(item.rotated),
      startX: ev.clientX,
      startY: ev.clientY,
      clientX: ev.clientX,
      clientY: ev.clientY,
      cellW,
      cellH,
      active: false,
      dropTarget: null,
    }
  }

  const handleRotateSelected = (item: ItemInstance) => {
    const nextRot = !item.rotated
    if (canPlace(snapshot.gridItems, item, item.gx, item.gy, nextRot, item.uid)) {
      onMoveGridItem(item.uid, item.gx, item.gy, nextRot)
      return
    }
    const dims = getDims(item, nextRot)
    for (let gy = 0; gy <= GRID_ROWS - dims.h; gy++) {
      for (let gx = 0; gx <= GRID_COLS - dims.w; gx++) {
        if (canPlace(snapshot.gridItems, item, gx, gy, nextRot, item.uid)) {
          onMoveGridItem(item.uid, gx, gy, nextRot)
          return
        }
      }
    }
  }

  const usedCells = countUsedCells(snapshot.gridItems)
  const classInfo = CLASS_LABELS[snapshot.classId] || { name: snapshot.classId, color: '#e7c986' }
  const computed = snapshot.computedStats
  const critDisplay = `${Math.round(computed.crit * 100)}%`
  const spdDisplay = Number.isInteger(computed.spd) ? String(computed.spd) : computed.spd.toFixed(1)

  const renderEquipSlot = (slotId: EquipmentSlotId) => {
    const item = snapshot.equipment[slotId]
    const meta = SLOT_META[slotId]
    const st = item ? RARITY_STYLE[item.rarity] : null
    const isSel = Boolean(
      resolvedSelection?.source === 'equip' && resolvedSelection.slotId === slotId,
    )
    const isDraggedSource = Boolean(
      dragVisual?.active && dragVisual.source === 'equip' && dragVisual.sourceSlot === slotId,
    )

    let outlineStyle: string | undefined
    if (dragVisual?.active) {
      const hoveredSlot = dragVisual.dropTarget?.type === 'equip' ? dragVisual.dropTarget.slotId : null
      const compatible = dragVisual.item.slot === slotId
      if (hoveredSlot === slotId) {
        outlineStyle = compatible ? '2px solid #34d399' : '2px solid #f87171'
      } else if (compatible) {
        outlineStyle = '2px dashed #e7c986'
      }
    }

    if (!item || !st) {
      return (
        <div
          key={slotId}
          ref={(el) => {
            equipSlotRefs.current[slotId] = el
          }}
          style={outlineStyle ? { outline: outlineStyle, outlineOffset: '-1px' } : undefined}
          title={`${meta.label} (Empty)`}
          className={`rpg-slot relative w-full h-[80px] flex flex-col items-center justify-center p-1.5 select-none cursor-default transition-all ${
            isSel ? 'ring-2 ring-[#f2d69b] ring-offset-1 ring-offset-[#14110e]' : ''
          }`}
        >
          <span className="text-lg opacity-25 grayscale pointer-events-none">{meta.glyph}</span>
          <span className="font-display text-[9px] uppercase tracking-[0.12em] text-[#8a7f70] mt-1 pointer-events-none">
            {meta.label}
          </span>
        </div>
      )
    }

    return (
      <div
        key={slotId}
        ref={(el) => {
          equipSlotRefs.current[slotId] = el
        }}
        onPointerDown={(ev) => startDrag(ev, 'equip', item, slotId)}
        onDoubleClick={() => {
          setSelectedRef({ source: 'grid', uid: item.uid })
          onUnequipToGrid(slotId)
        }}
        style={{
          borderColor: hexToRgba(st.hex, 0.72),
          boxShadow: `inset 0 0 12px ${hexToRgba(st.hex, 0.16)}, 0 0 10px ${hexToRgba(st.hex, 0.14)}`,
          background: `linear-gradient(180deg, ${hexToRgba(st.hex, 0.14)} 0%, rgba(16,13,10,0.96) 100%)`,
          opacity: isDraggedSource ? 0.32 : 1,
          outline: outlineStyle,
          outlineOffset: outlineStyle ? '-1px' : undefined,
        }}
        title={`${item.name} — Drag out or double-click to unequip`}
        className={`rpg-slot relative w-full h-[80px] flex flex-col items-center justify-center p-1.5 select-none cursor-grab active:cursor-grabbing transition-all ${
          isSel ? 'ring-2 ring-[#f2d69b] ring-offset-1 ring-offset-[#14110e]' : ''
        }`}
      >
        {item.plus > 0 && (
          <span className="absolute top-1 right-1 font-mono-code text-[9px] font-bold px-1 rounded-sm bg-[#14110e]/90 border border-[#e7c986]/60 text-[#f5d78e] leading-tight pointer-events-none">
            +{item.plus}
          </span>
        )}
        <ItemIcon
          item={item}
          fallbackEmoji={meta.glyph}
          imgClassName="w-9 h-9 object-contain drop-shadow pointer-events-none"
        />
        <span
          className={`w-full text-center truncate font-sans text-[10px] font-semibold mt-1 px-0.5 ${st.text} pointer-events-none`}
        >
          {item.name}
        </span>
        <span className="font-mono-code text-[8px] uppercase tracking-wider text-[#9e9384] leading-none mt-0.5 pointer-events-none">
          {meta.label}
        </span>
      </div>
    )
  }

  // Inspector details
  const selItem = resolvedSelection?.item || null
  const selStyle = selItem ? RARITY_STYLE[selItem.rarity] : null
  const selStats = extractItemStats(selItem)
  const cmpItem =
    resolvedSelection?.source === 'grid' && selItem?.slot ? snapshot.equipment[selItem.slot] : null
  const cmpStats = cmpItem ? extractItemStats(cmpItem) : null
  const selDims = selItem ? getDims(selItem, selItem.rotated) : { w: 1, h: 1 }
  const canRotateSel = Boolean(
    resolvedSelection?.source === 'grid' && selItem && selItem.w !== selItem.h,
  )
  const isHighRarity = selItem?.rarity === 'epic' || selItem?.rarity === 'mythic'
  const isConfirmingDrop = Boolean(selItem && pendingDiscardUid === selItem.uid)

  const gridDrop =
    dragVisual?.active && dragVisual.dropTarget?.type === 'grid' ? dragVisual.dropTarget : null
  const ghostDims = dragVisual?.active ? getDims(dragVisual.item, dragVisual.rotated) : null
  const ghostStyle = dragVisual?.active ? RARITY_STYLE[dragVisual.item.rarity] : null

  return (
    <ModalFrame
      open={open}
      onClose={handleClose}
      title="Pack"
      subtitle="ลากจัดของ · [R] หมุน"
      icon={<Backpack className="h-3.5 w-3.5 text-[#8ecae6]" />}
      maxWidthClass="max-w-4xl"
      heightClass="h-[min(78vh,calc(100dvh-1.5rem))]"
      shouldPreventCancel={() => Boolean(dragRef.current?.active)}
    >
      <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-[#b89862]/20 overflow-y-auto md:grid-cols-12 md:divide-x md:divide-y-0">
        {/* Left Pane: 3D Paperdoll + Stats */}
        <div className="md:col-span-5 p-3 space-y-2.5 bg-[#161310] flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#b89862]/20">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-display text-xs font-bold tracking-[0.1em] text-[#f2dfb8] uppercase truncate">
                {snapshot.playerName}
              </span>
              <span
                className="font-mono-code text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-sm border shrink-0"
                style={{
                  borderColor: hexToRgba(classInfo.color, 0.5),
                  color: classInfo.color,
                  background: hexToRgba(classInfo.color, 0.1),
                }}
              >
                {classInfo.name}
              </span>
            </div>
            <span className="font-mono-code text-[11px] font-bold text-[#e7c986] shrink-0">
              LV {snapshot.level}
            </span>
          </div>

          {/* 3-Column Paperdoll Stage */}
          <div className="grid grid-cols-[56px_1fr_56px] gap-1.5 items-center">
            <div className="flex flex-col gap-1.5">{LEFT_EQUIP_SLOTS.map(renderEquipSlot)}</div>
            <div
              className="rpg-slot relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#1a1510] via-[#120f0c] to-[#0b0907]"
              style={{ minHeight: 210 }}
            >
              <canvas
                ref={canvasRef}
                width={180}
                height={210}
                className="w-full h-[210px] block cursor-grab active:cursor-grabbing"
              />
              <div className="absolute bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-sm bg-[#100d0a]/80 border border-[#b89862]/25 font-mono-code text-[8px] text-[#a89b86] whitespace-nowrap pointer-events-none">
                Drag · Rotate
              </div>
            </div>
            <div className="flex flex-col gap-1.5">{RIGHT_EQUIP_SLOTS.map(renderEquipSlot)}</div>
          </div>

          {/* Combat Stats Strip */}
          <div className="grid grid-cols-5 gap-1 text-center">
            <div className="rpg-slot py-1.5 px-1">
              <div className="font-mono-code text-[8.5px] text-[#9e9384]">ATK</div>
              <div className="font-mono-code text-xs font-bold text-[#f59e0b]">
                {Math.round(computed.atk)}
              </div>
            </div>
            <div className="rpg-slot py-1.5 px-1">
              <div className="font-mono-code text-[8.5px] text-[#9e9384]">DEF</div>
              <div className="font-mono-code text-xs font-bold text-[#60a5fa]">
                {Math.round(computed.def)}
              </div>
            </div>
            <div className="rpg-slot py-1.5 px-1">
              <div className="font-mono-code text-[8.5px] text-[#9e9384]">HP</div>
              <div className="font-mono-code text-xs font-bold text-[#f87171]">
                {Math.round(computed.maxHp)}
              </div>
            </div>
            <div className="rpg-slot py-1.5 px-1">
              <div className="font-mono-code text-[8.5px] text-[#9e9384]">CRIT</div>
              <div className="font-mono-code text-xs font-bold text-[#c084fc]">{critDisplay}</div>
            </div>
            <div className="rpg-slot py-1.5 px-1">
              <div className="font-mono-code text-[8.5px] text-[#9e9384]">SPD</div>
              <div className="font-mono-code text-xs font-bold text-[#4ade80]">{spdDisplay}</div>
            </div>
          </div>

          {/* Attributes */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-display text-[10px] uppercase tracking-[0.14em] text-[#a89b86] font-bold">
                Attributes
              </span>
              {snapshot.statPts > 0 ? (
                <span className="font-mono-code text-[10px] font-bold text-[#f3d48c]">
                  {snapshot.statPts} pts available
                </span>
              ) : (
                <span className="font-mono-code text-[9.5px] text-[#7c7264]">
                  {Math.floor(snapshot.gold)} G · {shortAddress(snapshot.walletAddress)}
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['str', 'agi', 'luk'] as StatKey[]).map((k) => (
                <div key={k} className="rpg-slot py-1.5 px-1 text-center">
                  <div className="font-mono-code text-[9px] uppercase text-[#9e9384]">{k}</div>
                  <div className="font-mono-code text-sm font-bold text-[#f3ead8] leading-tight">
                    {snapshot.stats[k]}
                  </div>
                  {snapshot.statPts > 0 && (
                    <button
                      type="button"
                      onClick={() => onAllocateStat(k)}
                      className="mt-1 rpg-btn-brass px-2 py-0.5 text-[9px] font-bold"
                    >
                      +1
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Pane: 8x6 Tetris Pack + Inspector */}
        <div className="md:col-span-7 p-3 space-y-2.5 bg-[#13100d] flex flex-col">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-display text-[11px] font-bold uppercase tracking-[0.1em] text-[#f2dfb8]">
                Pack
              </span>
              <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded-sm bg-[#1d1813] border border-[#b89862]/30 text-[#d8ccb8]">
                {usedCells}/{TOTAL_CELLS}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onAutoPack}
                className="rpg-btn-iron px-2 py-0.5 text-[10px] font-semibold"
              >
                Sort
              </button>
              <button
                type="button"
                onClick={onOpenMarket}
                className="rpg-btn-iron px-2 py-0.5 text-[10px] font-semibold text-[#7ee2b4] border-[#52c997]/40"
              >
                Market
              </button>
            </div>
          </div>

          {/* 8x6 Grid Board */}
          <div className="flex justify-center">
            <div
              ref={boardRef}
              style={{
                maxWidth: GRID_COLS * CELL_PX,
                aspectRatio: `${GRID_COLS} / ${GRID_ROWS}`,
                touchAction: 'none',
              }}
              className="relative w-full select-none rounded-[3px] border border-[#b89862]/45 bg-[#0b0907] shadow-[inset_0_3px_12px_rgba(0,0,0,0.85)] overflow-hidden"
            >
              {/* Background grid cells */}
              <div
                className="absolute inset-0 grid pointer-events-none"
                style={{
                  gridTemplateColumns: `repeat(${GRID_COLS}, 1fr)`,
                  gridTemplateRows: `repeat(${GRID_ROWS}, 1fr)`,
                }}
              >
                {Array.from({ length: TOTAL_CELLS }).map((_, idx) => (
                  <div
                    key={idx}
                    className="border border-[#b89862]/15 bg-[#0e0c0a]/80 shadow-[inset_0_2px_4px_rgba(0,0,0,0.7)]"
                  />
                ))}
              </div>

              {/* Drop preview highlight */}
              {gridDrop && dragVisual && (
                <div
                  className="absolute pointer-events-none z-30 rounded-[3px] border-2 transition-[left,top,width,height] duration-75"
                  style={{
                    left: `${(gridDrop.gx / GRID_COLS) * 100}%`,
                    top: `${(gridDrop.gy / GRID_ROWS) * 100}%`,
                    width: `${(getDims(dragVisual.item, gridDrop.rotated).w / GRID_COLS) * 100}%`,
                    height: `${(getDims(dragVisual.item, gridDrop.rotated).h / GRID_ROWS) * 100}%`,
                    backgroundColor: gridDrop.valid
                      ? 'rgba(16, 185, 129, 0.28)'
                      : 'rgba(239, 68, 68, 0.30)',
                    borderColor: gridDrop.valid ? '#34d399' : '#f87171',
                  }}
                />
              )}

              {/* Grid item tiles */}
              <div className="absolute inset-0">
                {snapshot.gridItems.map((item) => {
                  const st = RARITY_STYLE[item.rarity]
                  const dims = getDims(item, item.rotated)
                  const isSel = Boolean(
                    resolvedSelection?.source === 'grid' && resolvedSelection.item.uid === item.uid,
                  )
                  const isDragged = Boolean(
                    dragVisual?.active &&
                      dragVisual.source === 'grid' &&
                      dragVisual.item.uid === item.uid,
                  )
                  const showName = dims.w >= 2 || dims.h >= 2
                  const large = dims.w >= 2 && dims.h >= 2

                  return (
                    <div
                      key={item.uid}
                      onPointerDown={(ev) => startDrag(ev, 'grid', item, null)}
                      onDoubleClick={() => {
                        if (item.slot) {
                          setSelectedRef({ source: 'equip', slotId: item.slot })
                          onEquipFromGrid(item.uid, item.slot)
                        } else if (isItemConsumable(item)) {
                          onUseItem(item.uid)
                        }
                      }}
                      style={{
                        left: `${(item.gx / GRID_COLS) * 100}%`,
                        top: `${(item.gy / GRID_ROWS) * 100}%`,
                        width: `${(dims.w / GRID_COLS) * 100}%`,
                        height: `${(dims.h / GRID_ROWS) * 100}%`,
                        opacity: isDragged ? 0.32 : 1,
                      }}
                      className="absolute p-[2px] select-none cursor-grab active:cursor-grabbing transition-[filter,opacity]"
                    >
                      <div
                        className={`relative w-full h-full rounded-[3px] border flex flex-col items-center justify-center overflow-hidden px-1 ${
                          isSel ? 'ring-2 ring-[#f3d48c] z-20' : 'z-10 hover:brightness-110'
                        }`}
                        style={{
                          borderColor: hexToRgba(st.hex, 0.72),
                          background: `linear-gradient(160deg, ${hexToRgba(st.hex, 0.24)} 0%, rgba(17,14,11,0.95) 75%)`,
                          boxShadow: `inset 0 1px 0 ${hexToRgba(st.hex, 0.28)}, 0 2px 6px rgba(0,0,0,0.65)`,
                        }}
                      >
                        {item.tradable && (
                          <span
                            className="absolute top-1 left-1 w-1.5 h-1.5 rounded-full bg-[#52c997] shadow-[0_0_6px_#52c997] pointer-events-none"
                            title="Tradable on KUB Market"
                          />
                        )}
                        {item.plus > 0 && (
                          <span className="absolute top-0.5 right-0.5 font-mono-code text-[8.5px] font-bold px-1 rounded-sm bg-[#120f0c]/90 border border-[#e7c986]/60 text-[#f5d78e] leading-tight pointer-events-none">
                            +{item.plus}
                          </span>
                        )}
                        <ItemIcon
                          item={item}
                          imgClassName={
                            large
                              ? 'w-10 h-10 object-contain drop-shadow pointer-events-none'
                              : 'w-7 h-7 object-contain drop-shadow pointer-events-none'
                          }
                          emojiClassName={
                            large
                              ? 'text-2xl leading-none drop-shadow pointer-events-none'
                              : 'text-lg leading-none drop-shadow pointer-events-none'
                          }
                        />
                        {showName && (
                          <span
                            className={`w-full text-center truncate text-[9.5px] font-semibold mt-0.5 leading-tight ${st.text} pointer-events-none`}
                          >
                            {item.name}
                          </span>
                        )}
                        <span className="absolute bottom-0.5 left-0.5 font-mono-code text-[8px] text-[#a89b86]/80 leading-none pointer-events-none">
                          {dims.w}&times;{dims.h}
                        </span>
                        {item.stackable && item.qty > 1 && (
                          <span className="absolute bottom-0.5 right-0.5 font-mono-code text-[9px] font-bold px-1 rounded-sm bg-[#120f0c]/90 border border-[#b89862]/45 text-[#f3ead8] leading-tight pointer-events-none">
                            &times;{item.qty}
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Item Inspector Panel */}
          {selItem && selStyle && resolvedSelection ? (
            <div className="rpg-slot p-3 space-y-2" style={{ borderLeft: `3px solid ${selStyle.hex}` }}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-9 h-9 rounded-sm border flex items-center justify-center shrink-0 overflow-hidden"
                    style={{
                      borderColor: hexToRgba(selStyle.hex, 0.6),
                      background: hexToRgba(selStyle.hex, 0.14),
                    }}
                  >
                    <ItemIcon item={selItem} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`text-xs font-bold truncate ${selStyle.text}`}>
                        {selItem.name}
                        {selItem.plus > 0 ? ` +${selItem.plus}` : ''}
                      </span>
                      <span
                        className="font-mono-code text-[9px] uppercase px-1.5 py-0.5 rounded-sm border"
                        style={{ borderColor: hexToRgba(selStyle.hex, 0.5), color: selStyle.hex }}
                      >
                        {selStyle.label}
                      </span>
                      {resolvedSelection.source === 'equip' && (
                        <span className="font-mono-code text-[9px] uppercase px-1.5 py-0.5 rounded-sm bg-[#2a2216] border border-[#e7c986]/50 text-[#f3d48c]">
                          Equipped
                        </span>
                      )}
                    </div>
                    <div className="font-mono-code text-[10px] text-[#9e9384] mt-0.5 flex items-center gap-2 flex-wrap">
                      <span>
                        Slot:{' '}
                        <strong className="text-[#d8ccb8]">
                          {selItem.slot
                            ? SLOT_META[selItem.slot].label
                            : isItemConsumable(selItem)
                              ? 'Consumable'
                              : selItem.category}
                        </strong>
                      </span>
                      <span>
                        Size:{' '}
                        <strong className="text-[#d8ccb8]">
                          {selDims.w}&times;{selDims.h}
                        </strong>
                      </span>
                      {selItem.stackable && (
                        <span>
                          Qty:{' '}
                          <strong className="text-[#d8ccb8]">
                            {selItem.qty}/{selItem.maxStack}
                          </strong>
                        </span>
                      )}
                      <span className={selItem.tradable ? 'text-[#7ee2b4]' : 'text-[#8a7f70]'}>
                        {selItem.tradable ? '⛓️ Tradable · ตลาด KUB' : 'Soulbound'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(selStats.atk > 0 || (cmpStats && cmpStats.atk > 0)) && (
                  <StatDeltaPill
                    label="ATK"
                    val={selStats.atk}
                    delta={cmpStats ? selStats.atk - cmpStats.atk : 0}
                  />
                )}
                {(selStats.def > 0 || (cmpStats && cmpStats.def > 0)) && (
                  <StatDeltaPill
                    label="DEF"
                    val={selStats.def}
                    delta={cmpStats ? selStats.def - cmpStats.def : 0}
                  />
                )}
                {(selStats.maxHp > 0 || (cmpStats && cmpStats.maxHp > 0)) && (
                  <StatDeltaPill
                    label="HP"
                    val={selStats.maxHp}
                    delta={cmpStats ? selStats.maxHp - cmpStats.maxHp : 0}
                  />
                )}
                {(selStats.crit > 0 || (cmpStats && cmpStats.crit > 0)) && (
                  <StatDeltaPill
                    label="CRIT"
                    val={selStats.crit}
                    delta={cmpStats ? selStats.crit - cmpStats.crit : 0}
                    suffix="%"
                  />
                )}
                {(selStats.spd > 0 || (cmpStats && cmpStats.spd > 0)) && (
                  <StatDeltaPill
                    label="SPD"
                    val={selStats.spd}
                    delta={cmpStats ? Number((selStats.spd - cmpStats.spd).toFixed(1)) : 0}
                  />
                )}
                {selStats.multishot > 1 && (
                  <StatDeltaPill label="SHOTS" val={selStats.multishot} delta={0} />
                )}
                {selStats.heal > 0 && (
                  <StatDeltaPill label="HEAL" val={`+${selStats.heal} HP`} delta={0} />
                )}
              </div>

              {selItem.desc && (
                <p className="text-[11px] text-[#b8ab98] leading-snug">{selItem.desc}</p>
              )}

              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#b89862]/15">
                {resolvedSelection.source === 'grid' && selItem.slot && (
                  <button
                    type="button"
                    onClick={() => {
                      const slot = selItem.slot!
                      setSelectedRef({ source: 'equip', slotId: slot })
                      onEquipFromGrid(selItem.uid, slot)
                    }}
                    className="rpg-btn-brass px-2.5 py-1 text-[10.5px] font-bold"
                  >
                    Equip
                  </button>
                )}
                {resolvedSelection.source === 'equip' && resolvedSelection.slotId && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRef({ source: 'grid', uid: selItem.uid })
                      onUnequipToGrid(resolvedSelection.slotId!)
                    }}
                    className="rpg-btn-iron px-2.5 py-1 text-[10.5px] font-semibold"
                  >
                    Unequip
                  </button>
                )}
                {resolvedSelection.source === 'grid' && isItemConsumable(selItem) && (
                  <button
                    type="button"
                    onClick={() => onUseItem(selItem.uid)}
                    className="rpg-btn-brass px-2.5 py-1 text-[10.5px] font-bold"
                  >
                    Use
                  </button>
                )}
                {canRotateSel && (
                  <button
                    type="button"
                    onClick={() => handleRotateSelected(selItem)}
                    className="rpg-btn-iron px-2.5 py-1 text-[10.5px] font-mono-code"
                  >
                    Rotate [R]
                  </button>
                )}
                {resolvedSelection.source === 'grid' && selItem.tradable && (
                  <button
                    type="button"
                    onClick={() => onSellItem(selItem.uid)}
                    className="rpg-btn-brass px-2.5 py-1 text-[10.5px] font-bold"
                  >
                    ขายบนตลาด KUB
                  </button>
                )}
                {resolvedSelection.source === 'grid' && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRef(null)
                      onSalvageItem(selItem.uid)
                    }}
                    className="rpg-btn-iron px-2.5 py-1 text-[10.5px] text-[#f3d48c]"
                  >
                    ย่อย +{npcSalvageGold(selItem.rarity, selItem.plus, selItem.qty)} G
                  </button>
                )}
                {resolvedSelection.source === 'grid' &&
                  (isConfirmingDrop ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPendingDiscardUid(null)
                        setSelectedRef(null)
                        onDropItem(selItem.uid)
                      }}
                      className="px-2.5 py-1 text-[10.5px] font-bold rounded-[3px] bg-[#7f1d1d] border border-[#f87171] text-[#fee2e2] hover:bg-[#991b1b] cursor-pointer"
                    >
                      Confirm Discard?
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (isHighRarity) {
                          setPendingDiscardUid(selItem.uid)
                        } else {
                          setSelectedRef(null)
                          onDropItem(selItem.uid)
                        }
                      }}
                      className="rpg-btn-iron px-2.5 py-1 text-[10.5px] text-[#e5989b] hover:border-[#f87171]/70"
                    >
                      {isHighRarity ? 'Discard (!)' : 'Discard'}
                    </button>
                  ))}
              </div>
            </div>
          ) : (
            <div className="rpg-slot p-3 min-h-[112px] flex items-center justify-center text-center">
              <p className="text-[11px] text-[#8a7f70]">
                Select an item in your Tetris Pack or Equipment slots to inspect stats, compare
                gear, or take action.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Drag Ghost rendered inside the top-layer <dialog> */}
      {dragVisual?.active && ghostDims && ghostStyle && (
        <div
          style={{
            position: 'fixed',
            pointerEvents: 'none',
            zIndex: 9999,
            left: dragVisual.clientX,
            top: dragVisual.clientY,
            width: Math.round(ghostDims.w * dragVisual.cellW),
            height: Math.round(ghostDims.h * dragVisual.cellH),
            borderRadius: 4,
            border: `2px solid ${ghostStyle.hex}`,
            background: `linear-gradient(160deg, ${hexToRgba(ghostStyle.hex, 0.38)} 0%, rgba(16,13,10,0.92) 100%)`,
            boxShadow: `0 10px 28px rgba(0,0,0,0.75), 0 0 14px ${hexToRgba(ghostStyle.hex, 0.35)}`,
            transform: 'translate(-50%, -50%) scale(1.03)',
          }}
          className="flex flex-col items-center justify-center"
        >
          <ItemIcon item={dragVisual.item} imgClassName="w-8 h-8 object-contain" />
          <span className="font-mono-code text-[9px] text-[#f3ead8] mt-0.5">
            {ghostDims.w}&times;{ghostDims.h}
          </span>
        </div>
      )}
    </ModalFrame>
  )
}
