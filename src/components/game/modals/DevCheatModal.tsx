'use client'

import {
  Backpack,
  Check,
  Coins,
  Compass,
  Crown,
  Flame,
  Ghost,
  Hammer,
  HeartPulse,
  MapPin,
  PackagePlus,
  Search,
  Shield,
  Skull,
  Sparkles,
  Sun,
  Swords,
  Terminal,
  Zap,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ItemIcon } from '@/components/game/ItemIcon'
import { ModalFrame } from '@/components/game/modals/ModalFrame'
import { CLASSES, ITEM_TEMPLATES } from '@/game/data/catalog'
import { CLASS_ORDER, RARITY_STYLE } from '@/game/data/rarity'
import { ZONES } from '@/game/data/zones'
import { countUsedCells, TOTAL_CELLS } from '@/game/systems/tetris'
import type {
  ClassId,
  DevCheatFlags,
  EnemyType,
  GameUISnapshot,
  ItemCategory,
  Rarity,
} from '@/game/types'

type DevTab = 'hero' | 'items' | 'economy' | 'world'

interface DevCheatModalProps {
  open: boolean
  snapshot: GameUISnapshot
  onClose: () => void
  onToggleCheat: (key: keyof DevCheatFlags) => void
  onSetLevel: (level: number) => void
  onAddMastery: (delta: number) => void
  onAddStatPoints: (amount: number) => void
  onFullRestore: () => void
  onSwitchClass: (classId: ClassId) => void
  onAddGold: (amount: number) => void
  onAddAllMaterials: (amount: number) => void
  onUnlockAllWaystones: () => void
  onTeleportZone: (zoneId: number) => void
  onSpawnItem: (templateId: string, opts?: { rarity?: Rarity; plusLevel?: number }) => void
  onEquipMythicKit: () => void
  onSetWeaponPlus: (plusLevel: number) => void
  onSpawnEnemy: (type: EnemyType) => void
  onKillNearbyEnemies: () => void
  onOpenForgeAnywhere: () => void
}


const SPAWN_MOBS: Array<{ type: EnemyType; label: string; isBoss?: boolean }> = [
  { type: 'goblin', label: 'Goblin Scout' },
  { type: 'goblin_archer', label: 'Goblin Archer' },
  { type: 'forest_wolf', label: 'Forest Wolf' },
  { type: 'crystal_stalker', label: 'Crystal Stalker' },
  { type: 'blighted_knight', label: 'Blighted Knight' },
  { type: 'rootwoken_skeleton', label: 'Rootwoken Cryptling' },
  { type: 'stone_golem', label: 'Stone Golem' },
  { type: 'flame_drake', label: 'Flame Drake' },
  { type: 'warlord', label: 'Goblin Warlord', isBoss: true },
  { type: 'captain_dreadtide', label: 'Capt. Dreadtide', isBoss: true },
  { type: 'rootwoken_warden', label: 'Crypt Warden', isBoss: true },
  { type: 'pharaoh_colossus', label: 'Pharaoh Colossus', isBoss: true },
  { type: 'colossus', label: 'Obsidian Colossus', isBoss: true },
  { type: 'frostpeak_sovereign', label: 'Frost Sovereign', isBoss: true },
  { type: 'wyvern', label: 'Elder Wyvern', isBoss: true },
  { type: 'abyssal_stalker', label: 'Abyssal Stalker', isBoss: true },
]

const CATEGORIES: Array<{ id: 'all' | ItemCategory; label: string }> = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'weapon', label: 'อาวุธ' },
  { id: 'armor', label: 'ชุดเกราะ' },
  { id: 'offhand', label: 'มือซ้าย' },
  { id: 'accessory', label: 'เครื่องประดับ' },
  { id: 'consumable', label: 'ยา/อาหาร' },
  { id: 'goods', label: 'ของทั่วไป' },
]

