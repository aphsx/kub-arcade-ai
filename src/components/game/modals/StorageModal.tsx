'use client'

import {
  ArrowLeft,
  ArrowRight,
  Coins,
  Home,
  PackageCheck,
  Sparkles,
  TrendingUp,
  Warehouse,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { ItemIcon } from '@/components/game/ItemIcon'
import { hexToRgba, RARITY_STYLE } from '@/game/data/rarity'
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
  onAutoPackPack: () => void
  onAutoPackStorage: () => void
  onUpgradeStorage: () => void
  onRestAtHome: () => void
  onDepositGold: (amount: number) => void
  onWithdrawGold: (amount: number) => void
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
  const cellPx = cols >= 10 ? 40 : 44
  const boardW = cols * cellPx
  const boardH = rows * cellPx

  return (
    <div className="relative overflow-auto rounded-[10px] border-[3px] border-[#161820] bg-[#161922] p-2 shadow-inner">
      <div
        className="relative mx-auto select-none"
        style={{
          width: `${boardW}px`,
          height: `${boardH}px`,
          backgroundImage: `linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)`,
          backgroundSize: `${cellPx}px ${cellPx}px`,
        }}
      >
        {items.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-bold text-[#6c758a]">
            {emptyText}
          </div>
        )}
        {items.map((item) => {
          const dims = getDims(item, item.rotated)
          const rStyle = RARITY_STYLE[item.rarity] || RARITY_STYLE.common
          const isSelected = selectedUid === item.uid
          const dimmed = !matchesFilter(item, filter)
          return (
            <button
              key={item.uid}
              type="button"
              onClick={() => onSelect(item.uid)}
              onDoubleClick={() => onDoubleClickItem(item.uid)}
              title={`${item.name}${item.plus > 0 ? ` +${item.plus}` : ''} — ดับเบิลคลิกเพื่อย้าย`}
              className={`absolute flex flex-col items-center justify-center rounded-[7px] border-2 transition cursor-pointer overflow-hidden ${
                isSelected
                  ? 'ring-2 ring-[#ffd624] border-[#ffd624] z-20 brightness-110'
                  : 'border-[#161820] hover:brightness-115 z-10'
              } ${dimmed ? 'opacity-25' : 'opacity-100'}`}
              style={{
                left: `${item.gx * cellPx + 2}px`,
                top: `${item.gy * cellPx + 2}px`,
                width: `${dims.w * cellPx - 4}px`,
                height: `${dims.h * cellPx - 4}px`,
                background: `linear-gradient(180deg, ${hexToRgba(rStyle.hex, 0.34)} 0%, rgba(22,25,34,0.92) 100%)`,
                boxShadow: isSelected
                  ? `0 0 12px ${hexToRgba(rStyle.hex, 0.65)}`
                  : `inset 0 1px 0 ${hexToRgba(rStyle.hex, 0.45)}`,
              }}
            >
              <ItemIcon
                item={item}
                imgClassName={
                  Math.min(dims.w, dims.h) >= 2
                    ? 'w-11 h-11 object-contain pointer-events-none'
                    : 'w-7 h-7 object-contain pointer-events-none'
                }
              />
              {item.plus > 0 && (
                <span className="absolute top-0.5 right-0.5 rounded bg-[#161820]/90 px-1 font-mono-code text-[9px] font-extrabold text-[#ffd624]">
                  +{item.plus}
                </span>
              )}
              {item.qty > 1 && (
                <span className="absolute bottom-0.5 right-0.5 rounded bg-[#161820]/90 px-1 font-mono-code text-[9px] font-extrabold text-white">
                  ×{item.qty}
                </span>
              )}
              <span
                className="absolute bottom-0 left-0 right-0 h-[3px]"
                style={{ backgroundColor: rStyle.hex }}
              />
            </button>
          )
        })}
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
  onAutoPackPack,
  onAutoPackStorage,
  onUpgradeStorage,
  onRestAtHome,
  onDepositGold,
  onWithdrawGold,
}: StorageModalProps) {
  const [selected, setSelected] = useState<{
    source: 'pack' | 'storage'
    uid: string
  } | null>(null)
  const [filter, setFilter] = useState<StorageFilter>('all')

  const tier = getStorageTier(snapshot.storageLevel)
  const nextTier = STORAGE_TIERS[tier.level] ?? null
  const packUsed = useMemo(() => countUsedCells(snapshot.gridItems), [snapshot.gridItems])
  const storageUsed = useMemo(
    () => countUsedCells(snapshot.storageItems),
    [snapshot.storageItems],
  )

  const resolvedSelected = useMemo(() => {
    if (selected?.source === 'pack') {
      const it = snapshot.gridItems.find((x) => x.uid === selected.uid)
      if (it) return { source: 'pack' as const, item: it }
    } else if (selected?.source === 'storage') {
      const it = snapshot.storageItems.find((x) => x.uid === selected.uid)
      if (it) return { source: 'storage' as const, item: it }
    }
    if (snapshot.gridItems.length > 0) {
      return { source: 'pack' as const, item: snapshot.gridItems[0] }
    }
    if (snapshot.storageItems.length > 0) {
      return { source: 'storage' as const, item: snapshot.storageItems[0] }
    }
    return null
  }, [selected, snapshot.gridItems, snapshot.storageItems])

  const selectedRarity = resolvedSelected
    ? RARITY_STYLE[resolvedSelected.item.rarity] || RARITY_STYLE.common
    : null

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="บ้านพัก & คลังเก็บของ Sunhaven"
      subtitle={`คลังส่วนตัว Lv.${tier.level} ${tier.label} · ดับเบิลคลิกไอเทมเพื่อฝาก/เบิกทันที`}
      icon={<Home className="h-4 w-4 text-[#ffd624]" />}
      headerGradient="linear-gradient(180deg, #f59e0b 0%, #b45309 100%)"
      maxWidthClass="max-w-5xl"
      heightClass="h-[min(88vh,calc(100dvh-1.5rem))]"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5 sm:p-4 bg-[#1d202b]">
        {/* Top Home Services Strip: Rest Buff + Gold Safe + Vault Upgrade */}
        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-3">
          {/* Rest at Home */}
          <div className="rounded-[10px] border-[3px] border-[#161820] bg-[#252a38] p-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#7ee2b4]">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>พักผ่อนที่บ้าน</span>
              </div>
              <div className="text-[10.5px] text-[#b8c2d8] mt-0.5 leading-snug">
                {snapshot.restBuffTime > 0
                  ? `Well-Rested เหลือ ${formatRestTime(snapshot.restBuffTime)} (+15% XP, +10% SPD)`
                  : 'ฮีลเต็ม 100% + บัฟ +15% XP & +10% ความเร็ว 5 นาที'}
              </div>
            </div>
            <button
              type="button"
              onClick={onRestAtHome}
              className="stud-card shrink-0 px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm cursor-pointer hover:brightness-110 active:translate-y-[1px]"
              style={{ background: 'linear-gradient(180deg, #22c55e 0%, #15803d 100%)' }}
            >
              พักผ่อน
            </button>
          </div>

          {/* Safe Gold Vault */}
          <div className="rounded-[10px] border-[3px] border-[#161820] bg-[#252a38] p-2.5 flex flex-col justify-between gap-1.5">
            <div className="flex items-center justify-between text-xs font-extrabold">
              <span className="flex items-center gap-1.5 text-[#ffd624]">
                <Coins className="h-3.5 w-3.5" />
                ตู้นิรภัย Gold
              </span>
              <span className="font-mono-code text-[11px] text-white">
                คลัง: <span className="text-[#ffd624]">{snapshot.vaultGold.toLocaleString()} G</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                disabled={snapshot.gold < 100}
                onClick={() => onDepositGold(100)}
                className="rpg-btn-iron px-2 py-0.5 text-[10px] font-bold disabled:opacity-40 cursor-pointer"
              >
                ฝาก 100
              </button>
              <button
                type="button"
                disabled={snapshot.gold <= 0}
                onClick={() => onDepositGold(snapshot.gold)}
                className="rpg-btn-iron px-2 py-0.5 text-[10px] font-bold disabled:opacity-40 cursor-pointer"
              >
                ฝากหมด ({snapshot.gold})
              </button>
              <button
                type="button"
                disabled={snapshot.vaultGold < 100}
                onClick={() => onWithdrawGold(100)}
                className="rpg-btn-iron px-2 py-0.5 text-[10px] font-bold disabled:opacity-40 cursor-pointer"
              >
                ถอน 100
              </button>
              <button
                type="button"
                disabled={snapshot.vaultGold <= 0}
                onClick={() => onWithdrawGold(snapshot.vaultGold)}
                className="rpg-btn-iron px-2 py-0.5 text-[10px] font-bold disabled:opacity-40 cursor-pointer"
              >
                ถอนหมด
              </button>
            </div>
          </div>

          {/* Upgrade Vault */}
          <div className="rounded-[10px] border-[3px] border-[#161820] bg-[#252a38] p-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#fbbf24]">
                <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                <span>ขยายคลังเก็บของ</span>
              </div>
              <div className="text-[10.5px] text-[#b8c2d8] mt-0.5">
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
                className="stud-card shrink-0 px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm cursor-pointer hover:brightness-110 active:translate-y-[1px] disabled:opacity-45 disabled:cursor-not-allowed"
                style={{ background: 'linear-gradient(180deg, #f59e0b 0%, #d97706 100%)' }}
              >
                {tier.upgradeCost} G
              </button>
            ) : (
              <span className="rounded-[6px] border-2 border-[#161820] bg-[#34d399]/20 px-2.5 py-1 font-mono-code text-[10px] font-extrabold text-[#7ee2b4]">
                MAX
              </span>
            )}
          </div>
        </div>

        {/* Side-by-side Backpack & Home Storage Grids */}
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2 flex-1 min-h-0">
          {/* LEFT: Backpack */}
          <div className="flex flex-col gap-2 rounded-[12px] border-[3px] border-[#161820] bg-[#222634] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-xs font-extrabold uppercase tracking-wider text-[#60a5fa]">
                  กระเป๋าติดตัว ({GRID_COLS}×{GRID_ROWS})
                </h2>
                <div className="font-mono-code text-[10.5px] text-[#9aa5bd]">
                  ใช้ไป {packUsed}/{TOTAL_CELLS} ช่อง · {snapshot.gridItems.length} ชิ้น
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onDepositAll(true)}
                  disabled={snapshot.gridItems.length === 0}
                  className="stud-card px-2.5 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm cursor-pointer hover:brightness-110 disabled:opacity-45"
                  style={{ background: 'linear-gradient(180deg, #3b82f6 0%, #1d4ed8 100%)' }}
                  title="ฝากของทั้งหมดเข้าคลัง ยกเว้นยาฟื้นเลือด"
                >
                  ฝากทั้งหมด (เว้นยา)
                </button>
                <button
                  type="button"
                  onClick={() => onDepositAll(false)}
                  disabled={snapshot.gridItems.length === 0}
                  className="rpg-btn-iron px-2 py-1 text-[10.5px] font-bold disabled:opacity-45 cursor-pointer"
                >
                  ฝากหมด
                </button>
                <button
                  type="button"
                  onClick={onAutoPackPack}
                  className="rpg-btn-iron px-2 py-1 text-[10.5px] font-bold cursor-pointer"
                >
                  จัดเรียง
                </button>
              </div>
            </div>

            <TetrisReadoutGrid
              items={snapshot.gridItems}
              cols={GRID_COLS}
              rows={GRID_ROWS}
              selectedUid={selected?.source === 'pack' ? selected.uid : resolvedSelected?.source === 'pack' ? resolvedSelected.item.uid : null}
              emptyText="กระเป๋าว่างเปล่า"
              onSelect={(uid) => setSelected({ source: 'pack', uid })}
              onDoubleClickItem={(uid) => onDepositItem(uid)}
            />
          </div>

          {/* RIGHT: Home Storage Vault */}
          <div className="flex flex-col gap-2 rounded-[12px] border-[3px] border-[#161820] bg-[#222634] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-1.5 font-display text-xs font-extrabold uppercase tracking-wider text-[#fbbf24]">
                  <Warehouse className="h-3.5 w-3.5" />
                  คลังที่บ้าน Lv.{tier.level} ({tier.cols}×{tier.rows})
                </h2>
                <div className="font-mono-code text-[10.5px] text-[#9aa5bd]">
                  ใช้ไป {storageUsed}/{tier.cells} ช่อง · {snapshot.storageItems.length} ชิ้น
                </div>
              </div>
              <button
                type="button"
                onClick={onAutoPackStorage}
                className="rpg-btn-iron px-2.5 py-1 text-[10.5px] font-bold cursor-pointer"
              >
                จัดเรียงคลัง
              </button>
            </div>

            {/* Category filter pills */}
            <div className="flex flex-wrap items-center gap-1">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilter(opt.id)}
                  className={`rounded-[6px] border-2 px-2 py-0.5 text-[10px] font-extrabold transition cursor-pointer ${
                    filter === opt.id
                      ? 'border-[#161820] bg-[#f59e0b] text-white stud-text-stroke-sm'
                      : 'border-[#161820] bg-[#1a1d28] text-[#9aa5bd] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <TetrisReadoutGrid
              items={snapshot.storageItems}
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

        {/* Bottom Selected Item Inspector & Transfer CTA */}
        <div className="rounded-[10px] border-[3px] border-[#161820] bg-[#252a38] px-3 py-2.5 flex flex-wrap items-center justify-between gap-3">
          {resolvedSelected && selectedRarity ? (
            <>
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] border-2 border-[#161820]"
                  style={{ background: hexToRgba(selectedRarity.hex, 0.28) }}
                >
                  <ItemIcon
                    item={resolvedSelected.item}
                    imgClassName="w-9 h-9 object-contain pointer-events-none"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-extrabold text-white">
                      {resolvedSelected.item.name}
                      {resolvedSelected.item.plus > 0 ? ` +${resolvedSelected.item.plus}` : ''}
                    </span>
                    <span
                      className="rounded px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase"
                      style={{
                        backgroundColor: hexToRgba(selectedRarity.hex, 0.22),
                        color: selectedRarity.hex,
                      }}
                    >
                      {resolvedSelected.item.rarity}
                    </span>
                    <span className="rounded bg-[#161820] px-1.5 py-0.5 text-[9.5px] font-bold text-[#9aa5bd]">
                      {resolvedSelected.source === 'pack' ? 'อยู่ในกระเป๋า' : 'อยู่ในคลังที่บ้าน'}
                    </span>
                  </div>
                  <div className="truncate text-[11px] text-[#b8c2d8] mt-0.5">
                    {formatItemSpecLine(resolvedSelected.item)}
                  </div>
                </div>
              </div>

              {resolvedSelected.source === 'pack' ? (
                <button
                  type="button"
                  onClick={() => onDepositItem(resolvedSelected.item.uid)}
                  className="stud-card inline-flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold stud-text-stroke-sm cursor-pointer hover:brightness-110 active:translate-y-[1px]"
                  style={{ background: 'linear-gradient(180deg, #f59e0b 0%, #d97706 100%)' }}
                >
                  <PackageCheck className="h-4 w-4" />
                  ฝากเข้าคลัง
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onWithdrawItem(resolvedSelected.item.uid)}
                  className="stud-card inline-flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold stud-text-stroke-sm cursor-pointer hover:brightness-110 active:translate-y-[1px]"
                  style={{ background: 'linear-gradient(180deg, #2ca4ff 0%, #006be6 100%)' }}
                >
                  <ArrowLeft className="h-4 w-4" />
                  เบิกใส่กระเป๋า
                </button>
              )}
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
