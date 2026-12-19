'use client'

import { ChevronDown, ChevronUp, ExternalLink, Flame, Hammer, Lock, RefreshCw, ShieldCheck, Sparkles, Swords, Wrench } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ItemIcon } from '@/components/game/ItemIcon'
import { hasClassWeaponMastery, WEAPON_ARCHETYPE_META } from '@/game/combat/DamageFormula'
import { ITEM_TEMPLATES } from '@/game/data/catalog'
import { RARITY_STYLE } from '@/game/data/rarity'
import { FORGE_RECIPES } from '@/game/data/recipes'
import { calcRepairAllCost, getEnhanceRule, MAX_ENHANCE_LEVEL } from '@/game/economy/EnhancementSystem'
import {
  canAwakenWithFodder,
  canImbueEssenceOnItem,
  ESSENCE_EXTRACT_COST,
  ESSENCE_IMBUE_COST,
  getAwakeningCost,
  getExtractableT3Affixes,
  MAX_AWAKENING_STARS,
} from '@/game/economy/ItemUtilitySystem'
import {
  ALLOY_SMELT_RECIPES,
  canForgeModularWeapon,
  CORE_IMPLICIT_SPECS,
  FORGE_MASTERY_MAX_LEVEL,
  getMasteryPerks,
  getMasteryXpNext,
  getMaxSmeltCount,
  getWeaponEvolutionPlan,
  MODULAR_TIER_META,
  type CatalystKey,
  type ModularForgeInput,
  type OreBoostKey,
} from '@/game/engine/ForgingController'
import { getMaterialBreakdown } from '@/game/systems/materialLedger'
import type {
  AlloyKey,
  CraftedCoreKey,
  EquipmentSlotId,
  ForgeArchetype,
  ForgeRecipe,
  GameUISnapshot,
  ItemInstance,
  MaterialKey,
} from '@/game/types'
import type { LastTxRecord } from '@/hooks/useKubWallet'
import type { OwnedOnChainRelic } from '@/hooks/useVerdantContracts'
import { ModalFrame } from './ModalFrame'

interface ForgeOnChainProps {
  contractsReady: boolean
  isConnectedOnChain: boolean
  myRelics: OwnedOnChainRelic[]
  busyLabel: string | null
  errorMessage: string | null
  lastTx: LastTxRecord | null
  onEnhanceNft: (tokenId: string, name: string) => Promise<LastTxRecord | null>
}

interface ForgeModalProps {
  open: boolean
  snapshot: GameUISnapshot
  onChainForge?: ForgeOnChainProps
  onClose: () => void
  onEnhance: () => void
  onEnhanceSlot?: (slotId: EquipmentSlotId, useProtection: boolean) => void
  onRepairAll?: () => void
  onReforgeItem?: (itemUid: string, lockedAffixIndex?: number) => void
  onCorruptItem?: (itemUid: string) => void
  onSynthesizeCards?: (cardUids: string[]) => void
  onAwakenGear?: (targetUid: string, fodderUid: string) => void
  onExtractEssence?: (itemUid: string, affixIdx: number) => void
  onImbueEssence?: (targetUid: string, essenceId: string, replaceIdx: number) => void
  onSmeltAlloy?: (alloyKey: AlloyKey, count: number) => void
  onForgeModular?: (input: ModularForgeInput) => void
  onEvolveWeapon?: (archetype: ForgeArchetype, targetTier: 2 | 3 | 4 | 5) => void
  onCraft: (recipeId: string) => void
}

const RECIPE_TEMPLATE_MAP: Record<string, string> = {
  craft_seal: 'mat_seal',
  craft_elven_bow: 'wpn_elven_bow',
  craft_mythril_bow: 'wpn_mythril_bow',
  craft_dragon_bow: 'wpn_dragon_bow',
}

function recipeToIconItem(recipe: ForgeRecipe): Partial<ItemInstance> {
  if (recipe.type === 'seal') {
    return {
      templateId: 'mat_seal',
      matKey: 'seal',
      name: recipe.name,
      rarity: recipe.rarity,
      icon: '🔑',
    }
  }
  const tplId = recipe.templateId || RECIPE_TEMPLATE_MAP[recipe.id]
  const tpl = tplId ? ITEM_TEMPLATES[tplId] : undefined
  if (tpl) {
    return {
      templateId: tpl.templateId,
      name: recipe.name,
      rarity: recipe.rarity,
      icon: tpl.icon,
      iconUrl: tpl.iconUrl,
      weaponModel: tpl.weaponModel,
      offhandModel: tpl.offhandModel,
      meshKey: tpl.meshKey,
    }
  }
  return { name: recipe.name, rarity: recipe.rarity, icon: '⚔️' }
}

function relicToIconItem(relic: OwnedOnChainRelic): Partial<ItemInstance> {
  const clean = relic.name
    .replace(/\s*\[[^\]]+\]\s*/g, ' ')
    .replace(/\s*\+\d+\s*$/, '')
    .trim()
    .toLowerCase()
  const aliasMap: Array<[string, string]> = [
    ['elven recurve bow', 'wpn_elven_bow'],
    ['mythril stormbow', 'wpn_mythril_bow'],
    ['sunforged dragonbow', 'wpn_dragon_bow'],
  ]
  for (const [alias, tplId] of aliasMap) {
    if (clean === alias || clean.startsWith(alias)) {
      const tpl = ITEM_TEMPLATES[tplId]
      if (tpl) {
        return {
          templateId: tpl.templateId,
          name: relic.name,
          rarity: relic.rarity,
          icon: tpl.icon,
          iconUrl: tpl.iconUrl,
          plus: relic.plusLevel,
        }
      }
    }
  }
  const all = Object.values(ITEM_TEMPLATES)
  const match =
    all.find((t) => t.name.toLowerCase() === clean || clean.startsWith(t.name.toLowerCase())) ||
    (clean.includes('bow')
      ? all.find((t) => t.weaponModel === 'bow' && t.rarity === relic.rarity) ||
        all.find((t) => t.weaponModel === 'bow')
      : undefined)
  if (match) {
    return {
      templateId: match.templateId,
      name: relic.name,
      rarity: relic.rarity,
      icon: match.icon,
      iconUrl: match.iconUrl,
      plus: relic.plusLevel,
    }
  }
  return { name: relic.name, rarity: relic.rarity, icon: '⚔️', plus: relic.plusLevel }
}

function CostChip({
  label,
  need,
  have,
  bag,
  vault,
}: {
  label: string
  need: number
  have: number
  bag?: number
  vault?: number
}) {
  const ok = have >= need
  const tip =
    bag !== undefined && vault !== undefined ? `เป้ ${bag} · คลัง ${vault} (รวม ${have})` : `มี ${have}`
  return (
    <span
      title={tip}
      className={`px-2 py-0.5 rounded-[5px] border-2 border-[#161820] font-mono-code text-[10px] font-extrabold ${
        ok ? 'bg-[#1e232e] text-[#cfd7e8]' : 'bg-[#3a1620] text-[#ff8aa1]'
      }`}
    >
      {label} {need}
    </span>
  )
}

