'use client'

import {
  Crosshair,
  EyeOff,
  Flame,
  Hammer,
  Hand,
  Shield,
  ShieldPlus,
  Snowflake,
  Sparkles,
  Sun,
  Swords,
  Wind,
  Zap,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { CLASS_KITS } from '@/game/combat/SkillSystem'
import type { ClassId, GameUISnapshot } from '@/game/types'

interface TouchSkillVisual {
  bg: string
  renderIcon: () => React.ReactNode
}

const TOUCH_SKILL_THEMES: Record<ClassId, [TouchSkillVisual, TouchSkillVisual, TouchSkillVisual]> = {
  knight: [
    {
      bg: 'linear-gradient(180deg, #38bdf8 0%, #0284c7 100%)',
      renderIcon: () => <Shield className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #22d3ee 0%, #0891b2 100%)',
      renderIcon: () => <ShieldPlus className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #ffd624 0%, #d97706 100%)',
      renderIcon: () => <Sun className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
  ],
  barbarian: [
    {
      bg: 'linear-gradient(180deg, #fb923c 0%, #c2410c 100%)',
      renderIcon: () => <Wind className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #ff4769 0%, #be123c 100%)',
      renderIcon: () => <Flame className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #ef4444 0%, #991b1b 100%)',
      renderIcon: () => <Hammer className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
  ],
  mage: [
    {
      bg: 'linear-gradient(180deg, #fb923c 0%, #dc2626 100%)',
      renderIcon: () => <Flame className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #38bdf8 0%, #0369a1 100%)',
      renderIcon: () => <Snowflake className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #c084fc 0%, #7e22ce 100%)',
      renderIcon: () => <Sparkles className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
  ],
  ranger: [
    {
      bg: 'linear-gradient(180deg, #3df24c 0%, #12ab22 100%)',
      renderIcon: () => <Crosshair className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #2dd4bf 0%, #0f766e 100%)',
      renderIcon: () => <Wind className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #ffd624 0%, #d97706 100%)',
      renderIcon: () => <Zap className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
  ],
  rogue: [
    {
      bg: 'linear-gradient(180deg, #f472b6 0%, #be185d 100%)',
      renderIcon: () => <Swords className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #a855f7 0%, #6b21a8 100%)',
      renderIcon: () => <EyeOff className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #ff3b5c 0%, #9f1239 100%)',
      renderIcon: () => <Zap className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
  ],
}

// Ergonomic arc positions around bottom-right Attack button
const SKILL_ARC_POSITIONS = [
  'bottom-[72px] right-[122px] sm:bottom-[80px] sm:right-[134px]',
  'bottom-[116px] right-[68px] sm:bottom-[128px] sm:right-[76px]',
  'bottom-[110px] right-[4px] sm:bottom-[122px] sm:right-[4px]',
] as const

interface TouchControlsProps {
  snapshot: GameUISnapshot
  scale?: number
  onVirtualMove: (dx: number, dz: number) => void
  onVirtualAim?: (dx: number, dz: number) => void
  onVirtualAttack: (pressed: boolean) => void
  onDash: () => void
  onCastSkill: (slot: 0 | 1 | 2) => void
  onInteract: () => void
}

export function TouchControls({
  snapshot,
  scale = 1,
  onVirtualMove,
  onVirtualAim,
  onVirtualAttack,
  onDash,
  onCastSkill,
  onInteract,
}: TouchControlsProps) {
  const padRef = useRef<HTMLDivElement | null>(null)
  const attackBtnRef = useRef<HTMLButtonElement | null>(null)
  const stickPointerId = useRef<number | null>(null)
  const attackPointerId = useRef<number | null>(null)

  const [knob, setKnob] = useState({ x: 0, y: 0, sprinting: false, active: false })
  const [attackHeld, setAttackHeld] = useState(false)
  const [aimStick, setAimStick] = useState({ x: 0, y: 0, active: false })

  const maxRadius = 46

  const updateStick = (clientX: number, clientY: number) => {
    const el = padRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    const rawX = clientX - cx
    const rawY = clientY - cy
    const dist = Math.hypot(rawX, rawY)
    const clampedDist = Math.min(maxRadius, dist)
    const nx = dist > 0.001 ? rawX / dist : 0
    const ny = dist > 0.001 ? rawY / dist : 0
    const kx = nx * clampedDist
    const ky = ny * clampedDist
    const normMag = clampedDist / maxRadius

    setKnob({ x: kx, y: ky, sprinting: normMag >= 0.82, active: true })
    onVirtualMove(nx * normMag, ny * normMag)
  }

  const resetStick = () => {
    stickPointerId.current = null
    setKnob({ x: 0, y: 0, sprinting: false, active: false })
    onVirtualMove(0, 0)
  }

  const updateAimStick = (clientX: number, clientY: number) => {
    const el = attackBtnRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    const rawX = clientX - cx
    const rawY = clientY - cy
    const dist = Math.hypot(rawX, rawY)
    const aimMax = 38
    if (dist < 12) {
      setAimStick({ x: 0, y: 0, active: false })
      onVirtualAim?.(0, 0)
      return
    }
    const clamped = Math.min(aimMax, dist)
    const nx = rawX / dist
    const ny = rawY / dist
    setAimStick({ x: nx * clamped, y: ny * clamped, active: true })
    onVirtualAim?.(nx, ny)
  }

  const resetAttackStick = () => {
    attackPointerId.current = null
    setAttackHeld(false)
    setAimStick({ x: 0, y: 0, active: false })
    onVirtualAim?.(0, 0)
    onVirtualAttack(false)
  }

  const kit = CLASS_KITS[snapshot.classId]
  const themes = TOUCH_SKILL_THEMES[snapshot.classId]
  const skillsLocked = !snapshot.computedStats.hasWeaponMastery
  const wModel = snapshot.equipment.weapon?.weaponModel
  const isRanged =
    wModel === 'bow' ||
    wModel === 'staff' ||
    wModel === 'wand' ||
    (!wModel && (snapshot.classId === 'ranger' || snapshot.classId === 'mage'))
  const inSafeTown = snapshot.currentZone.id === 0

  return (
    <>
      {/* BOTTOM-LEFT: Roblox-style Analog Thumbstick (outer ring = auto-sprint) */}
      <div
        className="pointer-events-auto fixed bottom-5 left-5 sm:bottom-7 sm:left-7 z-30 touch-none select-none origin-bottom-left"
        style={{
          paddingBottom: 'env(safe-area-inset-bottom)',
          paddingLeft: 'env(safe-area-inset-left)',
          ...(scale !== 1 ? { transform: `scale(${scale})` } : {}),
        }}
      >
        <div
          ref={padRef}
          onPointerDown={(e) => {
            if (stickPointerId.current !== null) return
            e.preventDefault()
            e.stopPropagation()
            stickPointerId.current = e.pointerId
            e.currentTarget.setPointerCapture(e.pointerId)
            updateStick(e.clientX, e.clientY)
          }}
          onPointerMove={(e) => {
            if (stickPointerId.current !== e.pointerId) return
            e.preventDefault()
            updateStick(e.clientX, e.clientY)
          }}
          onPointerUp={(e) => {
            if (stickPointerId.current !== e.pointerId) return
            e.preventDefault()
            resetStick()
          }}
          onPointerCancel={(e) => {
            if (stickPointerId.current !== e.pointerId) return
            resetStick()
          }}
          className={`relative w-36 h-36 sm:w-40 sm:h-40 rounded-full border-[3px] flex items-center justify-center transition-colors shadow-[0_4px_0_#161820] ${
            knob.sprinting
              ? 'bg-[#12ab22]/30 border-[#3df24c]'
              : knob.active
                ? 'bg-[#161820]/65 border-[#ffd624]/80'
                : 'bg-[#161820]/45 border-[#161820]'
          }`}
        >
          {/* Subtle inner guide ring */}
          <div className="pointer-events-none absolute inset-4 rounded-full border-2 border-white/15" />

          {/* Sprint status badge */}
          <span
            className={`pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full border-2 border-[#161820] font-display text-[9px] font-extrabold stud-text-stroke-sm transition-opacity ${
              knob.sprinting
                ? 'bg-[#22c55e] text-white opacity-100'
                : 'bg-[#262b38]/90 text-[#cfd7e8] opacity-75'
            }`}
          >
            {knob.sprinting ? 'RUN' : 'MOVE'}
          </span>

          {/* Movable Stud Thumb Knob */}
          <div
            className="pointer-events-none relative w-16 h-16 rounded-full border-[3px] border-[#161820] shadow-[0_3px_0_#161820] overflow-hidden flex items-center justify-center"
            style={{
              transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
              background: knob.sprinting
                ? 'linear-gradient(180deg, #3df24c 0%, #12ab22 100%)'
                : knob.active
                  ? 'linear-gradient(180deg, #ffd624 0%, #eb9e00 100%)'
                  : 'linear-gradient(180deg, #64748b 0%, #334155 100%)',
            }}
          >
            <div className="stud-bg-pattern absolute inset-0 opacity-25" />
            <div className="relative z-10 w-5 h-5 rounded-full bg-white/35 border-2 border-[#161820]/50" />
          </div>
        </div>
      </div>

      {/* BOTTOM-RIGHT: Roblox / ARPG Combat Cluster (Attack + Dash + Q/E/R Skill Arc) */}
      <div
        className="pointer-events-none fixed bottom-5 right-5 sm:bottom-7 sm:right-7 z-30 w-52 h-52 sm:w-56 sm:h-56 touch-none select-none origin-bottom-right"
        style={{
          marginBottom: 'env(safe-area-inset-bottom)',
          marginRight: 'env(safe-area-inset-right)',
          ...(scale !== 1 ? { transform: `scale(${scale})` } : {}),
        }}
      >
        {/* Safe-town quick Interact button */}
        {inSafeTown && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault()
              e.stopPropagation()
              onInteract()
            }}
            className="pointer-events-auto absolute bottom-[174px] sm:bottom-[188px] right-1 stud-btn stud-btn-gold px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5"
          >
            <Hand className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
            <span>ใช้งาน</span>
          </button>
        )}

        {/* 3 Class Skills in Ergonomic Arc */}
        {kit.skills.map((sk, idx) => {
          const cd = snapshot.skillCds[sk.slot] || 0
          const maxCd = Math.max(0.1, snapshot.skillMaxCds[sk.slot] || sk.cooldown)
          const onCd = cd > 0.05
          const cdPct = onCd ? Math.min(100, (cd / maxCd) * 100) : 0
          const theme = themes[idx]
          return (
            <button
              key={sk.key}
              type="button"
              disabled={onCd || skillsLocked}
              onPointerDown={(e) => {
                e.preventDefault()
                e.stopPropagation()
                if (!onCd && !skillsLocked) onCastSkill(sk.slot)
              }}
              aria-label={sk.name}
              className={`pointer-events-auto absolute ${SKILL_ARC_POSITIONS[idx]} w-14 h-14 sm:w-[60px] sm:h-[60px] rounded-full border-[3px] border-[#161820] shadow-[0_3px_0_#161820] overflow-hidden flex flex-col items-center justify-center transition ${
                skillsLocked
                  ? 'opacity-45 grayscale'
                  : onCd
                    ? 'opacity-85'
                    : 'active:scale-95 active:translate-y-[1px]'
              }`}
              style={{ background: theme.bg }}
            >
              <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
              {onCd && (
                <div
                  className="absolute inset-x-0 bottom-0 bg-black/65 pointer-events-none z-10"
                  style={{ height: `${cdPct}%` }}
                />
              )}
              {theme.renderIcon()}
              <span className="relative z-10 font-display text-[8px] font-extrabold stud-text-stroke-sm leading-none mt-0.5 max-w-[46px] truncate">
                {sk.name.split(' ')[0]}
              </span>
              {onCd && (
                <div className="absolute inset-0 z-20 flex items-center justify-center font-mono-code text-xs font-extrabold text-[#ffd624] stud-text-stroke-sm">
                  {cd.toFixed(1)}
                </div>
              )}
            </button>
          )
        })}

        {/* Dash Button (left of Attack) */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault()
            e.stopPropagation()
            onDash()
          }}
          aria-label="Dash"
          className="pointer-events-auto absolute bottom-1 right-[98px] sm:right-[108px] w-[58px] h-[58px] sm:w-16 sm:h-16 rounded-full border-[3px] border-[#161820] shadow-[0_3px_0_#161820] overflow-hidden flex flex-col items-center justify-center active:scale-95 active:translate-y-[1px] transition"
          style={{ background: 'linear-gradient(180deg, #a64dff 0%, #6818cc 100%)' }}
        >
          <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
          <img
            src="/stud-ui/icons_ink/stopwatch_ink.webp"
            alt=""
            draggable={false}
            className="relative z-10 w-6 h-6 object-contain pointer-events-none"
          />
          <span className="relative z-10 font-display text-[9px] font-extrabold stud-text-stroke-sm leading-none mt-0.5">
            DASH
          </span>
        </button>

        {/* Primary Hold-to-Attack + Twin-Stick Drag-to-Aim Button */}
        <button
          ref={attackBtnRef}
          type="button"
          onPointerDown={(e) => {
            if (attackPointerId.current !== null) return
            e.preventDefault()
            e.stopPropagation()
            attackPointerId.current = e.pointerId
            e.currentTarget.setPointerCapture(e.pointerId)
            setAttackHeld(true)
            onVirtualAttack(true)
            updateAimStick(e.clientX, e.clientY)
          }}
          onPointerMove={(e) => {
            if (attackPointerId.current !== e.pointerId) return
            e.preventDefault()
            updateAimStick(e.clientX, e.clientY)
          }}
          onPointerUp={(e) => {
            if (attackPointerId.current !== e.pointerId) return
            e.preventDefault()
            resetAttackStick()
          }}
          onPointerCancel={(e) => {
            if (attackPointerId.current !== e.pointerId) return
            resetAttackStick()
          }}
          aria-label="Attack"
          className={`pointer-events-auto absolute bottom-0 right-0 w-[84px] h-[84px] sm:w-[92px] sm:h-[92px] rounded-full border-[3px] border-[#161820] shadow-[0_4px_0_#161820] overflow-visible flex flex-col items-center justify-center transition ${
            attackHeld ? 'scale-95 ring-4 ring-[#ffd624]/85 brightness-110' : ''
          }`}
          style={{
            background: aimStick.active
              ? 'linear-gradient(180deg, #fb923c 0%, #ea580c 100%)'
              : attackHeld
                ? 'linear-gradient(180deg, #ff7b54 0%, #e11d48 100%)'
                : 'linear-gradient(180deg, #ff4d4d 0%, #b91c1c 100%)',
          }}
        >
          <div className="stud-bg-pattern pointer-events-none absolute inset-0 rounded-full opacity-25 overflow-hidden" />
          {aimStick.active && (
            <div
              className="pointer-events-none absolute w-7 h-7 rounded-full bg-[#ffd624] border-2 border-[#161820] shadow-[0_2px_0_#161820] z-20"
              style={{
                transform: `translate3d(${aimStick.x}px, ${aimStick.y}px, 0)`,
              }}
            />
          )}
          {isRanged ? (
            <Crosshair className="relative z-10 h-8 w-8 text-white drop-shadow-[0_2px_0_#161820]" />
          ) : (
            <Swords className="relative z-10 h-8 w-8 text-white drop-shadow-[0_2px_0_#161820]" />
          )}
          <span className="relative z-10 font-display text-[10px] font-extrabold stud-text-stroke-sm leading-none mt-1">
            {aimStick.active ? 'เล็ง 360°' : isRanged ? 'ยิง' : 'โจมตี'}
          </span>
        </button>
      </div>
    </>
  )
}
