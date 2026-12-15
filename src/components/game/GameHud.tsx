'use client'

import {
  Backpack,
  Crosshair,
  Gem,
  Hammer,
  Hexagon,
  KeyRound,
  Map as MapIcon,
  Mountain,
  Scale,
  Sparkles,
  Target,
  Trees,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react'
import type { RefObject } from 'react'
import { shortAddress } from '@/config/economy'
import { QUEST_CHAIN } from '@/game/data/quests'
import type { GameUISnapshot, ModalId, StatKey } from '@/game/types'

interface HudOnChainWallet {
  isOnActiveChain: boolean
  isMainnet: boolean
  kubBalanceFormatted: string
  usdtBalanceFormatted: string
  nativeSymbol: string
  chainId: number
}

interface GameHudProps {
  snapshot: GameUISnapshot
  onChainWallet?: HudOnChainWallet
  minimapRef: RefObject<HTMLCanvasElement | null>
  coordsRef: RefObject<HTMLSpanElement | null>
  dashFillRef: RefObject<HTMLDivElement | null>
  onOpenModal: (modal: ModalId) => void
  onToggleSound: () => void
  onDash: () => void
  onAllocateStat: (key: StatKey) => void
  onClaimQuest: () => void
  onTeleportEvent: () => void
  onVirtualKey: (key: string, pressed: boolean) => void
}

export function GameHud({
  snapshot,
  onChainWallet,
  minimapRef,
  coordsRef,
  dashFillRef,
  onOpenModal,
  onToggleSound,
  onDash,
  onAllocateStat,
  onClaimQuest,
  onTeleportEvent,
  onVirtualKey,
}: GameHudProps) {
  if (!snapshot.started) return null

  const hpPct = Math.max(0, Math.min(100, (snapshot.hp / Math.max(1, snapshot.maxHp)) * 100))
  const xpPct = Math.max(0, Math.min(100, (snapshot.xp / Math.max(1, snapshot.xpNext)) * 100))

  const activeQuest = QUEST_CHAIN[snapshot.questIndex]
  const questCur = activeQuest
    ? Math.min(activeQuest.target, snapshot.questCounts[activeQuest.key] || 0)
    : 0
  const questPct = activeQuest ? (questCur / activeQuest.target) * 100 : 100
  const questClaimable = Boolean(activeQuest && questCur >= activeQuest.target)

  const rewardParts: string[] = []
  if (activeQuest) {
    rewardParts.push(`+${activeQuest.rewardGold} G`, `+${activeQuest.rewardXp} XP`)
    if (activeQuest.rewardKub) rewardParts.push(`+${activeQuest.rewardKub} KUB`)
    if (activeQuest.rewardSeal) rewardParts.push('+1 Boss Seal')
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20">
      {/* TOP-LEFT: Hero Crest, Vitals & Quest Objective */}
      <div className="pointer-events-auto absolute top-3.5 left-3.5 flex flex-col gap-3 w-[238px] sm:w-[258px]">
        {/* Hero Vitals Plate */}
        <div className="rpg-frame px-3 py-2.5 flex items-center gap-2.5">
          <div className="relative shrink-0 w-10 h-10 rounded-full border-2 border-[#b89862] bg-gradient-to-b from-[#2b2319] to-[#120f0c] flex flex-col items-center justify-center shadow-inner">
            <span className="text-[7px] uppercase tracking-widest text-[#a69375] leading-none">
              LV
            </span>
            <span className="font-display text-sm font-extrabold text-[#f2d69b] leading-none mt-0.5">
              {snapshot.level}
            </span>
          </div>

          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] font-bold tracking-wide text-[#f2eadc] truncate">
                {snapshot.playerName}
              </span>
              <span className="font-mono-code text-[10px] font-semibold text-[#e5c9c5] shrink-0">
                {Math.ceil(snapshot.hp)} / {snapshot.maxHp}
              </span>
            </div>
            <div className="rpg-bar-track h-2.5 w-full">
              <div
                className="rpg-bar-hp h-full transition-all duration-150"
                style={{ width: `${hpPct}%` }}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <div className="rpg-bar-track h-1 flex-1">
                <div
                  className="rpg-bar-xp h-full transition-all duration-200"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
              <span className="font-mono-code text-[9px] text-[#9e9384]">
                {snapshot.xp}/{snapshot.xpNext}
              </span>
            </div>
          </div>
        </div>

        {/* Stat Point Allocation Strip */}
        {snapshot.statPts > 0 && (
          <div className="rpg-frame event-glow px-2.5 py-2 space-y-1.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-display tracking-wider text-[#e7c986] font-bold uppercase">
                Attribute Points
              </span>
              <span className="font-mono-code text-[#f3dfb1] font-bold">
                {snapshot.statPts} pts
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-[10px]">
              <button
                type="button"
                onClick={() => onAllocateStat('str')}
                className="rpg-btn-iron py-1 font-mono-code font-bold text-[#e5989b]"
              >
                +STR
              </button>
              <button
                type="button"
                onClick={() => onAllocateStat('agi')}
                className="rpg-btn-iron py-1 font-mono-code font-bold text-[#8fd1a6]"
              >
                +AGI
              </button>
              <button
                type="button"
                onClick={() => onAllocateStat('luk')}
                className="rpg-btn-iron py-1 font-mono-code font-bold text-[#e7c986]"
              >
                +LUK
              </button>
            </div>
          </div>
        )}

        {/* Minimalist Diegetic Quest Objective */}
        <div className="pl-2.5 border-l-2 border-[#b89862]/80 bg-gradient-to-r from-[#12100e]/80 via-[#12100e]/50 to-transparent py-1.5 pr-2.5 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[9.5px] font-display uppercase tracking-[0.14em] text-[#cfa969] font-bold">
              Active Quest
            </span>
            <button
              type="button"
              onClick={() => onOpenModal('atlas')}
              className="text-[9.5px] font-mono-code text-[#a89b86] hover:text-[#f2d69b] transition cursor-pointer"
            >
              Journal [Q]
            </button>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <div className="text-[11.5px] font-semibold text-[#f5efe4] leading-snug drop-shadow">
              {activeQuest ? activeQuest.title : 'สำเร็จเควสหลักครบแล้ว · ผจญภัยอิสระ'}
            </div>
            <span className="font-mono-code text-[10.5px] font-bold text-[#e7c986] shrink-0">
              {activeQuest ? `${questCur}/${activeQuest.target}` : 'DONE'}
            </span>
          </div>
          <div className="h-[2px] w-full bg-black/70 overflow-hidden">
            <div
              className="h-full bg-[#cfa969] transition-all duration-200"
              style={{ width: `${questPct}%` }}
            />
          </div>
          <div className="text-[9.5px] text-[#a89b86]">
            {activeQuest
              ? `รางวัล: ${rewardParts.join(' · ')}`
              : 'ล่าบอส ขุด Mythril และค้าขายในตลาด KUB'}
          </div>
          {questClaimable && (
            <button
              type="button"
              onClick={onClaimQuest}
              className="rpg-btn-brass w-full py-1 mt-1 text-[10.5px] font-extrabold tracking-wide"
            >
              รับรางวัลเควส
            </button>
          )}
        </div>
      </div>

      {/* TOP-CENTER: Region Nameplate + World Event + Boss Bar */}
      <div className="absolute top-14 left-1/2 -translate-x-1/2 w-[50%] max-w-md flex flex-col items-center gap-2">
        <div className="flex items-center gap-2.5 px-3 py-0.5 bg-gradient-to-r from-transparent via-[#14110e]/85 to-transparent">
          <span className="h-[1px] w-6 bg-gradient-to-r from-transparent to-[#b89862]/70" />
          <span
            className="h-1.5 w-1.5 rotate-45"
            style={{ backgroundColor: snapshot.currentZone.color }}
          />
          <span className="font-display text-[11px] font-bold tracking-[0.18em] text-[#efe3cc] uppercase drop-shadow">
            {snapshot.currentZone.name.toUpperCase()}
          </span>
          <span className="h-[1px] w-6 bg-gradient-to-l from-transparent to-[#b89862]/70" />
        </div>

        {snapshot.activeEvent && (
          <button
            type="button"
            onClick={onTeleportEvent}
            className="pointer-events-auto event-glow rpg-frame px-3.5 py-1 text-[10.5px] font-semibold text-[#d5ecfa] flex items-center gap-2 hover:brightness-110 transition cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#7dd3fc]" />
            <span>MYTHRIL METEOR ตกที่{snapshot.activeEvent.name}</span>
            <span className="font-mono-code text-[#f2d69b] font-bold">
              {Math.max(0, Math.ceil(snapshot.activeEvent.timeLeft))}s
            </span>
          </button>
        )}

        {snapshot.bossInfo && (
          <div className="w-full">
            <div className="flex items-end justify-between px-1 mb-1">
              <span className="font-display text-[11px] font-bold tracking-[0.16em] text-[#f2d69b] uppercase drop-shadow">
                {snapshot.bossInfo.name}
              </span>
              <span className="font-mono-code text-[10px] text-[#e5a3a3]">
                {Math.ceil(snapshot.bossInfo.hp)} / {snapshot.bossInfo.maxHp}
              </span>
            </div>
            <div className="rpg-bar-track h-3 w-full p-[1px]">
              <div
                className="rpg-bar-boss h-full transition-all duration-100"
                style={{
                  width: `${Math.max(0, (snapshot.bossInfo.hp / snapshot.bossInfo.maxHp) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* TOP-RIGHT: Currency Ledger + Sculpted Circular Minimap */}
      <div className="pointer-events-auto absolute top-3.5 right-3.5 flex items-start gap-2.5">
        <div className="flex flex-col items-end gap-1.5 pt-0.5">
          <div className="rpg-frame px-2.5 py-1.5 flex items-center gap-3">
            <div className="flex items-center gap-1.5" title="Gold (สกุลเงินในเกม)">
              <svg className="w-3.5 h-3.5 text-[#e6b95c]" viewBox="0 0 24 24" fill="currentColor">
                <circle cx="12" cy="12" r="9" opacity="0.28" />
                <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M12 8v8M9.5 10.5h5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
              <span className="font-mono-code text-[11.5px] font-bold text-[#f3d48c]">
                {snapshot.gold} G
              </span>
            </div>
            <div className="h-3.5 w-[1px] bg-[#b89862]/25" />
            <div
              className="flex items-center gap-1.5"
              title={
                onChainWallet?.isOnActiveChain
                  ? `Live on-chain ${onChainWallet.nativeSymbol} balance (Chain ID ${onChainWallet.chainId})`
                  : 'Connect KUB Wallet to buy Farming Pass & trade on Market'
              }
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  onChainWallet?.isOnActiveChain ? 'bg-[#4ade80]' : 'bg-[#7c7264]'
                }`}
              />
              <span className="font-mono-code text-[11.5px] font-bold text-[#7ee2b4]">
                {onChainWallet?.isOnActiveChain
                  ? `${onChainWallet.kubBalanceFormatted} ${onChainWallet.nativeSymbol}`
                  : '— KUB'}
              </span>
            </div>
            {onChainWallet?.isOnActiveChain && onChainWallet.isMainnet && (
              <>
                <div className="h-3.5 w-[1px] bg-[#b89862]/25" />
                <div
                  className="flex items-center gap-1"
                  title="Live on-chain Bridged USDT balance on KUB Mainnet (6 decimals)"
                >
                  <span className="font-mono-code text-[11.5px] font-bold text-[#7dd3fc]">
                    {onChainWallet.usdtBalanceFormatted} USDT
                  </span>
                </div>
              </>
            )}
            <div className="h-3.5 w-[1px] bg-[#b89862]/25" />
            <span
              className="font-mono-code text-[10.5px] text-[#c9bda8]"
              title={snapshot.walletAddress || 'Guest (Connect wallet for identity & P2P trading)'}
            >
              🆔 {shortAddress(snapshot.walletAddress)}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onOpenModal('atlas')}
              title="เปิดแผนที่โลก & วาร์ป [Q]"
              className="rpg-btn-iron px-2 py-1 text-[10px] font-semibold flex items-center gap-1 text-[#e6d5b8]"
            >
              <MapIcon className="h-3 w-3 text-[#cfa969]" />
              <span>แผนที่</span>
              <span className="keycap">Q</span>
            </button>
            <button
              type="button"
              onClick={onToggleSound}
              title="เปิด/ปิดเสียง [M]"
              aria-label="Toggle Sound"
              className="rpg-btn-iron p-1.5 text-[#c8bba6] hover:text-white"
            >
              {snapshot.soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Circular Brass Minimap */}
        <div className="flex flex-col items-center">
          <button
            type="button"
            onClick={() => onOpenModal('atlas')}
            className="minimap-bezel cursor-pointer group border-0"
            title="คลิกเพื่อเปิดแผนที่โลก [Q]"
            aria-label="Open Frontier World Map"
          >
            <span className="compass-tick top-[2px] left-1/2 -translate-x-1/2">N</span>
            <span className="compass-tick bottom-[2px] left-1/2 -translate-x-1/2 opacity-70">S</span>
            <span className="compass-tick left-[4px] top-1/2 -translate-y-1/2 opacity-70">W</span>
            <span className="compass-tick right-[4px] top-1/2 -translate-y-1/2 opacity-70">E</span>
            <div className="minimap-ring-inner">
              <canvas ref={minimapRef} width={164} height={164} className="w-full h-full block" />
              <div className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-inset ring-[#d4b47c]/20 group-hover:ring-[#e7c986]/60 transition" />
            </div>
          </button>
          <div className="rpg-frame -mt-2.5 z-10 px-2.5 py-0.5 flex items-center gap-2 text-[9.5px]">
            <span className="font-semibold text-[#e7cf9d] truncate max-w-[92px]">
              {snapshot.currentZone.name}
            </span>
            <span className="text-[#b89862]/40">|</span>
            <span ref={coordsRef} className="font-mono-code text-[#a89b86]">
              0, 42
            </span>
          </div>
        </div>
      </div>

      {/* BOTTOM-LEFT: Translucent Combat & Economy Feed */}
      <div className="pointer-events-none absolute bottom-4 left-4 w-[270px] sm:w-[320px] flex flex-col-reverse gap-1">
        {snapshot.feed.map((entry) => (
          <div
            key={entry.id}
            className={`fade-up px-2.5 py-1 text-[11px] font-medium leading-snug bg-gradient-to-r from-[#12100e]/85 via-[#12100e]/60 to-transparent border-l-2 border-[#b89862]/60 ${entry.colorClass}`}
          >
            {entry.msg}
          </div>
        ))}
      </div>

      {/* BOTTOM-CENTER: Materials Pouch & Action Hotbar */}
      <div className="pointer-events-auto absolute bottom-3.5 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
        <div className="hidden sm:flex items-center gap-3 px-3 py-1 bg-[#12100e]/85 border border-[#b89862]/25 rounded-sm text-[10.5px] font-mono-code text-[#d8ccb8]">
          <span className="flex items-center gap-1" title="Timber (Soulbound)">
            <Trees className="h-3 w-3 text-[#b58a58]" />
            <span>{snapshot.mats.wood}</span>
          </span>
          <span className="flex items-center gap-1" title="Iron Ore (Soulbound)">
            <Mountain className="h-3 w-3 text-[#a8a29e]" />
            <span>{snapshot.mats.iron}</span>
          </span>
          <span className="flex items-center gap-1 text-[#7dd3fc]" title="Runestone (Soulbound)">
            <Gem className="h-3 w-3 text-[#38bdf8]" />
            <span>{snapshot.mats.rune}</span>
          </span>
          <span className="h-3 w-[1px] bg-[#b89862]/25" />
          <span
            className="flex items-center gap-1 text-[#93c5fd] font-bold"
            title="Mythril Ore (Tradable on KUB Market)"
          >
            <Hexagon className="h-3 w-3 text-[#60a5fa]" />
            <span>{snapshot.mats.mythril}</span>
          </span>
          <span className="flex items-center gap-1 text-[#fca5a5] font-bold" title="Boss Summoning Seal">
            <KeyRound className="h-3 w-3 text-[#f87171]" />
            <span>{snapshot.mats.seal}</span>
          </span>
        </div>

        {/* Main Hotbar Dock */}
        <div className="rpg-frame px-2 py-1.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenModal('inventory')}
            className="rpg-slot px-2.5 py-1.5 h-12 flex items-center gap-2 text-left max-w-[175px] cursor-pointer"
            title="อาวุธที่สวมใส่ — คลิกเพื่อเปิดกระเป๋า [I]"
          >
            <div className="w-8 h-8 rounded-sm border border-[#b89862]/45 bg-[#1b1611] flex items-center justify-center shrink-0">
              <Crosshair className="h-4 w-4 text-[#e7c986]" />
            </div>
            <div className="min-w-0 leading-tight">
              <div className="text-[11px] font-bold text-[#f3ead8] truncate">
                {snapshot.equipped.name}
                {snapshot.equipped.plus ? ` +${snapshot.equipped.plus}` : ''}
              </div>
              <div className="font-mono-code text-[9.5px] text-[#a89b86] mt-0.5">
                ATK <span className="text-[#e7c986]">{snapshot.computedStats.atk}</span> · CRT{' '}
                <span className="text-[#d6cbb8]">
                  {Math.round(snapshot.computedStats.crit * 100)}%
                </span>
              </div>
            </div>
          </button>

          <div className="h-8 w-[1px] bg-[#b89862]/20 mx-0.5" />

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault()
              onVirtualKey('shift', true)
            }}
            onPointerUp={() => onVirtualKey('shift', false)}
            onPointerLeave={() => onVirtualKey('shift', false)}
            onPointerCancel={() => onVirtualKey('shift', false)}
            className="rpg-slot w-12 h-12 flex flex-col items-center justify-center cursor-pointer"
            title="วิ่ง [SHIFT]"
          >
            <Wind className="h-4 w-4 text-[#f0d499]" />
            <span className="font-mono-code text-[8.5px] font-bold text-[#c8bba6] mt-0.5">
              SHF
            </span>
          </button>

          <button
            type="button"
            onClick={onDash}
            className="rpg-slot relative overflow-hidden w-12 h-12 flex flex-col items-center justify-center cursor-pointer"
            title="Dash หลบหลีก [SPACE]"
          >
            <div
              ref={dashFillRef}
              className="absolute inset-x-0 bottom-0 bg-[#cfa969]/22 transition-all duration-75"
              style={{ height: '100%' }}
            />
            <Sparkles className="relative z-10 h-4 w-4 text-[#f0d499]" />
            <span className="relative z-10 font-mono-code text-[8.5px] font-bold text-[#c8bba6] mt-0.5">
              SPC
            </span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault()
              onVirtualKey('f', true)
            }}
            onPointerUp={() => onVirtualKey('f', false)}
            onPointerLeave={() => onVirtualKey('f', false)}
            onPointerCancel={() => onVirtualKey('f', false)}
            className="rpg-slot w-12 h-12 flex flex-col items-center justify-center cursor-pointer"
            title="โจมตี [F] / คลิกซ้าย"
          >
            <Target className="h-4 w-4 text-[#6ee7b7]" />
            <span className="font-mono-code text-[8.5px] font-bold text-[#a7f3d0] mt-0.5">
              ATK
            </span>
          </button>

          <div className="h-8 w-[1px] bg-[#b89862]/20 mx-0.5" />

          <button
            type="button"
            onClick={() => onOpenModal('forge')}
            className="rpg-slot relative w-12 h-12 flex flex-col items-center justify-center cursor-pointer"
            title="โรงตีเหล็ก [C]"
          >
            <Hammer className="h-4 w-4 text-[#e09f67]" />
            <span className="text-[9px] text-[#d6cbb8] mt-0.5">ตีเหล็ก</span>
            <span className="keycap absolute top-0.5 right-0.5">C</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenModal('inventory')}
            className="rpg-slot relative w-12 h-12 flex flex-col items-center justify-center cursor-pointer"
            title="กระเป๋า & อุปกรณ์ [I]"
          >
            <Backpack className="h-4 w-4 text-[#8ecae6]" />
            <span className="text-[9px] text-[#d6cbb8] mt-0.5">กระเป๋า</span>
            <span className="font-mono-code text-[8.5px] font-bold px-1 rounded-sm bg-[#29404d] border border-[#8ecae6]/50 text-[#d8f1fc] absolute top-0.5 right-0.5 leading-tight">
              {snapshot.gridItems.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenModal('market')}
            className="rpg-slot relative w-12 h-12 flex flex-col items-center justify-center cursor-pointer"
            title="ร้านค้า KUB [B]"
          >
            <Scale className="h-4 w-4 text-[#52c997]" />
            <span className="text-[9px] text-[#d6cbb8] mt-0.5">ร้านค้า</span>
            <span className="keycap absolute top-0.5 right-0.5">B</span>
          </button>
        </div>
      </div>

      {/* Mobile Virtual D-Pad */}
      <div className="sm:hidden pointer-events-auto fixed bottom-28 left-4 grid grid-cols-3 gap-1 w-28 h-28 opacity-80">
        <div />
        <button
          type="button"
          onPointerDown={() => onVirtualKey('w', true)}
          onPointerUp={() => onVirtualKey('w', false)}
          onPointerLeave={() => onVirtualKey('w', false)}
          className="rpg-slot text-[#e7cf9d] font-bold"
        >
          ▲
        </button>
        <div />
        <button
          type="button"
          onPointerDown={() => onVirtualKey('a', true)}
          onPointerUp={() => onVirtualKey('a', false)}
          onPointerLeave={() => onVirtualKey('a', false)}
          className="rpg-slot text-[#e7cf9d] font-bold"
        >
          ◀
        </button>
        <div />
        <button
          type="button"
          onPointerDown={() => onVirtualKey('d', true)}
          onPointerUp={() => onVirtualKey('d', false)}
          onPointerLeave={() => onVirtualKey('d', false)}
          className="rpg-slot text-[#e7cf9d] font-bold"
        >
          ▶
        </button>
        <div />
        <button
          type="button"
          onPointerDown={() => onVirtualKey('s', true)}
          onPointerUp={() => onVirtualKey('s', false)}
          onPointerLeave={() => onVirtualKey('s', false)}
          className="rpg-slot text-[#e7cf9d] font-bold"
        >
          ▼
        </button>
        <div />
      </div>
    </div>
  )
}
