'use client'

import {
  AlertTriangle,
  BookOpen,
  Crosshair,
  Flame,
  FlaskConical,
  Gem,
  Hammer,
  Layers,
  Lock,
  Search,
  Shield,
  Sparkles,
  Swords,
  Wand2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { EnhanceStation, type EnhanceStationActions } from '@/components/game/forge/EnhanceStation'
import { COST_ICON_META, CostChip } from '@/components/game/forge/forgeShared'
import { ItemIcon } from '@/components/game/ItemIcon'
import { hasClassWeaponMastery, WEAPON_ARCHETYPE_META } from '@/game/combat/DamageFormula'
import { ITEM_TEMPLATES, resolveItemReqLevel } from '@/game/data/catalog'
import { RARITY_STYLE } from '@/game/data/rarity'
import { FORGE_RECIPES } from '@/game/data/recipes'
import {
  ALLOY_SMELT_RECIPES,
  canForgeModularWeapon,
  CORE_IMPLICIT_SPECS,
  FORGE_MASTERY_MAX_LEVEL,
  getMasteryPerks,
  getMasteryXpNext,
  getMaxSmeltCount,
  MODULAR_TIER_META,
  type CatalystKey,
  type ModularForgeInput,
  type OreBoostKey,
} from '@/game/engine/ForgingController'
import { getMaterialBreakdown, getTotalMaterialCount } from '@/game/systems/materialLedger'
import type {
  AlloyKey,
  CraftedCoreKey,
  ForgeArchetype,
  ForgeRecipe,
  GameUISnapshot,
  ItemInstance,
  MaterialKey,
} from '@/game/types'
import { isAlchemyRecipe } from './AlchemyModal'
import { ModalFrame } from './ModalFrame'

interface ForgeModalProps extends EnhanceStationActions {
  open: boolean
  snapshot: GameUISnapshot
  onClose: () => void
  onSmeltAlloy?: (alloyKey: AlloyKey, count: number) => void
  onForgeModular?: (input: ModularForgeInput) => void
  onCraft: (recipeId: string) => void
}

const RECIPE_TEMPLATE_MAP: Record<string, string> = {
  craft_seal: 'mat_seal',
  craft_elven_bow: 'wpn_elven_bow',
  craft_mythril_bow: 'wpn_mythril_bow',
  craft_dragon_bow: 'wpn_dragon_bow',
}

function getRecipeReqLevel(r: ForgeRecipe): number {
  const tpl = r.templateId ? ITEM_TEMPLATES[r.templateId] : undefined
  if (tpl) return resolveItemReqLevel(tpl)
  return 1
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

function getRecipeCostEntries(cost: ForgeRecipe['cost']): Array<{ key: 'gold' | MaterialKey; need: number }> {
  const out: Array<{ key: 'gold' | MaterialKey; need: number }> = []
  if ((cost.gold ?? 0) > 0) out.push({ key: 'gold', need: cost.gold })
  for (const [k, v] of Object.entries(cost)) {
    if (k === 'gold') continue
    if (typeof v === 'number' && v > 0) {
      out.push({ key: k as MaterialKey, need: v })
    }
  }
  return out
}

function getAvailableAmount(snapshot: GameUISnapshot, key: 'gold' | MaterialKey): { total: number; bag?: number; vault?: number } {
  if (key === 'gold') return { total: snapshot.gold }
  const bd = getMaterialBreakdown(snapshot, key)
  return { total: bd.total, bag: bd.bag, vault: bd.vault }
}

function canCraftRecipe(snapshot: GameUISnapshot, recipe: ForgeRecipe): boolean {
  return getRecipeCostEntries(recipe.cost).every(({ key, need }) => getAvailableAmount(snapshot, key).total >= need)
}

const ARCHETYPE_ICON_META: Record<ForgeArchetype, { label: string; th: string; icon: typeof Swords }> = {
  blade: { label: 'Blade', th: 'ดาบ', icon: Swords },
  axe: { label: 'Axe', th: 'ขวาน', icon: Hammer },
  dagger: { label: 'Dagger', th: 'มีดสั้น', icon: Sparkles },
  bow: { label: 'Bow', th: 'ธนู', icon: Crosshair },
  staff: { label: 'Staff', th: 'คทา', icon: Wand2 },
}

export function ForgeModal({
  open,
  snapshot,
  onChainForge,
  onClose,
  onEnhanceItem,
  onRepairAll,
  onAwakenGear,
  onSmeltAlloy,
  onForgeModular,
  onEvolveWeapon,
  onCraft,
}: ForgeModalProps) {
  const [activeTab, setActiveTab] = useState<'smelt' | 'artisan' | 'recipes' | 'enhance'>('artisan')
  const [forgingKey, setForgingKey] = useState<string | null>(null)
  const [craftFilter, setCraftFilter] = useState<'all' | 'my_class' | 'weapon' | 'armor' | 'utility'>('all')
  const [craftSearch, setCraftSearch] = useState('')

  // Modular Artisan Forge 2.0 state
  const [modArchetype, setModArchetype] = useState<ForgeArchetype>('blade')
  const [modTier, setModTier] = useState<1 | 2 | 3 | 4 | 5>(1)
  const [modOreBoost, setModOreBoost] = useState<OreBoostKey>('none')
  const [modCore, setModCore] = useState<CraftedCoreKey | null>(null)
  const [modCatalyst, setModCatalyst] = useState<CatalystKey>('none')
  const [activeSocket, setActiveSocket] = useState<'alloy' | 'ore' | 'core' | 'catalyst'>('alloy')
  const [drawerFilter, setDrawerFilter] = useState<'all' | 'alloy' | 'ore' | 'core' | 'catalyst'>('all')
  const [draggingKind, setDraggingKind] = useState<'alloy' | 'ore' | 'core' | 'catalyst' | null>(null)
  const [anvilDropActive, setAnvilDropActive] = useState(false)

  const handleForgeDrop = (raw: string) => {
    setDraggingKind(null)
    setAnvilDropActive(false)
    if (!raw) return
    try {
      const data = JSON.parse(raw) as { kind: 'alloy' | 'ore' | 'core' | 'catalyst'; value: string | number }
      if (data.kind === 'alloy') {
        const tier = Number(data.value) as 1 | 2 | 3 | 4 | 5
        if (tier >= 1 && tier <= 5 && snapshot.level >= MODULAR_TIER_META[tier].reqLevel) {
          setModTier(tier)
          setActiveSocket('alloy')
        }
      } else if (data.kind === 'ore') {
        const ore = data.value as OreBoostKey
        if (ore === 'pure' || ore === 'pristine' || ore === 'none') {
          setModOreBoost(ore)
          setActiveSocket('ore')
        }
      } else if (data.kind === 'core') {
        setModCore(data.value as CraftedCoreKey)
        setActiveSocket('core')
      } else if (data.kind === 'catalyst') {
        setModCatalyst(data.value as CatalystKey)
        setActiveSocket('catalyst')
      }
    } catch {
      // ignore invalid drag payloads
    }
  }

  const matchCategory = (r: ForgeRecipe, cat: 'all' | 'my_class' | 'weapon' | 'armor' | 'utility') => {
    if (cat === 'all') return true
    const tpl = r.templateId ? ITEM_TEMPLATES[r.templateId] : undefined
    if (cat === 'my_class') {
      if (tpl?.slot === 'weapon') return hasClassWeaponMastery(snapshot.classId, tpl)
      return r.classId === snapshot.classId || (snapshot.classId === 'summoner' && r.classId === 'mage')
    }
    if (cat === 'weapon') return r.type === 'weapon' || tpl?.slot === 'weapon'
    if (cat === 'armor') {
      return (
        tpl?.slot === 'head' ||
        tpl?.slot === 'body' ||
        tpl?.slot === 'cloak' ||
        tpl?.slot === 'offhand' ||
        tpl?.slot === 'accessory'
      )
    }
    return r.type === 'seal' || r.type === 'material' || r.type === 'consumable'
  }

  const blacksmithRecipes = useMemo(
    () => FORGE_RECIPES.filter((r) => !isAlchemyRecipe(r) && getRecipeReqLevel(r) <= snapshot.level),
    [snapshot.level],
  )

  const recipeCounts = useMemo(() => {
    const counts = { all: blacksmithRecipes.length, my_class: 0, weapon: 0, armor: 0, utility: 0, craftable: 0 }
    for (const r of blacksmithRecipes) {
      if (matchCategory(r, 'my_class')) counts.my_class += 1
      if (matchCategory(r, 'weapon')) counts.weapon += 1
      if (matchCategory(r, 'armor')) counts.armor += 1
      if (matchCategory(r, 'utility')) counts.utility += 1
      if (canCraftRecipe(snapshot, r)) counts.craftable += 1
    }
    return counts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blacksmithRecipes, snapshot.gold, snapshot.mats, snapshot.gridItems, snapshot.storageItems, snapshot.classId])

  const filteredRecipes = useMemo(() => {
    const q = craftSearch.trim().toLowerCase()
    return blacksmithRecipes.filter((r) => {
      if (!matchCategory(r, craftFilter)) return false
      if (q && !r.name.toLowerCase().includes(q) && !r.desc.toLowerCase().includes(q)) return false
      return true
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blacksmithRecipes, craftFilter, craftSearch, snapshot.classId])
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
      subtitle="หลอมแร่ · ตีอาวุธใหม่ · ตีบวกและเสริมพลังอุปกรณ์"
      icon={<Hammer className="h-4 w-4 text-[#ffd624]" />}
      headerGradient="linear-gradient(180deg, #ffa629 0%, #e06200 100%)"
      maxWidthClass="max-w-[980px]"
      heightClass="h-[min(88vh,740px,calc(100dvh-1.5rem))]"
    >
      {/* 3-Tab Stud UI Switcher */}
      <div className="flex items-center gap-1.5 overflow-x-auto px-3.5 py-2 bg-[#232733] border-b-[3px] border-[#161820] shrink-0">
        {(
          [
            ['smelt', 'เตาหลอม', Flame],
            ['artisan', 'ตีอาวุธ', Hammer],
            ['recipes', `คราฟต์สูตร (${blacksmithRecipes.length})`, BookOpen],
            ['enhance', 'ตีบวก & อัปเกรด', Sparkles],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`stud-btn shrink-0 whitespace-nowrap px-3 py-1.5 text-[11px] font-display font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5 cursor-pointer ${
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
          {activeTab !== 'enhance' && (
            <>
              <span className="px-2 py-0.5 rounded bg-[#161820] text-[#22d3ee] font-extrabold">
                Pure {snapshot.mats.pureOre ?? 0}
              </span>
              <span className="px-2 py-0.5 rounded bg-[#161820] text-[#fbbf24] font-extrabold">
                Pristine {snapshot.mats.pristineOre ?? 0}
              </span>
            </>
          )}
        </div>
      </div>

      {/* TAB 1: SMELTING */}
      {activeTab === 'smelt' && (
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#2f3442]/90">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {ALLOY_SMELT_RECIPES.map((spec) => {
              const maxCan = getMaxSmeltCount(snapshot as unknown as import('@/game/types').GameState, spec.key)
              const haveAlloy = snapshot.mats[spec.key] ?? 0
              const rStyle = RARITY_STYLE[spec.rarity] || RARITY_STYLE.common
              return (
                <div
                  key={spec.key}
                  className={`rpg-slot p-3 space-y-2.5 transition ${
                    maxCan >= 1 ? 'bg-[#222836]' : 'bg-[#1c212c]/95'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {/* Alloy Icon Tile */}
                    <div
                      className="stud-card relative w-14 h-14 shrink-0 flex items-center justify-center overflow-hidden"
                      style={{ background: rStyle.studBg }}
                    >
                      <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                      <img
                        src={COST_ICON_META[spec.key]?.img}
                        alt={spec.name}
                        draggable={false}
                        className="relative z-10 w-12 h-12 object-contain pointer-events-none drop-shadow-[0_2px_0_rgba(22,24,32,0.55)]"
                      />
                      <span className="absolute top-0.5 left-0.5 z-20 px-1 rounded-[3px] bg-[#161820]/85 font-mono-code text-[8.5px] font-extrabold text-[#ffd624] leading-tight">
                        T{spec.tier}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className={`font-display text-[13px] font-extrabold stud-text-stroke-sm truncate ${rStyle.text}`}>
                            {spec.name}
                          </div>
                          <div className="text-[10px] text-[#aeb8cc] truncate">{spec.thName}</div>
                        </div>
                        <span className="px-2 py-0.5 rounded-[5px] border-2 border-[#161820] bg-[#161a24] font-mono-code text-[10.5px] font-extrabold text-[#ffd624] shrink-0">
                          มี {haveAlloy}
                        </span>
                      </div>
                      <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] border border-[#161820] bg-[#161a24] text-[9px] text-[#93c5fd] font-mono-code">
                        <Flame className="h-2.5 w-2.5 text-[#fb923c]" />
                        <span>แหล่ง: {spec.zoneHint}</span>
                      </div>
                    </div>
                  </div>

                  {/* Required Inputs */}
                  <div className="rounded-[7px] border-2 border-[#161820] bg-[#181c26] p-2 space-y-1">
                    <div className="text-[9px] font-display uppercase tracking-wider text-[#9aa7bf] font-extrabold">
                      วัตถุดิบต่อ 1 ชิ้น
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <CostChip matKey="gold" need={spec.gold} have={snapshot.gold} showHaveWhenShort />
                      {(Object.entries(spec.mats) as Array<[MaterialKey, number]>).map(([mk, need]) => {
                        const bd = getMaterialBreakdown(snapshot, mk)
                        return (
                          <CostChip
                            key={mk}
                            matKey={mk}
                            label={MAT_LABELS[mk] ?? undefined}
                            need={need}
                            have={bd.total}
                            bag={bd.bag}
                            vault={bd.vault}
                            showHaveWhenShort
                          />
                        )
                      })}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={maxCan < 1 || !onSmeltAlloy}
                      onClick={() => onSmeltAlloy?.(spec.key, 1)}
                      className={`stud-btn flex-1 py-1.5 text-[10.5px] font-display font-extrabold stud-text-stroke-sm inline-flex items-center justify-center gap-1 ${
                        maxCan >= 1 ? 'stud-btn-orange cursor-pointer' : 'stud-btn-slate opacity-55'
                      }`}
                    >
                      <Flame className="h-3.5 w-3.5 drop-shadow-[0_1px_0_#161820]" />
                      <span>หลอม ×1</span>
                    </button>
                    <button
                      type="button"
                      disabled={maxCan < 5 || !onSmeltAlloy}
                      onClick={() => onSmeltAlloy?.(spec.key, 5)}
                      className={`stud-btn px-3 py-1.5 text-[10.5px] font-mono-code font-extrabold stud-text-stroke-sm ${
                        maxCan >= 5 ? 'stud-btn-blue cursor-pointer' : 'stud-btn-slate opacity-55'
                      }`}
                    >
                      ×5
                    </button>
                    <button
                      type="button"
                      disabled={maxCan < 1 || !onSmeltAlloy}
                      onClick={() => onSmeltAlloy?.(spec.key, maxCan)}
                      className={`stud-btn px-3 py-1.5 text-[10.5px] font-mono-code font-extrabold stud-text-stroke-sm ${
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

      {/* TAB 2: TACTILE ANVIL WORKBENCH (MODULAR FORGE 2.0) + COLLAPSIBLE CLASSIC RECIPES */}
      {activeTab === 'artisan' && (() => {
        const ArchIcon = ARCHETYPE_ICON_META[modArchetype].icon
        const selectedCoreSpec = CORE_IMPLICIT_SPECS.find((c) => c.key === modCore)
        const alloyHave = getTotalMaterialCount(snapshot, modMeta.alloyKey)
        const alloyOk = alloyHave >= modMeta.alloyQty
        const oreHave =
          modOreBoost === 'pristine'
            ? getTotalMaterialCount(snapshot, 'pristineOre')
            : modOreBoost === 'pure'
              ? getTotalMaterialCount(snapshot, 'pureOre')
              : 1
        const oreOk = modOreBoost === 'none' || oreHave >= 1
        const coreMeta = modCore ? COST_ICON_META[modCore] : undefined
        const CoreIcon = coreMeta?.icon ?? Gem
        const coreHave = modCore ? getTotalMaterialCount(snapshot, modCore) : 0
        const coreNeed = selectedCoreSpec?.costQty ?? 0
        const coreOk = !modCore || coreHave >= coreNeed
        const catMeta = modCatalyst !== 'none' ? COST_ICON_META[modCatalyst] : undefined
        const CatIcon = catMeta?.icon ?? Sparkles
        const catNeed = modCatalyst === 'rune' ? 2 : modCatalyst === 'arcaneDust' ? 8 : modCatalyst === 'reforgeShards' ? 2 : 0
        const catHave = modCatalyst === 'none' ? 0 : getTotalMaterialCount(snapshot, modCatalyst)
        const catOk = modCatalyst === 'none' || catHave >= catNeed
        const qualityLabel =
          modOreBoost === 'pristine' ? '108–120% [Masterwork]' : modOreBoost === 'pure' ? '100–112%' : '85–115%'
        const qualityPct = modOreBoost === 'pristine' ? 100 : modOreBoost === 'pure' ? 78 : 55
        const rStyle = RARITY_STYLE[modMeta.rarity] || RARITY_STYLE.common

        return (
          <div className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#2f3442]/90">
            {/* Archetype Selector + Compact Forge Mastery Bar */}
            <div className="rpg-slot p-2 bg-[#1c212c] flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 flex-wrap">
                {(['blade', 'axe', 'dagger', 'bow', 'staff'] as ForgeArchetype[]).map((arch) => {
                  const aMeta = ARCHETYPE_ICON_META[arch]
                  const AIcon = aMeta.icon
                  const active = modArchetype === arch
                  return (
                    <button
                      key={arch}
                      type="button"
                      onClick={() => setModArchetype(arch)}
                      className={`stud-btn px-2.5 py-1.5 text-[10.5px] font-display font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5 cursor-pointer ${
                        active ? 'stud-btn-gold' : 'stud-btn-slate opacity-80'
                      }`}
                    >
                      <AIcon className="h-3.5 w-3.5 drop-shadow-[0_1px_0_#161820]" />
                      <span>{aMeta.th}</span>
                    </button>
                  )
                })}
              </div>
              <div className="ml-auto flex items-center gap-2 min-w-[190px]">
                <div className="flex-1 space-y-0.5">
                  <div className="flex justify-between font-mono-code text-[9px] text-[#9aa7bf]">
                    <span className="text-[#7dd3fc] font-bold">Mastery Lv.{masteryEntry.level}/{FORGE_MASTERY_MAX_LEVEL}</span>
                    <span>คืน Alloy {Math.round(masteryPerks.materialReturnChance * 100)}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#12161f] border border-[#2d3446] overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#38bdf8] to-[#fbbf24] transition-all"
                      style={{ width: `${Math.min(100, Math.round((masteryEntry.xp / masteryNext) * 100))}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 2-Zone Tactile Workbench: Left ANVIL | Right ITEM DRAWER */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
              {/* LEFT (7 cols): The Interactive Anvil (Drop Target for Bag Drag & Drop) */}
              <div
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes('application/x-forge-item') || draggingKind) {
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'copy'
                    if (!anvilDropActive) setAnvilDropActive(true)
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setAnvilDropActive(false)
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  handleForgeDrop(e.dataTransfer.getData('application/x-forge-item'))
                }}
                className={`md:col-span-7 rpg-slot p-3.5 bg-[#1b202b] flex flex-col justify-between gap-3 relative overflow-hidden transition ${
                  anvilDropActive ? 'ring-2 ring-[#ffd624] bg-[#24221a]' : ''
                }`}
              >
                {/* Subtle anvil radial glow behind pedestal */}
                <div
                  className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[340px] h-[220px] opacity-25 blur-2xl"
                  style={{ background: rStyle.studBg }}
                />

                {/* Top: Result Weapon Pedestal */}
                <div className="relative z-10 flex flex-col items-center text-center gap-2 pt-1">
                  {/* Compact Tier Preview Switcher (inspect what each Tier needs even if owned 0) */}
                  <div className="flex items-center gap-1 flex-wrap justify-center">
                    {([1, 2, 3, 4, 5] as const).map((t) => {
                      const m = MODULAR_TIER_META[t]
                      const have = getTotalMaterialCount(snapshot, m.alloyKey)
                      const active = modTier === t
                      const canEquip = snapshot.level >= m.reqLevel
                      return (
                        <button
                          key={t}
                          type="button"
                          disabled={!canEquip}
                          title={`T${t} · ใช้ได้ Lv.${m.reqLevel}${canEquip ? ' (ใส่ได้แล้ว)' : ` — ปลดล็อกที่ Lv.${m.reqLevel}`}`}
                          onClick={() => canEquip && setModTier(t)}
                          className={`px-2 py-0.5 rounded-[5px] border-2 border-[#161820] font-mono-code text-[9.5px] font-extrabold transition inline-flex items-center gap-1 ${
                            active
                              ? 'bg-[#ffd624] text-[#161820] cursor-pointer'
                              : !canEquip
                                ? 'bg-[#331d26] text-[#fda4af] opacity-90 cursor-not-allowed'
                                : have >= m.alloyQty
                                  ? 'bg-[#143321] text-[#4ade80] cursor-pointer'
                                  : 'bg-[#161a24] text-[#9aa7bf] hover:text-white cursor-pointer'
                          }`}
                        >
                          {!canEquip && <Lock className="h-2.5 w-2.5 shrink-0" />}
                          <span>T{t}</span>
                          <span className="text-[8px] opacity-80">Lv.{m.reqLevel}</span>
                        </button>
                      )
                    })}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap justify-center">
                    <span
                      className="font-display text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-[5px] border-2 border-[#161820] text-white stud-text-stroke-sm"
                      style={{ background: rStyle.studBadgeBg }}
                    >
                      {rStyle.label} · T{modTier}
                    </span>
                    <span className="font-mono-code text-[10px] font-extrabold px-2 py-0.5 rounded-[5px] border-2 border-[#161820] bg-[#143321] text-[#4ade80]">
                      ATK {modMeta.baseAtk}
                    </span>
                    <span
                      className={`font-mono-code text-[10px] font-extrabold px-2 py-0.5 rounded-[5px] border-2 border-[#161820] inline-flex items-center gap-1 ${
                        snapshot.level >= modMeta.reqLevel
                          ? 'bg-[#143321] text-[#4ade80]'
                          : 'bg-[#3a1620] text-[#ff9bb0]'
                      }`}
                    >
                      {snapshot.level < modMeta.reqLevel && <Lock className="h-3 w-3" />}
                      <span>
                        {snapshot.level >= modMeta.reqLevel
                          ? `Lv.${modMeta.reqLevel} ✓`
                          : `ต้อง Lv.${modMeta.reqLevel} (คุณ Lv.${snapshot.level})`}
                      </span>
                    </span>
                  </div>

                  {/* Hero Weapon Tile on Anvil */}
                  <div
                    className={`stud-card relative w-20 h-20 flex items-center justify-center overflow-hidden transition-transform ${
                      forgingKey === 'modular_forge' ? 'scale-110 animate-pulse' : ''
                    }`}
                    style={{ background: rStyle.studBg }}
                  >
                    <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-30" />
                    <img
                      src="/stud-ui/machines/burst.webp"
                      alt=""
                      draggable={false}
                      className="pointer-events-none absolute inset-0 w-[145%] h-[145%] max-w-none -translate-x-[15%] -translate-y-[15%] object-contain opacity-65"
                    />
                    <ArchIcon
                      className={`relative z-10 h-10 w-10 text-white drop-shadow-[0_3px_0_#161820] ${
                        forgingKey === 'modular_forge' ? 'animate-bounce' : ''
                      }`}
                    />
                    <span className="absolute bottom-0.5 right-0.5 z-20 px-1 rounded-[3px] bg-[#161820]/90 font-mono-code text-[8.5px] font-extrabold text-[#ffd624]">
                      T{modTier}
                    </span>
                  </div>

                  <div className="space-y-0.5">
                    <div className={`font-display text-[15px] font-extrabold stud-text-stroke-sm ${rStyle.text}`}>
                      {ARCHETYPE_ICON_META[modArchetype].label} ({ARCHETYPE_ICON_META[modArchetype].th})
                      {selectedCoreSpec ? ` · ${selectedCoreSpec.name.replace(' Core', '')}` : ''}
                    </div>
                    <div className="flex items-center justify-center gap-2 text-[10px] font-mono-code">
                      <span className="text-[#9aa7bf]">คุณภาพ:</span>
                      <span className={modOreBoost === 'pristine' ? 'text-[#fbbf24] font-bold' : modOreBoost === 'pure' ? 'text-[#22d3ee] font-bold' : 'text-white font-bold'}>
                        {qualityLabel}
                      </span>
                    </div>
                    <div className="mx-auto w-48 h-1.5 rounded-full bg-[#12161f] border border-[#2d3446] overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          modOreBoost === 'pristine'
                            ? 'bg-gradient-to-r from-[#f59e0b] to-[#fde047]'
                            : modOreBoost === 'pure'
                              ? 'bg-gradient-to-r from-[#06b6d4] to-[#67e8f9]'
                              : 'bg-gradient-to-r from-[#64748b] to-[#cbd5e1]'
                        }`}
                        style={{ width: `${qualityPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Connector Divider */}
                <div className="relative z-10 flex items-center gap-2 px-2">
                  <div className="flex-1 h-[2px] bg-[#2c3446]" />
                  <span className="font-display text-[9px] uppercase tracking-wider font-extrabold text-[#9aa7bf]">
                    {draggingKind ? 'ปล่อยเมาส์เพื่อวางลงทั่ง!' : 'คลิกหรือลากวัตถุดิบมาวาง'}
                  </span>
                  <div className="flex-1 h-[2px] bg-[#2c3446]" />
                </div>

                {/* Middle: 4 Clickable Physical Ingredient Sockets */}
                <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {/* Socket 1: Alloy */}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSocket('alloy')
                      setDrawerFilter('alloy')
                    }}
                    className={`rounded-[10px] border-2 p-2 flex flex-col items-center gap-1 text-center cursor-pointer transition shadow-[0_3px_0_#161820] ${
                      draggingKind === 'alloy'
                        ? 'border-[#ffd624] bg-[#3a3016] ring-2 ring-[#ffd624] animate-pulse scale-[1.03]'
                        : activeSocket === 'alloy'
                          ? 'border-[#ffd624] bg-[#2c2516] ring-2 ring-[#ffd624]/40'
                          : alloyOk
                            ? 'border-[#161820] bg-[#222938] hover:border-[#64748b]'
                            : 'border-[#ef4444]/70 bg-[#2f1a22] hover:border-[#fb7185]'
                    }`}
                  >
                    <div
                      className="w-10 h-10 rounded-[8px] border-2 border-[#161820] flex items-center justify-center relative"
                      style={{ background: rStyle.studBg }}
                    >
                      <img
                        src={COST_ICON_META[modMeta.alloyKey]?.img}
                        alt={modMeta.alloyKey}
                        draggable={false}
                        className="w-8 h-8 object-contain pointer-events-none"
                      />
                      <span className="absolute -top-1 -right-1 px-1 rounded bg-[#161820] font-mono-code text-[8px] font-extrabold text-[#ffd624]">
                        T{modTier}
                      </span>
                    </div>
                    <div className="text-[9.5px] font-display font-extrabold text-white leading-tight">โครง Alloy</div>
                    <div className={`font-mono-code text-[9px] font-bold ${alloyOk ? 'text-[#4ade80]' : 'text-[#ff8aa1]'}`}>
                      {alloyHave}/{modMeta.alloyQty}
                    </div>
                  </button>

                  {/* Socket 2: Ore Grade */}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSocket('ore')
                      setDrawerFilter('ore')
                    }}
                    className={`rounded-[10px] border-2 p-2 flex flex-col items-center gap-1 text-center cursor-pointer transition ${
                      draggingKind === 'ore'
                        ? 'border-[#22d3ee] bg-[#163442] ring-2 ring-[#22d3ee] animate-pulse scale-[1.03] shadow-[0_3px_0_#161820]'
                        : modOreBoost === 'none'
                          ? activeSocket === 'ore'
                            ? 'border-dashed border-[#22d3ee] bg-[#141d26] shadow-[inset_0_2px_6px_rgba(0,0,0,0.45)]'
                            : 'border-dashed border-[#364156] bg-[#141821] hover:border-[#64748b] shadow-[inset_0_2px_6px_rgba(0,0,0,0.45)]'
                          : activeSocket === 'ore'
                            ? 'border-[#22d3ee] bg-[#162730] ring-2 ring-[#22d3ee]/40 shadow-[0_3px_0_#161820]'
                            : oreOk
                              ? 'border-[#161820] bg-[#222938] hover:border-[#64748b] shadow-[0_3px_0_#161820]'
                              : 'border-[#ef4444]/70 bg-[#2f1a22] hover:border-[#fb7185] shadow-[0_3px_0_#161820]'
                    }`}
                  >
                    <div
                      className={`relative w-10 h-10 rounded-[8px] flex items-center justify-center ${
                        modOreBoost === 'pristine'
                          ? 'border-2 border-[#161820] bg-gradient-to-b from-[#facc15] to-[#b45309]'
                          : modOreBoost === 'pure'
                            ? 'border-2 border-[#161820] bg-gradient-to-b from-[#22d3ee] to-[#0284c7]'
                            : 'border-2 border-dashed border-[#334155] bg-[#10141c]'
                      }`}
                    >
                      {modOreBoost === 'pure' ? (
                        <img
                          src="/stud-ui/icons_ink/pure_ore_ink.webp"
                          alt="Pure Ore"
                          draggable={false}
                          className="w-8 h-8 object-contain pointer-events-none"
                        />
                      ) : modOreBoost === 'pristine' ? (
                        <img
                          src="/stud-ui/icons_ink/pristine_ore_ink.webp"
                          alt="Pristine Ore"
                          draggable={false}
                          className="w-8 h-8 object-contain pointer-events-none"
                        />
                      ) : (
                        <>
                          <Gem className="h-5 w-5 text-[#334155]" />
                          <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#22d3ee]/20 border border-[#22d3ee]/60 text-[#67e8f9] text-[10px] font-black leading-none flex items-center justify-center">
                            +
                          </span>
                        </>
                      )}
                    </div>
                    <div className="text-[9.5px] font-display font-extrabold text-white leading-tight">
                      {modOreBoost === 'pristine' ? 'Pristine' : modOreBoost === 'pure' ? 'Pure Ore' : 'เกรดแร่'}
                    </div>
                    <div className={`font-mono-code text-[8.5px] font-bold ${modOreBoost === 'none' ? 'text-[#67e8f9]/75' : oreOk ? 'text-[#4ade80]' : 'text-[#ff8aa1]'}`}>
                      {modOreBoost === 'none' ? 'เสริม · คุณภาพ' : `${oreHave}/1`}
                    </div>
                  </button>

                  {/* Socket 3: Core */}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSocket('core')
                      setDrawerFilter('core')
                    }}
                    className={`rounded-[10px] border-2 p-2 flex flex-col items-center gap-1 text-center cursor-pointer transition ${
                      draggingKind === 'core'
                        ? 'border-[#38bdf8] bg-[#16324d] ring-2 ring-[#38bdf8] animate-pulse scale-[1.03] shadow-[0_3px_0_#161820]'
                        : !modCore
                          ? modTier >= 2
                            ? 'border-dashed border-[#f59e0b]/80 bg-[#1f1912] hover:border-[#fbbf24] shadow-[inset_0_2px_6px_rgba(0,0,0,0.45)]'
                            : activeSocket === 'core'
                              ? 'border-dashed border-[#38bdf8] bg-[#131d29] shadow-[inset_0_2px_6px_rgba(0,0,0,0.45)]'
                              : 'border-dashed border-[#364156] bg-[#141821] hover:border-[#64748b] shadow-[inset_0_2px_6px_rgba(0,0,0,0.45)]'
                          : activeSocket === 'core'
                            ? 'border-[#38bdf8] bg-[#172638] ring-2 ring-[#38bdf8]/40 shadow-[0_3px_0_#161820]'
                            : coreOk
                              ? 'border-[#161820] bg-[#222938] hover:border-[#64748b] shadow-[0_3px_0_#161820]'
                              : 'border-[#ef4444]/70 bg-[#2f1a22] hover:border-[#fb7185] shadow-[0_3px_0_#161820]'
                    }`}
                  >
                    <div
                      className={`relative w-10 h-10 rounded-[8px] flex items-center justify-center ${
                        modCore
                          ? 'border-2 border-[#161820] bg-[#161a24]'
                          : modTier >= 2
                            ? 'border-2 border-dashed border-[#f59e0b]/60 bg-[#17120c]'
                            : 'border-2 border-dashed border-[#334155] bg-[#10141c]'
                      }`}
                    >
                      {coreMeta?.img ? (
                        <img src={coreMeta.img} alt="" className="w-7 h-7 object-contain" />
                      ) : modCore ? (
                        <CoreIcon className={`h-5 w-5 ${coreMeta?.color ?? 'text-[#7dd3fc]'}`} />
                      ) : (
                        <>
                          <Sparkles className={`h-5 w-5 ${modTier >= 2 ? 'text-[#f59e0b]/70' : 'text-[#334155]'}`} />
                          <span
                            className={`absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full text-[10px] font-black leading-none flex items-center justify-center border ${
                              modTier >= 2
                                ? 'bg-[#f59e0b]/25 border-[#fbbf24]/80 text-[#fde68a]'
                                : 'bg-[#38bdf8]/20 border-[#38bdf8]/60 text-[#7dd3fc]'
                            }`}
                          >
                            +
                          </span>
                        </>
                      )}
                    </div>
                    <div className="text-[9.5px] font-display font-extrabold text-white leading-tight truncate max-w-full">
                      {selectedCoreSpec ? selectedCoreSpec.name.replace(' Core', '') : 'แกนพลัง'}
                    </div>
                    <div className={`font-mono-code text-[8.5px] font-bold ${!modCore ? (modTier >= 2 ? 'text-[#fbbf24]' : 'text-[#7dd3fc]/75') : coreOk ? 'text-[#4ade80]' : 'text-[#ff8aa1]'}`}>
                      {modCore ? `${coreHave}/${coreNeed}` : modTier >= 2 ? 'บังคับใส่ T2+' : 'เสริม · สกิลแฝง'}
                    </div>
                  </button>

                  {/* Socket 4: Catalyst */}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSocket('catalyst')
                      setDrawerFilter('catalyst')
                    }}
                    className={`rounded-[10px] border-2 p-2 flex flex-col items-center gap-1 text-center cursor-pointer transition ${
                      draggingKind === 'catalyst'
                        ? 'border-[#c084fc] bg-[#2e1e47] ring-2 ring-[#c084fc] animate-pulse scale-[1.03] shadow-[0_3px_0_#161820]'
                        : modCatalyst === 'none'
                          ? activeSocket === 'catalyst'
                            ? 'border-dashed border-[#c084fc] bg-[#1a1526] shadow-[inset_0_2px_6px_rgba(0,0,0,0.45)]'
                            : 'border-dashed border-[#364156] bg-[#141821] hover:border-[#64748b] shadow-[inset_0_2px_6px_rgba(0,0,0,0.45)]'
                          : activeSocket === 'catalyst'
                            ? 'border-[#c084fc] bg-[#251b38] ring-2 ring-[#c084fc]/40 shadow-[0_3px_0_#161820]'
                            : catOk
                              ? 'border-[#161820] bg-[#222938] hover:border-[#64748b] shadow-[0_3px_0_#161820]'
                              : 'border-[#ef4444]/70 bg-[#2f1a22] hover:border-[#fb7185] shadow-[0_3px_0_#161820]'
                    }`}
                  >
                    <div
                      className={`relative w-10 h-10 rounded-[8px] flex items-center justify-center ${
                        modCatalyst !== 'none'
                          ? 'border-2 border-[#161820] bg-[#161a24]'
                          : 'border-2 border-dashed border-[#334155] bg-[#10141c]'
                      }`}
                    >
                      {catMeta?.img ? (
                        <img
                          src={catMeta.img}
                          alt={modCatalyst}
                          draggable={false}
                          className="w-7 h-7 object-contain pointer-events-none"
                        />
                      ) : modCatalyst !== 'none' ? (
                        <CatIcon className={`h-5 w-5 ${catMeta?.color ?? 'text-[#c084fc]'}`} />
                      ) : (
                        <>
                          <FlaskConical className="h-5 w-5 text-[#334155]" />
                          <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#c084fc]/20 border border-[#c084fc]/60 text-[#d8b4fe] text-[10px] font-black leading-none flex items-center justify-center">
                            +
                          </span>
                        </>
                      )}
                    </div>
                    <div className="text-[9.5px] font-display font-extrabold text-white leading-tight truncate max-w-full">
                      {modCatalyst === 'rune' ? 'Rune' : modCatalyst === 'arcaneDust' ? 'Arcane Dust' : modCatalyst === 'reforgeShards' ? 'Shard' : 'ตัวเร่ง'}
                    </div>
                    <div className={`font-mono-code text-[8.5px] font-bold ${modCatalyst === 'none' ? 'text-[#d8b4fe]/75' : catOk ? 'text-[#4ade80]' : 'text-[#ff8aa1]'}`}>
                      {modCatalyst === 'none' ? 'เสริม · ล็อกออฟ' : `${catHave}/${catNeed}`}
                    </div>
                  </button>
                </div>

                {/* Selected Core Implicit Summary + Required Cost Checklist + Big Hammer Action */}
                <div className="relative z-10 space-y-2 pt-1">
                  {selectedCoreSpec && (
                    <div className="rounded-[7px] border-2 border-[#161820] bg-[#142336] px-2.5 py-1.5 text-[10px] text-[#7dd3fc] flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Core: <b>{selectedCoreSpec.implicitLabel}</b></span>
                    </div>
                  )}

                  <div className="rounded-[7px] border-2 border-[#161820] bg-[#151923] px-2.5 py-2 space-y-1.5">
                    <div className="flex items-center justify-between text-[9px] font-display uppercase tracking-wider text-[#9aa7bf] font-extrabold">
                      <span>สิ่งที่ต้องใช้ตี {ARCHETYPE_ICON_META[modArchetype].th} T{modTier}</span>
                      <span className="font-mono-code text-[#fde68a] normal-case">≥112% Maker&apos;s Mark</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <CostChip matKey="gold" need={modMeta.gold} have={snapshot.gold} showHaveWhenShort />
                      <CostChip
                        matKey={modMeta.alloyKey}
                        label={MAT_LABELS[modMeta.alloyKey] ?? undefined}
                        need={modMeta.alloyQty}
                        have={alloyHave}
                        showHaveWhenShort
                      />
                      {modTier >= 2 && !modCore && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] border-2 border-[#161820] bg-[#3a1620] text-[#ff9bb0] font-mono-code text-[10px] font-extrabold leading-none">
                          <Sparkles className="h-3 w-3" />
                          <span>Core (บังคับ T2+)</span>
                        </span>
                      )}
                      {modCore && selectedCoreSpec && (
                        <CostChip
                          matKey={modCore}
                          need={selectedCoreSpec.costQty}
                          have={coreHave}
                          showHaveWhenShort
                        />
                      )}
                      {modOreBoost === 'pure' && <CostChip matKey="pureOre" need={1} have={snapshot.mats.pureOre ?? 0} showHaveWhenShort />}
                      {modOreBoost === 'pristine' && <CostChip matKey="pristineOre" need={1} have={snapshot.mats.pristineOre ?? 0} showHaveWhenShort />}
                      {modCatalyst === 'rune' && <CostChip matKey="rune" need={2} have={snapshot.mats.rune} showHaveWhenShort />}
                      {modCatalyst === 'arcaneDust' && <CostChip matKey="arcaneDust" need={8} have={snapshot.mats.arcaneDust} showHaveWhenShort />}
                      {modCatalyst === 'reforgeShards' && <CostChip matKey="reforgeShards" need={2} have={snapshot.mats.reforgeShards} showHaveWhenShort />}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!modCheck.ok || !onForgeModular || Boolean(forgingKey)}
                    onClick={() => runWithForgeAnim('modular_forge', () => onForgeModular?.(modInput), 1000)}
                    className={`stud-btn w-full py-2.5 text-[12px] font-display font-extrabold stud-text-stroke-sm inline-flex items-center justify-center gap-2 ${
                      forgingKey === 'modular_forge'
                        ? 'stud-btn-orange animate-pulse'
                        : modCheck.ok
                          ? 'stud-btn-gold cursor-pointer'
                          : 'stud-btn-slate opacity-75 cursor-not-allowed'
                    }`}
                  >
                    {forgingKey === 'modular_forge' ? (
                      <>
                        <Hammer className="h-4 w-4 animate-bounce" />
                        <span>กำลังตีเหล็กบนทั่ง (1.0s)...</span>
                      </>
                    ) : modCheck.ok ? (
                      <>
                        <Hammer className="h-4 w-4" />
                        <span>ตี{ARCHETYPE_ICON_META[modArchetype].th} T{modTier}!</span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="h-4 w-4 text-[#ff9bb0]" />
                        <span>{modCheck.reason}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* RIGHT (5 cols): 4x4 RPG Inventory Slot Grid (Click owned item to slot on Anvil) */}
              <div className="md:col-span-5 rpg-slot p-3 bg-[#1f2532] flex flex-col gap-2.5">
                {(() => {
                  type BagSlotEntry = {
                    key: string
                    kind: 'alloy' | 'ore' | 'core' | 'catalyst'
                    dragValue: string | number
                    name: string
                    sub: string
                    tag: string
                    qty: number
                    need?: number
                    locked?: boolean
                    lockReason?: string
                    selected: boolean
                    bg: string
                    img?: string
                    icon?: typeof Gem
                    iconColor?: string
                    onClick: () => void
                  }

                  const entries: BagSlotEntry[] = []

                  // Owned Alloys (T1..T5)
                  for (const t of [1, 2, 3, 4, 5] as const) {
                    const m = MODULAR_TIER_META[t]
                    const qty = getTotalMaterialCount(snapshot, m.alloyKey)
                    if (qty <= 0) continue
                    const ts = RARITY_STYLE[m.rarity] || RARITY_STYLE.common
                    const isLocked = snapshot.level < m.reqLevel
                    entries.push({
                      key: `alloy_${t}`,
                      kind: 'alloy',
                      dragValue: t,
                      name: MAT_LABELS[m.alloyKey] ?? m.alloyKey,
                      sub: isLocked
                        ? `ปลดล็อกที่ Lv.${m.reqLevel} (คุณ Lv.${snapshot.level})`
                        : `Lv.${m.reqLevel} · ATK ${m.baseAtk} · ${m.gold} G`,
                      tag: `T${t}`,
                      qty,
                      need: m.alloyQty,
                      locked: isLocked,
                      lockReason: `Lv.${m.reqLevel}`,
                      selected: modTier === t,
                      bg: ts.studBg,
                      img: COST_ICON_META[m.alloyKey]?.img,
                      onClick: () => {
                        if (isLocked) return
                        setModTier(t)
                        setActiveSocket('alloy')
                      },
                    })
                  }

                  // Owned Ore Grade Boosts
                  const pureQty = getTotalMaterialCount(snapshot, 'pureOre')
                  if (pureQty > 0) {
                    entries.push({
                      key: 'ore_pure',
                      kind: 'ore',
                      dragValue: 'pure',
                      name: 'Pure Ore',
                      sub: 'คุณภาพ 100–112% · กันตกเกรดต่ำ',
                      tag: 'ORE',
                      qty: pureQty,
                      need: 1,
                      selected: modOreBoost === 'pure',
                      bg: 'linear-gradient(180deg, #22d3ee 0%, #0284c7 100%)',
                      img: '/stud-ui/icons_ink/pure_ore_ink.webp',
                      onClick: () => {
                        setModOreBoost((prev) => (prev === 'pure' ? 'none' : 'pure'))
                        setActiveSocket('ore')
                      },
                    })
                  }
                  const pristineQty = getTotalMaterialCount(snapshot, 'pristineOre')
                  if (pristineQty > 0) {
                    entries.push({
                      key: 'ore_pristine',
                      kind: 'ore',
                      dragValue: 'pristine',
                      name: 'Pristine Ore',
                      sub: 'คุณภาพ 108–120% · Masterwork',
                      tag: 'ORE',
                      qty: pristineQty,
                      need: 1,
                      selected: modOreBoost === 'pristine',
                      bg: 'linear-gradient(180deg, #facc15 0%, #b45309 100%)',
                      img: '/stud-ui/icons_ink/pristine_ore_ink.webp',
                      onClick: () => {
                        setModOreBoost((prev) => (prev === 'pristine' ? 'none' : 'pristine'))
                        setActiveSocket('ore')
                      },
                    })
                  }

                  // Owned Zone/Boss Cores
                  for (const c of CORE_IMPLICIT_SPECS) {
                    const qty = getTotalMaterialCount(snapshot, c.key)
                    if (qty <= 0) continue
                    const cMeta = COST_ICON_META[c.key]
                    entries.push({
                      key: `core_${c.key}`,
                      kind: 'core',
                      dragValue: c.key,
                      name: c.name,
                      sub: `${c.zoneLabel} · ${c.implicitLabel}`,
                      tag: 'CORE',
                      qty,
                      need: c.costQty,
                      selected: modCore === c.key,
                      bg: 'linear-gradient(180deg, #1d3557 0%, #0f1d30 100%)',
                      img: cMeta?.img,
                      icon: cMeta?.icon ?? Sparkles,
                      iconColor: cMeta?.color ?? 'text-[#7dd3fc]',
                      onClick: () => {
                        setModCore((prev) => (prev === c.key && modTier === 1 ? null : c.key))
                        setActiveSocket('core')
                      },
                    })
                  }

                  // Owned Catalysts
                  const catDefs: Array<{ id: CatalystKey; matKey: MaterialKey; title: string; sub: string; need: number }> = [
                    { id: 'rune', matKey: 'rune', title: 'Rune', sub: 'การันตี Crit Affix', need: 2 },
                    { id: 'arcaneDust', matKey: 'arcaneDust', title: 'Arcane Dust', sub: 'การันตี ATK / Stat', need: 8 },
                    { id: 'reforgeShards', matKey: 'reforgeShards', title: 'Reforge Shard', sub: '1 Affix ทอง', need: 2 },
                  ]
                  for (const cat of catDefs) {
                    const qty = getTotalMaterialCount(snapshot, cat.matKey)
                    if (qty <= 0) continue
                    const cMeta = COST_ICON_META[cat.matKey]
                    entries.push({
                      key: `cat_${cat.id}`,
                      kind: 'catalyst',
                      dragValue: cat.id,
                      name: cat.title,
                      sub: `${cat.sub} (ใช้ ${cat.need})`,
                      tag: 'CAT',
                      qty,
                      need: cat.need,
                      selected: modCatalyst === cat.id,
                      bg: 'linear-gradient(180deg, #3b2f63 0%, #1e1736 100%)',
                      img: cMeta?.img,
                      icon: cMeta?.icon ?? Sparkles,
                      iconColor: cMeta?.color ?? 'text-[#c084fc]',
                      onClick: () => {
                        setModCatalyst((prev) => (prev === cat.id ? 'none' : cat.id))
                        setActiveSocket('catalyst')
                      },
                    })
                  }

                  const visible = drawerFilter === 'all' ? entries : entries.filter((e) => e.kind === drawerFilter)
                  const TOTAL_SLOTS = 16
                  const emptyCount = Math.max(0, TOTAL_SLOTS - visible.length)

                  return (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-[11px] font-extrabold uppercase tracking-wider text-[#ffd624] stud-text-stroke-sm">
                          วัตถุดิบในตัว / คลัง ({entries.length})
                        </span>
                        <span className="font-mono-code text-[9.5px] text-[#9aa7bf]">
                          คลิกหรือลากไปวางบนทั่ง
                        </span>
                      </div>

                      {/* Filter Strip */}
                      <div className="grid grid-cols-5 gap-1">
                        {(
                          [
                            ['all', 'ทั้งหมด'],
                            ['alloy', 'Alloy'],
                            ['ore', 'แร่'],
                            ['core', 'Core'],
                            ['catalyst', 'ตัวเร่ง'],
                          ] as const
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setDrawerFilter(id)}
                            className={`stud-btn py-1 px-1 text-[9px] font-display font-extrabold stud-text-stroke-sm cursor-pointer ${
                              drawerFilter === id ? 'stud-btn-blue' : 'stud-btn-slate opacity-80'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      {/* 4x4 RPG Inventory Grid */}
                      <div className="grid grid-cols-4 gap-2 p-2 rounded-[10px] border-2 border-[#161820] bg-[#141821] shadow-inner">
                        {visible.map((e) => {
                          const IconComp = e.icon ?? Gem
                          const enough = !e.need || e.qty >= e.need
                          return (
                            <button
                              key={e.key}
                              type="button"
                              disabled={e.locked}
                              draggable={!e.locked}
                              onDragStart={(ev) => {
                                if (e.locked) {
                                  ev.preventDefault()
                                  return
                                }
                                ev.dataTransfer.setData(
                                  'application/x-forge-item',
                                  JSON.stringify({ kind: e.kind, value: e.dragValue }),
                                )
                                ev.dataTransfer.effectAllowed = 'copy'
                                setDraggingKind(e.kind)
                              }}
                              onDragEnd={() => {
                                setDraggingKind(null)
                                setAnvilDropActive(false)
                              }}
                              title={
                                e.locked
                                  ? `${e.name} — ${e.sub}`
                                  : `${e.name} — ${e.sub} (มี ${e.qty}${e.need ? ` / ใช้ ${e.need}` : ''}) · ลากไปวางบนทั่งได้`
                              }
                              onClick={e.onClick}
                              className={`stud-card relative aspect-square rounded-[8px] flex items-center justify-center overflow-hidden transition ${
                                e.locked
                                  ? 'brightness-[0.72] saturate-50 cursor-not-allowed'
                                  : 'cursor-grab active:cursor-grabbing hover:scale-[1.04] active:scale-[0.98]'
                              } ${
                                !e.locked && e.selected
                                  ? 'ring-2 ring-[#ffd624] shadow-[0_0_0_2px_#161820,0_0_12px_rgba(255,214,36,0.45)]'
                                  : ''
                              }`}
                              style={{ background: e.bg }}
                            >
                              {e.locked && (
                                <span className="absolute inset-0 z-30 bg-[#10131c]/45 flex flex-col items-center justify-center gap-0.5 pointer-events-none">
                                  <span className="px-1.5 py-0.5 rounded-[5px] border-2 border-[#161820] bg-[#3a1620]/95 shadow-[0_2px_0_#161820] inline-flex flex-col items-center gap-0">
                                    <Lock className="h-3.5 w-3.5 text-[#ffd1db]" />
                                    <span className="font-mono-code text-[8px] font-extrabold text-white leading-tight">{e.lockReason}</span>
                                  </span>
                                </span>
                              )}
                              <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                              {e.img ? (
                                <img
                                  src={e.img}
                                  alt={e.name}
                                  draggable={false}
                                  className="relative z-10 w-[70%] h-[70%] object-contain pointer-events-none drop-shadow-[0_2px_0_rgba(22,24,32,0.55)]"
                                />
                              ) : (
                                <IconComp className={`relative z-10 w-7 h-7 drop-shadow-[0_2px_0_#161820] ${e.iconColor ?? 'text-white'}`} />
                              )}
                              <span className="absolute top-0.5 left-0.5 z-20 px-1 rounded-[3px] bg-[#161820]/85 font-mono-code text-[7.5px] font-extrabold text-[#ffd624] leading-tight">
                                {e.tag}
                              </span>
                              <span
                                className={`absolute bottom-0.5 right-0.5 z-20 px-1 rounded-[4px] border border-[#161820] font-mono-code text-[8.5px] font-extrabold leading-tight ${
                                  enough ? 'bg-[#161820]/90 text-white' : 'bg-[#7f1d1d] text-[#fecdd3]'
                                }`}
                              >
                                ×{e.qty}
                              </span>
                            </button>
                          )
                        })}
                        {Array.from({ length: emptyCount }).map((_, idx) => (
                          <div
                            key={`empty_${idx}`}
                            className="aspect-square rounded-[8px] border-2 border-[#161820] bg-[#1a1f2b]/75 shadow-[inset_0_2px_4px_rgba(0,0,0,0.45)]"
                          />
                        ))}
                      </div>

                      {/* Bottom Status / Quick Smelt Action */}
                      {!alloyOk ? (
                        <button
                          type="button"
                          onClick={() => setActiveTab('smelt')}
                          className="stud-btn stud-btn-orange w-full py-1.5 text-[10.5px] font-display font-extrabold stud-text-stroke-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Flame className="h-3.5 w-3.5" />
                          <span>ขาด {MAT_LABELS[modMeta.alloyKey] ?? 'Alloy'} ({alloyHave}/{modMeta.alloyQty}) — ไปเตาหลอม →</span>
                        </button>
                      ) : (
                        <div className="rounded-[7px] border-2 border-[#161820] bg-[#143321]/80 px-2.5 py-1.5 text-center font-mono-code text-[10px] font-bold text-[#4ade80]">
                          Alloy พร้อมแล้ว — คลิกของในช่องเพื่อเสริมอาวุธได้
                        </div>
                      )}
                    </>
                  )
                })()}
              </div>
            </div>
          </div>
        )
      })()}

      {/* TAB 3: DEDICATED BLACKSMITH RECIPES (Armor, Shields, Rings, Classic Weapons, Boss Seal, Rift Key) */}
      {activeTab === 'recipes' && (
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#2f3442]/90">
          <div className="rpg-slot p-3 space-y-2.5 bg-[#1f2532]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-[7px] border-2 border-[#161820] bg-gradient-to-b from-[#ffa629] to-[#d97706] shadow-[0_2px_0_#161820] inline-flex items-center justify-center shrink-0">
                  <BookOpen className="h-4 w-4 text-white drop-shadow-[0_1px_0_#161820]" />
                </span>
                <div className="min-w-0">
                  <div className="text-[12.5px] font-display font-extrabold text-white stud-text-stroke-sm truncate">
                    สูตรตีเกราะ / อาวุธคลาสสิก / กุญแจบอส & Prospector
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-mono-code text-[10px]">
                    <span className="text-[#ffd624] font-bold">ปลดล็อกตาม Lv.{snapshot.level} ({blacksmithRecipes.length} สูตร)</span>
                    <span className="text-[#4ade80] font-bold">· ของครบ {recipeCounts.craftable}</span>
                    <span className="text-[#6ee7b7]">· ยา/น้ำมัน/กันแตก อยู่ที่ โต๊ะปรุงยา</span>
                  </div>
                </div>
              </div>
            </div>

              <div className="space-y-2.5 pt-1 border-t-2 border-[#161820]/70">
                {/* Filter Bar + Craftable Toggle + Search */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {(
                    [
                      ['armor', 'เกราะ/โล่/แหวน', Shield, recipeCounts.armor],
                      ['utility', 'กุญแจ/การ์ด/อื่น', FlaskConical, recipeCounts.utility],
                      ['weapon', 'อาวุธคลาสสิก', Swords, recipeCounts.weapon],
                      ['all', 'ทั้งหมด', Layers, recipeCounts.all],
                    ] as const
                  ).map(([id, label, Icon, count]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setCraftFilter(id)}
                      className={`stud-btn px-2.5 py-1 text-[10px] font-display font-extrabold stud-text-stroke-sm inline-flex items-center gap-1 cursor-pointer ${
                        craftFilter === id ? 'stud-btn-gold' : 'stud-btn-slate opacity-85'
                      }`}
                    >
                      <Icon className="h-3 w-3 drop-shadow-[0_1px_0_#161820]" />
                      <span>{label}</span>
                      <span className="font-mono-code text-[9.5px] opacity-85">({count})</span>
                    </button>
                  ))}

                  <div className="relative ml-auto min-w-[150px] flex-1 sm:flex-none">
                    <Search className="pointer-events-none h-3.5 w-3.5 text-[#8c9ab5] absolute left-2 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={craftSearch}
                      onChange={(e) => setCraftSearch(e.target.value)}
                      placeholder="ค้นหาสูตร..."
                      className="w-full rounded-[6px] border-2 border-[#161820] bg-[#161a24] pl-7 pr-2 py-1 text-[10.5px] text-white placeholder-[#738099] focus:outline-none focus:border-[#ffd624]"
                    />
                  </div>
                </div>

                {filteredRecipes.length === 0 ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {Array.from({ length: 8 }).map((_, idx) => (
                        <div
                          key={`recipe_empty_${idx}`}
                          className="rounded-[10px] border-2 border-[#161820] bg-[#161b26]/80 shadow-[inset_0_2px_6px_rgba(0,0,0,0.45)] p-2.5 flex items-center gap-2.5"
                        >
                          <div className="w-14 h-14 shrink-0 rounded-[8px] border-2 border-dashed border-[#2b3446] bg-[#12161f]/70" />
                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="h-3 w-2/3 rounded bg-[#232b3b]/70" />
                            <div className="h-2.5 w-1/2 rounded bg-[#1d2432]/70" />
                            <div className="flex gap-1">
                              <div className="h-4 w-12 rounded-[4px] bg-[#1d2432]/70" />
                              <div className="h-4 w-12 rounded-[4px] bg-[#1d2432]/70" />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="text-center text-[10.5px] font-mono-code text-[#8c9ab5]">
                      ยังไม่มีสูตรที่ปลดล็อกในหมวดนี้สำหรับ Lv.{snapshot.level}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {filteredRecipes.map((r) => {
                      const st = RARITY_STYLE[r.rarity] || RARITY_STYLE.common
                      const tpl = r.templateId ? ITEM_TEMPLATES[r.templateId] : undefined
                      const wMeta = tpl?.weaponModel ? WEAPON_ARCHETYPE_META[tpl.weaponModel] : null
                      const isClassMastery = tpl?.slot === 'weapon' ? hasClassWeaponMastery(snapshot.classId, tpl) : false
                      const costEntries = getRecipeCostEntries(r.cost)
                      const ok = canCraftRecipe(snapshot, r)
                      const missingCount = costEntries.filter(
                        ({ key, need }) => getAvailableAmount(snapshot, key).total < need,
                      ).length

                      return (
                        <div
                          key={r.id}
                          className={`rounded-[10px] border-2 border-[#161820] shadow-[0_3px_0_#161820] p-2.5 flex items-center gap-2.5 transition ${
                            ok ? 'bg-[#1f2634]' : 'bg-[#1a1f2a]/90 opacity-95'
                          }`}
                        >
                          {/* Icon Tile */}
                          <div
                            className="stud-card relative w-14 h-14 shrink-0 flex items-center justify-center overflow-hidden"
                            style={{ background: st.studBg }}
                          >
                            <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                            <ItemIcon
                              item={recipeToIconItem(r)}
                              showBurst={ok}
                              imgClassName="w-11 h-11 object-contain pointer-events-none"
                              emojiClassName="text-2xl leading-none pointer-events-none"
                            />
                            {r.tier && (
                              <span className="absolute top-0.5 left-0.5 z-20 px-1 rounded-[3px] bg-[#161820]/85 font-mono-code text-[8px] font-extrabold text-[#ffd624] leading-tight">
                                T{r.tier}
                              </span>
                            )}
                          </div>

                          {/* Middle Info */}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1">
                              <span className={`font-display text-[12px] font-extrabold stud-text-stroke-sm truncate max-w-full ${st.text}`}>
                                {r.name}
                              </span>
                              <span
                                className="font-display text-[8px] font-extrabold uppercase px-1.5 py-0.5 rounded-[4px] border border-[#161820] text-white stud-text-stroke-sm leading-none shrink-0"
                                style={{ background: st.studBadgeBg }}
                              >
                                {st.label}
                              </span>
                              {wMeta && (
                                <span className="font-mono-code text-[8px] font-extrabold uppercase px-1 py-0.5 rounded-[4px] border border-[#161820] bg-[#2a3142] text-[#e2e8f0] leading-none shrink-0">
                                  {wMeta.label}
                                </span>
                              )}
                              {isClassMastery && (
                                <span className="font-mono-code text-[8px] font-extrabold px-1 py-0.5 rounded-[4px] border border-[#161820] bg-[#15803d] text-[#dcfce7] leading-none shrink-0">
                                  +25%
                                </span>
                              )}
                              {r.tradable && (
                                <span className="font-mono-code text-[8px] font-extrabold uppercase px-1 py-0.5 rounded-[4px] border border-[#161820] bg-[#0ea5e9] text-white leading-none shrink-0">
                                  KUB
                                </span>
                              )}
                            </div>

                            <div className="text-[10px] text-[#b4bfd4] line-clamp-2 leading-snug">
                              {r.desc}
                            </div>

                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {costEntries.map(({ key, need }) => {
                                const av = getAvailableAmount(snapshot, key)
                                return (
                                  <CostChip
                                    key={key}
                                    matKey={key}
                                    need={need}
                                    have={av.total}
                                    bag={av.bag}
                                    vault={av.vault}
                                    showHaveWhenShort
                                  />
                                )
                              })}
                            </div>
                          </div>

                          {/* Action Button */}
                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={!ok || Boolean(forgingKey)}
                              onClick={() => runWithForgeAnim(r.id, () => onCraft(r.id))}
                              className={`stud-btn min-w-[66px] px-2.5 py-2 text-[10.5px] font-display font-extrabold stud-text-stroke-sm inline-flex flex-col items-center justify-center gap-0.5 ${
                                forgingKey === r.id
                                  ? 'stud-btn-orange animate-pulse'
                                  : ok
                                    ? 'stud-btn-green cursor-pointer'
                                    : 'stud-btn-slate opacity-60'
                              }`}
                            >
                              <Hammer className={`h-3.5 w-3.5 drop-shadow-[0_1px_0_#161820] ${forgingKey === r.id ? 'animate-bounce' : ''}`} />
                              <span>{forgingKey === r.id ? 'กำลังตี' : ok ? 'สร้าง' : `ขาด ${missingCount}`}</span>
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
          </div>
        </div>
      )}

      {/* TAB 4: ENHANCE STATION (pick a piece, pick a service, strike) */}
      {activeTab === 'enhance' && (
        <EnhanceStation
          snapshot={snapshot}
          onChainForge={onChainForge}
          onEnhanceItem={onEnhanceItem}
          onRepairAll={onRepairAll}
          onAwakenGear={onAwakenGear}
          onEvolveWeapon={onEvolveWeapon}
        />
      )}
    </ModalFrame>
  )
}
