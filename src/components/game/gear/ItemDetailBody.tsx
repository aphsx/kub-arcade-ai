'use client'

import { ARMOR_SETS, MONSTER_CARDS } from '@/game/economy/AffixGenerator'
import { extractItemStats, getActiveSetBonuses } from '@/game/systems/stats'
import type { EquipmentSlotId, GameUISnapshot, ItemInstance } from '@/game/types'

/**
 * Shared stat pill with optional +/- comparison delta.
 * Used by the unified ItemDetailBody across Inventory / Forge / Storage / Market.
 */
export function StatDeltaPill({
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
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-[#222631] border-2 border-[#161820] font-mono-code text-[10px] text-white shadow-[0_2px_0_#161820]">
      <span className="text-[#9aa5bd] font-bold">{label}</span>
      <span className="font-extrabold text-white">
        {val}
        {suffix}
      </span>
      {delta > 0 && (
        <span className="text-[#4ade80] font-bold">
          (+{delta}
          {suffix})
        </span>
      )}
      {delta < 0 && (
        <span className="text-[#ff5c7c] font-bold">
          ({delta}
          {suffix})
        </span>
      )}
    </span>
  )
}

export interface ItemDetailBodyProps {
  item: ItemInstance
  /** Equipped counterpart to diff against (shows +/- deltas on the stat pills). */
  compareItem?: ItemInstance | null
  /** Full equipment map — used to resolve active armor-set bonus counts. */
  equipment: GameUISnapshot['equipment']
  /** When set, affixes become clickable to lock one for a Locked Reforge. */
  lockedAffixIdx?: number | null
  onToggleAffixLock?: (idx: number) => void
  /** When provided, socketed cards show an Extract action (equipped items only). */
  onExtractCard?: (socketIdx: number) => void
  className?: string
}

/**
 * One unified, read-only item inspector body: durability, stats (with optional
 * comparison deltas), affixes, abyssal implicit, chain provenance, mythic passive,
 * armor set, sockets and description. Actions stay with each host modal.
 */
export function ItemDetailBody({
  item,
  compareItem,
  equipment,
  lockedAffixIdx = null,
  onToggleAffixLock,
  onExtractCard,
  className = '',
}: ItemDetailBodyProps) {
  const selStats = extractItemStats(item)
  const cmpStats = compareItem ? extractItemStats(compareItem) : null

  return (
    <div className={`space-y-1.5 ${className}`}>
      {item.slot && item.durability !== undefined && (
        <div className="flex items-center gap-2 text-[9.5px] font-mono-code">
          <span className={item.durability < 25 ? 'text-[#ff5c7c] font-bold' : 'text-[#9aa5bd]'}>
            Durability {item.durability}/{item.maxDurability ?? 100}
            {item.durability === 0 ? ' (BROKEN -50%)' : item.durability < 25 ? ' (LOW)' : ''}
          </span>
          <div className="flex-1 h-1.5 rounded bg-[#161820] overflow-hidden">
            <div
              className={`h-full ${item.durability < 25 ? 'bg-[#ef4444]' : 'bg-[#4ade80]'}`}
              style={{ width: `${Math.min(100, (item.durability / (item.maxDurability ?? 100)) * 100)}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {(selStats.atk > 0 || (cmpStats && cmpStats.atk > 0)) && (
          <StatDeltaPill label="ATK" val={selStats.atk} delta={cmpStats ? selStats.atk - cmpStats.atk : 0} />
        )}
        {(selStats.def > 0 || (cmpStats && cmpStats.def > 0)) && (
          <StatDeltaPill label="DEF" val={selStats.def} delta={cmpStats ? selStats.def - cmpStats.def : 0} />
        )}
        {(selStats.maxHp > 0 || (cmpStats && cmpStats.maxHp > 0)) && (
          <StatDeltaPill label="HP" val={selStats.maxHp} delta={cmpStats ? selStats.maxHp - cmpStats.maxHp : 0} />
        )}
        {(selStats.crit > 0 || (cmpStats && cmpStats.crit > 0)) && (
          <StatDeltaPill label="CRIT" val={selStats.crit} delta={cmpStats ? selStats.crit - cmpStats.crit : 0} suffix="%" />
        )}
        {(selStats.spd > 0 || (cmpStats && cmpStats.spd > 0)) && (
          <StatDeltaPill
            label="SPD"
            val={selStats.spd}
            delta={cmpStats ? Number((selStats.spd - cmpStats.spd).toFixed(1)) : 0}
          />
        )}
        {selStats.multishot > 1 && <StatDeltaPill label="SHOTS" val={selStats.multishot} delta={0} />}
        {selStats.heal > 0 && <StatDeltaPill label="HEAL" val={`+${selStats.heal} HP`} delta={0} />}
      </div>

      {(item.affixes?.length || item.abyssalImplicit || item.sockets || item.setId || item.mythicPassive) && (
        <div className="space-y-1 text-[10px] rounded-[6px] bg-[#1b1f29]/85 px-2 py-1.5 border border-[#161820]/80">
          {item.abyssalImplicit && (
            <div className="text-[#d8b4fe] font-extrabold text-[10.5px]">
              Abyssal Implicit: {item.abyssalImplicit.label}
            </div>
          )}
          {item.affixes && item.affixes.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {item.affixes.map((af, idx) => {
                const isAffixLocked = lockedAffixIdx === idx
                const clickable = Boolean(onToggleAffixLock)
                const tierColor = !isAffixLocked
                  ? af.tier >= 3
                    ? 'text-[#ffd624]'
                    : af.tier === 2
                      ? 'text-[#38bdf8]'
                      : 'text-[#cbd5e1]'
                  : ''
                return (
                  <button
                    key={`${af.stat}-${idx}`}
                    type="button"
                    disabled={!clickable}
                    onClick={clickable ? () => onToggleAffixLock!(idx) : undefined}
                    title={clickable ? 'คลิกเพื่อล็อก Affix นี้ไว้สำหรับ Locked Reforge' : undefined}
                    className={`font-mono-code text-[9.5px] font-bold px-1.5 py-0.5 rounded border transition ${
                      clickable ? 'cursor-pointer' : 'cursor-default'
                    } ${
                      isAffixLocked
                        ? 'bg-[#422006] border-[#ffd624] text-[#ffd624]'
                        : 'bg-[#232836] border-[#161820]'
                    } ${tierColor}`}
                  >
                    {isAffixLocked ? '[LOCK] ' : ''}[T{af.tier}] {af.label}
                  </button>
                )
              })}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span
              className={`font-mono-code text-[9px] font-bold px-1.5 py-0.5 rounded border border-[#161820] ${
                item.uid.startsWith('nft-') ? 'bg-[#1b2b42] text-[#60a5fa]' : 'bg-[#232836] text-[#cbd5e1]'
              }`}
            >
              {item.uid.startsWith('nft-') ? 'KUB Relic NFT · On-Chain V1' : 'Frontier Gear · Off-Chain'}
            </span>
          </div>
          {item.mythicPassive && (
            <div className="text-[#fbbf24] font-bold text-[10px]">Mythic Passive: {item.mythicPassive}</div>
          )}
          {item.setId && ARMOR_SETS[item.setId] && (() => {
            const setDef = ARMOR_SETS[item.setId!]
            const active = getActiveSetBonuses(equipment).find((s) => s.setId === item.setId)
            const count = active?.count ?? 0
            return (
              <div className="text-[9.5px] space-y-0.5 border-t border-[#161820]/60 pt-1">
                <div className="text-[#38bdf8] font-bold">
                  Set: {setDef.name} ({count}/4)
                </div>
                <div className={count >= 2 ? 'text-[#4ade80]' : 'text-[#8f99b0]'}>(2pc) {setDef.twoPieceDesc}</div>
                <div className={count >= 4 ? 'text-[#ffd624] font-semibold' : 'text-[#8f99b0]'}>
                  (4pc) {setDef.fourPieceDesc}
                </div>
              </div>
            )
          })()}
          {(item.sockets ?? 0) > 0 && (
            <div className="flex flex-wrap items-center gap-1 border-t border-[#161820]/60 pt-1">
              <span className="text-[#9aa5bd] font-mono-code text-[9.5px]">
                Sockets ({item.socketedCards?.length ?? 0}/{item.sockets}):
              </span>
              {Array.from({ length: item.sockets ?? 0 }).map((_, sIdx) => {
                const cid = item.socketedCards?.[sIdx]
                const card = cid ? MONSTER_CARDS[cid] : null
                return (
                  <span
                    key={sIdx}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#232836] border border-[#161820] text-[9.5px] font-bold text-[#fde68a]"
                  >
                    {card ? `${card.name} (${card.desc})` : 'Empty Socket'}
                    {card && onExtractCard && (
                      <button
                        type="button"
                        onClick={() => onExtractCard(sIdx)}
                        className="ml-1 text-[#ff8aa1] hover:text-white underline text-[9px]"
                        title="ใช้ Card Extractor ×1 เพื่อถอดการ์ดออก"
                      >
                        Extract
                      </button>
                    )}
                  </span>
                )
              })}
            </div>
          )}
        </div>
      )}

      {item.desc && (
        <div className="text-[11px] text-[#cfd7e8] leading-snug rounded-[5px] bg-[#1e222d]/60 px-2 py-1.5 border border-[#161820]/60">
          {item.desc}
        </div>
      )}
    </div>
  )
}

export type { EquipmentSlotId }
