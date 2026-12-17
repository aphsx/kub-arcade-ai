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
import { useMemo, useState } from 'react'
import { npcSalvageGold } from '@/config/economy'
import { ItemIcon } from '@/components/game/ItemIcon'
import { RARITY_STYLE } from '@/game/data/rarity'
import { formatItemSpecLine } from '@/game/systems/stats'
import {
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
  onDepositItem: (uid: string) => void
  onWithdrawItem: (uid: string) => void
  onDepositAll: (keepConsumables: boolean) => void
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

interface GridBoardProps {
  items: ItemInstance[]
  cols: number
  rows: number
  selectedUid: string | null
  filter?: StorageFilter
  emptyText: string
  onSelect: (uid: string) => void
  onDoubleClickItem: (uid: string) => void
}

function TetrisReadoutGrid({
  items,
  cols,
  rows,
  selectedUid,
  filter = 'all',
  emptyText,
  onSelect,
  onDoubleClickItem,
}: GridBoardProps) {
  return (
    <div className="w-full">
      <div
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

        {items.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-bold text-[#9aa5bd]">
            {emptyText}
          </div>
        )}

        <div className="absolute inset-0">
          {items.map((item) => {
            const dims = getDims(item, item.rotated)
            const rStyle = RARITY_STYLE[item.rarity] || RARITY_STYLE.common
            const isSelected = selectedUid === item.uid
            const dimmed = !matchesFilter(item, filter)
            const large = dims.w >= 2 && dims.h >= 2

            return (
              <button
                key={item.uid}
                type="button"
                onClick={() => onSelect(item.uid)}
                onDoubleClick={() => onDoubleClickItem(item.uid)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  onDoubleClickItem(item.uid)
                }}
                title={`${item.name}${item.plus > 0 ? ` +${item.plus}` : ''} — ดับเบิลคลิก หรือ คลิกขวา เพื่อย้ายทันที`}
                style={{
                  left: `${(item.gx / cols) * 100}%`,
                  top: `${(item.gy / rows) * 100}%`,
                  width: `${(dims.w / cols) * 100}%`,
                  height: `${(dims.h / rows) * 100}%`,
                }}
                className={`absolute p-[2px] select-none cursor-pointer transition-[filter,opacity] ${
                  dimmed ? 'opacity-25' : 'opacity-100'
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

export function StorageModal({
  open,
  snapshot,
  onClose,
  onDepositItem,
  onWithdrawItem,
  onDepositAll,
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

  const gridItems = snapshot.gridItems ?? []
  const storageItems = snapshot.storageItems ?? []
  const vaultGold = snapshot.vaultGold ?? 0
  const restBuffTime = snapshot.restBuffTime ?? 0
  const tier = getStorageTier(snapshot.storageLevel ?? 1)
  const nextTier = STORAGE_TIERS[tier.level] ?? null
  const packUsed = useMemo(() => countUsedCells(gridItems), [gridItems])
  const storageUsed = useMemo(() => countUsedCells(storageItems), [storageItems])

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
      subtitle={`คลังส่วนตัว Lv.${tier.level} ${tier.label} · ดับเบิลคลิก / คลิกขวา ที่ไอเทมเพื่อฝากหรือเบิกทันที`}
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
                emptyText="กระเป๋าว่างเปล่า"
                onSelect={(uid) => setSelected({ source: 'pack', uid })}
                onDoubleClickItem={(uid) => onDepositItem(uid)}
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
                filter={filter}
                emptyText="ยังไม่มีของในคลัง — กดฝากจากกระเป๋าได้เลย"
                onSelect={(uid) => setSelected({ source: 'storage', uid })}
                onDoubleClickItem={(uid) => onWithdrawItem(uid)}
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
                  <div className="truncate font-mono-code text-[10.5px] text-[#b4bed4] mt-0.5">
                    {formatItemSpecLine(resolvedSelected.item)}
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
    </ModalFrame>
  )
}
