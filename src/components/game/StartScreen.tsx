'use client'

import { LogOut, Play, Shield, Sparkles, Swords, User, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ItemIcon } from '@/components/game/ItemIcon'
import { VersionBadge } from '@/components/game/VersionBadge'
import { CLASSES, ITEM_TEMPLATES } from '@/game/data/catalog'
import { CLASS_ORDER, RARITY_STYLE } from '@/game/data/rarity'
import type { PreviewHelpers } from '@/game/engine/GameEngine'
import { renderCharacterPortraitSnapshot } from '@/game/rendering/SharedOffscreenRenderer'
import { buildEquipmentForClass } from '@/game/systems/state'
import type { ClassId } from '@/game/types'

interface ClassVisualTheme {
  cardBg: string
  cardActiveBg: string
  spotlight: string
  footerBg: string
  badgeBg: string
  ringColor: string
}

const CLASS_VISUAL_THEME: Record<ClassId, ClassVisualTheme> = {
  knight: {
    cardBg: 'linear-gradient(180deg, #2ca4ff 0%, #006be6 100%)',
    cardActiveBg: 'linear-gradient(180deg, #2ca4ff 0%, #006be6 100%)',
    spotlight: 'radial-gradient(circle at 50% 42%, rgba(255, 255, 255, 0.22) 0%, transparent 68%)',
    footerBg: '#1f232e',
    badgeBg: '#0056bd',
    ringColor: 'rgba(44, 164, 255, 0.5)',
  },
  barbarian: {
    cardBg: 'linear-gradient(180deg, #ffa629 0%, #e06200 100%)',
    cardActiveBg: 'linear-gradient(180deg, #ffa629 0%, #e06200 100%)',
    spotlight: 'radial-gradient(circle at 50% 42%, rgba(255, 255, 255, 0.22) 0%, transparent 68%)',
    footerBg: '#1f232e',
    badgeBg: '#b84b00',
    ringColor: 'rgba(255, 166, 41, 0.5)',
  },
  mage: {
    cardBg: 'linear-gradient(180deg, #a64dff 0%, #6818cc 100%)',
    cardActiveBg: 'linear-gradient(180deg, #a64dff 0%, #6818cc 100%)',
    spotlight: 'radial-gradient(circle at 50% 42%, rgba(255, 255, 255, 0.22) 0%, transparent 68%)',
    footerBg: '#1f232e',
    badgeBg: '#4c0f99',
    ringColor: 'rgba(166, 77, 255, 0.5)',
  },
  ranger: {
    cardBg: 'linear-gradient(180deg, #3df24c 0%, #12ab22 100%)',
    cardActiveBg: 'linear-gradient(180deg, #3df24c 0%, #12ab22 100%)',
    spotlight: 'radial-gradient(circle at 50% 42%, rgba(255, 255, 255, 0.22) 0%, transparent 68%)',
    footerBg: '#1f232e',
    badgeBg: '#0c8218',
    ringColor: 'rgba(61, 242, 76, 0.5)',
  },
  rogue: {
    cardBg: 'linear-gradient(180deg, #ff335c 0%, #d4113b 100%)',
    cardActiveBg: 'linear-gradient(180deg, #ff335c 0%, #d4113b 100%)',
    spotlight: 'radial-gradient(circle at 50% 42%, rgba(255, 255, 255, 0.22) 0%, transparent 68%)',
    footerBg: '#1f232e',
    badgeBg: '#9e0b2c',
    ringColor: 'rgba(255, 51, 92, 0.5)',
  },
  summoner: {
    cardBg: 'linear-gradient(180deg, #2dd4bf 0%, #0b7a76 100%)',
    cardActiveBg: 'linear-gradient(180deg, #2dd4bf 0%, #0b7a76 100%)',
    spotlight: 'radial-gradient(circle at 50% 42%, rgba(255, 255, 255, 0.22) 0%, transparent 68%)',
    footerBg: '#1f232e',
    badgeBg: '#0a5f5c',
    ringColor: 'rgba(45, 212, 191, 0.5)',
  },
}