export function ForgeModal({
  open,
  snapshot,
  onChainForge,
  onClose,
  onEnhance,
  onEnhanceSlot,
  onRepairAll,
  onReforgeItem,
  onCorruptItem,
  onSynthesizeCards,
  onAwakenGear,
  onExtractEssence,
  onImbueEssence,
  onSmeltAlloy,
  onForgeModular,
  onEvolveWeapon,
  onCraft,
}: ForgeModalProps) {
  const [activeTab, setActiveTab] = useState<'smelt' | 'artisan' | 'enhance'>('artisan')
  const [forgingKey, setForgingKey] = useState<string | null>(null)
  const [selectedSlot, setSelectedSlot] = useState<EquipmentSlotId>('weapon')
  const [useProtection, setUseProtection] = useState(false)
  const [lockedAffixIdx, setLockedAffixIdx] = useState<number | null>(null)
  const [synthPicked, setSynthPicked] = useState<string[]>([])
  const [craftFilter, setCraftFilter] = useState<'all' | 'my_class' | 'weapon' | 'armor' | 'utility'>('armor')
  const [showClassicRecipes, setShowClassicRecipes] = useState(false)

  // Modular Artisan Forge 2.0 state
  const [modArchetype, setModArchetype] = useState<ForgeArchetype>('blade')
  const [modTier, setModTier] = useState<1 | 2 | 3 | 4 | 5>(1)
  const [modOreBoost, setModOreBoost] = useState<OreBoostKey>('none')
  const [modCore, setModCore] = useState<CraftedCoreKey | null>('coral')
  const [modCatalyst, setModCatalyst] = useState<CatalystKey>('none')

  const filteredRecipes = useMemo(() => {
    return FORGE_RECIPES.filter((r) => {
      if (craftFilter === 'all') return true
      const tpl = r.templateId ? ITEM_TEMPLATES[r.templateId] : undefined
      if (craftFilter === 'my_class') {
        if (tpl?.slot === 'weapon') return hasClassWeaponMastery(snapshot.classId, tpl)
        return r.classId === snapshot.classId
      }
      if (craftFilter === 'weapon') return r.type === 'weapon' || tpl?.slot === 'weapon'
      if (craftFilter === 'armor') {
        return tpl?.slot === 'head' || tpl?.slot === 'body' || tpl?.slot === 'cloak' || tpl?.slot === 'offhand' || tpl?.slot === 'accessory'
      }
      return r.type === 'seal' || r.type === 'material' || r.type === 'consumable'
    })
  }, [craftFilter, snapshot.classId])
  const forgeTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (forgeTimerRef.current !== null) window.clearTimeout(forgeTimerRef.current)
    }
  }, [])

  const runWithForgeAnim = (key: string, fn: () => void, durationMs = 380) => {
    if (forgingKey) return
    setForgingKey(key)
    forgeTimerRef.current = window.setTimeout(() => {
      forgeTimerRef.current = null
      setForgingKey(null)
      fn()
    }, durationMs)
  }

  const targetItem = snapshot.equipment[selectedSlot]
  const equippedStyle = RARITY_STYLE[targetItem?.rarity || 'common'] || RARITY_STYLE.common
  const enhRule = targetItem ? getEnhanceRule(targetItem.plus || 0) : null
  const maxEnhanced = !targetItem || (targetItem.plus || 0) >= MAX_ENHANCE_LEVEL
  const repairCost = calcRepairAllCost(Object.values(snapshot.equipment))
  const protCount =
    enhRule?.protectionMat ? snapshot.mats[enhRule.protectionMat] || 0 : 0
  const canEnhance =
    Boolean(targetItem && enhRule) &&
    snapshot.mats.iron >= (enhRule?.ironCost ?? 0) &&
    snapshot.gold >= (enhRule?.goldCost ?? 0) &&
    snapshot.mats.arcaneDust >= (enhRule?.dustCost ?? 0) &&
    (!useProtection || !enhRule?.protectionMat || protCount > 0)

  const pouchCards = [
    { label: 'Gold', value: `${snapshot.gold.toLocaleString()} G`, icon: '/stud-ui/icons_ink/gold_coin.svg', color: 'text-[#ffd624]' },
    { label: 'Timber', value: String(snapshot.mats.wood), icon: '/stud-ui/icons_ink/torch_ink.webp', color: 'text-[#ffa629]' },
    { label: 'Iron', value: String(snapshot.mats.iron), icon: '/stud-ui/icons_ink/gear_ink.webp', color: 'text-[#e2e8f0]' },
    { label: 'Rune', value: String(snapshot.mats.rune), icon: '/stud-ui/icons_ink/orb_ink.webp', color: 'text-[#60a5fa]' },
    { label: 'Mythril', value: String(snapshot.mats.mythril), icon: '/stud-ui/icons_ink/orb_ink.webp', color: 'text-[#93c5fd]' },
    { label: 'Core', value: String(snapshot.mats.core), icon: '/stud-ui/icons_ink/chest_ink.webp', color: 'text-[#ff8aa1]' },
    { label: 'Dust', value: String(snapshot.mats.arcaneDust), icon: '/stud-ui/icons_ink/orb_ink.webp', color: 'text-[#c084fc]' },
    { label: 'Rift Key', value: String(snapshot.mats.riftKey), icon: '/stud-ui/icons_ink/key_ink.webp', color: 'text-[#e879f9]' },
  ]

  const modInput: ModularForgeInput = {
    archetype: modArchetype,
    tier: modTier,
    oreBoost: modOreBoost,
    coreKey: modTier === 1 && !modCore ? null : modCore,
    catalyst: modCatalyst,
  }
  const modCheck = canForgeModularWeapon(snapshot as unknown as import('@/game/types').GameState, modInput)
  const modMeta = MODULAR_TIER_META[modTier]
  const masteryEntry = snapshot.forgeMastery?.[modArchetype] ?? { level: 1, xp: 0 }
  const masteryNext = getMasteryXpNext(masteryEntry.level)
  const masteryPerks = getMasteryPerks(masteryEntry.level)

  const MAT_LABELS: Partial<Record<MaterialKey, string>> = {
    wood: 'Wood',
    iron: 'Iron',
    rune: 'Rune',
    coral: 'Coral',
    mythril: 'Mythril',
    sunstone: 'Sunstone',
    frostcrystal: 'Frost',
    core: 'Core',
    astralOre: 'Astral',
    alloyIron: 'T1 Iron Alloy',
    alloyRunesteel: 'T2 Runesteel',
    alloySunMythril: 'T3 Sun-Mythril',
    alloyDragonfrost: 'T4 Dragonfrost',
    alloyAstralVoid: 'T5 Astral-Void',
  }

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="Sunhaven Blacksmith"
      subtitle="เตาหลอม Alloy · ตีอาวุธ Modular 2.0 · ตีบวก +1..+15 & Corruption"
      icon={<Hammer className="h-4 w-4 text-[#ffd624]" />}
      headerGradient="linear-gradient(180deg, #ffa629 0%, #e06200 100%)"
      maxWidthClass="max-w-[980px]"
      heightClass="h-[min(88vh,740px,calc(100dvh-1.5rem))]"
    >
      {/* 3-Tab Stud UI Switcher */}
      <div className="flex items-center gap-1.5 px-3.5 py-2 bg-[#232733] border-b-[3px] border-[#161820] shrink-0">
        {(
          [
            ['smelt', 'เตาหลอม (Smelt)', Flame],
            ['artisan', 'ตีอาวุธ (Artisan Forge)', Hammer],
            ['enhance', 'ตีบวก & อัปเกรด (Enhance)', Sparkles],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`stud-btn px-3 py-1.5 text-[11px] font-display font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5 cursor-pointer ${
              activeTab === id ? 'stud-btn-gold' : 'stud-btn-slate opacity-80'
            }`}
          >
            <Icon className="h-3.5 w-3.5 drop-shadow-[0_2px_0_#161820]" />
            <span>{label}</span>
          </button>
        ))}
        <div className="ml-auto hidden sm:flex items-center gap-2 font-mono-code text-[10.5px]">
          <span className="px-2 py-0.5 rounded bg-[#161820] text-[#ffd624] font-extrabold">
            {snapshot.gold.toLocaleString()} G
          </span>
          <span className="px-2 py-0.5 rounded bg-[#161820] text-[#22d3ee] font-extrabold">
            Pure {snapshot.mats.pureOre ?? 0}
          </span>
          <span className="px-2 py-0.5 rounded bg-[#161820] text-[#fbbf24] font-extrabold">
            Pristine {snapshot.mats.pristineOre ?? 0}
          </span>
        </div>
      </div>

      {/* TAB 1: SMELTING */}
      {activeTab === 'smelt' && (
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#2f3442]/95">
          <div className="text-[11px] font-display uppercase tracking-wider font-extrabold text-[#ffd624] stud-text-stroke-sm">
            Cross-Zone Alloy Smelting Chain (T1 → T5)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {ALLOY_SMELT_RECIPES.map((spec) => {
              const maxCan = getMaxSmeltCount(snapshot as unknown as import('@/game/types').GameState, spec.key)
              const haveAlloy = snapshot.mats[spec.key] ?? 0
              const rStyle = RARITY_STYLE[spec.rarity] || RARITY_STYLE.common
              return (
                <div key={spec.key} className="rpg-slot p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className={`font-display text-[13px] font-extrabold stud-text-stroke-sm ${rStyle.text}`}>
                        T{spec.tier} · {spec.name}
                      </div>
                      <div className="text-[10.5px] text-[#aeb8cc]">{spec.thName} · แหล่งวัตถุดิบ {spec.zoneHint}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded border-2 border-[#161820] bg-[#1b202b] font-mono-code text-[11px] font-extrabold text-[#ffd624]">
                      มี {haveAlloy}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <CostChip label="G" need={spec.gold} have={snapshot.gold} />
                    {(Object.entries(spec.mats) as Array<[MaterialKey, number]>).map(([mk, need]) => {
                      const bd = getMaterialBreakdown(snapshot, mk)
                      return (
                        <CostChip
                          key={mk}
                          label={MAT_LABELS[mk] ?? mk}
                          need={need}
                          have={bd.total}
                          bag={bd.bag}
                          vault={bd.vault}
                        />
                      )
                    })}
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      disabled={maxCan < 1 || !onSmeltAlloy}
                      onClick={() => onSmeltAlloy?.(spec.key, 1)}
                      className={`stud-btn px-3 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm ${
                        maxCan >= 1 ? 'stud-btn-orange cursor-pointer' : 'stud-btn-slate opacity-55'
                      }`}
                    >
                      หลอม ×1
                    </button>
                    <button
                      type="button"
                      disabled={maxCan < 5 || !onSmeltAlloy}
                      onClick={() => onSmeltAlloy?.(spec.key, 5)}
                      className={`stud-btn px-3 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm ${
                        maxCan >= 5 ? 'stud-btn-blue cursor-pointer' : 'stud-btn-slate opacity-55'
                      }`}
                    >
                      ×5
                    </button>
                    <button
                      type="button"
                      disabled={maxCan < 1 || !onSmeltAlloy}
                      onClick={() => onSmeltAlloy?.(spec.key, maxCan)}
                      className={`stud-btn px-3 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm ${
                        maxCan >= 1 ? 'stud-btn-green cursor-pointer' : 'stud-btn-slate opacity-55'
                      }`}
                    >
                      Max ({maxCan})
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* TAB 2: ARTISAN MODULAR FORGING 2.0 + COLLAPSIBLE CLASSIC RECIPES */}
      {activeTab === 'artisan' && (
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#2f3442]/95">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            {/* Left 7 cols: Archetype + 3 Slots */}
            <div className="md:col-span-7 space-y-2.5">
              {/* Archetype + Mastery Bar */}
              <div className="rpg-slot p-2.5 space-y-2">
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="font-display uppercase tracking-wider font-extrabold text-[#ffd624] stud-text-stroke-sm">
                    1. เลือกสายอาวุธ & Forge Mastery
                  </span>
                  <span className="font-mono-code text-[#7dd3fc] font-bold">
                    Lv.{masteryEntry.level}/{FORGE_MASTERY_MAX_LEVEL} · คืน Alloy {Math.round(masteryPerks.materialReturnChance * 100)}%
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {(['blade', 'axe', 'dagger', 'bow', 'staff'] as ForgeArchetype[]).map((arch) => (
                    <button
                      key={arch}
                      type="button"
                      onClick={() => setModArchetype(arch)}
                      className={`stud-btn py-1 text-[10px] font-extrabold uppercase stud-text-stroke-sm cursor-pointer ${
                        modArchetype === arch ? 'stud-btn-gold' : 'stud-btn-slate opacity-75'
                      }`}
                    >
                      {arch}
                    </button>
                  ))}
                </div>
                <div className="h-2 rounded-full bg-[#161820] overflow-hidden border border-[#2d3446]">
                  <div
                    className="h-full bg-gradient-to-r from-[#38bdf8] to-[#fbbf24]"
                    style={{ width: `${Math.min(100, Math.round((masteryEntry.xp / masteryNext) * 100))}%` }}
                  />
                </div>
              </div>

              {/* Slot 1: Alloy Frame + Ore Boost */}
              <div className="rpg-slot p-2.5 space-y-2">
                <div className="text-[10.5px] font-display uppercase tracking-wider font-extrabold text-[#ffd624] stud-text-stroke-sm">
                  Slot 1 · Alloy Frame (T1–T5) + Ore Grade Boost
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {([1, 2, 3, 4, 5] as const).map((t) => {
                    const m = MODULAR_TIER_META[t]
                    const have = snapshot.mats[m.alloyKey] ?? 0
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setModTier(t)}
                        className={`stud-btn py-1 px-1 text-[10px] font-mono-code font-extrabold stud-text-stroke-sm cursor-pointer ${
                          modTier === t ? 'stud-btn-orange' : 'stud-btn-slate opacity-80'
                        }`}
                      >
                        T{t} ({have}/{m.alloyQty})
                      </button>
                    )
                  })}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['none', 'Normal (85–115%)', null],
                      ['pure', `Pure Ore (${snapshot.mats.pureOre ?? 0}) · 100–112%`, 'pure'],
                      ['pristine', `Pristine (${snapshot.mats.pristineOre ?? 0}) · 108–120%`, 'pristine'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setModOreBoost(id)}
                      className={`stud-btn py-1 px-1.5 text-[9.5px] font-extrabold stud-text-stroke-sm cursor-pointer ${
                        modOreBoost === id
                          ? id === 'pristine'
                            ? 'stud-btn-gold'
                            : id === 'pure'
                              ? 'stud-btn-blue'
                              : 'stud-btn-green'
                          : 'stud-btn-slate opacity-75'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Slot 2: Zone/Boss Core */}
              <div className="rpg-slot p-2.5 space-y-1.5">
                <div className="text-[10.5px] font-display uppercase tracking-wider font-extrabold text-[#ffd624] stud-text-stroke-sm">
                  Slot 2 · Zone/Boss Core {modTier >= 2 ? '(บังคับ T2+)' : '(เสริมสำหรับ T1)'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {CORE_IMPLICIT_SPECS.map((c) => {
                    const have = snapshot.mats[c.key] ?? 0
                    const selected = modCore === c.key
                    return (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() => setModCore(selected && modTier === 1 ? null : c.key)}
                        className={`text-left rounded-[7px] border-2 border-[#161820] px-2.5 py-1.5 transition cursor-pointer ${
                          selected ? 'bg-[#1d3557] text-white' : 'bg-[#1e232e] text-[#cbd5e1] opacity-85'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10.5px] font-bold">
                          <span>{c.name} ({c.zoneLabel})</span>
                          <span className={have >= c.costQty ? 'text-[#4ade80]' : 'text-[#ff8aa1]'}>
                            {have}/{c.costQty}
                          </span>
                        </div>
                        <div className="text-[9.5px] text-[#7dd3fc]">{c.implicitLabel}</div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Slot 3: Infusion Catalyst */}
              <div className="rpg-slot p-2.5 space-y-1.5">
                <div className="text-[10.5px] font-display uppercase tracking-wider font-extrabold text-[#ffd624] stud-text-stroke-sm">
                  Slot 3 · Infusion Catalyst (ล็อกแนวทาง Affix)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      ['none', 'ไม่ใส่', 'สุ่มอิสระ'],
                      ['rune', `2 Rune (${snapshot.mats.rune})`, 'การันตี Crit'],
                      ['arcaneDust', `8 Dust (${snapshot.mats.arcaneDust})`, 'การันตี Stat/ATK'],
                      ['reforgeShards', `2 Shard (${snapshot.mats.reforgeShards})`, 'อัปเกรด 1 Affix เป็น Gold'],
                    ] as const
                  ).map(([id, title, sub]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setModCatalyst(id)}
                      className={`rounded-[7px] border-2 border-[#161820] px-2 py-1.5 text-left cursor-pointer ${
                        modCatalyst === id ? 'bg-[#3b2f63] text-white' : 'bg-[#1e232e] text-[#cbd5e1] opacity-80'
                      }`}
                    >
                      <div className="text-[10px] font-extrabold">{title}</div>
                      <div className="text-[9px] text-[#fde68a]">{sub}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Right 5 cols: Live Preview Card & 1.0s Hammer-Anvil Forge Button */}
            <div className="md:col-span-5 space-y-2.5">
              <div className="rpg-slot p-3 space-y-2.5 bg-[#232836]">
                <div className="flex items-center justify-between">
                  <span className="font-display text-[12px] font-extrabold uppercase text-[#ffd624] stud-text-stroke-sm">
                    Live Forge Preview
                  </span>
                  <span className={`font-mono-code text-[10px] font-extrabold uppercase ${RARITY_STYLE[modMeta.rarity].text}`}>
                    {modMeta.rarity} · T{modTier}
                  </span>
                </div>
                <div className="text-[11px] space-y-1 font-mono-code text-[#e2e8f0]">
                  <div>Archetype: <b className="uppercase text-[#ffd624]">{modArchetype}</b></div>
                  <div>Req Level: <b>Lv.{modMeta.reqLevel}</b> · Base ATK: <b className="text-[#4ade80]">{modMeta.baseAtk}</b></div>
                  <div>
                    Quality Range:{' '}
                    <b className={modOreBoost === 'pristine' ? 'text-[#fbbf24]' : modOreBoost === 'pure' ? 'text-[#22d3ee]' : 'text-white'}>
                      {modOreBoost === 'pristine' ? '108–120% [Masterwork]' : modOreBoost === 'pure' ? '100–112%' : '85–115%'}
                    </b>
                  </div>
                  {modCore && (
                    <div className="text-[#7dd3fc]">
                      Core Implicit: {CORE_IMPLICIT_SPECS.find((c) => c.key === modCore)?.implicitLabel}
                    </div>
                  )}
                  <div className="text-[10px] text-[#fde68a]">
                    Quality ≥ 112% ประทับ Maker&apos;s Mark: &quot;{snapshot.playerName || 'Artisan'}&quot;
                  </div>
                </div>
                <div className="flex flex-wrap gap-1 pt-1">
                  <CostChip label="G" need={modMeta.gold} have={snapshot.gold} />
                  <CostChip
                    label={MAT_LABELS[modMeta.alloyKey] ?? modMeta.alloyKey}
                    need={modMeta.alloyQty}
                    have={snapshot.mats[modMeta.alloyKey] ?? 0}
                  />
                  {modOreBoost === 'pure' && <CostChip label="Pure" need={1} have={snapshot.mats.pureOre ?? 0} />}
                  {modOreBoost === 'pristine' && <CostChip label="Pristine" need={1} have={snapshot.mats.pristineOre ?? 0} />}
                </div>
                {!modCheck.ok && (
                  <div className="text-[10.5px] text-[#ff8aa1] font-semibold">{modCheck.reason}</div>
                )}
                <button
                  type="button"
                  disabled={!modCheck.ok || !onForgeModular || Boolean(forgingKey)}
                  onClick={() => runWithForgeAnim('modular_forge', () => onForgeModular?.(modInput), 1000)}
                  className={`stud-btn w-full py-2.5 text-[12px] font-display font-extrabold stud-text-stroke-sm inline-flex items-center justify-center gap-2 ${
                    forgingKey === 'modular_forge'
                      ? 'stud-btn-orange animate-pulse'
                      : modCheck.ok
                        ? 'stud-btn-gold cursor-pointer'
                        : 'stud-btn-slate opacity-55'
                  }`}
                >
                  <Hammer className={`h-4 w-4 ${forgingKey === 'modular_forge' ? 'animate-bounce' : ''}`} />
                  <span>{forgingKey === 'modular_forge' ? 'กำลังตีเหล็กบนทั่ง (1.0s)...' : 'ตีอาวุธ Modular 2.0!'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Phase 2: Personal Weapon Evolution Tree (+3 / +5 / +7 / +9, half Alloy cost, auto card refund) */}
          {modTier >= 2 && (() => {
            const evoPlan = getWeaponEvolutionPlan(
              snapshot as unknown as import('@/game/types').GameState,
              modArchetype,
              modTier as 2 | 3 | 4 | 5,
            )
            return (
              <div className="rpg-slot p-3 border-2 border-[#38bdf8]/60 bg-[#14202e]/85 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-display text-sm font-extrabold text-[#7dd3fc] stud-text-stroke-sm">
                      เลื่อนขั้นอาวุธคู่ใจ (Personal Evolution · T{modTier - 1} → T{modTier})
                    </div>
                    <div className="text-[11px] text-[#b8c4d9]">
                      ประหยัด Alloy 50% (ใช้ 1× แทน 2×) · เก็บ +plus ครึ่งหนึ่ง (floor) · คืนการ์ดวิญญาณเข้ากระเป๋าอัตโนมัติ
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <CostChip label="G" need={evoPlan.goldCost} have={snapshot.gold} />
                    <CostChip
                      label={MAT_LABELS[evoPlan.alloyKey] ?? evoPlan.alloyKey}
                      need={evoPlan.alloyQty}
                      have={snapshot.mats[evoPlan.alloyKey] ?? 0}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] bg-[#161820]/60 border border-[#161820] px-2.5 py-2 text-[11px]">
                  <div className="space-y-0.5">
                    <div className="text-[#e2e8f0] font-semibold">
                      {evoPlan.prevName}{' '}
                      <span className="text-[#ffd624] font-mono-code">+{evoPlan.minPlus}</span>
                      {'  '}→{'  '}
                      <span className="text-[#7dd3fc] font-bold">{evoPlan.targetName}</span>{' '}
                      <span className="text-[#4ade80] font-mono-code">+{evoPlan.nextPlus}</span>
                    </div>
                    {evoPlan.cardsToRefund > 0 && (
                      <div className="text-[10.5px] text-[#fbbf24]">
                        การ์ดที่เสียบอยู่ {evoPlan.cardsToRefund} ใบจะถูกคืนเข้ากระเป๋า/คลังบ้านอัตโนมัติ
                      </div>
                    )}
                    {!evoPlan.ok && (
                      <div className="text-[10.5px] text-[#ff8aa1] font-semibold">{evoPlan.reason}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={!evoPlan.ok || !onEvolveWeapon || Boolean(forgingKey)}
                    onClick={() =>
                      runWithForgeAnim(
                        'evolve_weapon',
                        () => onEvolveWeapon?.(modArchetype, modTier as 2 | 3 | 4 | 5),
                        1000,
                      )
                    }
                    className={`stud-btn px-4 py-2 text-[11.5px] font-display font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5 ${
                      forgingKey === 'evolve_weapon'
                        ? 'stud-btn-orange animate-pulse'
                        : evoPlan.ok
                          ? 'stud-btn-blue cursor-pointer'
                          : 'stud-btn-slate opacity-55'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>
                      {forgingKey === 'evolve_weapon'
                        ? 'กำลังเลื่อนขั้น...'
                        : `เลื่อนขั้นเป็น T${modTier}!`}
                    </span>
                  </button>
                </div>
              </div>
            )
          })()}

          {/* Collapsible Classic Recipes (Armor, Alchemy, Oils, Prospector, Utility) */}
          <div className="rpg-slot p-2.5 space-y-2">
            <button
              type="button"
              onClick={() => setShowClassicRecipes((v) => !v)}
              className="w-full flex items-center justify-between text-[11px] font-display uppercase tracking-wider font-extrabold text-[#cfd7e8] stud-text-stroke-sm cursor-pointer"
            >
              <span>สูตรคราฟต์เกราะ / โพชัน / น้ำมันอาวุธ / Prospector ({FORGE_RECIPES.length})</span>
              {showClassicRecipes ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {showClassicRecipes && (
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['armor', 'เกราะ/โล่/แหวน'],
                      ['utility', 'ยา/น้ำมัน/การ์ด'],
                      ['weapon', 'อาวุธคลาสสิก'],
                      ['all', 'ทั้งหมด'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setCraftFilter(id)}
                      className={`stud-btn px-2.5 py-0.5 text-[10px] font-extrabold stud-text-stroke-sm cursor-pointer ${
                        craftFilter === id ? 'stud-btn-gold' : 'stud-btn-slate opacity-80'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {filteredRecipes.map((r) => {
                    const ok =
                      snapshot.gold >= r.cost.gold &&
                      snapshot.mats.wood >= r.cost.wood &&
                      snapshot.mats.iron >= r.cost.iron &&
                      snapshot.mats.rune >= r.cost.rune &&
                      snapshot.mats.mythril >= r.cost.mythril &&
                      snapshot.mats.core >= r.cost.core &&
                      snapshot.mats.arcaneDust >= (r.cost.arcaneDust ?? 0) &&
                      (snapshot.mats.herb ?? 0) >= (r.cost.herb ?? 0) &&
                      (snapshot.mats.coral ?? 0) >= (r.cost.coral ?? 0) &&
                      (snapshot.mats.sunstone ?? 0) >= (r.cost.sunstone ?? 0) &&
                      (snapshot.mats.frostcrystal ?? 0) >= (r.cost.frostcrystal ?? 0) &&
                      (snapshot.mats.astralOre ?? 0) >= (r.cost.astralOre ?? 0) &&
                      (snapshot.mats.dragonwardShard ?? 0) >= (r.cost.dragonwardShard ?? 0) &&
                      (snapshot.mats.pureOre ?? 0) >= (r.cost.pureOre ?? 0)
                    return (
                      <div key={r.id} className="rounded-[8px] border-2 border-[#161820] bg-[#1e232e] p-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className={`text-[11.5px] font-bold truncate ${RARITY_STYLE[r.rarity].text}`}>{r.name}</div>
                          <div className="text-[9.5px] text-[#94a3b8] line-clamp-1">{r.desc}</div>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {r.cost.gold > 0 && <CostChip label="G" need={r.cost.gold} have={snapshot.gold} />}
                            {r.cost.iron > 0 && <CostChip label="Iron" need={r.cost.iron} have={snapshot.mats.iron} />}
                            {r.cost.rune > 0 && <CostChip label="Rune" need={r.cost.rune} have={snapshot.mats.rune} />}
                            {r.cost.mythril > 0 && <CostChip label="Myth" need={r.cost.mythril} have={snapshot.mats.mythril} />}
                            {(r.cost.pureOre ?? 0) > 0 && <CostChip label="Pure" need={r.cost.pureOre!} have={snapshot.mats.pureOre ?? 0} />}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!ok || Boolean(forgingKey)}
                          onClick={() => runWithForgeAnim(r.id, () => onCraft(r.id))}
                          className={`stud-btn px-2.5 py-1 text-[10px] font-extrabold shrink-0 ${
                            ok ? 'stud-btn-green cursor-pointer' : 'stud-btn-slate opacity-55'
                          }`}
                        >
                          สร้าง
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ENHANCE +1..+15, LOCKED REFORGE, CORRUPT, AWAKEN, CARDS */}
      {activeTab === 'enhance' && (
      <div className="grid min-h-0 flex-1 grid-cols-1 divide-y-[3px] divide-[#161820] overflow-y-auto md:grid-cols-12 md:divide-x-[3px] md:divide-y-0 md:overflow-hidden">
        {/* Left Pane: Enhancement & Materials */}
        <div className="md:col-span-5 md:min-h-0 md:overflow-y-auto p-3.5 space-y-3.5 bg-[#363c4a]/90">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-display uppercase tracking-wider font-extrabold text-[#ffd624] stud-text-stroke-sm">
                Gear Enhancement (+1..+15)
              </div>
              {repairCost > 0 && onRepairAll && (
                <button
                  type="button"
                  onClick={onRepairAll}
                  className="stud-btn stud-btn-blue px-2.5 py-0.5 text-[10px] font-mono-code font-extrabold stud-text-stroke-sm inline-flex items-center gap-1 cursor-pointer"
                >
                  <Wrench className="h-3 w-3" />
                  <span>Repair ({repairCost} G)</span>
                </button>
              )}
            </div>
            <div className="grid grid-cols-6 gap-1">
              {(['weapon', 'head', 'body', 'offhand', 'cloak', 'accessory'] as EquipmentSlotId[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSelectedSlot(s)}
                  className={`py-1 rounded-[6px] text-[9px] font-display font-extrabold uppercase border-2 border-[#161820] shadow-[0_2px_0_#161820] cursor-pointer transition ${
                    selectedSlot === s
                      ? 'bg-[#ffd624] text-white stud-text-stroke-sm'
                      : 'bg-[#222631] text-[#aeb8cc] hover:brightness-110'
                  }`}
                >
                  {s.slice(0, 4)}
                </button>
              ))}
            </div>
            <div className="rpg-slot p-3 space-y-2.5">
              <div className="flex items-center gap-3">
                <div
                  className="stud-card relative w-14 h-14 shrink-0 flex items-center justify-center overflow-hidden"
                  style={{ background: equippedStyle.studBg }}
                >
                  <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                  {targetItem ? (
                    <ItemIcon
                      item={targetItem}
                      showBurst
                      imgClassName="w-10 h-10 object-contain pointer-events-none"
                    />
                  ) : (
                    <Hammer className="relative z-10 h-6 w-6 text-white drop-shadow-[0_2px_0_#161820]" />
                  )}
                  {targetItem && targetItem.plus > 0 && (
                    <span className="absolute top-0.5 right-0.5 z-20 font-mono-code text-[8.5px] font-extrabold px-1 rounded-[4px] bg-[#ffd624] border-2 border-[#161820] text-white stud-text-stroke-sm leading-tight">
                      +{targetItem.plus}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-sm font-extrabold stud-text-stroke-sm truncate">
                    {targetItem ? `${targetItem.name} (+${targetItem.plus})` : `Empty ${selectedSlot}`}
                  </div>
                  <div className="font-mono-code text-[10.5px] font-bold text-[#ffd624] mt-0.5">
                    ATK {snapshot.computedStats.atk} · DEF {snapshot.computedStats.def}
                  </div>
                  <div className="text-[10px] text-[#aeb8cc] mt-0.5 leading-snug">
                    {!targetItem
                      ? 'สวมใส่อุปกรณ์ในช่องนี้ก่อนตีบวก'
                      : !enhRule
                        ? 'อุปกรณ์ชิ้นนี้ตีบวกเต็มขั้น +15 แล้ว'
                        : `โอกาสติด ${Math.round(enhRule.successRate * 100)}% · ${enhRule.goldCost}G · Iron ${enhRule.ironCost}${enhRule.dustCost ? ` · Dust ${enhRule.dustCost}` : ''} · ${enhRule.penalty === 'safe' ? 'ปลอดภัย' : enhRule.penalty === 'destroy' ? 'เสี่ยงแตก!' : 'พลาดลดระดับ'}`}
                  </div>
                </div>
              </div>
              {enhRule?.protectionMat && (
                <button
                  type="button"
                  onClick={() => setUseProtection((v) => !v)}
                  className={`w-full flex items-center justify-between text-[10.5px] font-mono-code font-bold px-2.5 py-1.5 rounded-[7px] border-2 border-[#161820] shadow-[0_2px_0_#161820] cursor-pointer transition ${
                    useProtection
                      ? 'bg-[#12ad22]/30 text-[#b8ffbf]'
                      : 'bg-[#1e232e] text-[#cfd7e8] hover:brightness-110'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck
                      className={`h-3.5 w-3.5 ${useProtection ? 'text-[#4ade80]' : 'text-[#9aa5bd]'}`}
                    />
                    <span>
                      {useProtection ? 'เปิดใช้: ' : 'ป้องกัน: '}
                      {enhRule.protectionLabel}
                    </span>
                  </span>
                  <span className={protCount > 0 ? 'text-[#4ade80]' : 'text-[#ff8aa1]'}>
                    มี {protCount}
                  </span>
                </button>
              )}
              <button
                type="button"
                disabled={!canEnhance || Boolean(forgingKey)}
                onClick={() =>
                  runWithForgeAnim('enhance', () => {
                    if (onEnhanceSlot) onEnhanceSlot(selectedSlot, useProtection)
                    else onEnhance()
                  })
                }
                className="stud-btn stud-btn-gold w-full py-2 text-xs font-extrabold tracking-wide stud-text-stroke-sm inline-flex items-center justify-center gap-1.5"
              >
                <Hammer className={`h-3.5 w-3.5 ${forgingKey === 'enhance' ? 'animate-bounce' : ''}`} />
                <span>
                  {forgingKey === 'enhance'
                    ? 'กำลังตีบวก…'
                    : maxEnhanced
                      ? targetItem
                        ? 'ตีบวกเต็มขั้น (+15)'
                        : 'ไม่มีอุปกรณ์'
                      : `ตีบวก (+${(targetItem?.plus || 0) + 1})`}
                </span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-[10.5px]">
              <span className="font-display uppercase tracking-[0.14em] text-[#cfd7e8] font-extrabold stud-text-stroke-sm">
                Materials in Pouch
              </span>
              <span className="font-mono-code text-[10px] font-extrabold px-2 py-0.5 rounded-[5px] bg-[#222631] border-2 border-[#161820] text-[#c084fc]">
                LUK {snapshot.stats.luk}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-code">
              {pouchCards.map((m) => (
                <div key={m.label} className="rpg-slot px-2.5 py-1.5 flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 text-[#aeb8cc] font-bold">
                    <img
                      src={m.icon}
                      alt={m.label}
                      draggable={false}
                      className="w-4 h-4 object-contain shrink-0 pointer-events-none"
                    />
                    <span>{m.label}</span>
                  </span>
                  <b className={`${m.color} stud-text-stroke-sm`}>{m.value}</b>
                </div>
              ))}
            </div>
            {targetItem && !targetItem.corrupted && onReforgeItem && (
              <div className="rpg-slot p-2 space-y-1.5">
                {targetItem.affixes && targetItem.affixes.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[9.5px] font-mono-code text-[#94a3b8]">
                      คลิกเลือก Affix เพื่อ Locked Reforge (15 Dust + 3 Shards + 2 Runes + 350 G):
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {targetItem.affixes.map((af, idx) => (
                        <button
                          key={`${af.id}_${idx}`}
                          type="button"
                          onClick={() => setLockedAffixIdx(lockedAffixIdx === idx ? null : idx)}
                          className={`px-2 py-0.5 rounded border border-[#161820] text-[9.5px] font-mono-code inline-flex items-center gap-1 cursor-pointer ${
                            lockedAffixIdx === idx ? 'bg-[#1d4ed8] text-white font-bold' : 'bg-[#1e232e] text-[#cbd5e1]'
                          }`}
                        >
                          {lockedAffixIdx === idx && <Lock className="h-2.5 w-2.5" />}
                          <span>{af.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  disabled={
                    (lockedAffixIdx !== null
                      ? snapshot.mats.arcaneDust < 15 || snapshot.mats.reforgeShards < 3 || snapshot.mats.rune < 2 || snapshot.gold < 350
                      : snapshot.mats.arcaneDust < 5 || snapshot.mats.reforgeShards < 1 || snapshot.gold < 120) ||
                    Boolean(forgingKey)
                  }
                  onClick={() => runWithForgeAnim('reforge', () => onReforgeItem(targetItem.uid, lockedAffixIdx ?? undefined))}
                  className={`stud-btn w-full py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center justify-center gap-1.5 ${
                    (lockedAffixIdx !== null
                      ? snapshot.mats.arcaneDust >= 15 && snapshot.mats.reforgeShards >= 3 && snapshot.mats.rune >= 2 && snapshot.gold >= 350
                      : snapshot.mats.arcaneDust >= 5 && snapshot.mats.reforgeShards >= 1 && snapshot.gold >= 120)
                      ? 'stud-btn-blue cursor-pointer'
                      : 'stud-btn-slate opacity-60'
                  }`}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>
                    {lockedAffixIdx !== null
                      ? 'Locked Reforge (15 Dust + 3 Shard + 2 Rune + 350 G)'
                      : 'Reforge Affixes (5 Dust + 1 Shard + 120 G)'}
                  </span>
                </button>
              </div>
            )}
            {targetItem && !targetItem.corrupted && !targetItem.locked && onCorruptItem && (
              <button
                type="button"
                disabled={(snapshot.mats.corruptionOrb ?? 0) < 1 || Boolean(forgingKey)}
                onClick={() => runWithForgeAnim('corrupt', () => onCorruptItem(targetItem.uid))}
                className={`stud-btn w-full py-1.5 text-[11px] font-extrabold stud-text-stroke-sm ${
                  (snapshot.mats.corruptionOrb ?? 0) >= 1 ? 'stud-btn-pink' : 'stud-btn-slate opacity-60'
                }`}
              >
                Abyssal Corrupt (1 Orb · Have {snapshot.mats.corruptionOrb ?? 0})
              </button>
            )}
            {/* Duplicate Awakening (★1 -> ★3) */}
            {targetItem && onAwakenGear && (() => {
              const stars = targetItem.awakeningStars || 0
              const cost = getAwakeningCost(stars)
              const fodders = snapshot.gridItems.filter((it) => canAwakenWithFodder(targetItem, it))
              return (
                <div className="rpg-slot p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-mono-code">
                    <span className="font-bold text-[#fbbf24]">
                      Duplicate Awakening (★{stars}/{MAX_AWAKENING_STARS})
                    </span>
                    <span className="text-[#94a3b8]">
                      {cost ? `${cost.gold} G + ${cost.arcaneDust} Dust` : 'MAX ★3 (+18%)'}
                    </span>
                  </div>
                  {!cost ? (
                    <div className="text-[9.5px] text-emerald-300 font-semibold">
                      ปลุกพลังสูงสุด ★3 แล้ว (+18% Base ATK/DEF/HP)
                    </div>
                  ) : fodders.length === 0 ? (
                    <div className="text-[9.5px] text-[#94a3b8]">
                      ต้องมีอุปกรณ์ซ้ำ/ระดับเดียวกันที่ปลดล็อกแล้วในกระเป๋าเพื่อรวมปลุกพลัง (+6%/ขั้น)
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                      {fodders.map((f) => (
                        <button
                          key={f.uid}
                          type="button"
                          disabled={snapshot.gold < cost.gold || snapshot.mats.arcaneDust < cost.arcaneDust}
                          onClick={() => runWithForgeAnim('awaken', () => onAwakenGear(targetItem.uid, f.uid))}
                          className="stud-btn stud-btn-gold px-2 py-0.5 text-[9.5px] font-extrabold stud-text-stroke-sm disabled:opacity-45"
                        >
                          รวม {f.name} → ★{stars + 1}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            })()}

            {/* Affix Essence (Extract T3 Gold Affix & Imbue) */}
            {(onExtractEssence || onImbueEssence) && (() => {
              const extractable = snapshot.gridItems
                .map((it) => ({ item: it, t3s: getExtractableT3Affixes(it) }))
                .filter((x) => x.t3s.length > 0)
              const essences = snapshot.affixEssences ?? []
              const canImbueTarget = Boolean(targetItem && canImbueEssenceOnItem(targetItem))
              return (
                <div className="rpg-slot p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-mono-code">
                    <span className="font-bold text-[#38bdf8]">
                      Affix Essence (มี {essences.length})
                    </span>
                    <span className="text-[#94a3b8]">
                      สกัด {ESSENCE_EXTRACT_COST.gold}G+{ESSENCE_EXTRACT_COST.arcaneDust}D
                    </span>
                  </div>
                  {essences.length > 0 && canImbueTarget && targetItem && onImbueEssence && (
                    <div className="space-y-1">
                      <div className="text-[9.5px] text-amber-200 font-semibold">
                        ถ่ายทอดลง {targetItem.name} ({ESSENCE_IMBUE_COST.gold}G + {ESSENCE_IMBUE_COST.arcaneDust}D + {ESSENCE_IMBUE_COST.reforgeShards}S):
                      </div>
                      <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                        {essences.map((ess) => (
                          <button
                            key={ess.id}
                            type="button"
                            disabled={
                              snapshot.gold < ESSENCE_IMBUE_COST.gold ||
                              snapshot.mats.arcaneDust < ESSENCE_IMBUE_COST.arcaneDust ||
                              snapshot.mats.reforgeShards < ESSENCE_IMBUE_COST.reforgeShards
                            }
                            onClick={() =>
                              runWithForgeAnim('imbue', () => onImbueEssence(targetItem.uid, ess.id, 0))
                            }
                            className="stud-btn stud-btn-blue px-2 py-0.5 text-[9.5px] font-extrabold stud-text-stroke-sm disabled:opacity-45"
                          >
                            ใส่ {ess.affix.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {onExtractEssence && extractable.length > 0 ? (
                    <div className="space-y-1">
                      <div className="text-[9.5px] text-slate-300">สกัดออฟทอง T3 จากของในกระเป๋า:</div>
                      <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                        {extractable.flatMap(({ item, t3s }) =>
                          t3s.map(({ index, affix }) => (
                            <button
                              key={`${item.uid}_${index}`}
                              type="button"
                              disabled={
                                snapshot.gold < ESSENCE_EXTRACT_COST.gold ||
                                snapshot.mats.arcaneDust < ESSENCE_EXTRACT_COST.arcaneDust
                              }
                              onClick={() =>
                                runWithForgeAnim('extract', () => onExtractEssence(item.uid, index))
                              }
                              className="px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-400/60 text-amber-200 text-[9px] font-bold hover:bg-amber-900/70 disabled:opacity-45"
                            >
                              สกัด {affix.label} ({item.name})
                            </button>
                          )),
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="text-[9.5px] text-[#94a3b8]">
                      เมื่อดรอปของต่างสายที่ติด Affix สีทอง (T3) สามารถสกัดเก็บไว้ยัดใส่ชิ้นหลักได้ที่นี่
                    </div>
                  )}
                </div>
              )
            })()}

            {onSynthesizeCards && (() => {
              const unlockedCards = snapshot.gridItems.filter((it) => Boolean(it.cardId) && !it.locked)
              return (
                <div className="rpg-slot p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-mono-code">
                    <span className="font-bold text-[#fde68a]">Soul Card Synthesis (3→1)</span>
                    <span className="text-[#94a3b8]">10 Dust + 180 G</span>
                  </div>
                  {unlockedCards.length < 3 ? (
                    <div className="text-[9.5px] text-[#94a3b8]">
                      ต้องการ Soul Card ที่ปลดล็อกแล้ว 3 ใบในกระเป๋า (มี {unlockedCards.length})
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                        {unlockedCards.map((c) => {
                          const picked = synthPicked.includes(c.uid)
                          return (
                            <button
                              key={c.uid}
                              type="button"
                              onClick={() =>
                                setSynthPicked((prev) =>
                                  prev.includes(c.uid)
                                    ? prev.filter((x) => x !== c.uid)
                                    : [...prev.slice(-2), c.uid],
                                )
                              }
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                                picked
                                  ? 'bg-[#eab308] text-[#161820] border-[#161820]'
                                  : 'bg-[#1e222d] text-[#cbd5e1] border-[#334155]'
                              }`}
                            >
                              {c.name}
                            </button>
                          )
                        })}
                      </div>
                      <button
                        type="button"
                        disabled={synthPicked.length < 3 || snapshot.mats.arcaneDust < 10 || snapshot.gold < 180}
                        onClick={() => {
                          onSynthesizeCards(synthPicked)
                          setSynthPicked([])
                        }}
                        className="stud-btn stud-btn-gold w-full py-1 text-[10.5px] font-extrabold stud-text-stroke-sm disabled:opacity-55"
                      >
                        Synthesize 3→1 Card ({synthPicked.length}/3)
                      </button>
                    </>
                  )}
                </div>
              )
            })()}
          </div>

          {/* On-Chain Owned NFT Relics + Enhance */}
          <div className="space-y-2 pt-2 border-t-2 border-[#161820]/60">
            <div className="flex items-center justify-between text-[10.5px]">
              <span className="font-display uppercase tracking-[0.12em] text-[#4ade80] font-extrabold stud-text-stroke-sm">
                My On-Chain Relics ({onChainForge?.myRelics.length ?? 0})
              </span>
            </div>
            {!onChainForge?.contractsReady ? (
              <div className="rpg-slot px-3 py-2 text-[10.5px] text-[#9aa5bd] font-semibold">
                Waiting for KUB contract deploy…
              </div>
            ) : !onChainForge.isConnectedOnChain ? (
              <div className="rpg-slot px-3 py-2 text-[10.5px] text-[#9aa5bd] font-semibold">
                Connect KUB Wallet at the top bar to enhance on-chain ERC-721 relics (list gear via Market [B]).
              </div>
            ) : onChainForge.myRelics.length === 0 ? (
              <div className="rpg-slot px-3 py-2 text-[10.5px] text-[#9aa5bd] font-semibold">
                No on-chain relics yet — craft or farm tradable gear and click <b>List on Market</b> in Market [B].
              </div>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                {onChainForge.myRelics.map((r) => {
                  const st = RARITY_STYLE[r.rarity] || RARITY_STYLE.common
                  return (
                    <div
                      key={r.tokenId}
                      className="rpg-slot px-2.5 py-1.5 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className="stud-card relative w-9 h-9 shrink-0 flex items-center justify-center overflow-hidden"
                          style={{ background: st.studBg }}
                        >
                          <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                          <ItemIcon
                            item={relicToIconItem(r)}
                            showBurst
                            imgClassName="w-7 h-7 object-contain pointer-events-none"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="font-display text-[11px] font-extrabold truncate stud-text-stroke-sm">
                            #{r.tokenId} {r.name}
                            {r.plusLevel > 0 ? ` +${r.plusLevel}` : ''}
                          </div>
                          <div className="font-mono-code text-[9.5px] text-[#aeb8cc]">
                            ATK {r.atk} · CRT {(r.critBps / 100).toFixed(0)}%
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={r.plusLevel >= 5 || Boolean(onChainForge.busyLabel)}
                        onClick={() => void onChainForge.onEnhanceNft(r.tokenId, r.name)}
                        className="stud-btn stud-btn-gold px-2.5 py-1 text-[10px] font-extrabold stud-text-stroke-sm shrink-0"
                      >
                        {r.plusLevel >= 5 ? 'MAX' : `+${r.plusLevel + 1}`}
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Pane: Recipes */}
        <div className="md:col-span-7 md:min-h-0 md:overflow-y-auto p-3.5 space-y-2.5 bg-[#2f3442]/90">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-display uppercase tracking-wider font-extrabold text-[#ffd624] stud-text-stroke-sm">
              Crafting Blueprints
            </div>
            {onChainForge?.busyLabel && (
              <span className="font-mono-code text-[10px] font-bold text-[#4ade80]">
                {onChainForge.busyLabel}
              </span>
            )}
          </div>

          {onChainForge?.errorMessage && (
            <div className="rounded-[8px] border-2 border-[#161820] bg-[#3a1620] px-3 py-2 text-[11px] font-semibold text-[#ff8aa1]">
              {onChainForge.errorMessage}
            </div>
          )}

          {onChainForge?.lastTx && (
            <div className="rounded-[8px] border-2 border-[#161820] bg-[#143321] px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
              <span className="text-[#4ade80] font-bold truncate">✓ {onChainForge.lastTx.label}</span>
              <a
                href={onChainForge.lastTx.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="font-mono-code text-[10px] font-bold text-[#4ade80] underline inline-flex items-center gap-1 shrink-0"
              >
                <span>KubScan</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}

          {/* Stud UI Recipe Filter Bar */}
          <div className="flex flex-wrap items-center gap-1.5 pb-1">
            {(
              [
                ['all', 'ทั้งหมด'],
                ['my_class', 'สายอาชีพฉัน'],
                ['weapon', 'อาวุธ'],
                ['armor', 'เกราะ/โล่'],
                ['utility', 'ไอเทมอื่น'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCraftFilter(key)}
                className={`stud-btn px-2.5 py-1 text-[10px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1 ${
                  craftFilter === key ? 'stud-btn-gold' : 'stud-btn-slate'
                }`}
              >
                {key === 'weapon' && <Swords className="h-3 w-3" />}
                <span>{label}</span>
              </button>
            ))}
            <span className="ml-auto font-mono-code text-[10px] font-bold text-[#9aa5bd]">
              {filteredRecipes.length} สูตร
            </span>
          </div>

          <div className="space-y-2.5">
            {filteredRecipes.map((r) => {
              const st = RARITY_STYLE[r.rarity]
              const tpl = r.templateId ? ITEM_TEMPLATES[r.templateId] : undefined
              const wMeta = tpl?.weaponModel ? WEAPON_ARCHETYPE_META[tpl.weaponModel] : null
              const isClassMastery = tpl?.slot === 'weapon' ? hasClassWeaponMastery(snapshot.classId, tpl) : false
              const dustNeed = r.cost.arcaneDust ?? 0
              const herbNeed = r.cost.herb ?? 0
              const coralNeed = r.cost.coral ?? 0
              const sunstoneNeed = r.cost.sunstone ?? 0
              const frostNeed = r.cost.frostcrystal ?? 0
              const astralNeed = r.cost.astralOre ?? 0
              const wardShardNeed = r.cost.dragonwardShard ?? 0
              const can =
                snapshot.gold >= r.cost.gold &&
                snapshot.mats.wood >= r.cost.wood &&
                snapshot.mats.iron >= r.cost.iron &&
                snapshot.mats.rune >= r.cost.rune &&
                snapshot.mats.mythril >= r.cost.mythril &&
                snapshot.mats.core >= r.cost.core &&
                snapshot.mats.arcaneDust >= dustNeed &&
                (snapshot.mats.herb ?? 0) >= herbNeed &&
                (snapshot.mats.coral ?? 0) >= coralNeed &&
                (snapshot.mats.sunstone ?? 0) >= sunstoneNeed &&
                (snapshot.mats.frostcrystal ?? 0) >= frostNeed &&
                (snapshot.mats.astralOre ?? 0) >= astralNeed &&
                (snapshot.mats.dragonwardShard ?? 0) >= wardShardNeed

              return (
                <div
                  key={r.id}
                  className="rpg-slot p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      className="stud-card relative w-14 h-14 shrink-0 flex items-center justify-center overflow-hidden"
                      style={{ background: st.studBg }}
                    >
                      <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                      <ItemIcon
                        item={recipeToIconItem(r)}
                        showBurst
                        imgClassName="w-11 h-11 object-contain pointer-events-none"
                        emojiClassName="text-3xl leading-none pointer-events-none"
                      />
                    </div>
                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-display text-[13px] font-extrabold stud-text-stroke-sm">
                          {r.name}
                        </span>
                        <span
                          className="font-display text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-[4px] border border-[#161820] text-white stud-text-stroke-sm leading-none"
                          style={{ background: st.studBadgeBg }}
                        >
                          {st.label}
                        </span>
                        {wMeta && (
                          <span className="font-mono-code text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-[4px] border border-[#161820] bg-[#2a3142] text-[#e2e8f0] leading-none">
                            {wMeta.label} · {wMeta.styleTag}
                          </span>
                        )}
                        {isClassMastery && (
                          <span className="font-mono-code text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-[4px] border border-[#161820] bg-[#15803d] text-[#dcfce7] leading-none">
                            Mastery +25%
                          </span>
                        )}
                        <span
                          className={`font-mono-code text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-[4px] border border-[#161820] leading-none ${
                            r.tradable
                              ? 'bg-[#16a34a] text-white stud-text-stroke-sm'
                              : 'bg-[#222631] text-[#9aa5bd]'
                          }`}
                        >
                          {r.tradable ? 'Tradable · KUB' : 'Soulbound'}
                        </span>
                      </div>
                      <p className="max-h-[60px] overflow-y-auto pr-1 text-[11px] text-[#cfd7e8] leading-snug">
                        {r.desc}
                      </p>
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
                        {dustNeed > 0 && (
                          <CostChip label="Dust" need={dustNeed} have={snapshot.mats.arcaneDust} />
                        )}
                        {herbNeed > 0 && (
                          <CostChip label="Herb" need={herbNeed} have={snapshot.mats.herb ?? 0} />
                        )}
                        {coralNeed > 0 && (
                          <CostChip label="Coral" need={coralNeed} have={snapshot.mats.coral ?? 0} />
                        )}
                        {sunstoneNeed > 0 && (
                          <CostChip label="Sunstone" need={sunstoneNeed} have={snapshot.mats.sunstone ?? 0} />
                        )}
                        {frostNeed > 0 && (
                          <CostChip label="Frost" need={frostNeed} have={snapshot.mats.frostcrystal ?? 0} />
                        )}
                        {astralNeed > 0 && (
                          <CostChip label="Astral" need={astralNeed} have={snapshot.mats.astralOre ?? 0} />
                        )}
                        {wardShardNeed > 0 && (
                          <CostChip label="WardShard" need={wardShardNeed} have={snapshot.mats.dragonwardShard ?? 0} />
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex sm:flex-col gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={!can || Boolean(forgingKey)}
                      onClick={() => runWithForgeAnim(r.id, () => onCraft(r.id))}
                      className={`stud-btn px-3.5 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center justify-center gap-1.5 ${
                        can ? 'stud-btn-gold' : 'stud-btn-slate'
                      }`}
                    >
                      {forgingKey === r.id ? (
                        <>
                          <Hammer className="h-3.5 w-3.5 animate-bounce" />
                          <span>กำลังตีเหล็ก…</span>
                        </>
                      ) : can ? (
                        'หลอมไอเทม'
                      ) : (
                        'วัตถุดิบไม่พอ'
                      )}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
      )}
    </ModalFrame>
  )
}
