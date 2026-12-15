'use client'

import { LogOut } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CLASSES, ITEM_TEMPLATES } from '@/game/data/catalog'
import { CLASS_ORDER } from '@/game/data/rarity'
import type { PreviewHelpers } from '@/game/engine/GameEngine'
import { CharacterPreview3D } from '@/game/rendering/characterPreview3D'
import { buildEquipmentForClass } from '@/game/systems/state'
import type { ClassId } from '@/game/types'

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
  const starterGear = Object.values(cur.starterEquipment)
    .filter((id): id is string => Boolean(id))
    .map((id) => ITEM_TEMPLATES[id])
    .filter(Boolean)

  return (
    <div className="fixed inset-0 z-30 flex flex-col items-center justify-between py-6 sm:py-8 px-4 overflow-y-auto bg-gradient-to-b from-[#0c0a08]/85 via-[#0c0a08]/60 to-[#0c0a08]/95">
      <div className="text-center space-y-1.5 max-w-2xl pt-8 sm:pt-6">
        <div className="font-display text-[10px] sm:text-[11px] tracking-[0.38em] text-[#cfa969] uppercase">
          KUB Chain Open-World ARPG · P2P Free Market
        </div>
        <h1 className="font-display text-3xl sm:text-5xl font-black tracking-[0.12em] text-[#f5e7c9] drop-shadow-[0_4px_24px_rgba(0,0,0,0.92)]">
          VERDANT REALMS
        </h1>
        <p className="text-[11px] sm:text-xs text-[#d9cebc] max-w-xl mx-auto leading-relaxed">
          เชื่อมกระเป๋า KUB เพื่อใช้เป็นตัวตน &amp; เซฟตัวละคร · ออกฟาร์มของฟรี แล้วตั้งขาย / ตั้งรับซื้อกันเองเป็น KUB จริงได้อิสระ
        </p>
      </div>

      <div className="w-full max-w-5xl my-3 rpg-window p-4 sm:p-5 space-y-3">
        <div className="text-[10px] font-display uppercase tracking-[0.18em] text-[#cfa969] font-bold">
          Select Your Class (5 Adventurers)
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {CLASS_ORDER.map((cid) => {
            const c = CLASSES[cid]
            const active = cid === selectedClassId
            return (
              <button
                key={cid}
                type="button"
                onClick={() => {
                  onSelectClass(cid)
                  if (!manuallyEdited) setPlayerName(c.defaultName)
                }}
                className={`group flex flex-col overflow-hidden rounded-sm border transition text-left cursor-pointer ${
                  active
                    ? 'border-[#e4c68b] bg-[#292116] shadow-[0_0_16px_rgba(228,198,139,0.22)]'
                    : 'border-[#b89862]/25 bg-[#15120e] hover:border-[#b89862]/60 hover:bg-[#1e1913]'
                }`}
              >
                <div className="relative w-full aspect-[3/4] bg-gradient-to-b from-[#1d1812] via-[#13100d] to-[#0b0907]">
                  <canvas
                    ref={(el) => {
                      canvasRefs.current[cid] = el
                    }}
                    className="absolute inset-0 w-full h-full block pointer-events-none"
                  />
                  <span
                    className="pointer-events-none absolute top-1.5 left-1.5 w-2 h-2 rounded-full"
                    style={{ background: c.color }}
                  />
                </div>
                <div className="px-2 py-2 text-center border-t border-[#b89862]/20">
                  <div
                    className={`font-display text-sm font-extrabold tracking-wider uppercase ${
                      active ? 'text-[#f5e7c9]' : 'text-[#d8ccb8]'
                    }`}
                  >
                    {c.name}
                  </div>
                  <div className="text-[10px] text-[#9e9384] leading-snug mt-0.5">{c.thTitle}</div>
                  <div className="font-mono-code text-[9px] text-[#b8ab96] mt-1">
                    HP {c.baseStats.maxHp} · STR {c.baseStats.str}
                  </div>
                </div>
              </button>
            )
          })}
        </div>

        <div className="space-y-2 text-xs">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span
              className="font-display text-sm font-extrabold tracking-wider uppercase"
              style={{ color: cur.color }}
            >
              {cur.name}
            </span>
            <span className="text-[11px] text-[#a89b86]">
              {cur.role} · {cur.thTitle}
            </span>
          </div>
          <p className="text-[11px] text-[#d9cebc] leading-relaxed">{cur.desc}</p>
          <div className="grid grid-cols-5 gap-1.5 text-center font-mono-code">
            <div className="rpg-slot py-1">
              <div className="text-[9px] text-[#9e9384]">HP</div>
              <div className="text-xs font-bold text-[#fca5a5]">{cur.baseStats.maxHp}</div>
            </div>
            <div className="rpg-slot py-1">
              <div className="text-[9px] text-[#9e9384]">DEF</div>
              <div className="text-xs font-bold text-[#93c5fd]">{cur.baseStats.baseDef}</div>
            </div>
            <div className="rpg-slot py-1">
              <div className="text-[9px] text-[#9e9384]">STR</div>
              <div className="text-xs font-bold text-[#f3d48c]">{cur.baseStats.str}</div>
            </div>
            <div className="rpg-slot py-1">
              <div className="text-[9px] text-[#9e9384]">AGI</div>
              <div className="text-xs font-bold text-[#7ee2b4]">{cur.baseStats.agi}</div>
            </div>
            <div className="rpg-slot py-1">
              <div className="text-[9px] text-[#9e9384]">LUK</div>
              <div className="text-xs font-bold text-[#d8b4fe]">{cur.baseStats.luk}</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            <span className="text-[9.5px] font-display uppercase tracking-wider text-[#a89b86] mr-1">
              Starter Gear:
            </span>
            {starterGear.map((t) => (
              <span
                key={t.templateId}
                className="px-1.5 py-0.5 rounded-sm border border-[#b89862]/30 bg-[#1a1611] text-[10px] text-[#e6dccb]"
              >
                {t.icon} {t.name}
              </span>
            ))}
          </div>
        </div>

        <div className="rpg-slot p-2.5 space-y-2 max-w-md mx-auto w-full">
          <label
            htmlFor="player-name-input"
            className="block text-[9.5px] font-display uppercase tracking-[0.18em] text-[#a89b86]"
          >
            Adventurer Name
          </label>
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
            className="w-full bg-[#0d0b09] border border-[#b89862]/40 px-3 py-1.5 text-center text-sm font-semibold tracking-wider text-[#f5efe4] rounded-sm focus:border-[#e4c68b] focus:outline-none"
          />

          <div className="rounded-sm border border-[#b89862]/25 bg-[#0d0b09]/80 px-2.5 py-2 text-[10px] text-[#c9bda8] space-y-1">
            <div className="flex items-center justify-between font-display uppercase tracking-wider text-[#cfa969] text-[9px]">
              <span>Player Identity (Wallet)</span>
              <span className="font-mono-code text-[#7ee2b4]">
                {walletConnected ? shortAddress : 'ยังไม่เชื่อมต่อ'}
              </span>
            </div>
            {!walletConnected ? (
              <p>เชื่อมกระเป๋าก่อนเข้าเล่น เพื่อระบุตัวตนผู้เล่น เซฟของตามกระเป๋า และรับเงิน KUB ตรงเข้ากระเป๋าเมื่อขายของออก</p>
            ) : !walletOnChain ? (
              <p className="text-[#fca5a5]">สลับเครือข่ายเป็น KUB Mainnet (96) ที่ปุ่ม Wallet ด้านบนก่อนซื้อขาย</p>
            ) : (
              <p className="text-[#7ee2b4]">
                พร้อมเล่นฟรี · ยอด {kubBalanceFormatted ?? '—'} {nativeSymbol} · ซื้อขาย P2P ตั้งราคาเองได้อิสระ
              </p>
            )}
            {walletError && <p className="text-[#fca5a5]">{walletError}</p>}
          </div>

          {!walletConnected ? (
            <button
              type="button"
              onClick={onOpenWallet}
              className="rpg-btn-brass w-full py-2.5 font-display text-sm font-extrabold tracking-[0.16em] uppercase"
            >
              Connect KUB Wallet เพื่อเข้าเล่น
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onStartGame(selectedClassId, playerName)}
                className="rpg-btn-brass flex-1 py-2.5 font-display text-sm font-extrabold tracking-[0.16em] uppercase"
              >
                Enter Frontier
              </button>
              <button
                type="button"
                onClick={onDisconnectWallet}
                title="ออกจากระบบ / เปลี่ยนกระเป๋าใหม่"
                className="rpg-btn-iron shrink-0 px-3 py-2.5 text-xs font-bold text-[#fca5a5] inline-flex items-center gap-1.5"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Logout</span>
              </button>
            </div>
          )}

          {!walletConnected && (
            <button
              type="button"
              onClick={() => onStartGame(selectedClassId, playerName)}
              className="w-full py-1 text-[10px] font-medium text-[#8f8576] hover:text-[#d8ccb8] transition"
            >
              เข้าดูโลกแบบ Guest (ซื้อขายต้องเชื่อม Wallet)
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3 text-[10.5px] text-[#b8ab96] font-mono-code">
        <span>[WASD] เดิน</span> · <span>[SPACE] Dash</span> ·{' '}
        <span>[I] กระเป๋า Tetris &amp; สวมใส่ 3D</span> · <span>[B] ตลาด KUB P2P</span> ·{' '}
        <span>[C] ตีเหล็ก</span> · <span>[Q] แผนที่</span>
      </div>
    </div>
  )
}
