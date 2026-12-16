'use client'

import { LogOut, Play, Shield, Sparkles, Swords, User, Wallet } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ItemIcon } from '@/components/game/ItemIcon'
import { CLASSES, ITEM_TEMPLATES } from '@/game/data/catalog'
import { CLASS_ORDER, RARITY_STYLE } from '@/game/data/rarity'
import type { PreviewHelpers } from '@/game/engine/GameEngine'
import { CharacterPreview3D } from '@/game/rendering/characterPreview3D'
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
    cardBg: 'linear-gradient(180deg, #1e3a6e 0%, #152547 58%, #0e1629 100%)',
    cardActiveBg: 'linear-gradient(180deg, #2b59a8 0%, #1a366b 58%, #101b33 100%)',
    spotlight: 'radial-gradient(circle at 50% 42%, rgba(96, 165, 250, 0.45) 0%, transparent 68%)',
    footerBg: '#13203b',
    badgeBg: '#2563eb',
    ringColor: 'rgba(96, 165, 250, 0.55)',
  },
  barbarian: {
    cardBg: 'linear-gradient(180deg, #6b2611 0%, #42170b 58%, #240d07 100%)',
    cardActiveBg: 'linear-gradient(180deg, #a83c17 0%, #61210d 58%, #2e1008 100%)',
    spotlight: 'radial-gradient(circle at 50% 42%, rgba(249, 115, 22, 0.46) 0%, transparent 68%)',
    footerBg: '#2b120b',
    badgeBg: '#ea580c',
    ringColor: 'rgba(249, 115, 22, 0.55)',
  },
  mage: {
    cardBg: 'linear-gradient(180deg, #471d73 0%, #2c124a 58%, #180a29 100%)',
    cardActiveBg: 'linear-gradient(180deg, #6d2cb3 0%, #41186e 58%, #1f0d36 100%)',
    spotlight: 'radial-gradient(circle at 50% 42%, rgba(168, 85, 247, 0.48) 0%, transparent 68%)',
    footerBg: '#210f38',
    badgeBg: '#9333ea',
    ringColor: 'rgba(168, 85, 247, 0.55)',
  },
  ranger: {
    cardBg: 'linear-gradient(180deg, #164f2f 0%, #0f331e 58%, #091d12 100%)',
    cardActiveBg: 'linear-gradient(180deg, #1e7343 0%, #134a2b 58%, #0b2617 100%)',
    spotlight: 'radial-gradient(circle at 50% 42%, rgba(34, 197, 94, 0.45) 0%, transparent 68%)',
    footerBg: '#0d2919',
    badgeBg: '#16a34a',
    ringColor: 'rgba(34, 197, 94, 0.55)',
  },
  rogue: {
    cardBg: 'linear-gradient(180deg, #631942 0%, #3d102a 58%, #210917 100%)',
    cardActiveBg: 'linear-gradient(180deg, #992464 0%, #59163c 58%, #2b0b1e 100%)',
    spotlight: 'radial-gradient(circle at 50% 42%, rgba(236, 72, 153, 0.46) 0%, transparent 68%)',
    footerBg: '#290c1d',
    badgeBg: '#db2777',
    ringColor: 'rgba(236, 72, 153, 0.55)',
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
  assetsReady,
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
  const canvasRefs = useRef<Partial<Record<ClassId, HTMLCanvasElement | null>>>({})
  const previewsRef = useRef<Partial<Record<ClassId, CharacterPreview3D>>>({})

  // Mount all 5 live 3D class previews once assets are ready & screen is visible
  useEffect(() => {
    const previews = previewsRef.current
    if (!visible || !assetsReady || !previewHelpers) {
      for (const cid of CLASS_ORDER) {
        const p = previews[cid]
        if (p) {
          p.dispose()
          delete previews[cid]
        }
      }
      return
    }

    for (const cid of CLASS_ORDER) {
      const cv = canvasRefs.current[cid]
      if (!cv) continue
      const cls = CLASSES[cid]
      const prev = new CharacterPreview3D(cv, {
        autoRotate: cid === selectedClassId,
        bgAlpha: true,
        cameraZ: 4.0,
        cameraY: 1.35,
        lookY: 0.95,
        pedestal: true,
      })
      prev.setCharacter(
        cls.modelKey,
        buildEquipmentForClass(cid),
        previewHelpers.cloneChar,
        previewHelpers.cloneWeaponModel,
        previewHelpers.sharedRigAnimations,
      )
      prev.resize()
      prev.start()
      previews[cid] = prev
    }

    return () => {
      for (const cid of CLASS_ORDER) {
        const p = previews[cid]
        if (p) {
          p.dispose()
          delete previews[cid]
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, assetsReady, previewHelpers])

  useEffect(() => {
    for (const cid of CLASS_ORDER) {
      const p = previewsRef.current[cid]
      if (p) p.options.autoRotate = cid === selectedClassId
    }
  }, [selectedClassId])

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
    <div className="fixed inset-0 z-30 flex flex-col items-center justify-between py-4 sm:py-6 px-3 sm:px-6 overflow-y-auto bg-gradient-to-b from-[#0b0e15]/85 via-[#111520]/65 to-[#0b0e15]/92">
      <div className="text-center space-y-1 max-w-3xl pt-9 sm:pt-7">
        <div className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#161820] bg-[#1e2330]/90 px-3.5 py-0.5 shadow-[0_2px_0_#161820]">
          <Sparkles className="h-3.5 w-3.5 text-[#ffd624]" />
          <span className="font-display text-[10.5px] font-extrabold tracking-[0.22em] text-[#ffd624] uppercase stud-text-stroke-sm">
            KUB Chain Open-World ARPG · P2P Market
          </span>
        </div>
        <h1 className="font-display text-3xl sm:text-5xl font-black tracking-[0.08em] uppercase stud-text-stroke leading-none pt-0.5">
          VERDANT REALMS
        </h1>
        <p className="text-xs font-semibold text-[#cfd7e8] max-w-2xl mx-auto leading-snug stud-text-stroke-sm">
          เชื่อมกระเป๋า KUB เพื่อใช้เป็นตัวตน &amp; เซฟตัวละคร · ออกฟาร์มของฟรี แล้วตั้งขาย / ตั้งรับซื้อกันเองเป็น KUB จริงได้อิสระ
        </p>
      </div>

      <div className="w-[96vw] max-w-7xl my-3 rpg-window fade-up flex flex-col overflow-hidden">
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
                Choose Your Adventurer
              </h2>
              <p className="truncate text-xs font-bold stud-text-stroke-sm opacity-95">
                5 Classes · Starter Loadout &amp; On-Chain KUB Identity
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

        <div className="p-4 sm:p-5 space-y-4 bg-[#262b38]/95">
          {/* 5 Distinct Class-Colored Character Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 sm:gap-3.5">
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
                      : 'hover:-translate-y-1 hover:brightness-110 hover:ring-2 hover:ring-white/60'
                  }`}
                >
                  <div
                    className="relative w-full aspect-[3/3.9] min-h-[210px] sm:min-h-[245px] overflow-hidden"
                    style={{ background: active ? theme.cardActiveBg : theme.cardBg }}
                  >
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{ background: theme.spotlight }}
                    />
                    <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                    <canvas
                      ref={(el) => {
                        canvasRefs.current[cid] = el
                      }}
                      className="relative z-10 w-full h-full block pointer-events-none"
                    />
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
                  <div
                    className="px-2.5 py-2.5 text-center border-t-[3px] border-[#161820]"
                    style={{ background: theme.footerBg }}
                  >
                    <div
                      className="font-display text-base font-extrabold tracking-wider uppercase stud-text-stroke-sm leading-tight"
                      style={{ color: active ? '#ffffff' : c.color }}
                    >
                      {c.name}
                    </div>
                    <div className="text-[11px] font-semibold text-[#c8d0e0] leading-snug mt-0.5 truncate">
                      {c.thTitle}
                    </div>
                    <div className="font-mono-code text-[10.5px] font-bold text-[#9aa5bd] mt-1">
                      HP {c.baseStats.maxHp} · STR {c.baseStats.str}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>

          {/* 2-Column Details + Launch Panel */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Left: Class Details, Stat Bars & Starter Gear */}
            <div className="lg:col-span-7 rounded-[10px] border-[3px] border-[#161820] bg-[#222733] shadow-[inset_0_3px_6px_rgba(0,0,0,0.4),0_3px_0_#161820] flex flex-col overflow-hidden text-xs">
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
            <div className="lg:col-span-5 rounded-[10px] border-[3px] border-[#161820] bg-[#222733] shadow-[inset_0_3px_6px_rgba(0,0,0,0.4),0_3px_0_#161820] flex flex-col overflow-hidden">
              {/* Right Panel Header Banner */}
              <div
                className="relative px-4 py-2.5 border-b-[3px] border-[#161820] flex items-center justify-between gap-2 overflow-hidden shrink-0"
                style={{
                  background: !walletConnected
                    ? 'linear-gradient(180deg, #2b59a8 0%, #1a366b 100%)'
                    : walletOnChain
                      ? 'linear-gradient(180deg, #1e7343 0%, #134a2b 100%)'
                      : 'linear-gradient(180deg, #a83c17 0%, #61210d 100%)',
                }}
              >
                <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                <div className="relative z-10 flex items-center gap-2 min-w-0">
                  <Wallet className="h-4 w-4 text-[#ffd624] shrink-0 drop-shadow-[0_1px_1px_#161820]" />
                  <span className="font-display text-sm sm:text-base font-black tracking-wider uppercase stud-text-stroke truncate">
                    {walletConnected ? 'Ready to Deploy' : 'Player Identity'}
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
                  {walletConnected ? shortAddress : 'Guest / Offline'}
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
                        Adventurer Name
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
                        KUB Chain Status
                      </span>
                      {walletConnected && (
                        <span className="font-mono-code text-[10.5px] font-extrabold text-[#4ade80]">
                          {kubBalanceFormatted ?? '—'} {nativeSymbol}
                        </span>
                      )}
                    </div>
                    {!walletConnected ? (
                      <p className="leading-snug text-[#aeb8cc]">
                        เชื่อมกระเป๋าเพื่อเซฟตัวละครและซื้อขาย P2P บน KUB Mainnet
                      </p>
                    ) : !walletOnChain ? (
                      <p className="text-[#ff6b8b] font-semibold leading-snug">
                        สลับเครือข่ายเป็น KUB Mainnet (96) ที่ปุ่ม Wallet ด้านบนก่อนซื้อขาย
                      </p>
                    ) : (
                      <p className="text-[#4ade80] font-semibold leading-snug">
                        พร้อมเล่นฟรี · เซฟข้อมูล &amp; ซื้อขาย P2P ได้อิสระ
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
                        <span>Connect KUB Wallet</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartGame(selectedClassId, playerName)}
                        className="stud-btn stud-btn-slate w-full h-9 text-[11.5px] font-extrabold tracking-wide stud-text-stroke-sm inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#2ca4ff]"
                      >
                        <Play className="h-3.5 w-3.5 fill-current shrink-0" />
                        <span>เล่นแบบ Guest (ซื้อขายต้องเชื่อม Wallet)</span>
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
                        <span>Disconnect / เปลี่ยนกระเป๋า</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="rpg-frame px-4 py-2 flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 text-[11px] text-[#cfd7e8] font-semibold">
        <span className="inline-flex items-center gap-1">
          <kbd className="keycap">WASD</kbd> เดิน
        </span>
        <span className="inline-flex items-center gap-1">
          <kbd className="keycap">SPACE</kbd> Dash
        </span>
        <span className="inline-flex items-center gap-1">
          <kbd className="keycap">I</kbd> กระเป๋า Tetris &amp; สวมใส่ 3D
        </span>
        <span className="inline-flex items-center gap-1">
          <kbd className="keycap">B</kbd> ตลาด KUB P2P
        </span>
        <span className="inline-flex items-center gap-1">
          <kbd className="keycap">C</kbd> ตีเหล็ก
        </span>
        <span className="inline-flex items-center gap-1">
          <kbd className="keycap">Q</kbd> แผนที่
        </span>
      </div>
    </div>
  )
}
