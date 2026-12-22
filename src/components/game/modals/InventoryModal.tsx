'use client'

import { Backpack, Gem, Hexagon, KeyRound, Lock, Mountain, RotateCcw, Sparkles, Trees, Unlock } from 'lucide-react'
import { emitNotice } from '@/game/systems/notice'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { npcSalvageGold, shortAddress } from '@/config/economy'
import { ItemDetailBody } from '@/components/game/gear/ItemDetailBody'
import { ItemIcon } from '@/components/game/ItemIcon'
import { resolveWeaponCombatProfile } from '@/game/combat/weaponProfiles'
import { hasClassWeaponMastery, WEAPON_ARCHETYPE_META } from '@/game/combat/DamageFormula'
import { MASTERY_PERK_OPTIONS } from '@/game/combat/SkillSystem'
import { CLASSES, resolveItemReqLevel } from '@/game/data/catalog'
import { canSealToArchive } from '@/game/economy/ItemUtilitySystem'
import {
  CLASS_LABELS,
  LEFT_EQUIP_SLOTS,
  RARITY_STYLE,
  RIGHT_EQUIP_SLOTS,
  SLOT_META,
} from '@/game/data/rarity'
import type { PreviewHelpers } from '@/game/engine/GameEngine'
import { CharacterPreview3D } from '@/game/rendering/characterPreview3D'
import { isItemConsumable } from '@/game/systems/stats'
import {
  canPlace,
  CELL_PX,
  countUsedCells,
  getDims,
  GRID_COLS,
  GRID_ROWS,
  TOTAL_CELLS,
} from '@/game/systems/tetris'
import type { EquipmentSlotId, GameUISnapshot, ItemInstance, MasteryPerkKey, StatKey } from '@/game/types'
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
  onSalvageAllJunk?: () => void
  onSocketCard?: (cardUid: string, slotId: EquipmentSlotId) => void
  onExtractCard?: (slotId: EquipmentSlotId, cardIdx: number) => void
  onReforgeItem?: (itemUid: string, lockedAffixIndex?: number) => void
  onCorruptItem?: (itemUid: string) => void
  onSealToArchive?: (itemUid: string) => void
  onToggleLockItem?: (itemUid: string) => void
  onSplitStack?: (itemUid: string) => void
  onSellItem: (itemUid: string) => void
  onAllocateStat: (key: StatKey) => void
  onRespecStats?: () => void
  onChooseMasteryPerk?: (key: MasteryPerkKey) => void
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
  onSalvageAllJunk,
  onSocketCard,
  onExtractCard,
  onReforgeItem,
  onCorruptItem,
  onSealToArchive,
  onToggleLockItem,
  onSplitStack,
  onSellItem,
  onAllocateStat,
  onRespecStats,
  onChooseMasteryPerk,
  onOpenMarket,
}: InventoryModalProps) {
  const [selectedRef, setSelectedRef] = useState<SelectedRef>(null)
  const [lockedAffixIdx, setLockedAffixIdx] = useState<number | null>(null)
  const [pendingDiscardUid, setPendingDiscardUid] = useState<string | null>(null)
  const [dragVisual, setDragVisual] = useState<ActiveDragState | null>(null)
  const [portalTarget, setPortalTarget] = useState<HTMLDialogElement | null>(null)

  const dragRef = useRef<ActiveDragState | null>(null)
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const boardRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setPortalTarget(open ? dialogRef.current : null)
  }, [open])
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
            valid: drag.item.slot === sid && snapshotRef.current.level >= resolveItemReqLevel(drag.item),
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
      if (!target) return
      if (!target.valid) {
        // Say why, instead of the item silently jumping back
        if (target.type === 'grid') emitNotice('error', 'วางตรงนี้ไม่ได้ — ช่องไม่ว่างพอ')
        else if (current.source === 'grid') onEquipFromGrid(current.item.uid, target.slotId)
        return
      }

      if (target.type === 'equip') {
        if (current.source === 'grid') {
          if (snapshotRef.current.level >= resolveItemReqLevel(current.item)) {
            setSelectedRef({ source: 'equip', slotId: target.slotId })
          }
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
      if (ev.code === 'KeyR') {
        ev.preventDefault()
        ev.stopPropagation()
        toggleRotation()
      } else if (ev.code === 'Escape') {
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
    window.addEventListener('blur', onPointerCancel)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('contextmenu', onContextMenu)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
      window.removeEventListener('blur', onPointerCancel)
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
      const compatible =
        dragVisual.item.slot === slotId && snapshot.level >= resolveItemReqLevel(dragVisual.item)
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
          className={`rpg-slot relative w-full h-[96px] flex flex-col items-center justify-center p-2 select-none cursor-default overflow-hidden transition-all ${
            isSel ? 'ring-2 ring-[#ffe600] ring-offset-1 ring-offset-[#2d323e]' : ''
          }`}
        >
          <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-15" />
          {meta.iconUrl ? (
            <img
              src={meta.iconUrl}
              alt=""
              draggable={false}
              className="relative z-10 w-8 h-8 object-contain opacity-30 grayscale pointer-events-none"
            />
          ) : (
            <span className="relative z-10 text-2xl opacity-30 grayscale pointer-events-none">
              {meta.glyph}
            </span>
          )}
          <span className="relative z-10 font-display text-[10px] font-bold uppercase tracking-[0.08em] text-[#8f99b0] mt-1 pointer-events-none">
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
          background: st.studBg,
          opacity: isDraggedSource ? 0.32 : 1,
          outline: outlineStyle,
          outlineOffset: outlineStyle ? '-1px' : undefined,
        }}
        title={`${item.name} — Drag out or double-click to unequip`}
        className={`stud-card relative w-full h-[96px] flex flex-col items-center justify-center p-2 select-none overflow-hidden cursor-grab active:cursor-grabbing transition-all ${
          isSel ? 'ring-2 ring-[#ffe600] ring-offset-1 ring-offset-[#2d323e]' : 'hover:brightness-105'
        }`}
      >
        <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
        {item.plus > 0 && (
          <span className="absolute top-1 right-1 z-20 font-mono-code text-[10px] font-extrabold px-1.5 rounded-[4px] bg-[#ffd624] border-2 border-[#161820] text-white stud-text-stroke-sm leading-tight pointer-events-none">
            +{item.plus}
          </span>
        )}
        {item.durability === 0 && (
          <span className="absolute top-1 left-1 z-20 rounded-[4px] border-2 border-[#161820] bg-[#e11d48] px-1 text-[9px] font-extrabold leading-tight text-white pointer-events-none">
            พัง -50%
          </span>
        )}
        <ItemIcon
          item={item}
          fallbackEmoji={meta.glyph}
          showBurst
          imgClassName="w-11 h-11 object-contain pointer-events-none"
        />
        <span className="relative z-10 w-full text-center truncate font-display text-[10.5px] font-bold mt-1 px-0.5 stud-text-stroke-sm leading-tight pointer-events-none">
          {item.name}
        </span>
      </div>
    )
  }

  // Inspector details
  const selItem = resolvedSelection?.item || null
  const selStyle = selItem ? RARITY_STYLE[selItem.rarity] : null
  const cmpItem =
    resolvedSelection?.source === 'grid' && selItem?.slot ? snapshot.equipment[selItem.slot] : null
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
      dialogRef={dialogRef}
      title="Pack & Gear"
      subtitle="ลากจัดของ · [R] หมุน"
      icon={<Backpack className="h-4 w-4 text-[#ffd624]" />}
      headerGradient="linear-gradient(180deg, #2ca4ff 0%, #006be6 100%)"
      maxWidthClass="max-w-[980px]"
      heightClass="h-[min(88vh,740px,calc(100dvh-1.5rem))]"
      shouldPreventCancel={() => Boolean(dragRef.current?.active)}
    >
      <div className="grid min-h-0 flex-1 grid-cols-1 divide-y-[3px] divide-[#161820] overflow-y-auto md:grid-cols-12 md:divide-x-[3px] md:divide-y-0 md:overflow-hidden">
        {/* Left Pane: 3D Paperdoll + Stats */}
        <div className="md:col-span-5 md:min-h-0 md:overflow-y-auto p-3 space-y-2.5 bg-[#363c4a]/90 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b-2 border-[#161820]/60">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-display text-sm font-extrabold tracking-wide stud-text-stroke-sm uppercase truncate">
                {snapshot.playerName}
              </span>
              <span
                className="font-mono-code text-[9.5px] font-extrabold uppercase px-2 py-0.5 rounded-[5px] border-2 border-[#161820] text-white stud-text-stroke-sm shrink-0 shadow-[0_2px_0_#161820]"
                style={{
                  background: classInfo.color,
                }}
              >
                {classInfo.name}
              </span>
            </div>
            <span className="font-display text-xs font-extrabold px-2 py-0.5 rounded-[5px] bg-[#ffd624] border-2 border-[#161820] stud-text-stroke-sm shrink-0 shadow-[0_2px_0_#161820]">
              LV {snapshot.level}
            </span>
          </div>

          {/* 3-Column Paperdoll Stage */}
          <div className="grid grid-cols-[88px_1fr_88px] gap-2 items-center">
            <div className="flex flex-col gap-2">{LEFT_EQUIP_SLOTS.map(renderEquipSlot)}</div>
            <div
              className="rpg-slot relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#2a303d] via-[#1f242e] to-[#171a22]"
              style={{ minHeight: 304 }}
            >
              <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-15" />
              <canvas
                ref={canvasRef}
                width={220}
                height={304}
                className="relative z-10 w-full h-[304px] block cursor-grab active:cursor-grabbing"
              />
              <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 z-10 px-2.5 py-0.5 rounded-[5px] bg-[#161820]/85 border border-white/20 font-mono-code text-[9px] font-bold text-white whitespace-nowrap pointer-events-none">
                Drag · Rotate
              </div>
            </div>
            <div className="flex flex-col gap-2">{RIGHT_EQUIP_SLOTS.map(renderEquipSlot)}</div>
          </div>

          {/* Combat Stats Strip */}
          <div className="grid grid-cols-5 gap-2 text-center">
            <div className="stud-card py-2 px-1 bg-gradient-to-b from-[#ff8f1f] to-[#d95b00]">
              <div className="font-display text-[9.5px] font-bold stud-text-stroke-sm">ATK</div>
              <div className="font-display text-sm font-extrabold stud-text-stroke-sm">
                {Math.round(computed.atk)}
              </div>
            </div>
            <div className="stud-card py-2 px-1 bg-gradient-to-b from-[#2ca4ff] to-[#006be6]">
              <div className="font-display text-[9.5px] font-bold stud-text-stroke-sm">DEF</div>
              <div className="font-display text-sm font-extrabold stud-text-stroke-sm">
                {Math.round(computed.def)}
              </div>
            </div>
            <div className="stud-card py-2 px-1 bg-gradient-to-b from-[#ff3b5c] to-[#cc1433]">
              <div className="font-display text-[9.5px] font-bold stud-text-stroke-sm">HP</div>
              <div className="font-display text-sm font-extrabold stud-text-stroke-sm">
                {Math.round(computed.maxHp)}
              </div>
            </div>
            <div className="stud-card py-2 px-1 bg-gradient-to-b from-[#a64dff] to-[#6818cc]">
              <div className="font-display text-[9.5px] font-bold stud-text-stroke-sm">CRIT</div>
              <div className="font-display text-sm font-extrabold stud-text-stroke-sm">
                {critDisplay}
              </div>
            </div>
            <div className="stud-card py-2 px-1 bg-gradient-to-b from-[#3df24c] to-[#12ab22]">
              <div className="font-display text-[9.5px] font-bold stud-text-stroke-sm">SPD</div>
              <div className="font-display text-sm font-extrabold stud-text-stroke-sm">
                {spdDisplay}
              </div>
            </div>
          </div>

          {/* Materials (moved here from the HUD) */}
          <div className="rpg-slot flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-2.5 py-1.5">
            {(
              [
                ['Timber', snapshot.mats.wood, Trees, 'text-[#ffa629]'],
                ['Iron Ore', snapshot.mats.iron, Mountain, 'text-[#cbd5e1]'],
                ['Runestone', snapshot.mats.rune, Gem, 'text-[#38bdf8]'],
                ['Mythril Ore', snapshot.mats.mythril, Hexagon, 'text-[#60a5fa]'],
                ['Boss Seal', snapshot.mats.seal, KeyRound, 'text-[#ff4769]'],
                ['Arcane Dust', snapshot.mats.arcaneDust, Sparkles, 'text-[#c084fc]'],
              ] as const
            ).map(([label, qty, Icon, color]) => (
              <span key={label} title={label} className="inline-flex items-center gap-1 font-mono-code text-[11px] font-bold text-white">
                <Icon aria-label={label} className={`h-3.5 w-3.5 ${color}`} />
                {qty}
              </span>
            ))}
          </div>

          {/* Attributes */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-display text-[11px] uppercase tracking-wider font-extrabold stud-text-stroke-sm">
                Attributes
              </span>
              {snapshot.statPts > 0 ? (
                <span className="font-mono-code text-[10px] font-extrabold text-[#ffe600] stud-text-stroke-sm">
                  {snapshot.statPts} pts available
                </span>
              ) : (
                <span className="font-mono-code text-[9.5px] font-bold text-[#c8d0e0]">
                  {Math.floor(snapshot.gold)} G · {shortAddress(snapshot.walletAddress)}
                </span>
              )}
            </div>
            <div className="grid grid-cols-5 gap-1">
              {(['str', 'agi', 'int', 'vit', 'luk'] as StatKey[]).map((k) => (
                <div key={k} className="rpg-slot py-1.5 px-1 text-center">
                  <div className="font-display text-[9.5px] font-bold uppercase text-[#9aa5bd]">
                    {k}
                  </div>
                  <div className="font-display text-sm font-extrabold stud-text-stroke-sm leading-tight">
                    {snapshot.stats[k]}
                  </div>
                  {snapshot.statPts > 0 && (
                    <button
                      type="button"
                      onClick={() => onAllocateStat(k)}
                      className="mt-1 stud-btn stud-btn-green px-2.5 py-0.5 text-[10px] font-extrabold stud-text-stroke-sm"
                    >
                      +1
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Stat Respec (Zone 0 Sunhaven only) */}
            {onRespecStats && (
              <div className="flex items-center justify-between pt-1">
                <span className="font-mono-code text-[9.5px] text-[#9aa5bd]">
                  {snapshot.currentZone.id === 0
                    ? `Respec: ${150 + snapshot.level * 25} G`
                    : 'Respec ในเมือง Sunhaven'}
                </span>
                <button
                  type="button"
                  disabled={snapshot.currentZone.id !== 0}
                  onClick={onRespecStats}
                  className={`stud-btn px-2 py-0.5 text-[9.5px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1 ${
                    snapshot.currentZone.id === 0
                      ? 'stud-btn-orange'
                      : 'stud-btn-slate opacity-50 cursor-not-allowed'
                  }`}
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Respec Stats</span>
                </button>
              </div>
            )}

            {/* Mastery Perks (Lv.50+ every 5 Mastery levels) */}
            {snapshot.masteryPerkPoints > 0 && onChooseMasteryPerk && (
              <div className="rpg-slot p-2 space-y-1.5 border-[#ffd624]">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-display font-extrabold text-[#ffd624] stud-text-stroke-sm inline-flex items-center gap-1">
                    <Sparkles className="h-3 w-3" />
                    Mastery Perk ({snapshot.masteryPerkPoints} pt)
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {MASTERY_PERK_OPTIONS.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => onChooseMasteryPerk(p.key)}
                      className="stud-btn stud-btn-gold px-1.5 py-1 text-left"
                    >
                      <div className="font-display text-[9.5px] font-extrabold stud-text-stroke-sm">
                        {p.label} (R{snapshot.masteryPerks[p.key] ?? 0})
                      </div>
                      <div className="font-mono-code text-[8.5px] text-white/90">{p.desc}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Pane: 8x6 Tetris Pack + Inspector */}
        <div className="md:col-span-7 md:min-h-0 md:overflow-hidden p-3 bg-[#2f3442]/90 flex flex-col">
          <div className="w-full flex flex-col gap-2 md:flex-1 md:min-h-0">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-display text-xs font-extrabold uppercase tracking-wider stud-text-stroke-sm">
                Pack
              </span>
              <span className="font-mono-code text-[10px] font-bold px-2 py-0.5 rounded-[5px] bg-[#222631] border-2 border-[#161820] text-white">
                {usedCells}/{TOTAL_CELLS}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {onSalvageAllJunk && (
                <button
                  type="button"
                  onClick={onSalvageAllJunk}
                  className="stud-btn stud-btn-orange px-2.5 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm"
                  title="แยกส่วนอุปกรณ์ Common/Uncommon (+0) ทั้งหมดในกระเป๋า"
                >
                  Salvage Junk
                </button>
              )}
              <button
                type="button"
                onClick={onAutoPack}
                className="stud-btn stud-btn-blue px-2.5 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm"
              >
                Sort
              </button>
              <button
                type="button"
                onClick={onOpenMarket}
                className="stud-btn stud-btn-gold px-2.5 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm"
              >
                Market
              </button>
            </div>
          </div>

          {/* 8x6 Grid Board */}
          <div className="w-full shrink-0">
            <div
              ref={boardRef}
              style={{
                aspectRatio: `${GRID_COLS} / ${GRID_ROWS}`,
                touchAction: 'none',
              }}
              className="relative w-full select-none rounded-[9px] border-[3px] border-[#161820] bg-[#1f232d] shadow-[inset_0_4px_10px_rgba(0,0,0,0.55)] overflow-hidden"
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
                    className="border border-[#161820]/65 bg-[#252a36]/75 shadow-[inset_0_2px_4px_rgba(0,0,0,0.35)]"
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
                  const reqLv = item.slot ? resolveItemReqLevel(item) : 0
                  const underLevel = snapshot.level < reqLv
                  const showName = dims.h >= 2
                  const showDims = dims.w >= 2 && dims.h >= 2
                  const large = dims.w >= 2 && dims.h >= 2

                  return (
                    <div
                      key={item.uid}
                      onPointerDown={(ev) => {
                        if (ev.shiftKey && item.stackable && item.qty > 1 && onSplitStack) {
                          ev.preventDefault()
                          onSplitStack(item.uid)
                          return
                        }
                        startDrag(ev, 'grid', item, null)
                      }}
                      onDoubleClick={() => {
                        if (item.slot) {
                          if (snapshot.level >= resolveItemReqLevel(item)) {
                            setSelectedRef({ source: 'equip', slotId: item.slot })
                          }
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
                        className={`stud-card relative w-full h-full flex flex-col items-center justify-center overflow-hidden px-1 ${
                          isSel ? 'ring-2 ring-[#ffe600] z-20' : 'z-10 hover:brightness-110'
                        }`}
                        style={{
                          background: st.studBg,
                        }}
                      >
                        <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                        {underLevel && (
                          <>
                            <span className="absolute inset-0 z-[15] bg-black/50 pointer-events-none" />
                            <span
                              title={`ใส่ไม่ได้ ต้อง Lv.${reqLv}`}
                              className="absolute bottom-0.5 right-0.5 z-20 inline-flex items-center gap-0.5 rounded-[4px] border-2 border-[#161820] bg-[#e11d48] px-1 font-mono-code text-[9px] font-extrabold leading-tight text-white pointer-events-none"
                            >
                              <Lock className="h-2.5 w-2.5" />
                              Lv.{reqLv}
                            </span>
                          </>
                        )}
                        {item.tradable && (
                          <span
                            className="absolute top-1 left-1 z-20 w-2 h-2 rounded-full bg-[#3be826] border border-[#161820] shadow-[0_0_6px_#3be826] pointer-events-none"
                            title="Tradable on KUB Market"
                          />
                        )}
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
                              ? 'w-14 h-14 object-contain pointer-events-none'
                              : 'w-10 h-10 object-contain pointer-events-none'
                          }
                          emojiClassName={
                            large
                              ? 'text-3xl leading-none drop-shadow pointer-events-none'
                              : 'text-2xl leading-none drop-shadow pointer-events-none'
                          }
                        />
                        {showName && (
                          <span className="relative z-10 w-full text-center truncate font-display text-[11px] font-bold mt-1 leading-tight stud-text-stroke-sm pointer-events-none">
                            {item.name}
                          </span>
                        )}
                        {showDims && (
                          <span className="absolute bottom-1 left-1.5 z-20 font-mono-code text-[9px] font-extrabold text-white/95 stud-text-stroke-sm leading-none pointer-events-none">
                            {dims.w}&times;{dims.h}
                          </span>
                        )}
                        {item.stackable && item.qty > 1 && (
                          <span className="absolute bottom-0.5 right-0.5 z-20 font-mono-code text-[9px] font-extrabold px-1 rounded-[4px] bg-[#222631] border-2 border-[#161820] text-white leading-tight pointer-events-none">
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

          {/* Item Inspector Panel: Sticky Header + Single Unified Scrollable Body + Sticky Action Footer */}
          {selItem && selStyle && resolvedSelection ? (
            <div className="rpg-slot p-2.5 flex flex-col gap-1.5 md:flex-1 md:min-h-[185px] overflow-hidden">
              {/* Pinned Header */}
              <div className="shrink-0 flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className="stud-card w-11 h-11 flex items-center justify-center shrink-0 overflow-hidden"
                    style={{
                      background: selStyle.studBg,
                    }}
                  >
                    <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                    <ItemIcon item={selItem} showBurst imgClassName="w-8 h-8 object-contain" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-display text-sm font-extrabold truncate stud-text-stroke-sm">
                        {selItem.name}
                        {selItem.plus > 0 ? ` +${selItem.plus}` : ''}
                      </span>
                      <span
                        className="font-display text-[9.5px] font-extrabold uppercase px-2 py-0.5 rounded-[5px] border-2 border-[#161820] text-white stud-text-stroke-sm"
                        style={{ background: selStyle.studBadgeBg }}
                      >
                        {selStyle.label}
                      </span>
                      {resolvedSelection.source === 'equip' && (
                        <span className="font-display text-[9.5px] font-extrabold uppercase px-2 py-0.5 rounded-[5px] bg-[#3be826] border-2 border-[#161820] text-white stud-text-stroke-sm">
                          Equipped
                        </span>
                      )}
                      {selItem.locked && (
                        <span className="font-mono-code text-[9.5px] font-extrabold uppercase px-1.5 py-0.5 rounded-[5px] bg-[#334155] border-2 border-[#161820] text-[#ffd624]">
                          LOCKED
                        </span>
                      )}
                      {selItem.corrupted && (
                        <span className="font-mono-code text-[9.5px] font-extrabold uppercase px-1.5 py-0.5 rounded-[5px] bg-[#581c87] border-2 border-[#c084fc] text-[#f3e8ff]">
                          {selItem.bricked ? 'BRICKED' : 'CORRUPTED'}
                        </span>
                      )}
                      {selItem.weaponModel && WEAPON_ARCHETYPE_META[selItem.weaponModel] && (
                        <span className="font-mono-code text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-[5px] bg-[#262d3d] border-2 border-[#161820] text-[#e2e8f0]">
                          {WEAPON_ARCHETYPE_META[selItem.weaponModel].label} · {WEAPON_ARCHETYPE_META[selItem.weaponModel].styleTag}
                        </span>
                      )}
                      {selItem.slot === 'weapon' && selItem.weaponModel && (() => {
                        const mastery = hasClassWeaponMastery(snapshot.classId, selItem)
                        const meta = WEAPON_ARCHETYPE_META[selItem.weaponModel]
                        return mastery ? (
                          <span className="font-mono-code text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-[5px] bg-[#15803d] border-2 border-[#161820] text-[#dcfce7]">
                            Mastery +25%
                          </span>
                        ) : meta ? (
                          <span className="font-mono-code text-[9px] font-bold px-1.5 py-0.5 rounded-[5px] bg-[#1e232e] border border-[#334155] text-[#9aa5bd]">
                            Mastery: {meta.masteryClasses.map((c) => CLASS_LABELS[c]?.name ?? c).join('/')}
                          </span>
                        ) : null
                      })()}
                    </div>
                    {selItem.slot === 'weapon' && (() => {
                      const { heavy } = resolveWeaponCombatProfile(selItem.weaponModel, selItem)
                      return (
                        <div className="mt-1 text-[10.5px] font-bold text-[#ffd98a]">
                          ท่าหนัก (คลิกขวา): {heavy.name} · {heavy.desc} · คูลดาวน์ {heavy.cd} วิ
                        </div>
                      )
                    })()}
                    <div className="font-mono-code text-[10px] text-[#b4bed4] mt-0.5 flex items-center gap-2 flex-wrap">
                      <span>
                        Slot:{' '}
                        <strong className="text-white">
                          {selItem.slot
                            ? SLOT_META[selItem.slot].label
                            : isItemConsumable(selItem)
                              ? 'Consumable'
                              : selItem.category}
                        </strong>
                      </span>
                      <span>
                        Size:{' '}
                        <strong className="text-white">
                          {selDims.w}&times;{selDims.h}
                        </strong>
                      </span>
                      {selItem.stackable && (
                        <span>
                          Qty:{' '}
                          <strong className="text-white">
                            {selItem.qty}/{selItem.maxStack}
                          </strong>
                        </span>
                      )}
                      {(selItem.awakeningStars || 0) > 0 && (
                        <span className="font-bold text-[#fbbf24]">
                          ★{selItem.awakeningStars} (+{(selItem.awakeningStars || 0) * 6}%)
                        </span>
                      )}
                      {selItem.quality !== undefined && selItem.slot && (
                        <span
                          className={`font-bold ${
                            selItem.quality >= 110
                              ? 'text-[#ffd624]'
                              : selItem.quality >= 103
                                ? 'text-[#38bdf8]'
                                : 'text-[#cfd7e8]'
                          }`}
                        >
                          Q{selItem.quality}%
                          {selItem.quality >= 110 ? ' [Masterwork]' : selItem.quality >= 103 ? ' [Fine]' : ''}
                        </span>
                      )}
                      {selItem.slot && (() => {
                        const reqLv = resolveItemReqLevel(selItem)
                        const tooLow = snapshot.level < reqLv
                        return (
                          <span className={tooLow ? 'text-[#ff5c7c] font-extrabold' : 'text-[#9aa5bd]'}>
                            Req. Lv.{reqLv}
                          </span>
                        )
                      })()}
                      <span className={selItem.tradable ? 'text-[#4ade80] font-bold' : 'text-[#8f99b0]'}>
                        {selItem.tradable ? 'Tradable · ตลาด KUB' : 'Soulbound'}
                      </span>
                      {selItem.forgerName && (
                        <span className="text-[#fbbf24] font-bold">
                          Maker&apos;s Mark: {selItem.forgerName}
                        </span>
                      )}
                    </div>
                    {selItem.craftedImplicit && (
                      <div className="mt-1 rounded-[6px] border border-[#38bdf8]/40 bg-[#0c273b] px-2 py-1 text-[10.5px] font-semibold text-[#7dd3fc]">
                        Core Implicit: {selItem.craftedImplicit.label}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Single Unified Scrollable Details Area (Durability, Stats, Affixes, Implicit, Set, Sockets, Desc) */}
              <div className="flex-1 min-h-0 overflow-y-auto pr-1">
                <ItemDetailBody
                  item={selItem}
                  compareItem={cmpItem}
                  equipment={snapshot.equipment}
                  lockedAffixIdx={lockedAffixIdx}
                  onToggleAffixLock={(idx) => setLockedAffixIdx(lockedAffixIdx === idx ? null : idx)}
                  onExtractCard={
                    resolvedSelection.source === 'equip' && onExtractCard
                      ? (sIdx) => onExtractCard(resolvedSelection.slotId, sIdx)
                      : undefined
                  }
                />
              </div>

              <div className="shrink-0 flex flex-wrap items-center gap-1.5 pt-1.5 border-t-2 border-[#161820]/60">
                {resolvedSelection.source === 'grid' && selItem.slot && (() => {
                  const reqLv = resolveItemReqLevel(selItem)
                  const underLv = snapshot.level < reqLv
                  return (
                    <button
                      type="button"
                      disabled={underLv}
                      onClick={() => {
                        const slot = selItem.slot!
                        setSelectedRef({ source: 'equip', slotId: slot })
                        onEquipFromGrid(selItem.uid, slot)
                      }}
                      className={`stud-btn px-3 py-1 text-[11px] stud-text-stroke-sm ${
                        underLv ? 'stud-btn-slate opacity-60' : 'stud-btn-green'
                      }`}
                    >
                      {underLv ? `ต้อง Lv.${reqLv}` : 'Equip'}
                    </button>
                  )
                })()}
                {resolvedSelection.source === 'grid' && selItem.cardId && onSocketCard && (() => {
                  const validSlots = (Object.entries(snapshot.equipment) as Array<[EquipmentSlotId, ItemInstance | null]>)
                    .filter(([, eq]) => eq && (eq.sockets ?? 0) > (eq.socketedCards?.length ?? 0))
                  return validSlots.map(([slotId, eq]) => (
                    <button
                      key={slotId}
                      type="button"
                      onClick={() => onSocketCard(selItem.uid, slotId)}
                      className="stud-btn stud-btn-gold px-2.5 py-1 text-[10.5px] stud-text-stroke-sm"
                    >
                      Socket → {eq?.name}
                    </button>
                  ))
                })()}
                {onSealToArchive &&
                  resolvedSelection?.source === 'grid' &&
                  canSealToArchive(selItem, snapshot.relicArchive) && (
                    <button
                      type="button"
                      onClick={() => onSealToArchive(selItem.uid)}
                      className="stud-btn stud-btn-green px-2.5 py-1 text-[10.5px] stud-text-stroke-sm"
                      title="ผนึกเข้าคลังโบราณ (Relic Archive) เพื่อสะสมโบนัสถาวรทั้งไอดี"
                    >
                      ผนึกเข้าคลัง
                    </button>
                  )}
                {onToggleLockItem && (
                  <button
                    type="button"
                    onClick={() => onToggleLockItem(selItem.uid)}
                    className={`stud-btn px-2.5 py-1 text-[10.5px] stud-text-stroke-sm inline-flex items-center gap-1 ${
                      selItem.locked ? 'stud-btn-gold' : 'stud-btn-slate'
                    }`}
                    title="ล็อก/ปลดล็อกไอเทม (กันเผลอแยกส่วน/เผา/Corrupt)"
                  >
                    {selItem.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                    <span>{selItem.locked ? 'Locked' : 'Lock'}</span>
                  </button>
                )}
                {selItem.slot && !selItem.corrupted && onReforgeItem && (
                  <button
                    type="button"
                    disabled={
                      lockedAffixIdx !== null
                        ? snapshot.mats.arcaneDust < 15 ||
                          snapshot.mats.reforgeShards < 3 ||
                          snapshot.mats.rune < 2 ||
                          snapshot.gold < 350
                        : snapshot.mats.arcaneDust < 5 ||
                          snapshot.mats.reforgeShards < 1 ||
                          snapshot.gold < 120
                    }
                    onClick={() => onReforgeItem(selItem.uid, lockedAffixIdx ?? undefined)}
                    className="stud-btn stud-btn-blue px-2.5 py-1 text-[10.5px] stud-text-stroke-sm disabled:opacity-55"
                    title={
                      lockedAffixIdx !== null
                        ? 'Locked Reforge: 15 Dust + 3 Shards + 2 Runes + 350 G'
                        : 'Reforge: 5 Dust + 1 Shard + 120 G'
                    }
                  >
                    {lockedAffixIdx !== null ? 'Locked Reforge' : 'Reforge'}
                  </button>
                )}
                {selItem.slot && !selItem.corrupted && !selItem.locked && onCorruptItem && (
                  <button
                    type="button"
                    disabled={(snapshot.mats.corruptionOrb ?? 0) < 1}
                    onClick={() => onCorruptItem(selItem.uid)}
                    className="stud-btn stud-btn-pink px-2.5 py-1 text-[10.5px] stud-text-stroke-sm disabled:opacity-55"
                    title="ใช้ 1 Corruption Orb เดิมพัน Abyssal Implicit / Overcharge / Mutate / Brick"
                  >
                    Corrupt (1 Orb)
                  </button>
                )}
                {resolvedSelection.source === 'grid' && selItem.stackable && selItem.qty > 1 && onSplitStack && (
                  <button
                    type="button"
                    onClick={() => onSplitStack(selItem.uid)}
                    className="stud-btn stud-btn-slate px-2.5 py-1 text-[10.5px] stud-text-stroke-sm"
                    title="แยกกองครึ่งหนึ่ง (หรือ Shift+Click)"
                  >
                    Split
                  </button>
                )}
                {resolvedSelection.source === 'equip' && resolvedSelection.slotId && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRef({ source: 'grid', uid: selItem.uid })
                      onUnequipToGrid(resolvedSelection.slotId!)
                    }}
                    className="stud-btn stud-btn-slate px-3 py-1 text-[11px] stud-text-stroke-sm"
                  >
                    Unequip
                  </button>
                )}
                {resolvedSelection.source === 'grid' && isItemConsumable(selItem) && (
                  <button
                    type="button"
                    onClick={() => onUseItem(selItem.uid)}
                    className="stud-btn stud-btn-green px-3 py-1 text-[11px] stud-text-stroke-sm"
                  >
                    Use
                  </button>
                )}
                {canRotateSel && (
                  <button
                    type="button"
                    onClick={() => handleRotateSelected(selItem)}
                    className="stud-btn stud-btn-blue px-3 py-1 text-[11px] font-mono-code stud-text-stroke-sm"
                  >
                    Rotate [R]
                  </button>
                )}
                {resolvedSelection.source === 'grid' && selItem.tradable && (
                  <button
                    type="button"
                    onClick={() => onSellItem(selItem.uid)}
                    className="stud-btn stud-btn-green px-3 py-1 text-[11px] stud-text-stroke-sm"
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
                    className="stud-btn stud-btn-gold px-3 py-1 text-[11px] stud-text-stroke-sm"
                  >
                    ขาย +{npcSalvageGold(selItem.rarity, selItem.plus, selItem.qty)} G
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
                      className="stud-btn stud-btn-pink px-3 py-1 text-[11px] stud-text-stroke-sm"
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
                      className="stud-btn stud-btn-pink px-3 py-1 text-[11px] stud-text-stroke-sm"
                    >
                      {isHighRarity ? 'Discard (!)' : 'Discard'}
                    </button>
                  ))}
              </div>
            </div>
          ) : (
            <div className="rpg-slot p-3 md:flex-1 min-h-[112px] flex items-center justify-center text-center">
              <p className="text-[11px] text-[#9aa5bd] font-semibold">
                Select an item in your Tetris Pack or Equipment slots to inspect stats, compare
                gear, or take action.
              </p>
            </div>
          )}
          </div>
        </div>
      </div>

      {/* Drag Ghost portaled directly into <dialog> so transform ancestors never offset position:fixed */}
      {dragVisual?.active &&
        ghostDims &&
        ghostStyle &&
        portalTarget &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              pointerEvents: 'none',
              zIndex: 9999,
              left: dragVisual.clientX,
              top: dragVisual.clientY,
              width: Math.round(ghostDims.w * dragVisual.cellW),
              height: Math.round(ghostDims.h * dragVisual.cellH),
              background: ghostStyle.studBg,
              transform: 'translate(-50%, -50%) scale(1.04)',
            }}
            className="stud-card flex flex-col items-center justify-center overflow-hidden"
          >
            <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
            <ItemIcon item={dragVisual.item} showBurst imgClassName="w-8 h-8 object-contain" />
            <span className="relative z-10 font-mono-code text-[9px] font-extrabold stud-text-stroke-sm mt-0.5">
              {ghostDims.w}&times;{ghostDims.h}
            </span>
          </div>,
          portalTarget,
        )}
    </ModalFrame>
  )
}
