'use client'

import { Flame, KeyRound, RefreshCw, ShieldAlert, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { getRiftEnemyMultipliers, rollRiftModifiers } from '@/game/world/RiftManager'
import type { GameUISnapshot } from '@/game/types'
import { ModalFrame } from './ModalFrame'

interface RiftGateModalProps {
  open: boolean
  snapshot: GameUISnapshot
  onClose: () => void
  onEnterRift: (tier: number, mutators: string[], juiced: boolean) => void
  onRerollMutatorsCost: () => boolean
}

export function RiftGateModal({
  open,
  snapshot,
  onClose,
  onEnterRift,
  onRerollMutatorsCost,
}: RiftGateModalProps) {
  const maxUnlockedTier = Math.max(1, Math.min(50, snapshot.riftBestTier + 1))
  const [tier, setTier] = useState<number>(maxUnlockedTier)
  const [mutators, setMutators] = useState<string[]>(() => rollRiftModifiers(maxUnlockedTier))
  const [juiced, setJuiced] = useState<boolean>(false)

  const clampedTier = Math.max(1, Math.min(maxUnlockedTier, tier))
  const mults = getRiftEnemyMultipliers(clampedTier, mutators, juiced, false)

  const hasKey = snapshot.mats.riftKey >= 1
  const canJuice = snapshot.gold >= 120 && snapshot.mats.rune >= 1
  const canEnter = snapshot.level >= 10 && hasKey && (!juiced || canJuice)

  const handleTierChange = (nextTier: number) => {
    const t = Math.max(1, Math.min(maxUnlockedTier, nextTier))
    setTier(t)
    setMutators(rollRiftModifiers(t))
  }

  const handleReroll = () => {
    if (snapshot.gold < 50) return
    if (onRerollMutatorsCost()) {
      setMutators(rollRiftModifiers(clampedTier))
    }
  }

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      icon={<Flame className="h-5 w-5 text-[#c084fc] drop-shadow-[0_2px_0_#161820]" />}
      title="Abyssal Rift Gate"
      subtitle="เลือก Tier, Mutators และ Juicing — ปราบ Rift Guardian แล้วเลือก Extract หรือ Push Deeper 2×"
      maxWidthClass="max-w-xl"
    >
      <div className="p-4 space-y-3 bg-[#262b37]">
        {/* Tier Selector */}
        <div className="rpg-slot p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-xs font-extrabold uppercase tracking-wider text-[#e9d5ff] stud-text-stroke-sm">
              Rift Tier (Best: T{snapshot.riftBestTier})
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={clampedTier <= 1}
                onClick={() => handleTierChange(clampedTier - 1)}
                className="stud-btn stud-btn-slate px-2.5 py-0.5 text-xs font-extrabold"
              >
                -
              </button>
              <span className="font-mono-code text-sm font-extrabold text-[#ffd624] px-2">
                Tier {clampedTier}
              </span>
              <button
                type="button"
                disabled={clampedTier >= maxUnlockedTier}
                onClick={() => handleTierChange(clampedTier + 1)}
                className="stud-btn stud-btn-slate px-2.5 py-0.5 text-xs font-extrabold"
              >
                +
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 font-mono-code text-[10.5px]">
            <div className="rounded-[6px] bg-[#1c202a] border border-[#161820] px-2 py-1 text-center">
              <div className="text-[#9aa5bd] text-[9px]">MOB HP / DMG</div>
              <div className="font-extrabold text-[#fca5a5]">
                {mults.hpMult.toFixed(2)}× / {mults.dmgMult.toFixed(2)}×
              </div>
            </div>
            <div className="rounded-[6px] bg-[#1c202a] border border-[#161820] px-2 py-1 text-center">
              <div className="text-[#9aa5bd] text-[9px]">MAGIC FIND</div>
              <div className="font-extrabold text-[#ffd624]">
                +{Math.round(mults.mfBonus * 100)}%
              </div>
            </div>
            <div className="rounded-[6px] bg-[#1c202a] border border-[#161820] px-2 py-1 text-center">
              <div className="text-[#9aa5bd] text-[9px]">GOLD / DUST</div>
              <div className="font-extrabold text-[#4ade80]">
                {mults.goldMult.toFixed(2)}× / {mults.dustMult.toFixed(2)}×
              </div>
            </div>
          </div>
        </div>

        {/* Mutators */}
        <div className="rpg-slot p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-xs font-extrabold uppercase tracking-wider text-[#fda4af] stud-text-stroke-sm">
              Rift Modifiers ({mutators.length})
            </span>
            <button
              type="button"
              disabled={snapshot.gold < 50}
              onClick={handleReroll}
              className={`stud-btn px-2.5 py-1 text-[10.5px] font-extrabold inline-flex items-center gap-1 ${
                snapshot.gold >= 50 ? 'stud-btn-blue' : 'stud-btn-slate opacity-60'
              }`}
            >
              <RefreshCw className="h-3 w-3" />
              <span>Reroll (50 G)</span>
            </button>
          </div>
          <div className="space-y-1">
            {mutators.map((m, idx) => (
              <div
                key={`${m}-${idx}`}
                className="flex items-center gap-2 rounded-[6px] bg-[#1c202a] border border-[#161820] px-2.5 py-1.5 text-[11px] font-semibold text-[#e2e8f0]"
              >
                <ShieldAlert className="h-3.5 w-3.5 text-[#f43f5e] shrink-0" />
                <span>{m}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Optional Juicing */}
        <div className="rpg-slot p-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="font-display text-xs font-extrabold text-[#ffd624] stud-text-stroke-sm inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#ffd624]" />
              <span>Juice Rift (+65% MF · +50% Gold · +40% Dust)</span>
            </div>
            <div className="font-mono-code text-[10px] text-[#9aa5bd] mt-0.5">
              Cost: 120 Gold + 1 Runestone (Have: {snapshot.gold} G, {snapshot.mats.rune} Rune)
            </div>
          </div>
          <button
            type="button"
            disabled={!canJuice && !juiced}
            onClick={() => setJuiced((v) => !v)}
            className={`stud-btn px-3 py-1.5 text-[11px] font-extrabold shrink-0 ${
              juiced ? 'stud-btn-gold' : canJuice ? 'stud-btn-slate' : 'stud-btn-slate opacity-50'
            }`}
          >
            {juiced ? 'JUICED ON' : 'Juice OFF'}
          </button>
        </div>

        {/* Enter CTA */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="font-mono-code text-[11px] text-[#cfd7e8] inline-flex items-center gap-1.5">
            <KeyRound className="h-3.5 w-3.5 text-[#c084fc]" />
            <span>
              Rift Keys: <strong className={hasKey ? 'text-[#4ade80]' : 'text-[#ff5c7c]'}>{snapshot.mats.riftKey}</strong>
            </span>
          </div>
          <button
            type="button"
            disabled={!canEnter}
            onClick={() => {
              onEnterRift(clampedTier, mutators, juiced)
              onClose()
            }}
            className={`stud-btn px-4 py-2 text-xs font-extrabold stud-text-stroke-sm ${
              canEnter ? 'stud-btn-pink' : 'stud-btn-slate opacity-60'
            }`}
          >
            {snapshot.level < 10
              ? 'Requires Lv.10'
              : !hasKey
                ? 'Need 1 Rift Key (Craft at Forge)'
                : `Enter Rift Tier ${clampedTier}`}
          </button>
        </div>
      </div>
    </ModalFrame>
  )
}