interface StartScreenProps {
  visible: boolean
  selectedClassId: ClassId
  previewHelpers: PreviewHelpers | null
  assetsReady: boolean
  walletConnected: boolean
  walletOnChain: boolean
  shortAddress: string | null
  kubBalanceFormatted: string | null
  nativeSymbol: string
  walletError: string | null
  onSelectClass: (classId: ClassId) => void
  onOpenWallet: () => void
  onDisconnectWallet: () => void
  onStartGame: (classId: ClassId, playerName: string) => void
}

export function StartScreen({
  visible,
  selectedClassId,
  previewHelpers,
  assetsReady: _assetsReady,
  walletConnected,
  walletOnChain,
  shortAddress,
  kubBalanceFormatted,
  nativeSymbol,
  walletError,
  onSelectClass,
  onOpenWallet,
  onDisconnectWallet,
  onStartGame,
}: StartScreenProps) {
  const [playerName, setPlayerName] = useState(CLASSES[selectedClassId].defaultName)
  const [manuallyEdited, setManuallyEdited] = useState(false)
  const [portraits, setPortraits] = useState<Partial<Record<ClassId, string>>>({})

  // Sequentially render/hydrate all class portraits via the single SharedOffscreenRenderer
  // (replaces one WebGL context per card with cached <img> portraits)
  useEffect(() => {
    if (!visible || !previewHelpers?.assetsReady) return
    let cancelled = false

    const orderedClasses: ClassId[] = [
      selectedClassId,
      ...CLASS_ORDER.filter((c) => c !== selectedClassId),
    ]

    void (async () => {
      for (const cid of orderedClasses) {
        if (cancelled) return
        const cls = CLASSES[cid]
        const url = await renderCharacterPortraitSnapshot({
          cacheKey: `start:${cid}:${cls.modelKey}`,
          persistToIdb: true,
          width: 220,
          height: 240,
          modelKey: cls.modelKey,
          equipment: buildEquipmentForClass(cid),
          cloneChar: previewHelpers.cloneChar,
          cloneWeaponModel: previewHelpers.cloneWeaponModel,
          sharedRigAnimations: previewHelpers.sharedRigAnimations,
          cameraZ: 4.65,
          cameraY: 1.45,
          lookY: 1.05,
          showPedestal: true,
          pedestalColor: Number.parseInt(cls.color.replace('#', ''), 16),
        })
        if (!cancelled && url) {
          setPortraits((prev) => (prev[cid] === url ? prev : { ...prev, [cid]: url }))
        }
      }
    })()

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, previewHelpers])

  if (!visible) return null

  const cur = CLASSES[selectedClassId] || CLASSES.ranger
  const curTheme = CLASS_VISUAL_THEME[selectedClassId] || CLASS_VISUAL_THEME.ranger
  const starterGear = Object.values(cur.starterEquipment)
    .filter((id): id is string => Boolean(id))
    .map((id) => ITEM_TEMPLATES[id])
    .filter(Boolean)

  const statItems = [
    { label: 'HP', value: cur.baseStats.maxHp, max: 180, color: '#ff6b8b' },
    { label: 'DEF', value: cur.baseStats.baseDef, max: 18, color: '#60a5fa' },
    { label: 'STR', value: cur.baseStats.str, max: 20, color: '#ffd624' },
    { label: 'AGI', value: cur.baseStats.agi, max: 20, color: '#4ade80' },
    { label: 'LUK', value: cur.baseStats.luk, max: 20, color: '#c084fc' },
  ]

  return (
    <div className="fixed inset-0 z-30 flex flex-col items-center justify-between py-3 sm:py-4 px-3 sm:px-6 overflow-y-auto bg-gradient-to-b from-[#0d1424]/70 via-[#15203b]/45 to-[#0d1424]/82">
      <div className="text-center space-y-1 max-w-3xl pt-9 sm:pt-7 shrink-0">
        <div className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#161820] bg-gradient-to-r from-[#ff9f0a] via-[#ffd624] to-[#ff9f0a] px-3.5 py-0.5 shadow-[0_2px_0_#161820]">
          <Sparkles className="h-3.5 w-3.5 text-white drop-shadow-[0_1px_0_#161820]" />
          <span className="font-display text-[10.5px] font-extrabold tracking-[0.22em] text-white uppercase stud-text-stroke-sm">
            KUB Chain ARPG
          </span>
        </div>
        <h1 className="font-display text-3xl sm:text-5xl font-black tracking-[0.08em] uppercase stud-text-stroke leading-none pt-0.5">
          RIFTBORN
        </h1>
        <p className="text-xs font-semibold text-[#cfd7e8] max-w-2xl mx-auto leading-snug stud-text-stroke-sm">
          ฟาร์มของฟรี · ซื้อขาย P2P ด้วย KUB
        </p>
      </div>

      <div className="w-[96vw] max-w-7xl my-2 sm:my-3 rpg-window fade-up flex flex-col overflow-hidden shrink-0">
        <div
          className="stud-header-bar flex shrink-0 items-center justify-between px-5 py-3 overflow-hidden"
          style={{ background: 'linear-gradient(180deg, #2ca4ff 0%, #006be6 100%)' }}
        >
          <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-30" />
          <div className="relative z-10 flex min-w-0 items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border-[3px] border-[#161820] bg-[#242834] shadow-[inset_0_2px_0_rgba(255,255,255,0.2)]">
              <Swords className="h-5 w-5 text-[#ffd624]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display truncate text-base font-extrabold uppercase tracking-wider stud-text-stroke sm:text-lg">
                Select Class
              </h2>
              <p className="truncate text-xs font-bold stud-text-stroke-sm opacity-95">
                เลือกอาชีพแล้วลุยได้เลย
              </p>
            </div>
          </div>
          <span className="relative z-10 shrink-0 inline-flex items-center gap-2 font-mono-code text-xs font-extrabold px-3 py-1.5 rounded-[7px] bg-[#1c202b] border-2 border-[#161820] text-white shadow-[0_2px_0_#161820]">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                walletConnected ? (walletOnChain ? 'bg-[#4ade80]' : 'bg-[#ff5c7c]') : 'bg-[#ffd624]'
              }`}
            />
            {walletConnected && shortAddress ? shortAddress : 'KUB Mainnet · 96'}
          </span>
        </div>

        <div className="p-3 sm:p-4 space-y-3 bg-[#2f3442]/95">
          {/* 6 Distinct Class-Colored Character Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-3.5">
            {CLASS_ORDER.map((cid) => {
              const c = CLASSES[cid]
              const theme = CLASS_VISUAL_THEME[cid]
              const active = cid === selectedClassId
              return (
                <button
                  key={cid}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    onSelectClass(cid)
                    if (!manuallyEdited) setPlayerName(c.defaultName)
                  }}
                  style={{
                    boxShadow: active
                      ? `0 0 26px ${theme.ringColor}, 0 5px 0 #161820`
                      : undefined,
                  }}
                  className={`stud-card group flex flex-col overflow-hidden transition-all duration-150 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#2ca4ff] active:translate-y-0.5 active:brightness-95 ${
                    active
                      ? 'ring-[3px] ring-[#ffe600] -translate-y-1 brightness-110'
                      : 'hover:brightness-110 hover:ring-2 hover:ring-white/60'
                  }`}
                >
                  <div
                    className="relative w-full h-[180px] sm:h-[205px] lg:h-[220px] overflow-hidden"
                    style={{ background: active ? theme.cardActiveBg : theme.cardBg }}
                  >
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{ background: theme.spotlight }}
                    />
                    <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                    {portraits[cid] ? (
                      <img
                        src={portraits[cid]}
                        alt={c.name}
                        draggable={false}
                        className={`relative z-10 w-full h-full object-contain select-none transition-transform duration-200 ${
                          active ? 'scale-105' : 'group-hover:scale-103'
                        }`}
                      />
                    ) : (
                      <div className="relative z-10 w-full h-full flex flex-col items-center justify-center gap-2 text-white/80">
                        <div
                          className="w-14 h-14 rounded-full border-[3px] border-[#161820] flex items-center justify-center shadow-[0_3px_0_#161820] animate-pulse"
                          style={{ background: theme.badgeBg }}
                        >
                          <span className="font-display text-lg font-black stud-text-stroke-sm">
                            {c.name.slice(0, 2).toUpperCase()}
                          </span>
                        </div>
                      </div>
                    )}
                    <span
                      className="pointer-events-none absolute top-2 left-2 z-20 font-display text-[9.5px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-[5px] border border-[#161820] text-white stud-text-stroke-sm leading-none"
                      style={{ background: theme.badgeBg }}
                    >
                      {c.role.split('/')[0].trim()}
                    </span>
                    {active && (
                      <span className="pointer-events-none absolute top-2 right-2 z-20 font-display text-[9.5px] font-extrabold uppercase px-2 py-0.5 rounded-[5px] bg-[#ffd624] border-2 border-[#161820] stud-text-stroke-sm leading-none">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="relative px-2.5 py-2.5 text-center border-t-[3px] border-[#161820] bg-gradient-to-b from-[#262c3b] to-[#1b202b] overflow-hidden">
                    <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-15" />
                    <div
                      className="pointer-events-none absolute inset-x-0 top-0 h-1"
                      style={{ background: active ? '#ffd624' : theme.badgeBg }}
                    />
                    <div className="relative z-10 flex items-center justify-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full border border-[#161820] shrink-0"
                        style={{ background: c.color }}
                      />
                      <span className="font-display text-[15px] font-black tracking-wider uppercase text-white stud-text-stroke-sm leading-tight">
                        {c.name}
                      </span>
                    </div>
                    <div className="relative z-10 text-[11px] font-bold text-[#aeb8cc] leading-snug mt-0.5 truncate">
                      {c.thTitle}
                    </div>
                    <div className="relative z-10 mt-1.5 flex items-center justify-center gap-1.5 font-mono-code text-[10px] font-extrabold">
                      <span className="px-1.5 py-0.5 rounded-[5px] bg-[#151822] border-2 border-[#161820] text-[#ff6b8b] leading-none">
                        HP {c.baseStats.maxHp}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-[5px] bg-[#151822] border-2 border-[#161820] text-[#ffd624] leading-none">
                        STR {c.baseStats.str}
                      </span>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>

          {/* 2-Column Details + Launch Panel */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Left: Class Details, Stat Bars & Starter Gear */}
            <div className="lg:col-span-7 rounded-[10px] border-[3px] border-[#161820] bg-[#242834] shadow-[inset_0_3px_6px_rgba(0,0,0,0.35),0_3px_0_#161820] flex flex-col overflow-hidden text-xs">
              {/* Class Banner */}
              <div
                className="relative px-4 py-2.5 border-b-[3px] border-[#161820] flex flex-wrap items-center justify-between gap-2 overflow-hidden shrink-0"
                style={{ background: curTheme.cardActiveBg }}
              >
                <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-3 h-3 rounded-full border-2 border-[#161820] shrink-0 shadow-sm"
                    style={{ background: cur.color }}
                  />
                  <span className="font-display text-lg sm:text-xl font-black tracking-wider uppercase stud-text-stroke leading-none">
                    {cur.name}
                  </span>
                  <span className="text-xs font-bold text-white/90 stud-text-stroke-sm truncate">
                    · {cur.thTitle}
                  </span>
                </div>
                <span
                  className="relative z-10 font-display text-[10.5px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-[6px] border-2 border-[#161820] text-white stud-text-stroke-sm shadow-[0_2px_0_#161820]"
                  style={{ background: curTheme.badgeBg }}
                >
                  {cur.role}
                </span>
              </div>

              {/* Body: Lore + Stats + Starter Gear */}
              <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="rounded-[8px] border-2 border-[#161820] bg-[#1a1e28] px-3.5 py-2.5 text-xs sm:text-[13px] text-[#dce4f5] leading-relaxed font-medium">
                  {cur.desc}
                </div>

                <div className="grid grid-cols-5 gap-2 text-center font-mono-code">
                  {statItems.map((st) => {
                    const pct = Math.min(100, Math.round((st.value / st.max) * 100))
                    return (
                      <div
                        key={st.label}
                        className="rounded-[8px] border-[2.5px] border-[#161820] bg-[#1a1e28] overflow-hidden shadow-[0_2px_0_#161820] flex flex-col"
                      >
                        <div className="h-1.5 w-full" style={{ background: st.color }} />
                        <div className="py-2 px-1.5 space-y-1">
                          <div className="font-display text-[10px] font-extrabold uppercase text-[#9aa5bd]">
                            {st.label}
                          </div>
                          <div
                            className="font-display text-base sm:text-lg font-black stud-text-stroke-sm leading-none"
                            style={{ color: st.color }}
                          >
                            {st.value}
                          </div>
                          <div className="h-2 w-full rounded-full bg-[#11141c] border border-[#161820]/80 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-200"
                              style={{ width: `${pct}%`, background: st.color }}
                            />
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center gap-1.5 text-[10.5px] font-display font-extrabold uppercase tracking-wider text-[#9aa5bd]">
                    <Shield className="h-3.5 w-3.5 text-[#ffd624]" />
                    <span>Starter Gear</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {starterGear.map((t) => {
                      const st = RARITY_STYLE[t.rarity]
                      return (
                        <div
                          key={t.templateId}
                          className="stud-card flex items-center gap-2 px-2.5 py-2 overflow-hidden"
                          style={{ background: st.studBg }}
                        >
                          <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                          <ItemIcon
                            item={t}
                            showBurst
                            imgClassName="w-7 h-7 object-contain shrink-0"
                            emojiClassName="text-lg leading-none shrink-0"
                          />
                          <div className="relative z-10 min-w-0 flex-1">
                            <div className="font-display text-[11px] font-extrabold stud-text-stroke-sm leading-tight line-clamp-2">
                              {t.name}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Name, Wallet Status & Play Actions */}
            <div className="lg:col-span-5 rounded-[10px] border-[3px] border-[#161820] bg-[#242834] shadow-[inset_0_3px_6px_rgba(0,0,0,0.35),0_3px_0_#161820] flex flex-col overflow-hidden">
              {/* Right Panel Header Banner */}
              <div
                className="relative px-4 py-2.5 border-b-[3px] border-[#161820] flex items-center justify-between gap-2 overflow-hidden shrink-0"
                style={{
                  background: !walletConnected
                    ? 'linear-gradient(180deg, #2ca4ff 0%, #006be6 100%)'
                    : walletOnChain
                      ? 'linear-gradient(180deg, #3df24c 0%, #12ab22 100%)'
                      : 'linear-gradient(180deg, #ffa629 0%, #e06200 100%)',
                }}
              >
                <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                <div className="relative z-10 flex items-center gap-2 min-w-0">
                  <Wallet className="h-4 w-4 text-[#ffd624] shrink-0 drop-shadow-[0_1px_1px_#161820]" />
                  <span className="font-display text-sm sm:text-base font-black tracking-wider uppercase stud-text-stroke truncate">
                    {walletConnected ? 'Ready' : 'Wallet'}
                  </span>
                </div>
                <span
                  className={`relative z-10 shrink-0 font-mono-code text-[10px] font-extrabold px-2 py-0.5 rounded-[5px] border-2 border-[#161820] text-white stud-text-stroke-sm shadow-[0_2px_0_#161820] ${
                    walletConnected
                      ? walletOnChain
                        ? 'bg-[#16a34a]'
                        : 'bg-[#ea580c]'
                      : 'bg-[#363c4a]'
                  }`}
                >
                  {walletConnected ? shortAddress : 'Guest'}
                </span>
              </div>

              {/* Right Panel Body */}
              <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="player-name-input"
                        className="flex items-center gap-1.5 text-[10.5px] font-display font-extrabold uppercase tracking-[0.14em] text-[#9aa5bd]"
                      >
                        <User className="h-3.5 w-3.5 text-[#ffd624]" />
                        Name
                      </label>
                      <span className="font-mono-code text-[10px] font-bold text-[#7f8aa3]">
                        {playerName.length}/16
                      </span>
                    </div>
                    <input
                      id="player-name-input"
                      type="text"
                      maxLength={16}
                      value={playerName}
                      onChange={(e) => {
                        setManuallyEdited(true)
                        setPlayerName(e.target.value)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && walletConnected) onStartGame(selectedClassId, playerName)
                      }}
                      placeholder="ชื่อตัวละคร"
                      className="w-full bg-[#161922] border-[3px] border-[#161820] px-3 py-2 text-center text-base font-bold tracking-wider text-white rounded-[8px] shadow-[inset_0_3px_6px_rgba(0,0,0,0.45)] focus:border-[#2ca4ff] focus:outline-none"
                    />
                  </div>

                  <div className="rounded-[8px] border-2 border-[#161820] bg-[#1a1e28] px-3 py-2 text-[11px] text-[#cfd7e8] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-display uppercase tracking-wider text-[10px] font-extrabold text-[#ffd624]">
                        <span
                          className={`w-2 h-2 rounded-full border border-[#161820] ${
                            !walletConnected
                              ? 'bg-[#646e82]'
                              : walletOnChain
                                ? 'bg-[#3be826] shadow-[0_0_6px_#3be826]'
                                : 'bg-[#ff5c7c]'
                          }`}
                        />
                        KUB Mainnet
                      </span>
                      {walletConnected && (
                        <span className="font-mono-code text-[10.5px] font-extrabold text-[#4ade80]">
                          {kubBalanceFormatted ?? '—'} {nativeSymbol}
                        </span>
                      )}
                    </div>
                    {!walletConnected ? (
                      <p className="leading-snug text-[#aeb8cc]">
                        เชื่อมกระเป๋าเพื่อเซฟและซื้อขาย KUB
                      </p>
                    ) : !walletOnChain ? (
                      <p className="text-[#ff6b8b] font-semibold leading-snug">
                        สลับเป็น KUB Mainnet (96) ก่อนซื้อขาย
                      </p>
                    ) : (
                      <p className="text-[#4ade80] font-semibold leading-snug">
                        พร้อมเล่น · เซฟ &amp; ซื้อขายได้
                      </p>
                    )}
                    {walletError && <p className="text-[#ff6b8b] font-semibold">{walletError}</p>}
                  </div>
                </div>

                {/* Primary + Secondary Launch Stack */}
                <div className="space-y-2 pt-1">
                  {!walletConnected ? (
                    <>
                      <button
                        type="button"
                        onClick={onOpenWallet}
                        className="stud-btn stud-btn-green relative overflow-hidden w-full h-[52px] font-display text-base sm:text-lg font-black tracking-[0.1em] uppercase stud-text-stroke-sm inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#ffe600]"
                      >
                        <Wallet className="h-5 w-5 shrink-0" />
                        <span>Connect Wallet</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartGame(selectedClassId, playerName)}
                        className="stud-btn stud-btn-blue w-full h-9 text-[11.5px] font-extrabold tracking-wide stud-text-stroke-sm inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#2ca4ff]"
                      >
                        <Play className="h-3.5 w-3.5 fill-current shrink-0" />
                        <span>เล่นแบบ Guest</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onStartGame(selectedClassId, playerName)}
                        className="stud-btn stud-btn-gold relative overflow-hidden w-full h-[52px] font-display text-base sm:text-lg font-black tracking-[0.12em] uppercase stud-text-stroke-sm inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#ffe600]"
                      >
                        <Play className="h-5 w-5 fill-current shrink-0" />
                        <span>Enter Frontier</span>
                      </button>
                      <button
                        type="button"
                        onClick={onDisconnectWallet}
                        title="ออกจากระบบ / เปลี่ยนกระเป๋าใหม่"
                        className="stud-btn stud-btn-slate w-full h-9 text-[11.5px] font-extrabold tracking-wide stud-text-stroke-sm inline-flex items-center justify-center gap-1.5 hover:!text-[#ff8aa1] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#ff5c7c]"
                      >
                        <LogOut className="h-3.5 w-3.5 shrink-0 text-[#ff6b8b]" />
                        <span>Disconnect</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="rpg-frame shrink-0 px-4 py-1.5 flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 text-[11px] text-[#cfd7e8] font-semibold">
        <span className="inline-flex items-center gap-1">
          <kbd className="keycap">WASD</kbd> เดิน
        </span>
        <span className="inline-flex items-center gap-1">
          <kbd className="keycap">SPACE</kbd> Dash
        </span>
        <span className="inline-flex items-center gap-1">
          <kbd className="keycap">I</kbd> กระเป๋า
        </span>
        <span className="inline-flex items-center gap-1">
          <kbd className="keycap">B</kbd> ตลาด
        </span>
        <span className="inline-flex items-center gap-1">
          <kbd className="keycap">C</kbd> ตีเหล็ก
        </span>
        <span className="inline-flex items-center gap-1">
          <kbd className="keycap">Q</kbd> แผนที่
        </span>
      </div>

      <VersionBadge className="fixed bottom-2.5 right-3 z-40" />
    </div>
  )
}
