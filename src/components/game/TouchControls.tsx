'use client'

import {
  Bird,
  Crosshair,
  Flame,
  Ghost,
  Hammer,
  Hand,
  Link,
  Lock,
  Moon,
  Mountain,
  PawPrint,
  Shield,
  ShieldPlus,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  Sword,
  Swords,
  Wind,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CLASS_KITS, getSkillRankInfo, getSkillUnlockLevel } from '@/game/combat/SkillSystem'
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
      renderIcon: () => <Link className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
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
      bg: 'linear-gradient(180deg, #7dd3fc 0%, #2563eb 100%)',
      renderIcon: () => <Sparkles className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #38bdf8 0%, #0369a1 100%)',
      renderIcon: () => <Snowflake className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #c084fc 0%, #7e22ce 100%)',
      renderIcon: () => <Star className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
  ],
  ranger: [
    {
      bg: 'linear-gradient(180deg, #3df24c 0%, #12ab22 100%)',
      renderIcon: () => <Wind className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #2dd4bf 0%, #0f766e 100%)',
      renderIcon: () => <Crosshair className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #ffd624 0%, #d97706 100%)',
      renderIcon: () => <Bird className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
  ],
  rogue: [
    {
      bg: 'linear-gradient(180deg, #f472b6 0%, #be185d 100%)',
      renderIcon: () => <Moon className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #a855f7 0%, #6b21a8 100%)',
      renderIcon: () => <Ghost className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #ff3b5c 0%, #9f1239 100%)',
      renderIcon: () => <Swords className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
  ],
  summoner: [
    {
      bg: 'linear-gradient(180deg, #5eead4 0%, #0f8f88 100%)',
      renderIcon: () => <PawPrint className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #4ade80 0%, #15803d 100%)',
      renderIcon: () => <Mountain className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #818cf8 0%, #4338ca 100%)',
      renderIcon: () => <Sparkles className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
  ],
}

/** Drag distance (px) before a skill press becomes an aimed cast instead of a quick tap-cast. */
const SKILL_AIM_DEADZONE_PX = 14

/** Basic-attack drag/flick deadzone (px). */
const ATTACK_AIM_DEADZONE_PX = 12

/** Grace window (ms) before a press enters continuous auto-fire, so a quick flick never misfires along move dir first. */
const ATTACK_HOLD_DELAY_MS = 115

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
  onVirtualSprint: (pressed: boolean) => void
  onVirtualAttack: (pressed: boolean) => void
  onVirtualAttackOnce: (dx?: number, dz?: number) => void
  onDash: () => void
  onCastSkill: (slot: 0 | 1 | 2) => void
  onHeavyAttack: () => void
  /** Drag-to-aim direction for a skill (screen-space, same axes as the move stick). (0,0) clears. */
  onSkillAim: (dx: number, dz: number) => void
  onInteract: () => void
}

export function TouchControls({
  snapshot,
  scale = 1,
  onVirtualMove,
  onVirtualSprint,
  onVirtualAttack,
  onVirtualAttackOnce,
  onDash,
  onCastSkill,
  onHeavyAttack,
  onSkillAim,
  onInteract,
}: TouchControlsProps) {
  const padRef = useRef<HTMLDivElement | null>(null)
  const stickPointerId = useRef<number | null>(null)
  const attackPointerId = useRef<number | null>(null)
  const attackStart = useRef<{
    sx: number
    sy: number
    lastDx: number
    lastDy: number
    aiming: boolean
    holdStarted: boolean
  } | null>(null)
  const attackHoldTimer = useRef<number | null>(null)
  const skillDrag = useRef<{ id: number; slot: 0 | 1 | 2; sx: number; sy: number; aiming: boolean } | null>(
    null,
  )

  // Stick knob and aim pip positions are written straight to the element on pointermove
  // (60-240 Hz on iPad); React state only changes when they appear/disappear.
  const [knobActive, setKnobActive] = useState(false)
  const knobActiveRef = useRef(false)
  const knobPos = useRef({ x: 0, y: 0 })
  const knobRef = useRef<HTMLDivElement>(null)
  const padRect = useRef<DOMRect | null>(null)
  const [attackHeld, setAttackHeld] = useState(false)
  const [aimPipActive, setAimPipActive] = useState(false)
  const aimPipActiveRef = useRef(false)
  const aimPipPos = useRef({ x: 0, y: 0 })
  const aimPipRef = useRef<HTMLDivElement>(null)
  const setAttackAimPip = (pip: { x: number; y: number; active: boolean }) => {
    aimPipPos.current = { x: pip.x, y: pip.y }
    if (aimPipRef.current) aimPipRef.current.style.transform = `translate3d(${pip.x}px, ${pip.y}px, 0)`
    if (aimPipActiveRef.current !== pip.active) {
      aimPipActiveRef.current = pip.active
      setAimPipActive(pip.active)
    }
  }
  const setKnob = (k: { x: number; y: number; active: boolean }) => {
    knobPos.current = { x: k.x, y: k.y }
    if (knobRef.current) knobRef.current.style.transform = `translate3d(${k.x}px, ${k.y}px, 0)`
    if (knobActiveRef.current !== k.active) {
      knobActiveRef.current = k.active
      setKnobActive(k.active)
    }
  }
  const [sprinting, setSprinting] = useState(false)
  const onVirtualSprintRef = useRef(onVirtualSprint)

  useEffect(() => {
    onVirtualSprintRef.current = onVirtualSprint
  }, [onVirtualSprint])

  useEffect(() => {
    return () => {
      onVirtualSprintRef.current(false)
      if (attackHoldTimer.current !== null) {
        window.clearTimeout(attackHoldTimer.current)
        attackHoldTimer.current = null
      }
    }
  }, [])

  const maxRadius = 46

  const updateStick = (clientX: number, clientY: number, freshRect = false) => {
    const el = padRef.current
    if (!el) return
    // Measure the pad once per touch (pointerdown), not on every move (forced layout)
    if (freshRect || !padRect.current) padRect.current = el.getBoundingClientRect()
    const rect = padRect.current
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

    setKnob({ x: kx, y: ky, active: true })
    onVirtualMove(nx * normMag, ny * normMag)
  }

  const resetStick = () => {
    stickPointerId.current = null
    padRect.current = null
    setKnob({ x: 0, y: 0, active: false })
    onVirtualMove(0, 0)
  }

  const clearAttackHoldTimer = () => {
    if (attackHoldTimer.current !== null) {
      window.clearTimeout(attackHoldTimer.current)
      attackHoldTimer.current = null
    }
  }

  const resetAttack = () => {
    clearAttackHoldTimer()
    attackPointerId.current = null
    if (attackStart.current?.aiming) onSkillAim(0, 0)
    attackStart.current = null
    setAttackHeld(false)
    setAttackAimPip({ x: 0, y: 0, active: false })
    onVirtualAttack(false)
  }

  const toggleSprint = () => {
    setSprinting((prev) => {
      const next = !prev
      onVirtualSprint(next)
      return next
    })
  }

  const kit = CLASS_KITS[snapshot.classId]
  const themes = TOUCH_SKILL_THEMES[snapshot.classId]
  const noMastery = !snapshot.computedStats.hasWeaponMastery
  const rankInfo = getSkillRankInfo(snapshot.level)
  const wModel = snapshot.equipment.weapon?.weaponModel
  const isRanged =
    wModel === 'bow' ||
    wModel === 'staff' ||
    wModel === 'wand' ||
    (!wModel && (snapshot.classId === 'ranger' || snapshot.classId === 'mage' || snapshot.classId === 'summoner'))
  const inSafeTown = snapshot.currentZone.id === 0

  return (
    <>
      {/* BOTTOM-LEFT: Analog Movement Thumbstick */}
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
            updateStick(e.clientX, e.clientY, true)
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
            knobActive
              ? 'bg-[#161820]/65 border-[#ffd624]/80'
              : 'bg-[#161820]/45 border-[#161820]'
          }`}
        >
          {/* Subtle inner guide ring */}
          <div className="pointer-events-none absolute inset-4 rounded-full border-2 border-white/15" />

          {/* Movable Stud Thumb Knob */}
          <div
            ref={knobRef}
            className="pointer-events-none relative w-16 h-16 rounded-full border-[3px] border-[#161820] shadow-[0_3px_0_#161820] overflow-hidden flex items-center justify-center"
            style={{
              transform: `translate3d(${knobPos.current.x}px, ${knobPos.current.y}px, 0)`,
              background: knobActive
                ? 'linear-gradient(180deg, #ffd624 0%, #eb9e00 100%)'
                : 'linear-gradient(180deg, #64748b 0%, #334155 100%)',
            }}
          >
            <div className="stud-bg-pattern absolute inset-0 opacity-25" />
            <div className="relative z-10 w-5 h-5 rounded-full bg-white/35 border-2 border-[#161820]/50" />
          </div>
        </div>
      </div>

      {/* BOTTOM-RIGHT: ARPG Combat Cluster (Attack + Dash + Sprint + Q/E/R Skill Arc) */}
      <div
        className="pointer-events-none fixed bottom-5 right-5 sm:bottom-7 sm:right-7 z-30 w-52 h-60 sm:w-56 sm:h-64 touch-none select-none origin-bottom-right"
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
            className="pointer-events-auto absolute bottom-[180px] right-[68px] sm:bottom-[196px] sm:right-[76px] stud-btn stud-btn-gold px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5"
          >
            <Hand className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
            <span>ใช้งาน</span>
          </button>
        )}

        {/* Heavy attack of the equipped weapon; the town's interact button takes this spot instead */}
        {!inSafeTown && (
          <button
            type="button"
            disabled={snapshot.rmbHeavyCd > 0.05}
            onPointerDown={(e) => {
              e.preventDefault()
              e.stopPropagation()
              onHeavyAttack()
            }}
            aria-label="ท่าหนัก"
            className={`pointer-events-auto absolute bottom-[180px] right-[68px] sm:bottom-[196px] sm:right-[76px] w-12 h-12 rounded-full border-[3px] border-[#161820] shadow-[0_3px_0_#161820] overflow-hidden flex flex-col items-center justify-center active:scale-95 active:translate-y-[1px] transition ${
              snapshot.rmbHeavyCd > 0.05 ? 'opacity-45 grayscale' : ''
            }`}
            style={{ background: 'linear-gradient(180deg, #ffa629 0%, #c2570c 100%)' }}
          >
            <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
            <Sword className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />
            <span className="relative z-10 font-display text-[8px] font-extrabold stud-text-stroke-sm leading-none mt-0.5">หนัก</span>
          </button>
        )}

        {/* Right-hand Sprint Toggle Button */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault()
            e.stopPropagation()
            toggleSprint()
          }}
          aria-label="Sprint"
          aria-pressed={sprinting}
          className={`pointer-events-auto absolute bottom-[174px] right-[4px] sm:bottom-[190px] sm:right-[4px] w-14 h-14 sm:w-[60px] sm:h-[60px] rounded-full border-[3px] border-[#161820] shadow-[0_3px_0_#161820] overflow-hidden flex flex-col items-center justify-center active:scale-95 active:translate-y-[1px] transition ${
            sprinting ? 'ring-4 ring-[#ffd624]/85 brightness-110' : 'opacity-90'
          }`}
          style={{
            background: sprinting
              ? 'linear-gradient(180deg, #3df24c 0%, #12ab22 100%)'
              : 'linear-gradient(180deg, #475569 0%, #1e293b 100%)',
          }}
        >
          <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
          <img
            src="/stud-ui/icons_ink/sneaker_ink.webp"
            alt=""
            draggable={false}
            className="relative z-10 w-6 h-6 object-contain pointer-events-none"
          />
          <span className="relative z-10 font-display text-[9px] font-extrabold stud-text-stroke-sm leading-none mt-0.5">
            {sprinting ? 'RUN' : 'วิ่ง'}
          </span>
        </button>

        {/* 3 Class Skills in Ergonomic Arc (matches desktop Lv.5/Lv.10 lock & Rank UI) */}
        {kit.skills.map((sk, idx) => {
          const reqLv = getSkillUnlockLevel(sk.slot)
          const levelLocked = snapshot.level < reqLv
          const locked = noMastery || levelLocked
          const cd = snapshot.skillCds[sk.slot] || 0
          const maxCd = Math.max(0.1, snapshot.skillMaxCds[sk.slot] || sk.cooldown)
          // Sunwall and Shadow Swap can be pressed a second time while they are up
          const recast = sk.slot === 1 ? snapshot.skillRecast : null
          // Combo Points feed the Assassin's R; the Summoner's Q counts living foxes
          const charges =
            (snapshot.classId === 'rogue' || snapshot.classId === 'ranger' || snapshot.classId === 'knight') && sk.slot === 2
              ? snapshot.comboPoints
              : snapshot.classId === 'summoner' && sk.slot === 0
                ? snapshot.summonCount
                : 0
          const onCd = cd > 0.05 && !recast
          const cdPct = onCd ? Math.min(100, (cd / maxCd) * 100) : 0
          const theme = themes[idx]
          return (
            <button
              key={sk.key}
              type="button"
              disabled={onCd || locked}
              onPointerDown={(e) => {
                e.preventDefault()
                e.stopPropagation()
                if (onCd || locked || skillDrag.current) return
                e.currentTarget.setPointerCapture(e.pointerId)
                skillDrag.current = {
                  id: e.pointerId,
                  slot: sk.slot,
                  sx: e.clientX,
                  sy: e.clientY,
                  aiming: false,
                }
              }}
              onPointerMove={(e) => {
                const d = skillDrag.current
                if (!d || d.id !== e.pointerId) return
                const dx = e.clientX - d.sx
                const dy = e.clientY - d.sy
                if (!d.aiming && Math.hypot(dx, dy) < SKILL_AIM_DEADZONE_PX) return
                d.aiming = true
                onSkillAim(dx, dy)
              }}
              onPointerUp={(e) => {
                const d = skillDrag.current
                if (!d || d.id !== e.pointerId) return
                skillDrag.current = null
                // Tap = quick cast (joystick dir / facing). Drag = cast along aimed direction.
                onCastSkill(d.slot)
                if (d.aiming) onSkillAim(0, 0)
              }}
              onPointerCancel={(e) => {
                const d = skillDrag.current
                if (!d || d.id !== e.pointerId) return
                skillDrag.current = null
                if (d.aiming) onSkillAim(0, 0)
              }}
              aria-label={levelLocked ? `${sk.name} — ปลดล็อกที่ Lv.${reqLv}` : sk.name}
              className={`pointer-events-auto touch-none select-none absolute ${SKILL_ARC_POSITIONS[idx]} w-14 h-14 sm:w-[60px] sm:h-[60px] rounded-full border-[3px] border-[#161820] shadow-[0_3px_0_#161820] overflow-hidden flex flex-col items-center justify-center transition ${
                locked
                  ? 'opacity-45 grayscale cursor-not-allowed'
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
                {recast ?? sk.name.split(' ')[0]}
              </span>
              {charges > 0 && (
                <span className="absolute top-1.5 left-1.5 z-20 min-w-4 rounded-[5px] border-2 border-[#161820] bg-[#ffd624] px-0.5 text-center font-mono-code text-[9px] font-extrabold leading-3 text-[#161820]">
                  {charges}
                </span>
              )}
              {levelLocked ? (
                <div className="absolute inset-0 z-20 bg-black/55 flex flex-col items-center justify-center">
                  <Lock className="h-3.5 w-3.5 text-[#ffd624]" />
                  <span className="font-mono-code text-[8.5px] font-extrabold text-[#ffd624]">
                    Lv.{reqLv}
                  </span>
                </div>
              ) : onCd ? (
                <div className="absolute inset-0 z-20 flex items-center justify-center font-mono-code text-xs font-extrabold text-[#ffd624] stud-text-stroke-sm">
                  {cd.toFixed(1)}
                </div>
              ) : rankInfo.rank > 1 ? (
                <span className="absolute top-1 left-1/2 -translate-x-1/2 z-20 font-mono-code text-[8px] font-extrabold text-[#ffd624] stud-text-stroke-sm leading-none">
                  R{rankInfo.rank}
                </span>
              ) : null}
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

        {/* Primary Attack Button: tap/hold = fire along joystick facing; drag or flick (>= 18px) = aim 360° */}
        <button
          type="button"
          onPointerDown={(e) => {
            if (attackPointerId.current !== null) return
            e.preventDefault()
            e.stopPropagation()
            attackPointerId.current = e.pointerId
            attackStart.current = {
              sx: e.clientX,
              sy: e.clientY,
              lastDx: 0,
              lastDy: 0,
              aiming: false,
              holdStarted: false,
            }
            e.currentTarget.setPointerCapture(e.pointerId)
            setAttackHeld(true)
            setAttackAimPip({ x: 0, y: 0, active: false })
            // Delay continuous auto-fire slightly so quick flick-aims fire strictly along the flicked direction.
            clearAttackHoldTimer()
            attackHoldTimer.current = window.setTimeout(() => {
              attackHoldTimer.current = null
              const a = attackStart.current
              if (!a) return
              a.holdStarted = true
              onVirtualAttack(true)
            }, ATTACK_HOLD_DELAY_MS)
          }}
          onPointerMove={(e) => {
            const a = attackStart.current
            if (!a || attackPointerId.current !== e.pointerId) return
            const dx = e.clientX - a.sx
            const dy = e.clientY - a.sy
            const dist = Math.hypot(dx, dy)
            if (dist < (a.aiming ? 8 : ATTACK_AIM_DEADZONE_PX)) {
              if (a.aiming) {
                a.aiming = false
                setAttackAimPip({ x: 0, y: 0, active: false })
                onSkillAim(0, 0)
              }
              return
            }
            // Drag or flick: aim the attack/shot 360° in the dragged/swiped direction
            a.aiming = true
            a.lastDx = dx
            a.lastDy = dy
            const clamped = Math.min(36, dist)
            setAttackAimPip({ x: (dx / dist) * clamped, y: (dy / dist) * clamped, active: true })
            onSkillAim(dx, dy)
          }}
          onPointerUp={(e) => {
            if (attackPointerId.current !== e.pointerId) return
            e.preventDefault()
            const a = attackStart.current
            // Quick flick or quick tap (released before hold auto-fire): queue 1 immediate/buffered shot
            if (a && !a.holdStarted) {
              if (a.aiming) {
                onVirtualAttackOnce(a.lastDx, a.lastDy)
              } else {
                onVirtualAttackOnce()
              }
            }
            resetAttack()
          }}
          onPointerCancel={(e) => {
            if (attackPointerId.current !== e.pointerId) return
            resetAttack()
          }}
          aria-label="Attack"
          className={`pointer-events-auto touch-none select-none absolute bottom-0 right-0 w-[84px] h-[84px] sm:w-[92px] sm:h-[92px] rounded-full border-[3px] border-[#161820] shadow-[0_4px_0_#161820] overflow-visible flex flex-col items-center justify-center transition ${
            attackHeld ? 'scale-95 ring-4 ring-[#ffd624]/85 brightness-110' : ''
          }`}
          style={{
            background: aimPipActive
              ? 'linear-gradient(180deg, #fb923c 0%, #ea580c 100%)'
              : attackHeld
                ? 'linear-gradient(180deg, #ff7b54 0%, #e11d48 100%)'
                : 'linear-gradient(180deg, #ff4d4d 0%, #b91c1c 100%)',
          }}
        >
          <div className="stud-bg-pattern pointer-events-none absolute inset-0 rounded-full opacity-25 overflow-hidden" />
          {aimPipActive && (
            <div
              ref={aimPipRef}
              className="pointer-events-none absolute w-6 h-6 rounded-full bg-[#ffd624] border-2 border-[#161820] shadow-[0_2px_0_#161820] z-20"
              style={{ transform: `translate3d(${aimPipPos.current.x}px, ${aimPipPos.current.y}px, 0)` }}
            />
          )}
          {isRanged ? (
            <Crosshair className="relative z-10 h-8 w-8 text-white drop-shadow-[0_2px_0_#161820]" />
          ) : (
            <Swords className="relative z-10 h-8 w-8 text-white drop-shadow-[0_2px_0_#161820]" />
          )}
          <span className="relative z-10 font-display text-[10px] font-extrabold stud-text-stroke-sm leading-none mt-1">
            {aimPipActive ? 'เล็ง 360°' : isRanged ? 'ยิง' : 'โจมตี'}
          </span>
        </button>
      </div>
    </>
  )
}
