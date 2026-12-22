'use client'

import {
  AlertTriangle,
  Bird,
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Droplet,
  Feather,
  Flame,
  FlaskConical,
  Gem,
  Ghost,
  Hammer,
  Hexagon,
  Home,
  KeyRound,
  Link,
  Lock,
  Map as MapIcon,
  MapPin,
  Moon,
  Mountain,
  PawPrint,
  Pickaxe,
  ScrollText,
  Settings,
  Shield,
  ShieldPlus,
  Skull,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  Sword,
  Swords,
  Terminal,
  Timer,
  Trees,
  Utensils,
  Volume2,
  VolumeX,
  Wallet,
  Warehouse,
  Wind,
  Zap,
} from 'lucide-react'
import { type RefObject, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { ItemIcon } from '@/components/game/ItemIcon'
import { TouchControls } from '@/components/game/TouchControls'
import { VersionBadge } from '@/components/game/VersionBadge'
import { resolveWeaponCombatProfile } from '@/game/combat/weaponProfiles'
import { CLASS_KITS, getSkillRankInfo, getSkillUnlockLevel } from '@/game/combat/SkillSystem'
import { IS_DEV_CHEATS_ENABLED } from '@/game/config/devCheats'
import { CLASSES } from '@/game/data/catalog'
import { getQuestDef, resolveQuestTargetCoords } from '@/game/systems/QuestManager'
import { RARITY_STYLE } from '@/game/data/rarity'
import type { PreviewHelpers } from '@/game/engine/GameEngine'
import type { SnapshotStore } from '@/game/engine/SnapshotStore'
import { renderCharacterPortraitSnapshot } from '@/game/rendering/SharedOffscreenRenderer'
import { countUsedCells, TOTAL_CELLS } from '@/game/systems/tetris'
import type { ClassId, GameUISnapshot, ModalId, StatKey } from '@/game/types'

const CLASS_AVATAR_BG: Record<ClassId, string> = {
  knight: 'linear-gradient(180deg, #2ca4ff 0%, #006be6 100%)',
  barbarian: 'linear-gradient(180deg, #ff8a24 0%, #d93800 100%)',
  mage: 'linear-gradient(180deg, #b35cff 0%, #6818cc 100%)',
  ranger: 'linear-gradient(180deg, #3df24c 0%, #12ab22 100%)',
  rogue: 'linear-gradient(180deg, #ff4785 0%, #c81058 100%)',
  summoner: 'linear-gradient(180deg, #2dd4bf 0%, #0b7a76 100%)',
}

interface SkillVisualTheme {
  bg: string
  renderIcon: () => React.ReactNode
}

const SKILL_THEMES: Record<ClassId, [SkillVisualTheme, SkillVisualTheme, SkillVisualTheme]> = {
  knight: [
    {
      bg: 'linear-gradient(180deg, #38bdf8 0%, #0284c7 100%)',
      renderIcon: () => <Shield className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #22d3ee 0%, #0891b2 100%)',
      renderIcon: () => <ShieldPlus className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #ffd624 0%, #d97706 100%)',
      renderIcon: () => <Sun className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
  ],
  barbarian: [
    {
      bg: 'linear-gradient(180deg, #fb923c 0%, #c2410c 100%)',
      renderIcon: () => <Link className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #ff4769 0%, #be123c 100%)',
      renderIcon: () => <Flame className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #ef4444 0%, #991b1b 100%)',
      renderIcon: () => <Hammer className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
  ],
  mage: [
    {
      bg: 'linear-gradient(180deg, #7dd3fc 0%, #2563eb 100%)',
      renderIcon: () => <Sparkles className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #38bdf8 0%, #0369a1 100%)',
      renderIcon: () => <Snowflake className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #c084fc 0%, #7e22ce 100%)',
      renderIcon: () => <Star className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
  ],
  ranger: [
    {
      bg: 'linear-gradient(180deg, #3df24c 0%, #12ab22 100%)',
      renderIcon: () => <Wind className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #2dd4bf 0%, #0f766e 100%)',
      renderIcon: () => <Crosshair className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #ffd624 0%, #d97706 100%)',
      renderIcon: () => <Bird className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
  ],
  rogue: [
    {
      bg: 'linear-gradient(180deg, #f472b6 0%, #be185d 100%)',
      renderIcon: () => <Moon className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #a855f7 0%, #6b21a8 100%)',
      renderIcon: () => <Ghost className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #ff3b5c 0%, #9f1239 100%)',
      renderIcon: () => <Swords className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
  ],
  summoner: [
    {
      bg: 'linear-gradient(180deg, #5eead4 0%, #0f8f88 100%)',
      renderIcon: () => <PawPrint className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #4ade80 0%, #15803d 100%)',
      renderIcon: () => <Mountain className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
    {
      bg: 'linear-gradient(180deg, #818cf8 0%, #4338ca 100%)',
      renderIcon: () => <Sparkles className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />,
    },
  ],
}

interface HudOnChainWallet {
  isConnected?: boolean
  shortAddress?: string | null
  isOnActiveChain: boolean
  isMainnet: boolean
  kubBalanceFormatted: string
  usdtBalanceFormatted: string
  nativeSymbol: string
  chainId: number
}

const NOOP_SUBSCRIBE = () => () => {}
const NULL_SNAPSHOT = () => null

/**
 * Live distance (m) from the player to a quest target. Subscribes to the store's position channel
 * by itself, so walking re-renders only this number instead of the whole HUD.
 */
function QuestDistance({
  store,
  targetX,
  targetZ,
  fallbackX,
  fallbackZ,
}: {
  store: SnapshotStore | null | undefined
  targetX: number
  targetZ: number
  fallbackX: number
  fallbackZ: number
}) {
  const pos = useSyncExternalStore(
    store ? store.subscribePos : NOOP_SUBSCRIBE,
    store ? store.getPosSnapshot : NULL_SNAPSHOT,
    NULL_SNAPSHOT,
  )
  const px = pos ? pos.x : fallbackX
  const pz = pos ? pos.z : fallbackZ
  return <>{Math.round(Math.hypot(targetX - px, targetZ - pz))}</>
}

interface GameHudProps {
  snapshot: GameUISnapshot
  snapshotStore?: SnapshotStore | null
  previewHelpers?: PreviewHelpers | null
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
  onRecallHome: () => void
  onVirtualKey: (key: string, pressed: boolean) => void
  onVirtualMove?: (dx: number, dz: number) => void
  onVirtualSprint?: (pressed: boolean) => void
  onVirtualAttack?: (pressed: boolean) => void
  onVirtualAttackOnce?: (dx?: number, dz?: number) => void
  onInteractPoi?: () => void
  touchMode?: boolean
  touchScale?: number
  onCastSkill?: (slot: 0 | 1 | 2) => void
  onHeavyAttack?: () => void
  onSkillAim?: (dx: number, dz: number) => void
  onUseHotbarSlot?: (slot: 1 | 2 | 3) => void
  onExtractRiftSafe?: () => void
  onPushRiftDeeper?: () => void
  onClaimSagaQuest?: (questId: string) => void
  onClaimHuntContract?: () => void
  onToggleCompass?: () => void
  onPingQuestOnAtlas?: (questId?: string) => void
  onPrefetchModal?: (modal: ModalId) => void
  latestMarketTx?: { kind?: string; itemName?: string; priceFormatted?: string; currency?: string } | null
}

export function GameHud({
  snapshot: uiSnapshot,
  snapshotStore,
  previewHelpers,
  onChainWallet,
  minimapRef,
  coordsRef,
  dashFillRef,
  onOpenModal,
  onToggleSound,
  onDash,
  onAllocateStat,
  onClaimQuest: _onClaimQuest,
  onTeleportEvent: _onTeleportEvent,
  onRecallHome,
  onVirtualKey,
  onVirtualMove,
  onVirtualSprint,
  onVirtualAttack,
  onVirtualAttackOnce,
  onInteractPoi,
  touchMode = false,
  touchScale = 1,
  onCastSkill,
  onHeavyAttack,
  onSkillAim,
  onUseHotbarSlot,
  onExtractRiftSafe,
  onPushRiftDeeper,
  onClaimSagaQuest,
  onClaimHuntContract,
  onToggleCompass,
  onPingQuestOnAtlas,
  onPrefetchModal,
  latestMarketTx: _latestMarketTx,
}: GameHudProps) {
  // Subscribe to <= 12 Hz hudChannel so combat ticks update HUD bars/CDs without re-rendering GameShell
  const liveHud = useSyncExternalStore(
    snapshotStore ? snapshotStore.subscribeHud : NOOP_SUBSCRIBE,
    snapshotStore ? snapshotStore.getHudSnapshot : NULL_SNAPSHOT,
    NULL_SNAPSHOT,
  )
  const snapshot = useMemo(
    () => (liveHud && snapshotStore ? snapshotStore.getLatestFullSnapshot() : uiSnapshot),
    [liveHud, snapshotStore, uiSnapshot],
  )

  const [avatarSnapshotUrl, setAvatarSnapshotUrl] = useState<string | null>(null)
  const [questCollapsed, setQuestCollapsed] = useState(touchMode) // touch HUD: start as a one-line pill so it never covers the skill buttons
  const [visibleBannerId, setVisibleBannerId] = useState<string | null>(null)

  const latestBanner = snapshot.questSystem?.lastBanner ?? null
  useEffect(() => {
    if (!latestBanner) return
    const showId = window.setTimeout(() => setVisibleBannerId(latestBanner.id), 0)
    const hideId = window.setTimeout(() => setVisibleBannerId((cur) => (cur === latestBanner.id ? null : cur)), 3500)
    return () => {
      window.clearTimeout(showId)
      window.clearTimeout(hideId)
    }
  }, [latestBanner])

  const equipKey = [
    snapshot.equipment.head?.uid ?? '',
    snapshot.equipment.body?.uid ?? '',
    snapshot.equipment.cloak?.uid ?? '',
    snapshot.equipment.weapon?.uid ?? '',
    snapshot.equipment.offhand?.uid ?? '',
  ].join('|')

  // Shared offscreen snapshot so HUD portrait NEVER holds a 2nd continuous WebGL context!
  useEffect(() => {
    if (!snapshot.started || !snapshot.assetsReady || !previewHelpers) {
      return
    }
    let cancelled = false
    const cls = CLASSES[snapshot.classId] || CLASSES.ranger
    const isRiftborn = ['knight', 'barbarian', 'mage', 'rogue', 'summoner', 'ranger'].includes(cls.modelKey)
    void renderCharacterPortraitSnapshot({
      cacheKey: `hud:${snapshot.classId}:${equipKey}`,
      persistToIdb: false,
      width: 112,
      height: 112,
      modelKey: cls.modelKey,
      equipment: snapshot.equipment,
      cloneChar: previewHelpers.cloneChar,
      cloneWeaponModel: previewHelpers.cloneWeaponModel,
      sharedRigAnimations: previewHelpers.sharedRigAnimations,
      // The Riftborn models are taller with a smaller head, so their faces sit higher
      cameraZ: isRiftborn ? 1.7 : 1.55,
      cameraY: isRiftborn ? 2.04 : 1.62,
      lookY: isRiftborn ? 1.94 : 1.5,
      showPedestal: false,
    }).then((url) => {
      if (!cancelled) setAvatarSnapshotUrl(url)
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-render snapshot ONLY on class or equipped visual change
  }, [snapshot.started, snapshot.assetsReady, snapshot.classId, equipKey, previewHelpers])

  if (!snapshot.started) return null

  const hpPct = Math.max(0, Math.min(100, (snapshot.hp / Math.max(1, snapshot.maxHp)) * 100))
  const xpPct = Math.max(0, Math.min(100, (snapshot.xp / Math.max(1, snapshot.xpNext)) * 100))
  const packUsedCells = countUsedCells(snapshot.gridItems)
  const packAlmostFull = packUsedCells >= Math.floor(TOTAL_CELLS * 0.8)
  const recallCdSec = Math.ceil(snapshot.homeRecallCd)
  const qs = snapshot.questSystem
  const hasClaimableQuest = Boolean(
    qs &&
      (Object.values(qs.quests).some((q) => q.completed && !q.claimed) ||
        (qs.activeContract?.completed && !qs.activeContract.claimed)),
  )
  const feedEntries = snapshot.feed.slice(0, touchMode ? 3 : 4)

  return (
    <div className="pointer-events-none fixed inset-0 z-20">
      {/* TOP-LEFT: Hero Profile, Vitals & Collapsible Stud Quest Card */}
      <div className="pointer-events-auto absolute top-3 left-3 flex flex-col gap-1.5 w-[236px] sm:w-[268px]">
        {/* Hero Profile + Vitals Plate */}
        <div className="rpg-frame p-2 flex items-center gap-2">
          {/* Live 3D Character Head Portrait -> Opens Inventory [I] */}
          <button
            type="button"
            onPointerEnter={() => onPrefetchModal?.('inventory')}
            onClick={() => onOpenModal('inventory')}
            title="เปิดหน้าต่างตัวละคร & กระเป๋า [I]"
            className="stud-card relative w-12 h-12 sm:w-14 sm:h-14 shrink-0 flex items-center justify-center overflow-hidden cursor-pointer hover:brightness-110 active:translate-y-[1px] transition"
            style={{
              background: CLASS_AVATAR_BG[snapshot.classId] || CLASS_AVATAR_BG.ranger,
            }}
          >
            <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-30" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/35" />
            {avatarSnapshotUrl ? (
              <img
                src={avatarSnapshotUrl}
                alt={snapshot.playerName}
                draggable={false}
                className="relative z-10 w-full h-full object-contain block pointer-events-none"
              />
            ) : (
              <Shield className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />
            )}
            <span className="absolute -bottom-0.5 -right-0.5 z-20 font-mono-code text-[9px] font-black px-1.5 py-0.5 rounded-tl-[6px] bg-[#ffd624] border-t-2 border-l-2 border-[#161820] text-white stud-text-stroke-sm leading-none">
              LV{snapshot.level}
            </span>
          </button>

          {/* Name, Class & Bars */}
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center justify-between gap-1.5">
              <span className="font-display text-[12.5px] font-extrabold tracking-wide text-white stud-text-stroke-sm truncate leading-none">
                {snapshot.playerName}
              </span>
              <span className="font-display text-[8.5px] font-extrabold uppercase px-1.5 py-0.5 rounded-[4px] bg-[#1e222d] border border-[#161820] text-[#cfd7e8] shrink-0 leading-none">
                {CLASSES[snapshot.classId]?.name || snapshot.classId}
              </span>
            </div>

            <div className="rpg-bar-track relative h-3.5 w-full">
              <div
                className="rpg-bar-hp h-full transition-all duration-150"
                style={{ width: `${hpPct}%` }}
              />
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono-code text-[9px] font-extrabold stud-text-stroke-sm leading-none">
                {Math.ceil(snapshot.hp)} / {snapshot.maxHp}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <div className="rpg-bar-track h-1.5 flex-1">
                <div
                  className="rpg-bar-xp h-full transition-all duration-200"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
              <span className="font-mono-code text-[9px] font-bold text-[#aeb8cc] shrink-0 leading-none">
                {snapshot.xp}/{snapshot.xpNext}
              </span>
            </div>
          </div>
        </div>

        {/* Road Sprint (+25% SPD / -40% Dash CD) Buff Pill */}
        {snapshot.roadSprintActive && (
          <div
            className="stud-card relative overflow-hidden px-2.5 py-1 flex items-center justify-between text-[10px]"
            style={{ background: 'linear-gradient(180deg, #0284c7 0%, #0369a1 100%)' }}
          >
            <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-20" />
            <span className="relative z-10 flex items-center gap-1 font-extrabold stud-text-stroke-sm">
              <Wind className="h-3 w-3 text-[#7dd3fc] drop-shadow-[0_2px_0_#161820]" />
              Road Sprint (+25% SPD · -40% Dash CD)
            </span>
          </div>
        )}

        {/* Food Buff Pill */}
        {snapshot.foodBuffTime > 0 && snapshot.foodBuffType && (
          <div
            className="stud-card relative overflow-hidden px-2.5 py-1 flex items-center justify-between text-[10px]"
            style={{ background: 'linear-gradient(180deg, #f97316 0%, #c2410c 100%)' }}
          >
            <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-20" />
            <span className="relative z-10 flex items-center gap-1 font-extrabold stud-text-stroke-sm">
              <Utensils className="h-3 w-3 text-[#fde047] drop-shadow-[0_2px_0_#161820]" />
              {snapshot.foodBuffType === 'atk' ? 'Food (+15% ATK)' : 'Food (+20% MaxHP)'}
            </span>
            <span className="relative z-10 font-mono-code font-extrabold text-[#ffd624] stud-text-stroke-sm">
              {Math.floor(snapshot.foodBuffTime / 60)}:
              {String(Math.ceil(snapshot.foodBuffTime % 60)).padStart(2, '0')}
            </span>
          </div>
        )}

        {/* Weapon Oil / Pure Whetstone Buff Pill */}
        {snapshot.oilBuffTime > 0 && snapshot.oilBuffType && (
          <div
            className="stud-card relative overflow-hidden px-2.5 py-1 flex items-center justify-between text-[10px]"
            style={{
              background:
                snapshot.oilBuffType === 'whetstone'
                  ? 'linear-gradient(180deg, #0284c7 0%, #0369a1 100%)'
                  : 'linear-gradient(180deg, #9333ea 0%, #581c87 100%)',
            }}
          >
            <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-20" />
            <span className="relative z-10 flex items-center gap-1 font-extrabold stud-text-stroke-sm">
              <Droplet className="h-3 w-3 text-[#f0abfc] drop-shadow-[0_2px_0_#161820]" />
              {snapshot.oilBuffType === 'whetstone'
                ? 'Whetstone (+12% ATK/+10% CDMG)'
                : `Oil: ${snapshot.oilBuffType.toUpperCase()}`}
            </span>
            <span className="relative z-10 font-mono-code font-extrabold text-[#ffd624] stud-text-stroke-sm">
              {Math.floor(snapshot.oilBuffTime / 60)}:
              {String(Math.ceil(snapshot.oilBuffTime % 60)).padStart(2, '0')}
            </span>
          </div>
        )}

        {/* Gathering Momentum Streak Buff Pill (x1..x5) */}
        {(snapshot.gatherStreak ?? 0) > 0 && (snapshot.gatherStreakTime ?? 0) > 0 && (
          <div
            className="stud-card relative overflow-hidden px-2.5 py-1 flex items-center justify-between text-[10px]"
            style={{ background: 'linear-gradient(180deg, #0d9488 0%, #115e59 100%)' }}
            title={`Gathering Momentum: +${(snapshot.gatherStreak ?? 0) * 3}% Rare Vein Odds · +${(snapshot.gatherStreak ?? 0) * 4}% Move Speed`}
          >
            <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-20" />
            <span className="relative z-10 flex items-center gap-1 font-extrabold stud-text-stroke-sm">
              <Pickaxe className="h-3 w-3 text-[#5eead4] drop-shadow-[0_2px_0_#161820]" />
              Momentum x{snapshot.gatherStreak}
            </span>
            <span className="relative z-10 font-mono-code font-extrabold text-[#ffd624] stud-text-stroke-sm">
              {Math.ceil(snapshot.gatherStreakTime ?? 0)}s
            </span>
          </div>
        )}

        {/* Rotating Zone Vein Surge Badge */}
        {snapshot.veinSurge && (
          <button
            type="button"
            onClick={() => onOpenModal('atlas')}
            className="stud-card relative overflow-hidden px-2.5 py-1 flex items-center justify-between text-[10px] cursor-pointer hover:brightness-110"
            style={{ background: 'linear-gradient(180deg, #d97706 0%, #92400e 100%)' }}
          >
            <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-20" />
            <span className="relative z-10 flex items-center gap-1 font-extrabold stud-text-stroke-sm truncate">
              <Pickaxe className="h-3 w-3 text-[#fef08a] animate-pulse shrink-0 drop-shadow-[0_2px_0_#161820]" />
              Surge: Z{snapshot.veinSurge.zoneId}
            </span>
            <span className="relative z-10 font-mono-code font-extrabold text-[#fef08a] stud-text-stroke-sm shrink-0">
              {Math.floor(snapshot.veinSurge.timeLeft / 60)}:
              {String(Math.ceil(snapshot.veinSurge.timeLeft % 60)).padStart(2, '0')}
            </span>
          </button>
        )}

        {/* Perfect Dodge Buff Pill */}
        {snapshot.perfectDodgeBuff > 0 && (
          <div
            className="stud-card relative overflow-hidden px-2.5 py-1 flex items-center justify-between text-[10px]"
            style={{ background: 'linear-gradient(180deg, #eab308 0%, #a16207 100%)' }}
          >
            <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-20" />
            <span className="relative z-10 flex items-center gap-1 font-extrabold stud-text-stroke-sm">
              <Zap className="h-3 w-3 text-white drop-shadow-[0_2px_0_#161820]" />
              Perfect Dodge (+22% CRIT · +18% SPD)
            </span>
            <span className="relative z-10 font-mono-code font-extrabold text-white stud-text-stroke-sm">
              {snapshot.perfectDodgeBuff.toFixed(1)}s
            </span>
          </div>
        )}

        {/* Well-Rested Home Buff Pill */}
        {snapshot.restBuffTime > 0 && (
          <div
            className="stud-card relative overflow-hidden px-2.5 py-1 flex items-center justify-between text-[10px]"
            style={{ background: 'linear-gradient(180deg, #16a34a 0%, #0d6e31 100%)' }}
          >
            <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-20" />
            <span className="relative z-10 flex items-center gap-1 font-extrabold stud-text-stroke-sm">
              <Sparkles className="h-3 w-3 text-[#ffd624]" />
              Well-Rested (+15% XP · +10% SPD)
            </span>
            <span className="relative z-10 font-mono-code font-extrabold text-[#ffd624] stud-text-stroke-sm">
              {Math.floor(snapshot.restBuffTime / 60)}:
              {String(Math.ceil(snapshot.restBuffTime % 60)).padStart(2, '0')}
            </span>
          </div>
        )}

        {/* Active Shrine of Power Buff Pill */}
        {snapshot.shrineBuffTime > 0 && snapshot.shrineBuffType && (
          <div
            className="stud-card relative overflow-hidden px-2.5 py-1 flex items-center justify-between text-[10px]"
            style={{
              background:
                snapshot.shrineBuffType === 'frenzy'
                  ? 'linear-gradient(180deg, #dc2626 0%, #991b1b 100%)'
                  : snapshot.shrineBuffType === 'fortune'
                    ? 'linear-gradient(180deg, #eab308 0%, #b45309 100%)'
                    : 'linear-gradient(180deg, #0284c7 0%, #0369a1 100%)',
            }}
          >
            <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-20" />
            <span className="relative z-10 flex items-center gap-1 font-extrabold stud-text-stroke-sm">
              <Sparkles className="h-3 w-3 text-[#ffd624]" />
              {snapshot.shrineBuffType === 'frenzy'
                ? 'Frenzy (+22% ATK · +20% ASPD)'
                : snapshot.shrineBuffType === 'fortune'
                  ? 'Fortune (+35% Magic Find)'
                  : 'Aegis (+30% DEF)'}
            </span>
            <span className="relative z-10 font-mono-code font-extrabold text-[#ffd624] stud-text-stroke-sm">
              {Math.floor(snapshot.shrineBuffTime / 60)}:
              {String(Math.ceil(snapshot.shrineBuffTime % 60)).padStart(2, '0')}
            </span>
          </div>
        )}

        {/* Stat Point Allocation Strip */}
        {snapshot.statPts > 0 && (
          <div className="rpg-frame event-glow p-2 space-y-1.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-display tracking-wider text-[#ffd624] font-extrabold uppercase stud-text-stroke-sm">
                Attribute Points
              </span>
              <span className="font-mono-code text-[9.5px] font-extrabold px-1.5 py-0.5 rounded-[4px] bg-[#ffd624] border border-[#161820] text-white stud-text-stroke-sm leading-none">
                +{snapshot.statPts} pts
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1 text-[9.5px]">
              <button
                type="button"
                onClick={() => onAllocateStat('str')}
                className="stud-btn stud-btn-pink py-1 font-mono-code font-extrabold stud-text-stroke-sm"
              >
                +STR
              </button>
              <button
                type="button"
                onClick={() => onAllocateStat('agi')}
                className="stud-btn stud-btn-green py-1 font-mono-code font-extrabold stud-text-stroke-sm"
              >
                +AGI
              </button>
              <button
                type="button"
                onClick={() => onAllocateStat('int')}
                className="stud-btn stud-btn-blue py-1 font-mono-code font-extrabold stud-text-stroke-sm"
              >
                +INT
              </button>
              <button
                type="button"
                onClick={() => onAllocateStat('vit')}
                className="stud-btn stud-btn-orange py-1 font-mono-code font-extrabold stud-text-stroke-sm"
              >
                +VIT
              </button>
              <button
                type="button"
                onClick={() => onAllocateStat('luk')}
                className="stud-btn stud-btn-gold py-1 font-mono-code font-extrabold stud-text-stroke-sm"
              >
                +LUK
              </button>
            </div>
          </div>
        )}
      </div>

      {/* TOP-CENTER: 100% Pure Combat & World Event Stack (no wallet overlap) */}
      <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 w-[min(420px,calc(100vw-28rem))] min-w-[210px] flex flex-col items-center gap-2">
        {snapshot.bossInfo && (
          <div className="w-full rpg-frame px-2.5 py-1.5 bg-[#1a1618]/92">
            <div className="flex items-end justify-between px-0.5 mb-1">
              <span className="font-display text-[10.5px] font-bold tracking-[0.14em] text-[#f2d69b] uppercase drop-shadow truncate">
                {snapshot.bossInfo.name}
              </span>
              <span className="font-mono-code text-[9.5px] text-[#e5a3a3] shrink-0">
                {Math.ceil(snapshot.bossInfo.hp)} / {snapshot.bossInfo.maxHp}
              </span>
            </div>
            <div className="rpg-bar-track h-2.5 w-full p-[1px]">
              <div
                className="rpg-bar-boss h-full transition-all duration-100"
                style={{
                  width: `${Math.max(0, (snapshot.bossInfo.hp / snapshot.bossInfo.maxHp) * 100)}%`,
                }}
              />
            </div>
            {/* Boss Poise Bar */}
            <div className="mt-1 flex items-center gap-1.5">
              <div className="rpg-bar-track h-1.5 flex-1 p-[1px]">
                <div
                  className="h-full rounded-[2px] transition-all duration-100"
                  style={{
                    width: `${Math.max(0, (snapshot.bossInfo.poise / Math.max(1, snapshot.bossInfo.maxPoise)) * 100)}%`,
                    background: snapshot.bossInfo.poiseBroken
                      ? '#ef4444'
                      : 'linear-gradient(90deg, #f59e0b 0%, #fde047 100%)',
                  }}
                />
              </div>
              <span className="font-mono-code text-[8.5px] font-extrabold text-[#ffd624] uppercase shrink-0">
                {snapshot.bossInfo.poiseBroken ? 'BROKEN +35% DMG' : 'POISE'}
              </span>
            </div>
          </div>
        )}

        {snapshot.activeRift && (
          <div className="flex flex-col items-center gap-1.5 pointer-events-auto">
            <div className="px-3 py-1 rounded-[8px] bg-[#2e1065]/95 border-[3px] border-[#c084fc] text-[10.5px] font-mono-code font-bold text-[#f3e8ff] shadow-[0_3px_0_#161820] flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1 font-extrabold text-[#e879f9]">
                <Sparkles className="h-3.5 w-3.5" />
                RIFT T{snapshot.activeRift.tier}
                {snapshot.activeRift.pushedDeeper ? ' (2× GREED)' : ''}
              </span>
              <span className="inline-flex items-center gap-1">
                <Timer className="h-3.5 w-3.5 text-[#38bdf8]" />
                {Math.floor(snapshot.activeRift.timeLeft / 60)}:
                {String(Math.floor(snapshot.activeRift.timeLeft % 60)).padStart(2, '0')}
              </span>
              <span className="inline-flex items-center gap-1">
                <Skull className="h-3.5 w-3.5 text-[#ff8aa1]" />
                {snapshot.activeRift.guardianSpawned
                  ? snapshot.activeRift.portalsSpawned
                    ? 'GUARDIAN SLAIN'
                    : 'GUARDIAN ACTIVE'
                  : `${Math.min(100, Math.round((snapshot.activeRift.kills / Math.max(1, snapshot.activeRift.targetKills)) * 100))}%`}
              </span>
            </div>
            {snapshot.activeRift.portalsSpawned && (
              <div className="rpg-frame px-3 py-2 flex flex-col sm:flex-row items-center gap-2 bg-[#1e1b2e]/95 border-[#c084fc]">
                <div className="font-mono-code text-[10px] text-[#fde68a] font-bold">
                  Unbanked: +{snapshot.activeRift.unbankedGold ?? 0} G · +{snapshot.activeRift.unbankedDust ?? 0} Dust · +{snapshot.activeRift.unbankedShards ?? 0} Shards
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onExtractRiftSafe?.()}
                    className="stud-btn stud-btn-blue px-3 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm"
                  >
                    Blue Portal: Extract Safe
                  </button>
                  <button
                    type="button"
                    onClick={() => onPushRiftDeeper?.()}
                    className="stud-btn stud-btn-pink px-3 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm"
                  >
                    Red Portal: Push T{snapshot.activeRift.tier + 1} (2×, 0 Key)
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {snapshot.activeEvent && (
          <button
            type="button"
            onClick={() => onOpenModal('atlas')}
            title="คลิกเพื่อดูตำแหน่งอุกกาบาตบนแผนที่โลก (ต้องวิ่งไปเก็บเอง)"
            className="pointer-events-auto event-glow rpg-frame px-3 py-1 text-[10.5px] font-display font-extrabold text-white stud-text-stroke-sm flex items-center gap-2 hover:brightness-110 transition cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#38bdf8] shrink-0" />
            <span className="truncate">MYTHRIL METEOR · {snapshot.activeEvent.name}</span>
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] bg-[#1e232e] border border-[#161820] font-mono-code text-[9.5px] text-[#7dd3fc] shrink-0">
              <MapIcon className="h-2.5 w-2.5" />
              แผนที่
            </span>
            <span className="font-mono-code text-[#ffd624] font-extrabold shrink-0">
              {Math.max(0, Math.ceil(snapshot.activeEvent.timeLeft))}s
            </span>
          </button>
        )}

        {latestBanner && visibleBannerId === latestBanner.id && !snapshot.bossInfo && (
          <div
            className={`px-4 py-1.5 rounded-[9px] border-[3px] shadow-[0_4px_0_#161820] text-center transition-all ${
              latestBanner.tone === 'purple'
                ? 'bg-[#2e1065]/95 border-[#c084fc] text-[#f3e8ff]'
                : latestBanner.tone === 'cyan'
                  ? 'bg-[#082f49]/95 border-[#38bdf8] text-[#e0f2fe]'
                  : 'bg-[#422006]/95 border-[#ffd624] text-[#fef3c7]'
            }`}
          >
            <div className="font-mono-code text-[9.5px] font-extrabold uppercase tracking-widest opacity-90">
              {latestBanner.badge}
            </div>
            <div className="font-display text-xs font-extrabold stud-text-stroke-sm">
              {latestBanner.title}
            </div>
            {latestBanner.subtitle && (
              <div className="text-[10px] opacity-90">{latestBanner.subtitle}</div>
            )}
          </div>
        )}
      </div>

      {/* TOP-RIGHT: Economy + KUB Wallet + Utility Icons + Circular Minimap */}
      <div className="pointer-events-auto absolute top-3 right-3 flex items-start gap-2">
        <div className="flex flex-col items-end gap-1.5 pt-0.5">
          {/* Row 1: Gold + Compact Utility Icons */}
          <div className="flex items-center gap-1.5">
            <div className="rpg-frame px-2.5 py-1 flex items-center gap-1.5" title="Gold (สกุลเงินในเกม)">
              <img
                src="/stud-ui/icons_ink/gold_coin.svg"
                alt="Gold"
                draggable={false}
                className="w-4 h-4 object-contain shrink-0 pointer-events-none"
              />
              <span className="font-mono-code text-xs font-extrabold text-[#ffd624] stud-text-stroke-sm">
                {snapshot.gold.toLocaleString()} G
              </span>
            </div>

            {IS_DEV_CHEATS_ENABLED && (
              <button
                type="button"
                onPointerEnter={() => onPrefetchModal?.('dev')}
                onClick={() => onOpenModal('dev')}
                title="Dev Sandbox & Cheats (` หรือ F9)"
                aria-label="Open Dev Sandbox"
                className="stud-btn stud-btn-orange p-1.5 stud-text-stroke-sm inline-flex items-center justify-center"
              >
                <Terminal className="h-3.5 w-3.5 text-white drop-shadow-[0_2px_0_#161820]" />
              </button>
            )}
            <button
              type="button"
              onPointerEnter={() => onPrefetchModal?.('settings')}
              onClick={() => onOpenModal('settings')}
              title="ตั้งค่าเกม (จอยสติก / เสียง / กล้อง)"
              aria-label="Open Settings"
              className="stud-btn stud-btn-slate p-1.5 stud-text-stroke-sm inline-flex items-center justify-center"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleSound}
              title="เปิด/ปิดเสียง [M]"
              aria-label="Toggle Sound"
              className={`stud-btn p-1.5 stud-text-stroke-sm inline-flex items-center justify-center ${
                snapshot.soundEnabled ? 'stud-btn-slate' : 'stud-btn-pink'
              }`}
            >
              {snapshot.soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {/* Row 2: Compact KUB Wallet Pill (lives with economy/system, never blocks Top-Center combat) */}
          {onChainWallet && (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('vr:open-wallet'))}
              title={
                onChainWallet.isConnected
                  ? 'เปิด KUB Chain Hub (ยอดคงเหลือ / Swap / Check-In)'
                  : 'เชื่อมต่อกระเป๋า KUB Mainnet'
              }
              className={`stud-btn px-2.5 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5 ${
                onChainWallet.isConnected
                  ? onChainWallet.isOnActiveChain
                    ? 'stud-btn-slate'
                    : 'stud-btn-orange'
                  : 'stud-btn-green'
              }`}
            >
              <img
                src="/stud-ui/icons_ink/kub_coin.svg"
                alt="KUB"
                draggable={false}
                className="h-3.5 w-3.5 object-contain shrink-0 pointer-events-none"
              />
              {onChainWallet.isConnected ? (
                <>
                  <span
                    className={`h-2 w-2 rounded-full border border-[#161820] ${
                      onChainWallet.isOnActiveChain ? 'bg-[#3be826]' : 'bg-[#ffd624]'
                    }`}
                  />
                  <span className="font-mono-code text-[#ffd624]">
                    {onChainWallet.shortAddress || 'Wallet'}
                  </span>
                  <span className="hidden sm:inline font-mono-code text-[#4ade80]">
                    · {onChainWallet.kubBalanceFormatted} {onChainWallet.nativeSymbol}
                  </span>
                </>
              ) : (
                <>
                  <Wallet className="h-3 w-3 shrink-0" />
                  <span>Connect KUB</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Circular Stud Minimap (scales down cleanly on tablet) */}
        <div className="flex flex-col items-center origin-top-right scale-[0.82] md:scale-90 lg:scale-100">
          <div className="relative">
            <button
              type="button"
              onPointerEnter={() => onPrefetchModal?.('atlas')}
              onClick={() => onOpenModal('atlas')}
              className="minimap-bezel cursor-pointer group border-[3px] border-[#161820] shadow-[0_4px_0_#161820]"
              title="คลิกเพื่อเปิดแผนที่โลก [TAB / Q]"
              aria-label="Open Frontier World Map"
            >
              <span className="compass-tick top-[1px] left-1/2 -translate-x-1/2 text-[#ffd624] stud-text-stroke-sm">
                N
              </span>
              <span className="compass-tick bottom-[1px] left-1/2 -translate-x-1/2 opacity-85 stud-text-stroke-sm">
                S
              </span>
              <span className="compass-tick left-[3px] top-1/2 -translate-y-1/2 opacity-85 stud-text-stroke-sm">
                W
              </span>
              <span className="compass-tick right-[3px] top-1/2 -translate-y-1/2 opacity-85 stud-text-stroke-sm">
                E
              </span>
              <div className="minimap-ring-inner border-2 border-[#161820]">
                <canvas ref={minimapRef} width={220} height={220} className="w-full h-full block" />
                <div className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-inset ring-white/15 group-hover:ring-[#ffd624]/80 transition" />
              </div>
            </button>
            <span className="keycap pointer-events-none absolute -bottom-0.5 right-1 z-20">
              TAB
            </span>
          </div>
          <div className="rpg-frame mt-1.5 z-10 px-2 py-0.5 min-w-[144px] flex items-center justify-center gap-1.5 text-[10px]">
            <span
              className="w-2 h-2 rounded-full border-2 border-[#161820] shrink-0"
              style={{ backgroundColor: snapshot.currentZone.color }}
            />
            <span className="font-display font-extrabold text-white stud-text-stroke-sm truncate max-w-[100px]">
              {snapshot.currentZone.name}
            </span>
            <span className="h-3 w-[2px] bg-[#161820]" />
            <span ref={coordsRef} className="font-mono-code font-extrabold text-[#ffd624] stud-text-stroke-sm">
              0, 74
            </span>
          </div>
          {(() => {
            const ZONE_MIN_LEVEL: Record<number, number> = {
              0: 1,
              1: 1,
              2: 6,
              3: 12,
              4: 18,
              5: 24,
              6: 30,
              7: 36,
              8: 42,
            }
            const minLv = ZONE_MIN_LEVEL[snapshot.currentZone.id] ?? 1
            if (minLv < snapshot.level + 5) return null
            return (
              <div
                className="mt-1 px-2.5 py-0.5 rounded-full border-2 border-[#161820] shadow-[0_2px_0_#161820] flex items-center gap-1 text-[9.5px] font-display font-extrabold text-white stud-text-stroke-sm"
                style={{ background: 'linear-gradient(180deg, #dc2626 0%, #991b1b 100%)' }}
              >
                <AlertTriangle className="h-3 w-3 text-[#ffd624] shrink-0" />
                <span>DANGER · Rec. Lv.{minLv}+</span>
              </div>
            )
          })()}

          {/* Stud UI Pinned Quest Tracker directly BELOW Minimap (max 256px, <= 2 entries) */}
          {qs && (
            <div className="mt-2 w-[248px] max-w-[256px] rpg-frame overflow-hidden">
              {/* Stud Header Bar */}
              <div
                className="stud-header-bar relative px-2.5 py-1.5 flex items-center justify-between gap-1.5 overflow-hidden"
                style={{
                  background: hasClaimableQuest
                    ? 'linear-gradient(180deg, #ffd624 0%, #eb9e00 100%)'
                    : 'linear-gradient(180deg, #2ca4ff 0%, #006be6 100%)',
                }}
              >
                <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                <button
                  type="button"
                  onClick={() => setQuestCollapsed((v) => !v)}
                  className="relative z-10 flex-1 min-w-0 inline-flex items-center gap-1.5 text-[10.5px] font-display uppercase tracking-wider font-extrabold text-white stud-text-stroke-sm text-left cursor-pointer"
                  title="ย่อ/ขยายรายการเควสที่ปักหมุด"
                >
                  <ScrollText className="h-3.5 w-3.5 shrink-0 drop-shadow-[0_2px_0_#161820]" />
                  <span className="truncate">
                    {hasClaimableQuest ? 'รับรางวัลเควส!' : 'เควสที่ปักหมุด'}
                  </span>
                  {questCollapsed ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                  )}
                </button>
                <div className="relative z-10 flex items-center gap-1 shrink-0">
                  {onToggleCompass && (
                    <button
                      type="button"
                      onClick={onToggleCompass}
                      title="เปิด/ปิดเข็มทิศ 3D ใต้เท้า"
                      className={`p-0.5 rounded-[5px] border-2 border-[#161820] shadow-[0_1px_0_#161820] ${
                        qs.compassEnabled
                          ? 'bg-[#ffd624] text-[#161820]'
                          : 'bg-[#2a303e] text-[#94a3b8]'
                      }`}
                    >
                      <Compass className="h-3 w-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenModal('quests')}
                    className="keycap hover:brightness-125 transition cursor-pointer"
                    title="เปิดหน้าต่างเควสทั้งหมด [J]"
                  >
                    J
                  </button>
                </div>
              </div>

              {!questCollapsed && (
                <div className="p-2 space-y-1.5 bg-[#232834]/95">
                  {qs.activeContract && !qs.activeContract.claimed && (() => {
                    const c = qs.activeContract!
                    const pct = Math.min(100, (c.slainTargets / Math.max(1, c.totalTargets)) * 100)
                    return (
                      <div className="rpg-slot border-l-4 border-l-[#c084fc] px-2 py-1.5 space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-display text-[10.5px] font-extrabold text-[#e9d5ff] stud-text-stroke-sm truncate">
                            {c.title}
                          </span>
                          <button
                            type="button"
                            onClick={() => onPingQuestOnAtlas?.(c.id)}
                            className="font-mono-code text-[9px] font-bold px-1 py-0.5 rounded bg-[#161820] text-[#38bdf8] shrink-0 inline-flex items-center gap-0.5 hover:brightness-125"
                          >
                            <MapPin className="h-2.5 w-2.5" />
                            Z{c.zoneId}·
                            <QuestDistance
                              store={snapshotStore}
                              targetX={c.targetX}
                              targetZ={c.targetZ}
                              fallbackX={snapshot.playerX ?? 0}
                              fallbackZ={snapshot.playerZ ?? 0}
                            />
                            m
                          </button>
                        </div>
                        <div className="flex items-center justify-between font-mono-code text-[9.5px] text-[#cfd7e8]">
                          <span className="truncate">{c.targetNames}</span>
                          <span className="text-[#ffd624] font-extrabold">
                            {c.slainTargets}/{c.totalTargets}
                          </span>
                        </div>
                        <div className="rpg-bar-track h-1.5 w-full">
                          <div
                            className="h-full"
                            style={{
                              width: `${pct}%`,
                              background: 'linear-gradient(180deg, #d8b4fe 0%, #9333ea 100%)',
                            }}
                          />
                        </div>
                        {c.completed && onClaimHuntContract && (
                          <button
                            type="button"
                            onClick={onClaimHuntContract}
                            className="stud-btn stud-btn-gold w-full py-1 text-[10px] font-extrabold stud-text-stroke-sm"
                          >
                            รับรางวัลสัญญา
                          </button>
                        )}
                      </div>
                    )
                  })()}

                  {qs.pinnedIds
                    .slice(0, qs.activeContract && !qs.activeContract.claimed ? 1 : 2)
                    .map((qId) => {
                      const def = getQuestDef(qId)
                      const prog = qs.quests[qId]
                      if (!def || !prog || prog.claimed) return null
                      const target = resolveQuestTargetCoords(qs, qId)
                      const isMain = def.layer === 'main'
                      const totalReq = prog.objectives.reduce((acc, o) => acc + o.target, 0)
                      const totalCur = prog.objectives.reduce((acc, o) => acc + Math.min(o.target, o.progress), 0)
                      const pct = Math.min(100, (totalCur / Math.max(1, totalReq)) * 100)
                      return (
                        <div
                          key={qId}
                          className={`rpg-slot px-2 py-1.5 space-y-1 border-l-4 ${
                            isMain ? 'border-l-[#ffd624]' : 'border-l-[#38bdf8]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className={`font-display text-[10.5px] font-extrabold stud-text-stroke-sm truncate ${
                                isMain ? 'text-[#ffd624]' : 'text-[#7dd3fc]'
                              }`}
                            >
                              {def.title}
                            </span>
                            {target && (
                              <button
                                type="button"
                                onClick={() => onPingQuestOnAtlas?.(qId)}
                                className="font-mono-code text-[9px] font-bold px-1 py-0.5 rounded bg-[#161820] text-[#7dd3fc] shrink-0 inline-flex items-center gap-0.5 hover:brightness-125"
                              >
                                <MapPin className="h-2.5 w-2.5" />
                                Z{target.zoneId}·
                                <QuestDistance
                                  store={snapshotStore}
                                  targetX={target.x}
                                  targetZ={target.z}
                                  fallbackX={snapshot.playerX ?? 0}
                                  fallbackZ={snapshot.playerZ ?? 0}
                                />
                                m
                              </button>
                            )}
                          </div>
                          <div className="space-y-0.5 font-mono-code text-[9.5px]">
                            {prog.objectives.map((o) => {
                              const ok = o.progress >= o.target
                              return (
                                <div key={o.id} className="flex items-center justify-between gap-1">
                                  <span className={`truncate ${ok ? 'text-[#4ade80] line-through' : 'text-[#cfd7e8]'}`}>
                                    {o.label}
                                  </span>
                                  <span className={ok ? 'text-[#4ade80] font-extrabold' : 'text-[#ffd624] font-extrabold'}>
                                    {o.progress}/{o.target}
                                  </span>
                                </div>
                              )
                            })}
                          </div>
                          <div className="rpg-bar-track h-1.5 w-full">
                            <div
                              className="h-full"
                              style={{
                                width: `${pct}%`,
                                background: prog.completed
                                  ? 'linear-gradient(180deg, #3be826 0%, #1db510 100%)'
                                  : isMain
                                    ? 'linear-gradient(180deg, #ffe033 0%, #eb9e00 100%)'
                                    : 'linear-gradient(180deg, #38bdf8 0%, #0284c7 100%)',
                              }}
                            />
                          </div>
                          {prog.completed && onClaimSagaQuest && (
                            <button
                              type="button"
                              onClick={() => onClaimSagaQuest(qId)}
                              className="stud-btn stud-btn-gold w-full py-1 text-[10px] font-extrabold stud-text-stroke-sm"
                            >
                              รับรางวัล
                            </button>
                          )}
                        </div>
                      )
                    })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM-LEFT: Stud Combat & Loot Feed (lifts cleanly above joystick in Touch Mode) */}
      <div
        className={`pointer-events-none absolute flex flex-col-reverse gap-1 ${
          touchMode
            ? 'bottom-[198px] sm:bottom-[218px] left-4 w-[216px] sm:w-[248px]'
            : 'bottom-3.5 left-3.5 w-[252px] lg:w-[288px]'
        }`}
      >
        {feedEntries.map((entry, idx) => {
          const c = entry.colorClass || ''
          const accent =
            c.includes('4ade80') || c.includes('7ee2b4') || c.includes('emerald')
              ? '#3be826'
              : c.includes('ffd') || c.includes('f2d69b') || c.includes('e7c986') || c.includes('amber')
                ? '#ffd624'
                : c.includes('7dd3fc') || c.includes('60a5fa') || c.includes('sky')
                  ? '#2ca4ff'
                  : c.includes('c084fc') || c.includes('d8b4fe') || c.includes('purple')
                    ? '#a64dff'
                    : '#ff4769'

          return (
            <div
              key={entry.id}
              className={`fade-up relative overflow-hidden rounded-[8px] border-2 border-[#161820] bg-[#242936]/92 px-2 py-1 shadow-[0_2px_0_#161820] flex items-center gap-2 transition-opacity ${
                idx > 1 ? 'opacity-75' : 'opacity-100'
              }`}
            >
              <span
                className="w-1.5 self-stretch rounded-full shrink-0"
                style={{ backgroundColor: accent }}
              />
              <span className={`text-[10.5px] font-bold leading-snug stud-text-stroke-sm ${c}`}>
                {entry.msg}
              </span>
            </div>
          )
        })}
      </div>

      {/* BOTTOM-CENTER: Single flex-col Dock Stack (Recall Channel + Resource Bar + Materials + Hotbar) */}
      <div className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
        {snapshot.recallChannelTime > 0 && (
          <div className="rpg-frame px-3 py-1.5 w-64 flex flex-col gap-1">
            <div className="flex items-center justify-between text-[10px] font-display font-extrabold text-white stud-text-stroke-sm">
              <span className="inline-flex items-center gap-1 text-[#7dd3fc]">
                <Home className="h-3.5 w-3.5 text-[#ffd624]" />
                RECALLING TO SUNHAVEN
              </span>
              <span className="font-mono-code text-[#ffd624]">
                {snapshot.recallChannelTime.toFixed(1)}s
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-[#161820] border border-[#2a3142] overflow-hidden">
              <div
                className="h-full transition-all duration-75"
                style={{
                  width: `${Math.min(100, Math.max(0, (1 - snapshot.recallChannelTime / Math.max(0.1, snapshot.recallChannelMax)) * 100))}%`,
                  background: 'linear-gradient(90deg, #2ca4ff 0%, #ffd624 100%)',
                }}
              />
            </div>
          </div>
        )}
        {/* Top sub-row: Class Resource Bar + Materials Pouch */}
        <div className="flex items-center gap-2">
          {(() => {
            const kit = CLASS_KITS[snapshot.classId]
            const resPct = Math.max(
              0,
              Math.min(100, (snapshot.resource / Math.max(1, snapshot.maxResource)) * 100),
            )
            const berserk = snapshot.berserkTime > 0
            return (
              <div title={snapshot.classId === 'barbarian' ? kit.passiveDesc : undefined} className="relative w-36 sm:w-44 h-5 sm:h-6 rounded-[8px] bg-[#1b202b] border-[3px] border-[#161820] shadow-[0_3px_0_#161820] overflow-hidden">
                <div
                  className="h-full transition-all duration-150"
                  style={{ width: `${resPct}%`, backgroundColor: berserk ? '#ffa629' : kit.resourceColor }}
                />
                <span className="absolute inset-0 flex items-center justify-center text-[9.5px] sm:text-[10px] font-mono-code font-extrabold text-white stud-text-stroke-sm">
                  {berserk ? `BERSERK ${snapshot.berserkTime.toFixed(1)}s` : `${kit.resourceLabel} ${snapshot.resource}/${snapshot.maxResource}`}
                  {snapshot.howlTime > 0 ? ` · FIRE WAVES ${Math.ceil(snapshot.howlTime)}s` : ''}
                  {snapshot.shieldHp > 0 ? ` · +${snapshot.shieldHp}` : ''}
                </span>
              </div>
            )
          })()}

          {/* Assassin: Combo Points stored for Thousand Cuts */}
          {snapshot.classId === 'rogue' && (
            <div title="Combo Points: +10% Thousand Cuts each" className="flex h-5 sm:h-6 items-center gap-1 rounded-[8px] border-[3px] border-[#161820] bg-[#1b202b] px-1.5 shadow-[0_3px_0_#161820]">
              {[1, 2, 3, 4, 5].map((n) => (
                <span
                  key={n}
                  className={`h-2 w-2 rotate-45 border border-[#161820] ${snapshot.comboPoints >= n ? (snapshot.comboPoints === 5 ? 'bg-[#ff9ccb]' : 'bg-[#ec4899]') : 'bg-[#343b4d]'}`}
                />
              ))}
            </div>
          )}

          {/* Knight: Valor stored for Heavenfall */}
          {snapshot.classId === 'knight' && snapshot.level >= 5 && (
            <div title={CLASS_KITS.knight.passiveDesc} className="flex h-5 sm:h-6 items-center gap-1 rounded-[8px] border-[3px] border-[#161820] bg-[#1b202b] px-1.5 shadow-[0_3px_0_#161820]">
              {[1, 2, 3].map((n) => (
                <Sword
                  key={n}
                  className={`h-3.5 w-3.5 ${snapshot.comboPoints >= n ? (snapshot.comboPoints === 3 ? 'text-[#fff3c4]' : 'text-[#fbbf24]') : 'text-[#4a5268]'}`}
                />
              ))}
            </div>
          )}

          {/* Ranger: feathers gathered for Stormwing */}
          {snapshot.classId === 'ranger' && snapshot.level >= 5 && (
            <div title={CLASS_KITS.ranger.passiveDesc} className="flex h-5 sm:h-6 items-center gap-1 rounded-[8px] border-[3px] border-[#161820] bg-[#1b202b] px-1.5 shadow-[0_3px_0_#161820]">
              {[1, 2, 3].map((n) => (
                <Feather
                  key={n}
                  className={`h-3.5 w-3.5 ${snapshot.comboPoints >= n ? (snapshot.comboPoints === 3 ? 'fill-[#eafff3] text-[#22c55e]' : 'fill-[#4ade80] text-[#14532d]') : 'fill-[#343b4d] text-[#161820]'}`}
                />
              ))}
            </div>
          )}

          {/* Mage: stars gathered for Arcane Surge */}
          {snapshot.classId === 'mage' && snapshot.level >= 5 && (
            <div title={CLASS_KITS.mage.passiveDesc} className="flex h-5 sm:h-6 items-center gap-1 rounded-[8px] border-[3px] border-[#161820] bg-[#1b202b] px-1.5 shadow-[0_3px_0_#161820]">
              {[1, 2, 3].map((n) => (
                <Star
                  key={n}
                  className={`h-3.5 w-3.5 ${snapshot.comboPoints >= n ? (snapshot.comboPoints === 3 ? 'fill-[#d6f4ff] text-[#38bdf8]' : 'fill-[#38bdf8] text-[#0b4f8a]') : 'fill-[#343b4d] text-[#161820]'}`}
                />
              ))}
            </div>
          )}

          {/* Compact World Node Target Indicator (within 4.5u or actively striking) */}
          {snapshot.nearbyNodeTarget && (
            <div className="flex items-center gap-2 px-3 py-1 rounded-[9px] border-[3px] border-[#161820] bg-[#1f2430]/95 shadow-[0_3px_0_#161820] text-[11px] font-display">
              <Pickaxe className="h-3.5 w-3.5 text-[#fbbf24] shrink-0 drop-shadow-[0_2px_0_#161820]" />
              <span className="font-extrabold text-white stud-text-stroke-sm">
                {snapshot.nearbyNodeTarget.label}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded-[5px] border border-[#161820] font-mono-code text-[9.5px] font-extrabold uppercase ${
                  snapshot.nearbyNodeTarget.grade === 'pristine'
                    ? 'bg-[#b45309] text-[#fef08a]'
                    : snapshot.nearbyNodeTarget.grade === 'pure'
                      ? 'bg-[#0e7490] text-[#cffafe]'
                      : 'bg-[#334155] text-[#e2e8f0]'
                }`}
              >
                {snapshot.nearbyNodeTarget.grade}
              </span>
              <span className="flex items-center gap-0.5 font-mono-code">
                {Array.from({ length: snapshot.nearbyNodeTarget.hitsRequired }).map((_, idx) => (
                  <span
                    key={idx}
                    className={`w-2 h-2 rounded-full border border-[#161820] ${
                      idx < snapshot.nearbyNodeTarget!.hitsDone ? 'bg-[#fbbf24]' : 'bg-[#475569]'
                    }`}
                  />
                ))}
              </span>
              {snapshot.nearbyNodeTarget.weakSpotActive && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#f59e0b] text-[#161820] font-mono-code text-[9.5px] font-black animate-pulse">
                  <Zap className="h-3 w-3" />
                  RMB CRIT SHATTER
                </span>
              )}
            </div>
          )}

          <div
            className={`${
              touchMode ? 'hidden lg:flex' : 'hidden sm:flex'
            } h-6 items-center gap-2.5 px-3 bg-[#2b303d]/95 border-[3px] border-[#161820] rounded-[8px] shadow-[0_3px_0_#161820] text-[10.5px] font-mono-code font-bold text-white`}
          >
            <span className="flex items-center gap-1" title="Timber (Soulbound)">
              <Trees className="h-3.5 w-3.5 text-[#ffa629]" />
              <span className="stud-text-stroke-sm">{snapshot.mats.wood}</span>
            </span>
            <span className="flex items-center gap-1" title="Iron Ore (Soulbound)">
              <Mountain className="h-3.5 w-3.5 text-[#cbd5e1]" />
              <span className="stud-text-stroke-sm">{snapshot.mats.iron}</span>
            </span>
            <span className="flex items-center gap-1 text-[#7dd3fc]" title="Runestone (Soulbound)">
              <Gem className="h-3.5 w-3.5 text-[#38bdf8]" />
              <span className="stud-text-stroke-sm">{snapshot.mats.rune}</span>
            </span>
            <span className="h-3.5 w-[2px] bg-[#161820]" />
            <span
              className="flex items-center gap-1 text-[#93c5fd] font-extrabold"
              title="Mythril Ore (Tradable on KUB Market)"
            >
              <Hexagon className="h-3.5 w-3.5 text-[#60a5fa]" />
              <span className="stud-text-stroke-sm">{snapshot.mats.mythril}</span>
            </span>
            <span className="flex items-center gap-1 text-[#fca5a5] font-extrabold" title="Boss Summoning Seal">
              <KeyRound className="h-3.5 w-3.5 text-[#ff4769]" />
              <span className="stud-text-stroke-sm">{snapshot.mats.seal}</span>
            </span>
            <span className="flex items-center gap-1 text-[#e879f9] font-extrabold" title="Arcane Dust (Salvage / Enhance)">
              <Sparkles className="h-3.5 w-3.5 text-[#c084fc]" />
              <span className="stud-text-stroke-sm">{snapshot.mats.arcaneDust}</span>
            </span>
          </div>
        </div>

        {/* Main Hotbar Dock */}
        <div className="rpg-frame px-2 py-1.5 flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onPointerEnter={() => onPrefetchModal?.('inventory')}
            onClick={() => onOpenModal('inventory')}
            className={`${
              touchMode ? 'hidden md:flex' : 'flex'
            } stud-card relative overflow-hidden px-2.5 py-1.5 h-14 items-center gap-2 text-left max-w-[180px] cursor-pointer hover:brightness-105 active:translate-y-[1px] transition`}
            style={{
              background: (
                RARITY_STYLE[snapshot.equipment.weapon?.rarity || 'common'] || RARITY_STYLE.common
              ).studBg,
            }}
            title="อาวุธที่สวมใส่ — คลิกเพื่อเปิดกระเป๋า [I]"
          >
            <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
            <div className="relative z-10 w-9 h-9 rounded-[7px] border-2 border-[#161820] bg-[#1e222d]/85 flex items-center justify-center shrink-0 overflow-hidden">
              {snapshot.equipment.weapon ? (
                <ItemIcon
                  item={snapshot.equipment.weapon}
                  showBurst
                  imgClassName="w-7 h-7 object-contain pointer-events-none"
                />
              ) : (
                <Crosshair className="h-4 w-4 text-[#ffd624]" />
              )}
            </div>
            <div className="relative z-10 min-w-0 leading-tight">
              <div className="font-display text-[11.5px] font-extrabold stud-text-stroke-sm truncate">
                {snapshot.equipped.name}
                {snapshot.equipped.plus ? ` +${snapshot.equipped.plus}` : ''}
              </div>
              <div className="font-mono-code text-[9.5px] font-bold text-white/95 stud-text-stroke-sm mt-0.5">
                ATK {snapshot.computedStats.atk} · CRT{' '}
                {Math.round(snapshot.computedStats.crit * 100)}%
              </div>
            </div>
          </button>

          {!touchMode && (
            <>
              <div className={`${touchMode ? 'hidden md:block' : 'block'} h-9 w-[2px] bg-[#161820] mx-0.5`} />

              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault()
                  onVirtualKey('shift', true)
                }}
                onPointerUp={() => onVirtualKey('shift', false)}
                onPointerLeave={() => onVirtualKey('shift', false)}
                onPointerCancel={() => onVirtualKey('shift', false)}
                className="stud-card relative overflow-hidden w-14 h-14 flex flex-col items-center justify-center cursor-pointer hover:brightness-108 active:translate-y-[1px] transition"
                style={{ background: 'linear-gradient(180deg, #3df24c 0%, #12ab22 100%)' }}
                title="วิ่ง [SHIFT]"
              >
                <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                <img
                  src="/stud-ui/icons_ink/sneaker_ink.webp"
                  alt=""
                  draggable={false}
                  className="relative z-10 w-7 h-7 object-contain pointer-events-none"
                />
                <span className="relative z-10 font-display text-[9px] font-extrabold stud-text-stroke-sm leading-none mt-0.5">
                  SHF
                </span>
              </button>

              <button
                type="button"
                onClick={onDash}
                className="stud-card relative overflow-hidden w-14 h-14 flex flex-col items-center justify-center cursor-pointer hover:brightness-108 active:translate-y-[1px] transition"
                style={{ background: 'linear-gradient(180deg, #a64dff 0%, #6818cc 100%)' }}
                title="Dash หลบหลีก [SPACE]"
              >
                <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                <div
                  ref={dashFillRef}
                  className="absolute inset-x-0 bottom-0 bg-white/20 transition-all duration-75 pointer-events-none"
                  style={{ height: '100%' }}
                />
                <img
                  src="/stud-ui/icons_ink/stopwatch_ink.webp"
                  alt=""
                  draggable={false}
                  className="relative z-10 w-7 h-7 object-contain pointer-events-none"
                />
                <span className="relative z-10 font-display text-[9px] font-extrabold stud-text-stroke-sm leading-none mt-0.5">
                  SPC
                </span>
              </button>

              {/* Heavy attack of the equipped weapon (right click) */}
              {(() => {
                const { heavy } = resolveWeaponCombatProfile(snapshot.equipment.weapon?.weaponModel ?? null, snapshot.equipment.weapon)
                const cd = snapshot.rmbHeavyCd
                return (
                  <button
                    type="button"
                    onClick={onHeavyAttack}
                    disabled={cd > 0.05}
                    title={`${heavy.name} [คลิกขวา]: ${heavy.desc}`}
                    className={`stud-card relative overflow-hidden w-14 h-14 flex flex-col items-center justify-center cursor-pointer transition ${
                      cd > 0.05 ? 'opacity-85 cursor-not-allowed' : 'hover:brightness-108 active:translate-y-[1px]'
                    }`}
                    style={{ background: 'linear-gradient(180deg, #ffa629 0%, #c2570c 100%)' }}
                  >
                    <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                    {cd > 0.05 && (
                      <div
                        className="absolute inset-x-0 bottom-0 bg-black/65 pointer-events-none z-10"
                        style={{ height: `${Math.min(100, (cd / Math.max(0.1, snapshot.rmbHeavyMaxCd)) * 100)}%` }}
                      />
                    )}
                    <Sword className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />
                    <span className="relative z-10 font-display text-[8.5px] font-extrabold stud-text-stroke-sm leading-none mt-0.5 truncate max-w-[48px]">
                      {heavy.name.split(' ')[0]}
                    </span>
                    <span className="keycap absolute top-0.5 right-0.5 z-20">RMB</span>
                  </button>
                )
              })()}

              {/* Class Q / E / R Active Skill Buttons (with Lv.5 / Lv.10 unlock gates & Rank badge) */}
              {(() => {
                const kit = CLASS_KITS[snapshot.classId]
                const themes = SKILL_THEMES[snapshot.classId]
                const noMastery = !snapshot.computedStats.hasWeaponMastery
                const rankInfo = getSkillRankInfo(snapshot.level)
                return kit.skills.map((sk, idx) => {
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
                      onClick={() => onCastSkill?.(sk.slot)}
                      disabled={onCd || locked}
                      title={
                        levelLocked
                          ? `${sk.name} [${sk.key}] — ปลดล็อกที่ Lv.${reqLv}`
                          : `${sk.name} [${sk.key}] (Rank ${rankInfo.rank}) — ${sk.desc} (${sk.cost} ${kit.resourceLabel})`
                      }
                      className={`stud-card relative overflow-hidden w-14 h-14 flex flex-col items-center justify-center cursor-pointer transition ${
                        locked
                          ? 'opacity-45 grayscale cursor-not-allowed'
                          : onCd
                            ? 'opacity-85 cursor-not-allowed'
                            : 'hover:brightness-108 active:translate-y-[1px]'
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
                      <span className="relative z-10 font-display text-[8.5px] font-extrabold stud-text-stroke-sm leading-none mt-0.5 truncate max-w-[48px]">
                        {recast ?? sk.name.split(' ')[0]}
                      </span>
                      <span className="keycap absolute top-0.5 right-0.5 z-20">{sk.key}</span>
                      {charges > 0 && (
                        <span className="absolute top-0.5 left-0.5 z-20 min-w-4 rounded-[5px] border-2 border-[#161820] bg-[#ffd624] px-0.5 text-center font-mono-code text-[9px] font-extrabold leading-3 text-[#161820]">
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
                        <span className="absolute bottom-0.5 left-0.5 z-20 font-mono-code text-[8px] font-extrabold text-[#ffd624] stud-text-stroke-sm">
                          R{rankInfo.rank}
                        </span>
                      ) : null}
                    </button>
                  )
                })
              })()}

              {/* Consumable Quick-Slots [1] Potion, [2] Food, [3] Oil */}
              {(() => {
                const potCount = snapshot.gridItems
                  .filter((it) => it.category === 'consumable' && it.healAmount > 0 && !it.templateId.includes('food'))
                  .reduce((s, it) => s + (it.qty || 1), 0)
                const foodCount = snapshot.gridItems
                  .filter((it) => it.templateId.includes('food'))
                  .reduce((s, it) => s + (it.qty || 1), 0)
                const oilCount = snapshot.gridItems
                  .filter((it) => it.templateId.includes('oil'))
                  .reduce((s, it) => s + (it.qty || 1), 0)
                const potCd = snapshot.potionCd || 0
                return (
                  <>
                    <button
                      type="button"
                      onClick={() => onUseHotbarSlot?.(1)}
                      disabled={potCd > 0.05 || potCount === 0}
                      title="HP Potion [1] (CD 3s)"
                      className={`stud-card relative overflow-hidden w-12 h-14 flex flex-col items-center justify-center cursor-pointer transition ${
                        potCount === 0 ? 'opacity-45 grayscale cursor-not-allowed' : 'hover:brightness-108 active:translate-y-[1px]'
                      }`}
                      style={{ background: 'linear-gradient(180deg, #f43f5e 0%, #9f1239 100%)' }}
                    >
                      <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                      <FlaskConical className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />
                      <span className="relative z-10 font-mono-code text-[9px] font-extrabold stud-text-stroke-sm mt-0.5">
                        {potCd > 0.05 ? `${potCd.toFixed(1)}s` : `x${potCount}`}
                      </span>
                      <span className="keycap absolute top-0.5 right-0.5 z-20">1</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onUseHotbarSlot?.(2)}
                      disabled={foodCount === 0}
                      title="Food Buff [2]"
                      className={`stud-card relative overflow-hidden w-12 h-14 flex flex-col items-center justify-center cursor-pointer transition ${
                        foodCount === 0 ? 'opacity-45 grayscale cursor-not-allowed' : 'hover:brightness-108 active:translate-y-[1px]'
                      }`}
                      style={{ background: 'linear-gradient(180deg, #f59e0b 0%, #b45309 100%)' }}
                    >
                      <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                      <Utensils className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />
                      <span className="relative z-10 font-mono-code text-[9px] font-extrabold stud-text-stroke-sm mt-0.5">
                        {snapshot.foodBuffTime > 0 ? `${Math.ceil(snapshot.foodBuffTime)}s` : `x${foodCount}`}
                      </span>
                      <span className="keycap absolute top-0.5 right-0.5 z-20">2</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onUseHotbarSlot?.(3)}
                      disabled={oilCount === 0}
                      title="Weapon Oil [3]"
                      className={`stud-card relative overflow-hidden w-12 h-14 flex flex-col items-center justify-center cursor-pointer transition ${
                        oilCount === 0 ? 'opacity-45 grayscale cursor-not-allowed' : 'hover:brightness-108 active:translate-y-[1px]'
                      }`}
                      style={{ background: 'linear-gradient(180deg, #9333ea 0%, #581c87 100%)' }}
                    >
                      <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                      <Droplet className="relative z-10 h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />
                      <span className="relative z-10 font-mono-code text-[9px] font-extrabold stud-text-stroke-sm mt-0.5">
                        {snapshot.oilBuffTime > 0 ? `${Math.ceil(snapshot.oilBuffTime)}s` : `x${oilCount}`}
                      </span>
                      <span className="keycap absolute top-0.5 right-0.5 z-20">3</span>
                    </button>
                  </>
                )
              })()}
            </>
          )}

          <div className={`${touchMode ? 'hidden md:block' : 'block'} h-9 w-[2px] bg-[#161820] mx-0.5`} />

          <button
            type="button"
            onPointerEnter={() => onPrefetchModal?.('inventory')}
            onClick={() => onOpenModal('inventory')}
            className="stud-card relative overflow-hidden w-14 h-14 flex flex-col items-center justify-center cursor-pointer hover:brightness-108 active:translate-y-[1px] transition"
            style={{ background: 'linear-gradient(180deg, #2ca4ff 0%, #006be6 100%)' }}
            title="กระเป๋า & อุปกรณ์ [I]"
          >
            <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
            <img
              src="/stud-ui/icons_ink/chest_ink.webp"
              alt=""
              draggable={false}
              className="relative z-10 w-7 h-7 object-contain pointer-events-none"
            />
            <span className="relative z-10 font-display text-[9.5px] font-extrabold stud-text-stroke-sm leading-none mt-0.5">
              กระเป๋า
            </span>
            <span
              className={`font-mono-code text-[8px] font-extrabold px-1 rounded-[4px] border-2 border-[#161820] text-white stud-text-stroke-sm absolute top-0.5 right-0.5 z-20 leading-tight ${
                packAlmostFull ? 'bg-[#ff3b5c] animate-pulse' : 'bg-[#ffd624]'
              }`}
              title={`ใช้พื้นที่กระเป๋า ${packUsedCells}/${TOTAL_CELLS} ช่อง`}
            >
              {packAlmostFull ? `${packUsedCells}/${TOTAL_CELLS}` : snapshot.gridItems.length}
            </span>
          </button>

          <button
            type="button"
            onPointerEnter={() => {
              if (snapshot.nearHome) onPrefetchModal?.('storage')
            }}
            onClick={() => (snapshot.nearHome ? onOpenModal('storage') : onRecallHome())}
            disabled={!snapshot.nearHome && recallCdSec > 0}
            className="stud-card relative overflow-hidden w-14 h-14 flex flex-col items-center justify-center cursor-pointer hover:brightness-108 active:translate-y-[1px] transition disabled:opacity-60"
            style={{
              background: snapshot.nearHome
                ? 'linear-gradient(180deg, #f59e0b 0%, #b45309 100%)'
                : 'linear-gradient(180deg, #10b981 0%, #047857 100%)',
            }}
            title={
              snapshot.nearHome
                ? 'เปิดคลังเก็บของที่บ้าน [V]'
                : 'วาร์ปกลับบ้าน Sunhaven เพื่อเก็บของ [H]'
            }
          >
            <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
            {snapshot.nearHome ? (
              <Warehouse className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />
            ) : (
              <Home className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />
            )}
            <span className="relative z-10 font-display text-[9px] font-extrabold stud-text-stroke-sm leading-none mt-0.5">
              {snapshot.nearHome
                ? 'คลังบ้าน'
                : recallCdSec > 0
                  ? `${recallCdSec}s`
                  : 'กลับบ้าน'}
            </span>
            <span className="keycap absolute top-0.5 right-0.5 z-20">
              {snapshot.nearHome ? 'V' : 'H'}
            </span>
          </button>

          <button
            type="button"
            onPointerEnter={() => onPrefetchModal?.('market')}
            onClick={() => onOpenModal('market')}
            className="stud-card relative overflow-hidden w-14 h-14 flex flex-col items-center justify-center cursor-pointer hover:brightness-108 active:translate-y-[1px] transition"
            style={{ background: 'linear-gradient(180deg, #ffd624 0%, #eb9e00 100%)' }}
            title="ร้านค้า KUB [B]"
          >
            <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
            <img
              src="/stud-ui/icons_ink/basket_ink.webp"
              alt=""
              draggable={false}
              className="relative z-10 w-7 h-7 object-contain pointer-events-none"
            />
            <span className="relative z-10 font-display text-[9.5px] font-extrabold stud-text-stroke-sm leading-none mt-0.5">
              ร้านค้า
            </span>
            <span className="keycap absolute top-0.5 right-0.5 z-20">B</span>
          </button>
        </div>
      </div>

      {/* Roblox-style Touch / iPad Dual-Thumb Controls */}
      {touchMode && !snapshot.activeModal && (
        <TouchControls
          snapshot={snapshot}
          scale={touchScale}
          onVirtualMove={(dx, dz) => onVirtualMove?.(dx, dz)}
          onVirtualSprint={(pressed) => onVirtualSprint?.(pressed)}
          onVirtualAttack={(pressed) => onVirtualAttack?.(pressed)}
          onVirtualAttackOnce={(dx, dz) => onVirtualAttackOnce?.(dx, dz)}
          onDash={onDash}
          onCastSkill={(slot) => onCastSkill?.(slot)}
          onHeavyAttack={() => onHeavyAttack?.()}
          onSkillAim={(dx, dz) => onSkillAim?.(dx, dz)}
          onInteract={() => onInteractPoi?.()}
        />
      )}

      {/* BOTTOM-RIGHT: Build / Patch Version Badge */}
      <VersionBadge
        compact={touchMode}
        className={touchMode ? 'absolute bottom-1 right-2.5 z-20' : 'absolute bottom-2.5 right-3 z-20'}
      />
    </div>
  )
}
