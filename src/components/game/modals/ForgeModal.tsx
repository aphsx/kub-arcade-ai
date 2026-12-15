'use client'

import { Hammer } from 'lucide-react'
import { RARITY_STYLE } from '@/game/data/rarity'
import { FORGE_RECIPES } from '@/game/data/recipes'
import type { GameUISnapshot } from '@/game/types'
import { ModalFrame } from './ModalFrame'

interface ForgeModalProps {
  open: boolean
  snapshot: GameUISnapshot
  onClose: () => void
  onEnhance: () => void
  onCraft: (recipeId: string) => void
}

function CostChip({ label, need, have }: { label: string; need: number; have: number }) {
  const ok = have >= need
  return (
    <span
      className={`px-1.5 py-0.5 rounded-sm border font-mono-code text-[10px] ${
        ok
          ? 'border-[#b89862]/30 bg-[#1f1b16] text-[#e6dccb]'
          : 'border-[#b92b27]/45 bg-[#291414] text-[#e5989b]'
      }`}
    >
      {label} {need}
    </span>
  )
}

export function ForgeModal({ open, snapshot, onClose, onEnhance, onCraft }: ForgeModalProps) {
  const w = snapshot.equipped
  const enhIron = 2 + w.plus
  const enhGold = 40 + w.plus * 30
  const maxEnhanced = w.plus >= 5
  const canEnhance = !maxEnhanced && snapshot.mats.iron >= enhIron && snapshot.gold >= enhGold

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="Sunhaven Blacksmith"
      subtitle="ตีบวกอาวุธด้วยวัตถุดิบ Soulbound หรือหลอมอาวุธ Tradable สำหรับตลาด KUB"
      icon={<Hammer className="h-4 w-4 text-[#d8a263]" />}
      maxWidthClass="max-w-4xl"
      heightClass="h-[min(86vh,calc(100dvh-1.5rem))]"
    >
      <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-[#b89862]/20 overflow-y-auto md:grid-cols-12 md:divide-x md:divide-y-0">
        {/* Left Pane: Enhancement & Materials */}
        <div className="md:col-span-5 p-4 space-y-4 bg-[#161310]">
          <div className="space-y-2.5">
            <div className="text-[10px] font-display uppercase tracking-[0.16em] text-[#cfa969] font-bold">
              Weapon Enhancement
            </div>
            <div className="rpg-slot p-3.5 space-y-3">
              <div>
                <div className="text-sm font-bold text-[#f5efe4]">
                  {w.name} (+{w.plus}) · ATK {snapshot.computedStats.atk}
                </div>
                <div className="text-[11px] text-[#b8ab96] mt-1">
                  {maxEnhanced
                    ? 'อาวุธชิ้นนี้ตีบวกเต็มขั้น +5 แล้ว'
                    : `ขั้น +${w.plus + 1}: ATK +6 · ต้องใช้ Iron ${enhIron}, Gold ${enhGold} G`}
                </div>
              </div>
              <button
                type="button"
                disabled={!canEnhance}
                onClick={onEnhance}
                className="rpg-btn-brass w-full py-2 text-xs font-extrabold tracking-wide"
              >
                {maxEnhanced ? 'ตีบวกเต็มขั้น (+5)' : `ตีบวกอาวุธ (+${w.plus + 1})`}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-display uppercase tracking-[0.16em] text-[#a89b86] font-bold">
                Materials in Pouch
              </span>
              <span className="font-mono-code text-[#e7c986]">
                LUK <b>{snapshot.stats.luk}</b>
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-code">
              <div className="rpg-slot px-2.5 py-1.5 flex items-center justify-between">
                <span className="text-[#a89b86]">Gold</span>
                <b className="text-[#f3d48c]">{snapshot.gold} G</b>
              </div>
              <div className="rpg-slot px-2.5 py-1.5 flex items-center justify-between">
                <span className="text-[#a89b86]">Timber</span>
                <b className="text-[#e6dccb]">{snapshot.mats.wood}</b>
              </div>
              <div className="rpg-slot px-2.5 py-1.5 flex items-center justify-between">
                <span className="text-[#a89b86]">Iron</span>
                <b className="text-[#e6dccb]">{snapshot.mats.iron}</b>
              </div>
              <div className="rpg-slot px-2.5 py-1.5 flex items-center justify-between">
                <span className="text-[#a89b86]">Rune</span>
                <b className="text-[#7dd3fc]">{snapshot.mats.rune}</b>
              </div>
              <div className="rpg-slot px-2.5 py-1.5 flex items-center justify-between">
                <span className="text-[#a89b86]">Mythril</span>
                <b className="text-[#93c5fd]">{snapshot.mats.mythril}</b>
              </div>
              <div className="rpg-slot px-2.5 py-1.5 flex items-center justify-between">
                <span className="text-[#a89b86]">Core</span>
                <b className="text-[#fca5a5]">{snapshot.mats.core}</b>
              </div>
            </div>
          </div>
        </div>

        {/* Right Pane: Recipes */}
        <div className="md:col-span-7 p-4 space-y-2.5">
          <div className="text-[10px] font-display uppercase tracking-[0.16em] text-[#cfa969] font-bold">
            Crafting Blueprints
          </div>
          <div className="space-y-2.5">
            {FORGE_RECIPES.map((r) => {
              const st = RARITY_STYLE[r.rarity]
              const can =
                snapshot.gold >= r.cost.gold &&
                snapshot.mats.wood >= r.cost.wood &&
                snapshot.mats.iron >= r.cost.iron &&
                snapshot.mats.rune >= r.cost.rune &&
                snapshot.mats.mythril >= r.cost.mythril &&
                snapshot.mats.core >= r.cost.core

              return (
                <div
                  key={r.id}
                  className="rpg-slot p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  style={{ borderLeft: `3px solid ${st.hex}` }}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-xs font-bold ${st.text}`}>{r.name}</span>
                      <span
                        className={`font-mono-code text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded-sm border ${
                          r.tradable
                            ? 'border-[#2ea875]/55 bg-[#12261e] text-[#7ee2b4]'
                            : 'border-[#78716c]/40 bg-[#1f1c19] text-[#a89b86]'
                        }`}
                      >
                        {r.tradable ? 'Tradable · KUB' : 'Soulbound'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#b8ab96]">{r.desc}</p>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {r.cost.gold > 0 && (
                        <CostChip label="Gold" need={r.cost.gold} have={snapshot.gold} />
                      )}
                      {r.cost.wood > 0 && (
                        <CostChip label="Timber" need={r.cost.wood} have={snapshot.mats.wood} />
                      )}
                      {r.cost.iron > 0 && (
                        <CostChip label="Iron" need={r.cost.iron} have={snapshot.mats.iron} />
                      )}
                      {r.cost.rune > 0 && (
                        <CostChip label="Rune" need={r.cost.rune} have={snapshot.mats.rune} />
                      )}
                      {r.cost.mythril > 0 && (
                        <CostChip label="Mythril" need={r.cost.mythril} have={snapshot.mats.mythril} />
                      )}
                      {r.cost.core > 0 && (
                        <CostChip label="Core" need={r.cost.core} have={snapshot.mats.core} />
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!can}
                    onClick={() => onCraft(r.id)}
                    className={`shrink-0 px-4 py-2 text-[11px] font-bold ${
                      can ? 'rpg-btn-brass' : 'rpg-btn-iron'
                    }`}
                  >
                    {can ? 'หลอมไอเทม' : 'วัตถุดิบไม่พอ'}
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </ModalFrame>
  )
}