export function DevCheatModal({
  open,
  snapshot,
  onClose,
  onToggleCheat,
  onSetLevel,
  onAddMastery,
  onAddStatPoints,
  onFullRestore,
  onSwitchClass,
  onAddGold,
  onAddAllMaterials,
  onUnlockAllWaystones,
  onTeleportZone,
  onSpawnItem,
  onEquipMythicKit,
  onSetWeaponPlus,
  onSpawnEnemy,
  onKillNearbyEnemies,
  onOpenForgeAnywhere,
}: DevCheatModalProps) {
  const [tab, setTab] = useState<DevTab>('hero')
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState<'all' | ItemCategory>('all')
  const [rarityOverride, setRarityOverride] = useState<'default' | Rarity>('default')
  const [plusOverride, setPlusOverride] = useState<number>(0)
  const [spawnFlash, setSpawnFlash] = useState<Record<string, number>>({})
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'warn'; id: number } | null>(null)
  const flashTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const usedCells = useMemo(() => countUsedCells(snapshot.gridItems), [snapshot.gridItems])
  const bagFull = usedCells >= TOTAL_CELLS

  useEffect(() => {
    const timers = flashTimersRef.current
    return () => {
      Object.values(timers).forEach(clearTimeout)
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  const showToast = (text: string, tone: 'ok' | 'warn' = 'ok') => {
    setToast({ text, tone, id: Date.now() })
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), 1800)
  }

  const handleSpawnClick = (tplId: string, name: string, hasSlot: boolean) => {
    const prevCount = snapshot.gridItems.length
    onSpawnItem(tplId, {
      rarity: rarityOverride === 'default' ? undefined : rarityOverride,
      plusLevel: plusOverride > 0 ? plusOverride : undefined,
    })
    if (bagFull && prevCount >= snapshot.gridItems.length) {
      showToast(`กระเป๋าเต็ม (${usedCells}/${TOTAL_CELLS} ช่อง) เคลียร์ช่องก่อนเสก!`, 'warn')
      return
    }
    setSpawnFlash((prev) => ({ ...prev, [tplId]: (prev[tplId] ?? 0) + 1 }))
    if (flashTimersRef.current[tplId]) clearTimeout(flashTimersRef.current[tplId])
    flashTimersRef.current[tplId] = setTimeout(() => {
      setSpawnFlash((prev) => {
        const next = { ...prev }
        delete next[tplId]
        return next
      })
    }, 1100)
    const plusText = plusOverride > 0 && hasSlot ? ` +${plusOverride}` : ''
    showToast(`เพิ่ม ${name}${plusText} เข้ากระเป๋าแล้ว`, 'ok')
  }

  const allTemplates = useMemo(() => Object.values(ITEM_TEMPLATES), [])
  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allTemplates
      .filter((t) => (catFilter === 'all' ? true : t.category === catFilter))
      .filter((t) =>
        q.length === 0
          ? true
          : t.name.toLowerCase().includes(q) || t.templateId.toLowerCase().includes(q),
      )
      .slice(0, 60)
  }, [allTemplates, catFilter, search])

  const cheats = snapshot.devCheats

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="DEV SANDBOX & CHEATS"
      subtitle={`ทดสอบระบบ เลเวล ไอเทม อาชีพ และสกิลได้ทันที • กดปุ่ม [\`] หรือ [F9] เพื่อเปิด/ปิด`}
      icon={<Terminal className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />}
      headerGradient="linear-gradient(180deg, #ff8a24 0%, #c81058 100%)"
      maxWidthClass="max-w-4xl"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3 sm:p-4">
        {/* Live Status Strip */}
        <div className="rpg-frame flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-display font-extrabold text-amber-300 stud-text-stroke-sm">
              {CLASSES[snapshot.classId].name} LV.{snapshot.level}
              {snapshot.masteryLevel > 0 ? ` (M.${snapshot.masteryLevel})` : ''}
            </span>
            <span className="font-mono-code text-slate-300">
              HP {snapshot.hp}/{snapshot.maxHp}
            </span>
            <span className="font-mono-code text-amber-300">
              {snapshot.gold.toLocaleString()} G
            </span>
            <span className="font-mono-code text-sky-300">
              Zone {snapshot.currentZone.id}: {snapshot.currentZone.name}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {cheats.godMode && (
              <span className="rounded border-2 border-[#161820] bg-emerald-600 px-1.5 py-0.5 font-display text-[10px] font-extrabold text-white">
                GOD
              </span>
            )}
            {cheats.noCooldown && (
              <span className="rounded border-2 border-[#161820] bg-sky-600 px-1.5 py-0.5 font-display text-[10px] font-extrabold text-white">
                NO-CD
              </span>
            )}
            {cheats.oneHitKill && (
              <span className="rounded border-2 border-[#161820] bg-rose-600 px-1.5 py-0.5 font-display text-[10px] font-extrabold text-white">
                1-HIT
              </span>
            )}
            {cheats.skillsInTown && (
              <span className="rounded border-2 border-[#161820] bg-purple-600 px-1.5 py-0.5 font-display text-[10px] font-extrabold text-white">
                TOWN-SKILLS
              </span>
            )}
            {cheats.ghostMode && (
              <span className="rounded border-2 border-[#161820] bg-cyan-600 px-1.5 py-0.5 font-display text-[10px] font-extrabold text-white">
                GHOST
              </span>
            )}
            {cheats.revealMap && (
              <span className="rounded border-2 border-[#161820] bg-amber-500 px-1.5 py-0.5 font-display text-[10px] font-extrabold text-white">
                FULL-MAP
              </span>
            )}
          </div>
        </div>

        {/* Stud Tab Bar */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => setTab('hero')}
            className={`stud-btn ${tab === 'hero' ? 'stud-btn-orange' : 'stud-btn-slate'} inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-extrabold stud-text-stroke-sm`}
          >
            <Zap className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
            <span>ตัวละคร & สู้</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('items')}
            className={`stud-btn ${tab === 'items' ? 'stud-btn-gold' : 'stud-btn-slate'} inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-extrabold stud-text-stroke-sm`}
          >
            <Backpack className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
            <span>ไอเทม & อัปเกรด</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('economy')}
            className={`stud-btn ${tab === 'economy' ? 'stud-btn-green' : 'stud-btn-slate'} inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-extrabold stud-text-stroke-sm`}
          >
            <Coins className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
            <span>เงิน & วัตถุดิบ</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('world')}
            className={`stud-btn ${tab === 'world' ? 'stud-btn-blue' : 'stud-btn-slate'} inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-extrabold stud-text-stroke-sm`}
          >
            <Compass className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
            <span>วาร์ป & มอน/บอส</span>
          </button>
        </div>

        {/* Scrollable Tab Content */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
          {tab === 'hero' && (
            <>
              {/* Combat Toggles */}
              <section className="rpg-frame p-3">
                <h2 className="mb-2 font-display text-xs font-extrabold uppercase tracking-wider text-amber-300 stud-text-stroke-sm">
                  Combat Toggles (เปิด/ปิดโหมดทดสอบ)
                </h2>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => onToggleCheat('godMode')}
                    className={`stud-btn ${cheats.godMode ? 'stud-btn-green' : 'stud-btn-slate'} flex items-center justify-between px-3 py-2 text-xs font-extrabold stud-text-stroke-sm`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Shield className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
                      God Mode (อมตะไม่เสียเลือด)
                    </span>
                    <span className="font-mono-code">{cheats.godMode ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleCheat('noCooldown')}
                    className={`stud-btn ${cheats.noCooldown ? 'stud-btn-blue' : 'stud-btn-slate'} flex items-center justify-between px-3 py-2 text-xs font-extrabold stud-text-stroke-sm`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Zap className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
                      No Cooldown & ไร้ขีดจำกัด Resource
                    </span>
                    <span className="font-mono-code">{cheats.noCooldown ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleCheat('oneHitKill')}
                    className={`stud-btn ${cheats.oneHitKill ? 'stud-btn-pink' : 'stud-btn-slate'} flex items-center justify-between px-3 py-2 text-xs font-extrabold stud-text-stroke-sm`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Skull className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
                      One-Hit Kill (99,999 DMG)
                    </span>
                    <span className="font-mono-code">{cheats.oneHitKill ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleCheat('skillsInTown')}
                    className={`stud-btn ${cheats.skillsInTown ? 'stud-btn-orange' : 'stud-btn-slate'} flex items-center justify-between px-3 py-2 text-xs font-extrabold stud-text-stroke-sm`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Flame className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
                      กดสกิล Q/E/R ในเมืองได้ (เทสต์ VFX)
                    </span>
                    <span className="font-mono-code">{cheats.skillsInTown ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleCheat('ghostMode')}
                    className={`stud-btn ${cheats.ghostMode ? 'stud-btn-blue' : 'stud-btn-slate'} flex items-center justify-between px-3 py-2 text-xs font-extrabold stud-text-stroke-sm`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Ghost className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
                      Ghost / Fly Mode บินทะลุ [G] (Space ขึ้น · X/Z ลง · Shift เร่ง)
                    </span>
                    <span className="font-mono-code">{cheats.ghostMode ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleCheat('revealMap')}
                    className={`stud-btn ${cheats.revealMap ? 'stud-btn-gold' : 'stud-btn-slate'} flex items-center justify-between px-3 py-2 text-xs font-extrabold stud-text-stroke-sm`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Sun className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
                      เปิดแมพสว่างทั้งโลก [L] (ปิดหมอกชั่วคราว ไม่ทับเซฟ)
                    </span>
                    <span className="font-mono-code">{cheats.revealMap ? 'ON' : 'OFF'}</span>
                  </button>
                </div>
              </section>

              {/* Level & Stats */}
              <section className="rpg-frame p-3">
                <h2 className="mb-2 font-display text-xs font-extrabold uppercase tracking-wider text-amber-300 stud-text-stroke-sm">
                  Level & Progression Jump
                </h2>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onSetLevel(snapshot.level + 1)}
                    className="stud-btn stud-btn-gold px-2.5 py-1.5 text-xs font-extrabold stud-text-stroke-sm"
                  >
                    +1 Lv
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetLevel(snapshot.level + 5)}
                    className="stud-btn stud-btn-gold px-2.5 py-1.5 text-xs font-extrabold stud-text-stroke-sm"
                  >
                    +5 Lv
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetLevel(5)}
                    className="stud-btn stud-btn-blue px-2.5 py-1.5 text-xs font-extrabold stud-text-stroke-sm"
                  >
                    Lv.5 (ปลด E)
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetLevel(10)}
                    className="stud-btn stud-btn-blue px-2.5 py-1.5 text-xs font-extrabold stud-text-stroke-sm"
                  >
                    Lv.10 (ปลด R & Rift)
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetLevel(20)}
                    className="stud-btn stud-btn-blue px-2.5 py-1.5 text-xs font-extrabold stud-text-stroke-sm"
                  >
                    Lv.20 (Rank 2)
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetLevel(35)}
                    className="stud-btn stud-btn-blue px-2.5 py-1.5 text-xs font-extrabold stud-text-stroke-sm"
                  >
                    Lv.35 (Rank 3)
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetLevel(50)}
                    className="stud-btn stud-btn-orange px-2.5 py-1.5 text-xs font-extrabold stud-text-stroke-sm"
                  >
                    MAX Lv.50
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddMastery(5)}
                    className="stud-btn stud-btn-pink px-2.5 py-1.5 text-xs font-extrabold stud-text-stroke-sm"
                  >
                    +5 Mastery
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddStatPoints(50)}
                    className="stud-btn stud-btn-green px-2.5 py-1.5 text-xs font-extrabold stud-text-stroke-sm"
                  >
                    +50 Stat Pts
                  </button>
                  <button
                    type="button"
                    onClick={onFullRestore}
                    className="stud-btn stud-btn-green inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-extrabold stud-text-stroke-sm"
                  >
                    <HeartPulse className="h-3.5 w-3.5 text-white drop-shadow-[0_2px_0_#161820]" />
                    Full Heal & Reset CD
                  </button>
                </div>
              </section>

              {/* Instant Class Switcher */}
              <section className="rpg-frame p-3">
                <h2 className="mb-2 font-display text-xs font-extrabold uppercase tracking-wider text-amber-300 stud-text-stroke-sm">
                  Instant Class Switch (สลับอาชีพทันที + สวมอาวุธตรงสาย)
                </h2>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {CLASS_ORDER.map((cid) => {
                    const c = CLASSES[cid]
                    const active = snapshot.classId === cid
                    return (
                      <button
                        key={cid}
                        type="button"
                        onClick={() => onSwitchClass(cid)}
                        className={`stud-btn ${active ? 'stud-btn-gold' : 'stud-btn-slate'} flex flex-col items-center px-2 py-2 text-center`}
                      >
                        <span className="font-display text-xs font-extrabold stud-text-stroke-sm">
                          {c.name}
                        </span>
                        <span className="text-[10px] font-bold text-slate-200">{c.thTitle}</span>
                      </button>
                    )
                  })}
                </div>
              </section>
            </>
          )}

          {tab === 'items' && (
            <>
              {/* Quick Gear & Weapon Aura */}
              <section className="rpg-frame p-3">
                <h2 className="mb-2 font-display text-xs font-extrabold uppercase tracking-wider text-amber-300 stud-text-stroke-sm">
                  Quick Gear & Weapon Aura (+7 / +10 / +12 / +15)
                </h2>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={onEquipMythicKit}
                    className="stud-btn stud-btn-gold inline-flex items-center gap-1.5 px-3 py-2 text-xs font-extrabold stud-text-stroke-sm"
                  >
                    <Crown className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
                    สวมชุด Mythic +15 ครบเซ็ต ({CLASSES[snapshot.classId].name})
                  </button>
                  {[7, 10, 12, 15].map((lv) => (
                    <button
                      key={lv}
                      type="button"
                      onClick={() => onSetWeaponPlus(lv)}
                      className="stud-btn stud-btn-pink inline-flex items-center gap-1 px-2.5 py-2 text-xs font-extrabold stud-text-stroke-sm"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-white drop-shadow-[0_2px_0_#161820]" />
                      อาวุธ +{lv}
                    </button>
                  ))}
                </div>
              </section>

              {/* Full Item Spawner */}
              <section className="rpg-frame space-y-2.5 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-xs font-extrabold uppercase tracking-wider text-amber-300 stud-text-stroke-sm">
                      Item Spawner (คลิกเพื่อเสกเข้ากระเป๋า)
                    </h2>
                    <span
                      className={`rounded border-2 border-[#161820] px-1.5 py-0.5 font-mono-code text-[10px] font-extrabold ${
                        bagFull
                          ? 'bg-rose-600 text-white'
                          : usedCells >= TOTAL_CELLS - 6
                            ? 'bg-amber-500 text-[#161820]'
                            : 'bg-[#1b202d] text-emerald-300'
                      }`}
                    >
                      กระเป๋า {usedCells}/{TOTAL_CELLS}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label="Rarity override"
                      value={rarityOverride}
                      onChange={(e) => setRarityOverride(e.target.value as 'default' | Rarity)}
                      className="rounded border-2 border-[#161820] bg-[#1b202d] px-2 py-1 text-xs font-bold text-white"
                    >
                      <option value="default">Rarity: เดิม</option>
                      <option value="rare">Rare</option>
                      <option value="epic">Epic</option>
                      <option value="mythic">Mythic</option>
                    </select>
                    <select
                      aria-label="Plus level override"
                      value={plusOverride}
                      onChange={(e) => setPlusOverride(Number(e.target.value))}
                      className="rounded border-2 border-[#161820] bg-[#1b202d] px-2 py-1 font-mono-code text-xs font-bold text-white"
                    >
                      <option value={0}>+0</option>
                      <option value={7}>+7</option>
                      <option value={10}>+10</option>
                      <option value={12}>+12</option>
                      <option value={15}>+15</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="ค้นหาชื่อไอเทม หรือ templateId..."
                      className="w-full rounded border-2 border-[#161820] bg-[#141720] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {CATEGORIES.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCatFilter(c.id)}
                        className={`stud-btn ${catFilter === c.id ? 'stud-btn-blue' : 'stud-btn-slate'} px-2 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid max-h-[280px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 md:grid-cols-3">
                  {filteredItems.map((tpl) => {
                    const rar = rarityOverride === 'default' ? tpl.rarity : rarityOverride
                    const rStyle = RARITY_STYLE[rar]
                    const showPlus = plusOverride > 0 && Boolean(tpl.slot)
                    const addedCount = spawnFlash[tpl.templateId] ?? 0
                    const isAdded = addedCount > 0
                    return (
                      <button
                        key={tpl.templateId}
                        type="button"
                        onClick={() => handleSpawnClick(tpl.templateId, tpl.name, Boolean(tpl.slot))}
                        className={`rpg-slot relative flex items-center gap-2.5 overflow-hidden p-2 text-left transition-all duration-150 active:scale-[0.96] hover:brightness-110 ${
                          isAdded
                            ? 'ring-2 ring-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.45)]'
                            : ''
                        }`}
                      >
                        <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-15" />
                        {isAdded && (
                          <div className="pointer-events-none absolute inset-0 bg-emerald-400/15" />
                        )}
                        <div
                          className="stud-card relative z-10 flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden"
                          style={{ background: rStyle.studBg }}
                        >
                          <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                          {showPlus && (
                            <span className="pointer-events-none absolute right-0.5 top-0.5 z-20 rounded-[4px] border border-[#161820] bg-[#ffd624] px-1 font-mono-code text-[9px] font-extrabold leading-tight text-white stud-text-stroke-sm">
                              +{plusOverride}
                            </span>
                          )}
                          <ItemIcon
                            item={tpl}
                            showBurst
                            imgClassName="relative z-10 h-8 w-8 object-contain pointer-events-none"
                            emojiClassName="relative z-10 text-lg leading-none pointer-events-none"
                          />
                        </div>
                        <div className="relative z-10 min-w-0 flex-1">
                          <div
                            className="truncate font-display text-xs font-extrabold stud-text-stroke-sm"
                            style={{ color: rStyle.hex }}
                          >
                            {tpl.name}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <span
                              className="rounded border border-[#161820] px-1 py-0.2 font-display text-[9px] font-extrabold uppercase text-white stud-text-stroke-sm"
                              style={{ background: rStyle.studBadgeBg }}
                            >
                              {rStyle.label}
                            </span>
                            <span className="truncate font-mono-code text-[10px] text-slate-400">
                              {tpl.category}
                            </span>
                          </div>
                        </div>
                        {isAdded ? (
                          <span className="relative z-10 inline-flex shrink-0 items-center gap-0.5 rounded-md border-2 border-[#161820] bg-emerald-500 px-1.5 py-0.5 font-mono-code text-[10px] font-extrabold text-white shadow-[0_2px_0_#161820] stud-text-stroke-sm">
                            <Check className="h-3 w-3 text-white" />
                            +{addedCount}
                          </span>
                        ) : (
                          <PackagePlus className="relative z-10 h-4 w-4 shrink-0 text-emerald-400 drop-shadow-[0_2px_0_#161820]" />
                        )}
                      </button>
                    )
                  })}
                </div>
              </section>
            </>
          )}

          {tab === 'economy' && (
            <section className="rpg-frame space-y-3 p-3">
              <h2 className="font-display text-xs font-extrabold uppercase tracking-wider text-amber-300 stud-text-stroke-sm">
                Gold, Materials & Utilities
              </h2>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => onAddGold(10_000)}
                  className="stud-btn stud-btn-gold inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-extrabold stud-text-stroke-sm"
                >
                  <Coins className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
                  +10,000 Gold
                </button>
                <button
                  type="button"
                  onClick={() => onAddGold(100_000)}
                  className="stud-btn stud-btn-gold inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-extrabold stud-text-stroke-sm"
                >
                  <Coins className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
                  +100,000 Gold
                </button>
                <button
                  type="button"
                  onClick={() => onAddAllMaterials(99)}
                  className="stud-btn stud-btn-green inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-extrabold stud-text-stroke-sm"
                >
                  <PackagePlus className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
                  +99 วัตถุดิบทั้งหมด (ครบ 22 ชนิด)
                </button>
                <button
                  type="button"
                  onClick={() => onAddAllMaterials(999)}
                  className="stud-btn stud-btn-green inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-extrabold stud-text-stroke-sm"
                >
                  <PackagePlus className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
                  +999 วัตถุดิบทั้งหมด (ตีบวก/คราฟต์ได้ไม่อั้น)
                </button>
                <button
                  type="button"
                  onClick={onUnlockAllWaystones}
                  className="stud-btn stud-btn-blue inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-extrabold stud-text-stroke-sm"
                >
                  <MapPin className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
                  ปลดล็อก Waystone ครบทุกโซน
                </button>
                <button
                  type="button"
                  onClick={onOpenForgeAnywhere}
                  className="stud-btn stud-btn-orange inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-extrabold stud-text-stroke-sm"
                >
                  <Hammer className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
                  เปิดโรงตีเหล็ก (Forge) จากที่ไหนก็ได้
                </button>
              </div>
            </section>
          )}

          {tab === 'world' && (
            <>
              {/* Instant Zone Teleport */}
              <section className="rpg-frame p-3">
                <h2 className="mb-2 font-display text-xs font-extrabold uppercase tracking-wider text-amber-300 stud-text-stroke-sm">
                  Instant Zone Teleport (วาร์ปฟรีทุกโซน)
                </h2>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
                  {ZONES.map((z) => (
                    <button
                      key={z.id}
                      type="button"
                      onClick={() => onTeleportZone(z.id)}
                      className={`stud-btn ${snapshot.currentZone.id === z.id ? 'stud-btn-gold' : 'stud-btn-blue'} flex flex-col items-start px-3 py-2 text-left`}
                    >
                      <span className="font-display text-xs font-extrabold stud-text-stroke-sm">
                        Z{z.id}: {z.name}
                      </span>
                      <span className="text-[10px] font-bold text-slate-100 opacity-90">
                        {z.tier} • {z.th}
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              {/* Spawn Enemies / Bosses */}
              <section className="rpg-frame p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-xs font-extrabold uppercase tracking-wider text-amber-300 stud-text-stroke-sm">
                    Spawn Monster / Boss (เสกหน้าตัวละคร 8.5u)
                  </h2>
                  <button
                    type="button"
                    onClick={onKillNearbyEnemies}
                    className="stud-btn stud-btn-pink inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-extrabold stud-text-stroke-sm"
                  >
                    <Skull className="h-3.5 w-3.5 text-white drop-shadow-[0_2px_0_#161820]" />
                    กวาดมอนรอบตัว (35u)
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                  {SPAWN_MOBS.map((m) => (
                    <button
                      key={m.type}
                      type="button"
                      onClick={() => onSpawnEnemy(m.type)}
                      className={`stud-btn ${m.isBoss ? 'stud-btn-orange' : 'stud-btn-slate'} inline-flex items-center justify-center gap-1.5 px-2 py-2 text-[11px] font-extrabold stud-text-stroke-sm`}
                    >
                      {m.isBoss ? (
                        <Crown className="h-3.5 w-3.5 shrink-0 text-white drop-shadow-[0_2px_0_#161820]" />
                      ) : (
                        <Swords className="h-3.5 w-3.5 shrink-0 text-white drop-shadow-[0_2px_0_#161820]" />
                      )}
                      <span className="truncate">{m.label}</span>
                    </button>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>

        {/* Live Action Toast inside Modal */}
        {toast && (
          <div
            key={toast.id}
            className={`fade-up flex shrink-0 items-center justify-between rounded-lg border-[3px] border-[#161820] px-3 py-1.5 shadow-[0_3px_0_#161820] ${
              toast.tone === 'warn'
                ? 'bg-gradient-to-b from-[#ff5277] to-[#be123c]'
                : 'bg-gradient-to-b from-[#3df24c] to-[#12ab22]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 font-display text-xs font-extrabold text-white stud-text-stroke-sm">
              <Check className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />
              {toast.text}
            </span>
            <span className="font-mono-code text-[10px] font-extrabold text-white stud-text-stroke-sm">
              กระเป๋า {usedCells}/{TOTAL_CELLS}
            </span>
          </div>
        )}
      </div>
    </ModalFrame>
  )
}
