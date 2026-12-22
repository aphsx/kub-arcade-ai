'use client'

import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ChevronsUp,
  ExternalLink,
  Flame,
  Gem,
  Hammer,
  HeartCrack,
  Lock,
  Minus,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Star,
  Wrench,
} from 'lucide-react'
import { type PointerEvent as ReactPointerEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { COST_ICON_META, relicToIconItem } from '@/components/game/forge/forgeShared'
import { ItemIcon } from '@/components/game/ItemIcon'
import { ITEM_TEMPLATES } from '@/game/data/catalog'
import { RARITY_STYLE } from '@/game/data/rarity'
import {
  calcRepairRequirements,
  ENHANCE_MILESTONES,
  type EnhanceRule,
  getEnhanceAuraColor,
  getEnhanceRule,
  MAX_ENHANCE_LEVEL,
} from '@/game/economy/EnhancementSystem'
import {
  canAwakenWithFodder,
  getAwakeningCost,
} from '@/game/economy/ItemUtilitySystem'
import { getWeaponEvolutionPlan, getWeaponLine } from '@/game/engine/ForgingController'
import { getTotalMaterialCount } from '@/game/systems/materialLedger'
import { getEnhanceStat } from '@/game/systems/stats'
import type {
  EquipmentSlotId,
  ForgeArchetype,
  GameUISnapshot,
  ItemInstance,
  MaterialKey,
} from '@/game/types'
import type { LastTxRecord } from '@/hooks/useKubWallet'
import type { OwnedOnChainRelic } from '@/hooks/useVerdantContracts'

export interface ForgeOnChainProps {
  contractsReady: boolean
  isConnectedOnChain: boolean
  myRelics: OwnedOnChainRelic[]
  busyLabel: string | null
  errorMessage: string | null
  lastTx: LastTxRecord | null
  onEnhanceNft: (tokenId: string, name: string) => Promise<LastTxRecord | null>
}

export interface EnhanceStationActions {
  onChainForge?: ForgeOnChainProps
  onEnhanceItem?: (itemUid: string, useProtection: boolean) => void
  onRepairAll?: () => void
  onAwakenGear?: (targetUid: string, fodderUid: string) => void
  onEvolveWeapon?: (archetype: ForgeArchetype, targetTier: 2 | 3 | 4 | 5, baseUid?: string) => void
}

type ServiceId = 'enhance' | 'evolve' | 'awaken'
type Selection =
  | { kind: 'slot'; slot: EquipmentSlotId }
  | { kind: 'bag'; uid: string; gx: number; gy: number }
  | { kind: 'relic'; tokenId: string }
type Cost = { key: 'gold' | MaterialKey; need: number }

const SERVICES: Array<{ id: ServiceId; label: string; icon: typeof Hammer }> = [
  { id: 'enhance', label: 'ตีบวก', icon: Hammer },
  { id: 'evolve', label: 'เลื่อนขั้น', icon: ChevronsUp },
  { id: 'awaken', label: 'รวมของซ้ำ', icon: Star },
]

const SLOTS: Array<{ id: EquipmentSlotId; label: string }> = [
  { id: 'weapon', label: 'อาวุธ' },
  { id: 'offhand', label: 'มือรอง' },
  { id: 'head', label: 'หมวก' },
  { id: 'body', label: 'เกราะ' },
  { id: 'cloak', label: 'ผ้าคลุม' },
  { id: 'accessory', label: 'แหวน' },
]

const RISK: Record<EnhanceRule['penalty'], { pip: string; text: string; label: string }> = {
  safe: { pip: '#22c55e', text: 'text-[#4ade80]', label: 'ปลอดภัย' },
  downgrade_1: { pip: '#f59e0b', text: 'text-[#fcd34d]', label: 'ลด 1 ขั้น' },
  downgrade_2: { pip: '#ea580c', text: 'text-[#fdba74]', label: 'ลด 2 ขั้น' },
  destroy: { pip: '#e11d48', text: 'text-[#ff8aa1]', label: 'แตกหาย' },
}

const RELIC_MAX_PLUS = 5
/** How long the hammer swings before the result shows. */
const STRIKE_MS = 620

const compact = (n: number) => (n >= 10_000 ? `${Math.floor(n / 1000)}k` : n.toLocaleString())
const rarityOf = (r?: ItemInstance['rarity']) => RARITY_STYLE[r || 'common'] || RARITY_STYLE.common

/** Same recessed look as `.rpg-slot`, for the box that only exists on wide screens. */
const PANEL_LG =
  'lg:rounded-[8px] lg:border-[3px] lg:border-[#161820] lg:bg-gradient-to-b lg:from-[#2d323e] lg:to-[#232732] lg:shadow-[inset_0_3px_6px_rgba(0,0,0,0.45),0_2px_0_rgba(255,255,255,0.06)]'

/** Why a piece cannot be used up to give `target` a star. Mirrors `canAwakenWithFodder`. */
function fodderRefusal(target: ItemInstance, piece: ItemInstance): string {
  if (piece.uid === target.uid) return 'ชิ้นนี้เป็นชิ้นหลักอยู่แล้ว'
  if (piece.locked) return `${piece.name} ล็อกอยู่ ปลดล็อกในกระเป๋าก่อน`
  if (piece.origin === 'starter') return 'ของเริ่มต้นใช้รวมไม่ได้'
  if (piece.unextractedZone5) return 'ต้องนำของชิ้นนี้ออกจากเขตเสี่ยงภัยก่อน'
  if (piece.slot !== target.slot) return `ต้องเป็น${SLOTS.find((s) => s.id === target.slot)?.label ?? 'ของชนิดเดียวกัน'}เหมือนกัน`
  return `ต้องเป็นชื่อเดียวกัน หรือระดับ ${rarityOf(target.rarity).label} เหมือนกัน`
}

/* ------------------------------------------------------------------ parts */

function GearTile({
  item,
  active,
  onClick,
  caption,
  title,
  mark,
  cell,
  onPointerDown,
}: {
  item: Partial<ItemInstance> | null
  active?: boolean
  onClick?: () => void
  caption?: string
  title?: string
  /** usable = can go in the merge slot, used = already in it */
  mark?: 'usable' | 'used'
  /** Fills a board cell instead of standing on its own */
  cell?: boolean
  onPointerDown?: (e: ReactPointerEvent) => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onPointerDown={onPointerDown}
      disabled={!item}
      aria-pressed={active}
      title={title ?? (item ? `${item.name}${item.plus ? ` +${item.plus}` : ''}` : `${caption}: ว่าง`)}
      className={`flex shrink-0 select-none flex-col items-center gap-0.5 ${cell ? 'h-full w-full' : ''} ${item ? 'cursor-pointer' : 'cursor-not-allowed'}`}
    >
      <span
        className={`stud-card flex ${cell ? 'h-full w-full' : 'h-12 w-12'} items-center justify-center overflow-hidden transition ${
          active ? 'outline-[3px] outline-[#ffd624]' : mark === 'used' ? 'opacity-35' : mark === 'usable' ? 'outline-[3px] outline-[#4ade80]' : item ? 'hover:brightness-110' : 'opacity-60'
        }`}
        style={{ background: item ? rarityOf(item.rarity).studBg : '#171b24' }}
      >
        {item ? (
          <ItemIcon item={item} imgClassName="w-9 h-9 object-contain pointer-events-none" />
        ) : (
          <Shield className="h-4 w-4 text-[#475569]" />
        )}
        {(item?.plus ?? 0) > 0 && (
          <span className="absolute right-0 top-0 z-20 rounded-bl-[4px] bg-[#161820]/90 px-1 font-mono-code text-[9px] font-extrabold leading-tight text-[#ffd624]">
            +{item?.plus}
          </span>
        )}
        {mark === 'usable' && (
          <span className="absolute bottom-0 left-0 z-20 rounded-tr-[4px] bg-[#16a34a] p-px">
            <Plus className="h-3 w-3 text-white" strokeWidth={4} />
          </span>
        )}
        {item?.corrupted && <Flame className="absolute bottom-0.5 left-0.5 z-20 h-3 w-3 text-[#e879f9]" />}
      </span>
      {caption && (
        <span className={`text-[10px] font-bold ${active ? 'text-[#ffd624]' : 'text-[#aeb8cc]'}`}>{caption}</span>
      )}
    </button>
  )
}

/** One recessed board of square cells, the same look as the bag and the vault. */
function Board({ children, count, min, emptyText }: { children: ReactNode[]; count: number; min: number; emptyText?: string }) {
  const total = Math.max(min, Math.ceil(count / 6) * 6)
  return (
    <div className="relative grid grid-cols-6 overflow-hidden rounded-[9px] border-[3px] border-[#161820] bg-[#1f232d] shadow-[inset_0_4px_10px_rgba(0,0,0,0.55)] lg:grid-cols-3">
      {Array.from({ length: total }, (_, i) => (
        <div
          key={i}
          className="aspect-square border border-[#161820]/65 bg-[#252a36]/75 p-[3px] shadow-[inset_0_2px_4px_rgba(0,0,0,0.35)]"
        >
          {children[i]}
        </div>
      ))}
      {count === 0 && emptyText && (
        <p className="pointer-events-none absolute inset-0 flex items-center justify-center px-3 text-center text-[11px] font-bold leading-snug text-[#9aa5bd]">
          {emptyText}
        </p>
      )}
    </div>
  )
}

/** A big piece in the merge row: main + used = result. */
function MergeTile({ item, stars, faded }: { item: Partial<ItemInstance>; stars: number; faded?: boolean }) {
  return (
    <span
      className={`stud-card flex h-[68px] w-[68px] items-center sm:h-[84px] sm:w-[84px] justify-center overflow-hidden ${faded ? 'opacity-45' : ''}`}
      style={{ background: rarityOf(item.rarity).studBg }}
    >
      <span className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
      <ItemIcon item={item} showBurst imgClassName="w-12 h-12 sm:w-14 sm:h-14 object-contain pointer-events-none" />
      {(item.plus ?? 0) > 0 && (
        <span className="absolute right-0.5 top-0.5 z-20 rounded-[5px] border-2 border-[#161820] bg-[#ffd624] px-1 font-mono-code text-[11px] font-extrabold leading-tight stud-text-stroke-sm">
          +{item.plus}
        </span>
      )}
      {stars > 0 && (
        <span className="absolute inset-x-0 bottom-0.5 z-20 flex justify-center">
          {Array.from({ length: stars }, (_, i) => (
            <Star key={i} className="h-4 w-4 fill-[#ffd624] text-[#161820]" />
          ))}
        </span>
      )}
    </span>
  )
}

/** The big item on the anvil, with a hammer that swings while a service runs. */
function Anvil({ item, striking, badge }: { item: Partial<ItemInstance>; striking: boolean; badge?: string }) {
  const aura = getEnhanceAuraColor(item.plus ?? 0)
  const glow = aura === null ? undefined : `#${aura.toString(16).padStart(6, '0')}`
  return (
    <div className="relative mx-auto flex h-[124px] w-[190px] items-end justify-center">
      {glow && (
        <div
          className="pointer-events-none absolute left-1/2 top-0 h-28 w-28 -translate-x-1/2 rounded-full opacity-60 blur-xl"
          style={{ background: glow }}
        />
      )}
      <svg viewBox="0 0 190 46" aria-hidden="true" className="absolute bottom-0 h-[46px] w-[190px]">
        <path
          d="M8 6h166c0 12-14 18-34 19l-12 8h14v11H48V33h14l-10-8C28 24 12 18 8 6Z"
          fill="#4b556b"
          stroke="#161820"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path d="M12 8h158" stroke="#8b97b0" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <div
        className={`stud-card z-10 mb-[36px] flex h-[84px] w-[84px] items-center justify-center overflow-hidden ${
          striking ? 'forge-hit' : ''
        }`}
        style={{ background: rarityOf(item.rarity).studBg }}
      >
        <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
        <ItemIcon item={item} showBurst imgClassName="w-16 h-16 object-contain pointer-events-none" />
        {badge && (
          <span className="absolute right-0.5 top-0.5 z-20 rounded-[5px] border-2 border-[#161820] bg-[#ffd624] px-1 font-mono-code text-[11px] font-extrabold leading-tight stud-text-stroke-sm">
            {badge}
          </span>
        )}
      </div>
      {striking && (
        <Hammer className="forge-hammer absolute right-1 top-0 z-20 h-12 w-12 text-white drop-shadow-[0_3px_0_#161820]" />
      )}
    </div>
  )
}

function BeforeAfter({ label, from, to }: { label: string; from: string; to: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[7px] border-2 border-[#161820] bg-[#181c26] px-3 py-1.5 font-mono-code text-[13px] font-extrabold">
      <span className="text-[11px] text-[#9aa7bf]">{label}</span>
      <span className="inline-flex items-center gap-2">
        <span className="text-[#cfd7e8]">{from}</span>
        <ArrowRight className="h-3.5 w-3.5 text-[#64748b]" />
        <span className="text-[#4ade80]">{to}</span>
      </span>
    </div>
  )
}

function Hint({ children }: { children: ReactNode }) {
  return <p className="text-center text-[12px] leading-snug text-[#aeb8cc]">{children}</p>
}

function PanelTitle({ children, count }: { children: ReactNode; count?: number }) {
  return (
    <h3 className="flex items-center gap-1.5 font-display text-xs font-extrabold tracking-wide stud-text-stroke-sm">
      {children}
      {count !== undefined && (
        <span className="rounded-[5px] border-2 border-[#161820] bg-[#222631] px-1.5 font-mono-code text-[10px] font-bold">{count}</span>
      )}
    </h3>
  )
}

function Outcome({ icon: Icon, tone, label, children }: { icon: typeof Hammer; tone: string; label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 px-2.5 py-1.5 text-[12px]">
      <Icon className={`h-4 w-4 shrink-0 ${tone}`} />
      <span className={`shrink-0 font-extrabold ${tone}`}>{label}</span>
      <span className="ml-auto text-right font-bold text-[#e2e8f0]">{children}</span>
    </div>
  )
}

function OutcomeBox({ children }: { children: ReactNode }) {
  return (
    <div className="divide-y-2 divide-[#161820] rounded-[8px] border-2 border-[#161820] bg-[#181c26]">{children}</div>
  )
}

/** Plus levels 1-15, coloured by what a failed attempt at that level costs. */
function PlusTrack({ plus }: { plus: number }) {
  return (
    <div className="space-y-1.5">
      <div className="flex gap-[3px]">
        {Array.from({ length: MAX_ENHANCE_LEVEL }, (_, i) => {
          const level = i + 1
          const rule = getEnhanceRule(i)
          const milestone = ENHANCE_MILESTONES.find((m) => m.plus === level)
          const color = RISK[rule?.penalty ?? 'safe'].pip
          const next = level === plus + 1
          return (
            <div key={level} className="flex-1" title={milestone ? `+${level}: ${milestone.label}` : `+${level}`}>
              <div
                className={`h-3 rounded-[3px] border-2 ${next ? 'border-white' : 'border-[#161820]'}`}
                style={{ background: level <= plus ? color : `color-mix(in srgb, ${color} 26%, #141821)` }}
              />
              <div
                className={`mt-0.5 text-center font-mono-code text-[9px] font-bold leading-none ${
                  next ? 'text-white' : milestone ? 'text-[#ffd624]' : 'text-[#7b879e]'
                }`}
              >
                {level}
              </div>
            </div>
          )
        })}
      </div>
      <div className="flex flex-wrap justify-center gap-x-3 gap-y-0.5 text-[10px] font-bold text-[#aeb8cc]">
        <span>ถ้าพลาด:</span>
        {Object.values(RISK).map((r) => (
          <span key={r.label} className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-[2px]" style={{ background: r.pip }} />
            {r.label}
          </span>
        ))}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- station */

export function EnhanceStation({
  snapshot,
  onChainForge,
  onEnhanceItem,
  onRepairAll,
  onAwakenGear,
  onEvolveWeapon,
}: EnhanceStationActions & { snapshot: GameUISnapshot }) {
  const [selection, setSelection] = useState<Selection>({ kind: 'slot', slot: 'weapon' })
  const [service, setService] = useState<ServiceId>('enhance')
  const [wantProtection, setWantProtection] = useState(true)
  const [fodderUid, setFodderUid] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [striking, setStriking] = useState(false)
  const timer = useRef<number | null>(null)
  /** Said under the merge slot when a dropped piece does not fit */
  const [refusal, setRefusal] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ item: Partial<ItemInstance>; over: string | null } | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const endDrag = useRef<(() => void) | null>(null)
  const justDragged = useRef(false)

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
      endDrag.current?.()
    },
    [],
  )

  const resetPicks = () => {
    setFodderUid(null)
    setRefusal(null)
    setConfirming(false)
  }
  const select = (next: Selection) => {
    if (striking) return
    setSelection(next)
    resetPicks()
  }
  const openService = (id: ServiceId) => {
    if (striking) return
    setService(id)
    resetPicks()
  }
  const strike = (fn: () => void) => {
    if (striking) return
    setConfirming(false)
    setStriking(true)
    timer.current = window.setTimeout(() => {
      timer.current = null
      setStriking(false)
      fn()
    }, STRIKE_MS)
  }

  const bagGear = snapshot.gridItems.filter(
    (it) => Boolean(it.slot) && !it.cardId && it.category !== 'goods' && it.category !== 'consumable',
  )
  const relics = onChainForge?.myRelics ?? []
  const relic = selection.kind === 'relic' ? relics.find((r) => r.tokenId === selection.tokenId) ?? null : null
  // Evolving a bag weapon replaces it in the same bag cell, so fall back to the cell when the uid is gone.
  const item =
    selection.kind === 'slot'
      ? snapshot.equipment[selection.slot]
      : selection.kind === 'bag'
        ? bagGear.find((it) => it.uid === selection.uid) ??
          bagGear.find((it) => it.gx === selection.gx && it.gy === selection.gy) ??
          null
        : null

  const have = (key: Cost['key']) => (key === 'gold' ? snapshot.gold : getTotalMaterialCount(snapshot, key))
  const repair = calcRepairRequirements(Object.values(snapshot.equipment))

  const putFodder = (piece: ItemInstance | null) => {
    if (striking) return
    setConfirming(false)
    if (piece && item && !canAwakenWithFodder(item, piece)) {
      setRefusal(fodderRefusal(item, piece))
      return
    }
    setRefusal(null)
    setFodderUid(piece?.uid ?? null)
  }

  /** Mouse and pen drag from the rack. Fingers scroll the rack, so touch uses taps instead. */
  const startDrag = (e: ReactPointerEvent, dragged: Partial<ItemInstance>, from: Selection) => {
    if (e.pointerType === 'touch' || e.button !== 0 || striking) return
    const { clientX: x0, clientY: y0 } = e
    let active = false
    const zoneAt = (ev: PointerEvent) =>
      document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-forge-drop]')?.dataset.forgeDrop ?? null
    const move = (ev: PointerEvent) => {
      if (!active && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return
      active = true
      const box = rootRef.current?.getBoundingClientRect()
      if (box && ghostRef.current) {
        ghostRef.current.style.transform = `translate(${ev.clientX - box.left - 28}px, ${ev.clientY - box.top - 28}px)`
      }
      const over = zoneAt(ev)
      setDrag((d) => (d && d.over === over ? d : { item: dragged, over }))
    }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', stop)
      endDrag.current = null
      setDrag(null)
    }
    const up = (ev: PointerEvent) => {
      stop()
      if (!active) return
      // Letting go over the same tile still fires a click: ignore that one
      justDragged.current = true
      window.setTimeout(() => {
        justDragged.current = false
      }, 0)
      const zone = zoneAt(ev)
      if (zone === 'main') select(from)
      else if (zone === 'fodder') {
        if (from.kind === 'bag') putFodder(dragged as ItemInstance)
        else setRefusal('ใช้ได้เฉพาะของในกระเป๋า')
      }
    }
    endDrag.current = stop
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', stop)
  }
  const onTile = (fn: () => void) => () => {
    if (!justDragged.current) fn()
  }

  /** Right column: what will happen, what it costs, and the one button that does it. */
  const renderAction = (opts: {
    children?: ReactNode
    costs: Cost[]
    label: string
    icon: typeof Hammer
    tone: string
    blocked?: string | null
    confirm?: string | null
    run: () => void
  }) => {
    const short = opts.costs.find((c) => have(c.key) < c.need)
    const blocked =
      opts.blocked ||
      (short ? `ขาด ${COST_ICON_META[short.key]?.label ?? short.key} อีก ${(short.need - have(short.key)).toLocaleString()}` : null)
    const Icon = opts.icon
    return (
      <>
        <div className="space-y-3 max-lg:rounded-[8px] max-lg:border-[3px] max-lg:border-[#161820] max-lg:bg-gradient-to-b max-lg:from-[#2d323e] max-lg:to-[#232732] p-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          {opts.children}
          {opts.costs.length > 0 && (
            <div className="space-y-1.5">
              <PanelTitle>ใช้ต่อครั้ง (มี / ต้องใช้)</PanelTitle>
              <div className="flex flex-wrap gap-2">
                {opts.costs.map((c) => {
                  const meta = COST_ICON_META[c.key]
                  const MatIcon = meta?.icon ?? Gem
                  const ok = have(c.key) >= c.need
                  return (
                    <div key={c.key} className="w-[60px] text-center" title={meta?.label}>
                      <div
                        className={`mx-auto flex h-11 w-11 items-center justify-center rounded-[8px] border-2 border-[#161820] shadow-[0_2px_0_#161820] ${
                          ok ? 'bg-[#2a3244]' : 'bg-[#4a1a27]'
                        }`}
                      >
                        {meta?.img ? (
                          <img src={meta.img} alt="" draggable={false} className="h-7 w-7 object-contain" />
                        ) : (
                          <MatIcon className={`h-6 w-6 ${meta?.color ?? 'text-white'}`} />
                        )}
                      </div>
                      <div className={`mt-1 font-mono-code text-[10px] font-extrabold leading-tight ${ok ? 'text-white' : 'text-[#ff8aa1]'}`}>
                        {compact(have(c.key))}/{c.need.toLocaleString()}
                      </div>
                      <div className="truncate text-[9.5px] font-bold text-[#9aa7bf]">{c.key === 'gold' ? 'Gold' : meta?.short ?? c.key}</div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
        <div className="sticky bottom-0 z-30 max-lg:-bottom-3 shrink-0 border-t-[3px] border-[#161820] px-3 pb-3 pt-2.5 max-lg:-mx-3 max-lg:-mb-3 max-lg:bg-[#2a2f3b] lg:static">
          {confirming && opts.confirm && !blocked ? (
            <div role="alert" className="space-y-2">
              <p className="flex items-start gap-1.5 text-[12px] font-bold leading-snug text-[#ff9bb0]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                {opts.confirm}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  autoFocus
                  onClick={() => setConfirming(false)}
                  className="stud-btn stud-btn-slate py-2 text-[13px] stud-text-stroke-sm"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={() => strike(opts.run)}
                  className="stud-btn stud-btn-pink py-2 text-[13px] stud-text-stroke-sm"
                >
                  ยืนยัน
                </button>
              </div>
            </div>
          ) : (
            // Stays focusable while the hammer swings, so Enter keeps working after the result popup closes
            <button
              type="button"
              disabled={Boolean(blocked)}
              aria-disabled={striking}
              onClick={() => {
                if (striking) return
                if (opts.confirm) setConfirming(true)
                else strike(opts.run)
              }}
              className={`stud-btn ${opts.tone} flex w-full items-center justify-center gap-2 py-2.5 text-[14px] font-extrabold stud-text-stroke-sm`}
            >
              {blocked ? <Lock className="h-4 w-4" /> : <Icon className="h-4 w-4 drop-shadow-[0_2px_0_#161820]" />}
              <span>{blocked ?? (striking ? 'กำลังตี...' : opts.label)}</span>
            </button>
          )}
        </div>
      </>
    )
  }

  // Only weapons evolve, so other pieces never show that tab
  const services = SERVICES.filter((s) => s.id !== 'evolve' || item?.slot === 'weapon')
  const activeService = services.some((s) => s.id === service) ? service : 'enhance'

  const mergeCost = item && activeService === 'awaken' ? getAwakeningCost(item.awakeningStars || 0) : null
  const fodders =
    item && mergeCost
      ? bagGear
          .filter((it) => canAwakenWithFodder(item, it))
          // Least valuable first, so a tap on the empty slot never grabs the good one
          .sort((a, b) => (a.plus || 0) + (a.awakeningStars || 0) * 20 - (b.plus || 0) - (b.awakeningStars || 0) * 20)
      : []
  const fodder = fodders.find((f) => f.uid === fodderUid) ?? null

  let stage: ReactNode = null
  let panel: ReactNode = null

  if (relic) {
    const maxed = relic.plusLevel >= RELIC_MAX_PLUS
    const isAtk = relic.atk > 0
    const stat = isAtk ? relic.atk : relic.def
    stage = (
      <>
        <Anvil item={relicToIconItem(relic)} striking={Boolean(onChainForge?.busyLabel)} badge={`+${relic.plusLevel}`} />
        <div className="text-center">
          <div className="font-display text-[16px] font-extrabold stud-text-stroke-sm">{relic.name}</div>
          <div className="font-mono-code text-[11px] text-[#7dd3fc]">KUB Relic #{relic.tokenId}</div>
        </div>
        {!maxed && (
          <>
            <BeforeAfter label="ระดับ" from={`+${relic.plusLevel}`} to={`+${relic.plusLevel + 1}`} />
            <BeforeAfter label={isAtk ? 'ATK' : 'DEF'} from={String(stat)} to={String(stat + (isAtk ? 6 : 2))} />
          </>
        )}
      </>
    )
    panel = renderAction({
      costs: [],
      label: `ตีบวก +${relic.plusLevel + 1} บนเชน`,
      icon: Hammer,
      tone: 'stud-btn-gold',
      blocked: maxed ? `เต็มขั้น +${RELIC_MAX_PLUS} แล้ว` : onChainForge?.busyLabel,
      run: () => void onChainForge?.onEnhanceNft(relic.tokenId, relic.name),
      children: (
        <>
          <OutcomeBox>
            <Outcome icon={ArrowUp} tone="text-[#4ade80]" label="สำเร็จ 100%">
              ไม่มีพลาด
            </Outcome>
            <Outcome icon={Gem} tone="text-[#7dd3fc]" label="ค่าใช้จ่าย">
              ค่าแก๊ส KUB เท่านั้น
            </Outcome>
          </OutcomeBox>
          <p className="text-[12px] leading-snug text-[#aeb8cc]">ยืนยันธุรกรรมในกระเป๋า ผลจะบันทึกลงตัว NFT บน KUB Mainnet</p>
          {onChainForge?.errorMessage && (
            <p className="rounded-[8px] border-2 border-[#161820] bg-[#3a1620] px-3 py-2 text-[12px] font-semibold text-[#ff9bb0]">
              {onChainForge.errorMessage}
            </p>
          )}
          {onChainForge?.lastTx && (
            <a
              href={onChainForge.lastTx.explorerUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between gap-2 rounded-[8px] border-2 border-[#161820] bg-[#143321] px-3 py-2 text-[12px] font-bold text-[#4ade80]"
            >
              <span className="truncate">{onChainForge.lastTx.label}</span>
              <span className="inline-flex shrink-0 items-center gap-1 underline">
                KubScan <ExternalLink className="h-3 w-3" />
              </span>
            </a>
          )}
        </>
      ),
    })
  } else if (!item) {
    stage = (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 py-10">
        <Hammer className="h-10 w-10 text-[#64748b]" />
        <Hint>เลือกอุปกรณ์จากด้านซ้ายมาวางบนทั่ง</Hint>
      </div>
    )
  } else {
    const plus = item.plus || 0
    const stars = item.awakeningStars || 0
    const stat = getEnhanceStat(item)
    const cursed = item.corrupted ? 'ของต้องคำสาปแล้ว แก้ไขไม่ได้' : null
    const title = (
      <div className="text-center">
        <div className="font-display text-[16px] font-extrabold leading-tight stud-text-stroke-sm">{item.name}</div>
        <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-bold">
          <span
            className="rounded-[5px] border-2 border-[#161820] px-1.5 font-display text-[10px] uppercase stud-text-stroke-sm"
            style={{ background: rarityOf(item.rarity).studBadgeBg }}
          >
            {rarityOf(item.rarity).label}
          </span>
          {stars > 0 && (
            <span className="inline-flex text-[#ffd624]">
              {Array.from({ length: stars }, (_, i) => (
                <Star key={i} className="h-3.5 w-3.5 fill-current" />
              ))}
            </span>
          )}
          {item.locked && (
            <span className="inline-flex items-center gap-1 text-[#fcd34d]">
              <Lock className="h-3 w-3" /> ล็อกอยู่
            </span>
          )}
          {selection.kind === 'bag' && <span className="text-[#7dd3fc]">อยู่ในกระเป๋า</span>}
        </div>
      </div>
    )
    const anvil = <Anvil item={item} striking={striking} badge={plus > 0 ? `+${plus}` : undefined} />

    if (activeService === 'enhance') {
      const rule = getEnhanceRule(plus)
      const nextStat = rule ? getEnhanceStat(item, plus + 1) : null
      const goal = ENHANCE_MILESTONES.find((m) => m.plus > plus)
      stage = (
        <>
          {anvil}
          {title}
          {rule && (
            <div className="flex items-center justify-center gap-3 font-mono-code text-[26px] font-extrabold leading-none">
              <span className="text-[#cfd7e8]">+{plus}</span>
              <ArrowRight className="h-5 w-5 text-[#64748b]" />
              <span className="text-[#ffd624]">+{plus + 1}</span>
            </div>
          )}
          {rule && stat && nextStat && (
            <BeforeAfter label={stat.label} from={String(stat.value)} to={String(nextStat.value)} />
          )}
          {rule && !stat && <Hint>ชิ้นนี้ไม่มี ATK หรือ DEF ให้เพิ่ม การตีบวกจะได้เฉพาะโบนัสพิเศษ</Hint>}
          <PlusTrack plus={plus} />
          {goal && (
            <p className="text-center text-[12px] font-bold text-[#cfd7e8]">
              โบนัสพิเศษถัดไป <span className="text-[#ffd624]">+{goal.plus}</span> {goal.label}
            </p>
          )}
        </>
      )
      if (!rule) {
        panel = renderAction({
          costs: [],
          label: '',
          icon: Hammer,
          tone: 'stud-btn-gold',
          blocked: `เต็มขั้น +${MAX_ENHANCE_LEVEL} แล้ว`,
          run: () => {},
        })
      } else {
        const pct = Math.round(rule.successRate * 100)
        const wards = rule.protectionMat ? have(rule.protectionMat) : 0
        const guarded = Boolean(rule.protectionMat) && wantProtection && wards > 0
        const drop = rule.penalty === 'downgrade_2' ? 2 : rule.penalty === 'downgrade_1' ? 1 : 0
        const breaks = rule.penalty === 'destroy' && !guarded
        const pctTone = pct >= 70 ? '#4ade80' : pct >= 40 ? '#fbbf24' : '#fb7185'
        panel = renderAction({
          costs: [
            { key: 'gold', need: rule.goldCost },
            { key: 'iron', need: rule.ironCost },
            ...(rule.dustCost > 0 ? [{ key: 'arcaneDust' as const, need: rule.dustCost }] : []),
          ],
          label: breaks ? `เสี่ยงตี +${plus + 1}` : `ตีบวก +${plus + 1}`,
          icon: Hammer,
          tone: breaks ? 'stud-btn-pink' : 'stud-btn-gold',
          blocked: cursed,
          confirm: breaks ? `มีโอกาส ${100 - pct}% ที่ ${item.name} จะแตกหายถาวร ตีเลยไหม?` : null,
          run: () => onEnhanceItem?.(item.uid, guarded),
          children: (
            <>
              <div>
                <div className="flex items-end justify-between">
                  <PanelTitle>โอกาสสำเร็จ</PanelTitle>
                  <span className="font-mono-code text-[30px] font-extrabold leading-none" style={{ color: pctTone }}>
                    {pct}%
                  </span>
                </div>
                <div className="mt-1.5 h-3 overflow-hidden rounded-[5px] border-2 border-[#161820] bg-[#12161f]">
                  <div className="h-full transition-all" style={{ width: `${pct}%`, background: pctTone }} />
                </div>
              </div>
              <OutcomeBox>
                <Outcome icon={ArrowUp} tone="text-[#4ade80]" label="สำเร็จ">
                  ขึ้นเป็น +{plus + 1}
                </Outcome>
                {pct < 100 &&
                  (guarded || rule.penalty === 'safe' ? (
                    <Outcome icon={Minus} tone="text-[#7dd3fc]" label="พลาด">
                      คงไว้ที่ +{plus}
                    </Outcome>
                  ) : rule.penalty === 'destroy' ? (
                    <Outcome icon={HeartCrack} tone={RISK.destroy.text} label="พลาด">
                      แตกหาย ได้คืน 12 Dust
                    </Outcome>
                  ) : (
                    <Outcome icon={ArrowDown} tone={RISK[rule.penalty].text} label="พลาด">
                      ลดเหลือ +{Math.max(0, plus - drop)}
                    </Outcome>
                  ))}
              </OutcomeBox>
              {rule.protectionMat && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={guarded}
                  disabled={wards < 1}
                  onClick={() => {
                    setWantProtection((v) => !v)
                    setConfirming(false)
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-[8px] border-2 px-2.5 py-2 text-left shadow-[0_2px_0_#161820] ${
                    guarded ? 'border-[#38bdf8] bg-[#14304a]' : 'border-[#161820] bg-[#1e232e]'
                  } ${wards < 1 ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <ShieldCheck className={`h-6 w-6 shrink-0 ${guarded ? 'text-[#7dd3fc]' : 'text-[#64748b]'}`} />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate text-[12px] font-extrabold text-white">{rule.protectionLabel}</span>
                    <span className="block text-[10.5px] text-[#aeb8cc]">
                      {wards < 1
                        ? 'ไม่มี ปรุงได้ที่โต๊ะปรุงยา'
                        : `${rule.penalty === 'destroy' ? 'กันแตก' : 'กันระดับลด'} ใช้ 1 ชิ้นทุกครั้งที่ตี`}
                    </span>
                  </span>
                  <span className={`shrink-0 font-mono-code text-[12px] font-extrabold ${wards > 0 ? 'text-white' : 'text-[#ff8aa1]'}`}>
                    {wards > 0 ? (guarded ? `ใช้ · มี ${wards}` : `ปิด · มี ${wards}`) : 'มี 0'}
                  </span>
                </button>
              )}
            </>
          ),
        })
      }
    } else if (activeService === 'evolve') {
      const line = getWeaponLine(item.templateId)
      const targetTier = line && line.tier < 5 ? ((line.tier + 1) as 2 | 3 | 4 | 5) : null
      const plan = line && targetTier ? getWeaponEvolutionPlan(snapshot, line.archetype, targetTier, item.uid) : null
      stage = (
        <>
          {anvil}
          {title}
          {line ? (
            <div className="flex items-start justify-center gap-1">
              {line.templateIds.map((id, idx) => {
                const tpl = ITEM_TEMPLATES[id]
                const tier = idx + 1
                return (
                  <div key={id} className="flex items-start gap-1">
                    {idx > 0 && <ArrowRight className="mt-4 h-3 w-3 shrink-0 text-[#64748b]" />}
                    <div className={`w-[52px] text-center ${tier > line.tier + 1 ? 'opacity-50' : ''}`}>
                      <div
                        className={`stud-card mx-auto flex h-11 w-11 items-center justify-center overflow-hidden ${
                          tier === targetTier ? 'outline-[3px] outline-[#ffd624]' : ''
                        }`}
                        style={{ background: rarityOf(tpl?.rarity).studBg }}
                      >
                        <ItemIcon item={tpl} imgClassName="w-8 h-8 object-contain pointer-events-none" />
                      </div>
                      <div className={`mt-1 text-[10px] font-extrabold ${tier === line.tier ? 'text-[#4ade80]' : tier === targetTier ? 'text-[#ffd624]' : 'text-[#9aa7bf]'}`}>
                        {tier === line.tier ? 'ตอนนี้' : `ขั้น ${tier}`}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <Hint>
              อาวุธชิ้นนี้ไม่มีสายเลื่อนขั้น ใช้ได้กับอาวุธที่ตีเองจากแท็บตีอาวุธ
            </Hint>
          )}
          {plan && (
            <p className="text-center text-[13px] font-bold text-[#cfd7e8]">
              เลื่อนเป็น <span className="text-[#ffd624]">{plan.targetName}</span>
            </p>
          )}
        </>
      )
      panel = renderAction({
        costs: plan
          ? [
              { key: 'gold', need: plan.goldCost },
              { key: plan.alloyKey, need: plan.alloyQty },
            ]
          : [],
        label: `เลื่อนเป็นขั้น ${targetTier}`,
        icon: ChevronsUp,
        tone: 'stud-btn-gold',
        blocked: !line
          ? 'ชิ้นนี้เลื่อนขั้นไม่ได้'
          : !plan
            ? 'ขั้นสูงสุดแล้ว'
            : item.locked
              ? 'ปลดล็อกไอเทมก่อน'
              : plus < plan.minPlus
                ? `ต้องตีบวกถึง +${plan.minPlus} ก่อน`
                : null,
        run: () => {
          if (line && targetTier) onEvolveWeapon?.(line.archetype, targetTier, item.uid)
        },
        children: plan && (
          <OutcomeBox>
            <Outcome icon={ArrowDown} tone="text-[#fcd34d]" label="ระดับ +">
              เหลือครึ่งเดียว{plus >= plan.minPlus ? ` (+${plan.nextPlus})` : ''}
            </Outcome>
            <Outcome icon={RefreshCw} tone="text-[#7dd3fc]" label="ออฟชัน">
              สุ่มใหม่ทั้งหมด
            </Outcome>
            <Outcome icon={Star} tone="text-[#4ade80]" label="ดาว / คุณภาพ">
              คงเดิม
            </Outcome>
            {plan.cardsToRefund > 0 && (
              <Outcome icon={Gem} tone="text-[#4ade80]" label="การ์ด">
                ได้คืน {plan.cardsToRefund} ใบ
              </Outcome>
            )}
          </OutcomeBox>
        ),
      })
    } else {
      const cost = mergeCost
      const nextStat = cost ? getEnhanceStat(item, plus, stars + 1) : null
      stage = (
        <>
          {cost ? (
            <>
              <div className={`flex items-start justify-center gap-1 pt-2 sm:gap-3 ${striking ? 'forge-hit' : ''}`}>
                <div className="w-[72px] text-center sm:w-[92px]">
                  <div
                    data-forge-drop="main"
                    className={`mx-auto flex w-fit rounded-[10px] ${drag?.over === 'main' ? 'outline-4 outline-[#ffd624]' : ''}`}
                  >
                    <MergeTile item={item} stars={stars} />
                  </div>
                  <div className="mt-1.5 text-[11px] font-extrabold text-[#ffd624]">ชิ้นหลัก</div>
                </div>
                <div className="flex h-[68px] flex-col sm:h-[84px] items-center justify-center gap-2">
                  <Plus className="h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" strokeWidth={4} />
                  {fodder && (
                    <button
                      type="button"
                      title="สลับชิ้นหลักกับชิ้นที่ใช้"
                      aria-label="สลับชิ้นหลักกับชิ้นที่ใช้"
                      onClick={() => {
                        if (striking) return
                        select({ kind: 'bag', uid: fodder.uid, gx: fodder.gx, gy: fodder.gy })
                        if (selection.kind === 'bag' && canAwakenWithFodder(fodder, item)) setFodderUid(item.uid)
                      }}
                      className="stud-btn stud-btn-slate p-1.5"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="w-[72px] text-center sm:w-[92px]">
                  <button
                    type="button"
                    data-forge-drop="fodder"
                    title={fodder ? 'แตะเพื่อเอาออก' : 'ลากของมาวาง หรือแตะเพื่อใส่ให้อัตโนมัติ'}
                    disabled={!fodder && fodders.length === 0}
                    onClick={() => putFodder(fodder ? null : fodders[0])}
                    className={`relative mx-auto flex h-[68px] w-[68px] sm:h-[84px] sm:w-[84px] items-center justify-center rounded-[10px] ${
                      drag?.over === 'fodder' ? 'outline-4 outline-[#4ade80]' : ''
                    } ${
                      fodder
                        ? 'cursor-pointer'
                        : `border-[3px] border-dashed bg-[#1a1f2b] shadow-[inset_0_3px_6px_rgba(0,0,0,0.45)] ${
                            fodders.length > 0 ? 'cursor-pointer border-[#4ade80]' : 'border-[#475569]'
                          }`
                    }`}
                  >
                    {fodder ? (
                      <MergeTile item={fodder} stars={fodder.awakeningStars || 0} />
                    ) : (
                      <>
                        <ItemIcon item={{ ...item, plus: 0 }} imgClassName="w-12 h-12 object-contain opacity-25 grayscale pointer-events-none" />
                        <Plus className={`absolute h-7 w-7 ${fodders.length > 0 ? 'text-[#4ade80]' : 'text-[#64748b]'}`} strokeWidth={4} />
                      </>
                    )}
                  </button>
                  <div className="mt-1.5 text-[11px] font-extrabold text-[#ff8aa1]">{fodder ? 'จะหายไป' : 'ชิ้นที่ใช้'}</div>
                </div>
                <div className="flex h-[68px] items-center sm:h-[84px]">
                  <ArrowRight className="h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" strokeWidth={4} />
                </div>
                <div className="w-[72px] text-center sm:w-[92px]">
                  <div className="mx-auto w-fit">
                    <MergeTile item={item} stars={stars + 1} faded={!fodder} />
                  </div>
                  <div className="mt-1.5 text-[11px] font-extrabold text-[#4ade80]">ได้ {stars + 1} ดาว</div>
                </div>
              </div>
              <p role="status" className={`text-center text-[12px] font-bold leading-snug ${refusal ? 'text-[#ff8aa1]' : 'text-[#cfd7e8]'}`}>
                {refusal ??
                  (fodder
                    ? `${item.name} เก็บ +${plus} และออฟชันเดิมไว้`
                    : fodders.length > 0
                      ? `มี ${fodders.length} ชิ้นที่ใช้ได้ ลากมาวางหรือแตะเลือก`
                      : `ยังไม่มีของที่ใช้ได้ ต้องเป็น${SLOTS.find((x) => x.id === item.slot)?.label ?? 'ชนิดเดียวกัน'}ชื่อเดียวกัน หรือระดับ ${rarityOf(item.rarity).label} เหมือนกัน`)}
              </p>
              {/* On phones the rack is off screen by now, so repeat the usable pieces here */}
              {fodders.length > 0 && (
                <div className="flex justify-center gap-2 overflow-x-auto p-1 lg:hidden">
                  {fodders.map((f) => (
                    <GearTile key={f.uid} item={f} active={f.uid === fodderUid} onClick={() => putFodder(f.uid === fodderUid ? null : f)} />
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              {anvil}
              {title}
            </>
          )}
          <BeforeAfter
            label="พลังพื้นฐาน"
            from={`+${stars * 6}%`}
            to={cost ? `+${(stars + 1) * 6}%` : 'เต็มแล้ว'}
          />
          {stat && nextStat && <BeforeAfter label={stat.label} from={String(stat.value)} to={String(nextStat.value)} />}
        </>
      )
      panel = renderAction({
        costs: cost
          ? [
              { key: 'gold', need: cost.gold },
              { key: 'arcaneDust', need: cost.arcaneDust },
            ]
          : [],
        label: `รวมเป็น ${stars + 1} ดาว`,
        icon: Star,
        tone: 'stud-btn-gold',
        blocked: !cost ? 'ครบ 3 ดาวแล้ว' : fodders.length === 0 ? 'ไม่มีของให้รวม' : !fodder ? 'วางของที่จะใช้ก่อน' : null,
        confirm: fodder ? `${fodder.name}${fodder.plus ? ` +${fodder.plus}` : ''} จะหายไปถาวร รวมเลยไหม?` : null,
        run: () => {
          if (fodder) onAwakenGear?.(item.uid, fodder.uid)
        },
        children: cost && (
          <OutcomeBox>
            <Outcome icon={ArrowUp} tone="text-[#4ade80]" label="สำเร็จ 100%">
              ได้ 1 ดาว
            </Outcome>
            <Outcome icon={HeartCrack} tone="text-[#ff8aa1]" label="เสียไป">
              {fodder ? fodder.name : 'ชิ้นที่ใช้'}
            </Outcome>
          </OutcomeBox>
        ),
      })
    }
  }

  const bagMark = (it: ItemInstance) =>
    it.uid === fodder?.uid ? 'used' : fodders.some((f) => f.uid === it.uid) ? 'usable' : undefined
  const stageDrop = item && mergeCost ? 'fodder' : 'main'

  return (
    <div ref={rootRef} className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-[#2f3442]/90 p-3 lg:grid lg:grid-cols-[212px_minmax(0,1fr)_272px] lg:gap-3 lg:space-y-0 lg:overflow-hidden">
        {/* Gear rack */}
        <aside className="rpg-slot space-y-3 p-2.5 lg:min-h-0 lg:overflow-y-auto">
          <section className="space-y-2">
            <PanelTitle>สวมใส่อยู่</PanelTitle>
            <div className="grid grid-cols-6 gap-x-1 gap-y-2 lg:grid-cols-3">
              {SLOTS.map((s) => {
                const worn = snapshot.equipment[s.id]
                return (
                  <GearTile
                    key={s.id}
                    item={worn}
                    caption={s.label}
                    active={selection.kind === 'slot' && selection.slot === s.id}
                    onPointerDown={(e) => worn && startDrag(e, worn, { kind: 'slot', slot: s.id })}
                    onClick={onTile(() => select({ kind: 'slot', slot: s.id }))}
                  />
                )
              })}
            </div>
            {repair.gold > 0 && onRepairAll && (
              <button
                type="button"
                onClick={onRepairAll}
                title={[
                  `${repair.gold} G`,
                  repair.iron > 0 && `${repair.iron} Iron`,
                  repair.rune > 0 && `${repair.rune} Rune`,
                  repair.arcaneDust > 0 && `${repair.arcaneDust} Dust`,
                ]
                  .filter(Boolean)
                  .join(' + ')}
                className="stud-btn stud-btn-blue flex w-full items-center justify-center gap-1.5 py-1.5 text-[11px] stud-text-stroke-sm"
              >
                <Wrench className="h-3.5 w-3.5" />
                ซ่อมทั้งหมด {repair.gold.toLocaleString()} G
              </button>
            )}
          </section>
          <section className="space-y-2">
            <PanelTitle count={bagGear.length}>ในกระเป๋า</PanelTitle>
            <Board count={bagGear.length} min={12}>
              {bagGear.map((it) => {
                const from: Selection = { kind: 'bag', uid: it.uid, gx: it.gx, gy: it.gy }
                const mark = bagMark(it)
                return (
                  <GearTile
                    key={it.uid}
                    item={it}
                    cell
                    mark={mark}
                    active={selection.kind === 'bag' && item?.uid === it.uid}
                    onPointerDown={(e) => startDrag(e, it, from)}
                    onClick={onTile(() => {
                      if (mark === 'used') putFodder(null)
                      else if (mark === 'usable') putFodder(it)
                      else select(from)
                    })}
                  />
                )
              })}
            </Board>
          </section>
          {onChainForge?.contractsReady && (
            <section className="space-y-2">
              <PanelTitle count={relics.length}>KUB Relic</PanelTitle>
              <Board
                count={relics.length}
                min={6}
                emptyText={
                  onChainForge.isConnectedOnChain
                    ? 'ยังไม่มี Relic ลงขายของในตลาดแบบ On-Chain เพื่อสร้าง'
                    : 'เชื่อมกระเป๋า KUB เพื่อตีบวก Relic บนเชน'
                }
              >
                {relics.map((r) => {
                  const icon = relicToIconItem(r)
                  const from: Selection = { kind: 'relic', tokenId: r.tokenId }
                  return (
                    <GearTile
                      key={r.tokenId}
                      item={icon}
                      cell
                      title={`${r.name} #${r.tokenId}`}
                      active={selection.kind === 'relic' && selection.tokenId === r.tokenId}
                      onPointerDown={(e) => startDrag(e, icon, from)}
                      onClick={onTile(() => select(from))}
                    />
                  )
                })}
              </Board>
            </section>
          )}
        </aside>

        {/* Anvil */}
        <section
          data-forge-drop={stageDrop}
          className={`rpg-slot relative flex flex-col lg:min-h-0 ${drag?.over === stageDrop && stageDrop === 'main' ? 'outline-4 outline-[#ffd624]' : ''}`}
        >
          {!relic && item && (
            <div role="tablist" aria-label="บริการ" className="flex shrink-0 justify-center gap-1.5 p-2.5 pb-0">
              {services.map(({ id, label, icon: Icon }) => {
                const active = activeService === id
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => openService(id)}
                    className={`stud-btn flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap px-2 py-1.5 font-display text-[11px] font-extrabold stud-text-stroke-sm ${
                      active ? 'stud-btn-blue' : 'stud-btn-slate opacity-80'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 drop-shadow-[0_2px_0_#161820]" />
                    {label}
                  </button>
                )
              })}
            </div>
          )}
          <div className="flex flex-col gap-3 p-3.5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">{stage}</div>
        </section>

        {/* Outcome, cost, strike. No box on phones, so the button can stick to the bottom of the whole scroll area */}
        <section className={`contents lg:flex lg:min-h-0 lg:flex-col ${PANEL_LG}`}>{panel}</section>
      </div>

      {/* Follows the pointer. Always mounted so the first move can already place it */}
      <div
        ref={ghostRef}
        aria-hidden="true"
        className={`pointer-events-none absolute left-0 top-0 z-50 h-14 w-14 ${drag ? '' : 'invisible'}`}
      >
        {drag && (
          <span
            className="stud-card flex h-14 w-14 items-center justify-center overflow-hidden"
            style={{ background: rarityOf(drag.item.rarity).studBg }}
          >
            <ItemIcon item={drag.item} imgClassName="w-10 h-10 object-contain" />
          </span>
        )}
      </div>
    </div>
  )
}
