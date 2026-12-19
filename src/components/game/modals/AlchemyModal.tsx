'use client'

import {
  Check,
  Coins,
  Flame,
  FlaskConical,
  Gem,
  Layers,
  Leaf,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sparkles,
  TreePine,
  Wrench,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ItemIcon } from '@/components/game/ItemIcon'
import { ITEM_TEMPLATES } from '@/game/data/catalog'
import { RARITY_STYLE } from '@/game/data/rarity'
import { FORGE_RECIPES } from '@/game/data/recipes'
import {
  canImbueEssenceOnItem,
  ESSENCE_EXTRACT_COST,
  ESSENCE_IMBUE_COST,
  getExtractableT3Affixes,
} from '@/game/economy/ItemUtilitySystem'
import { getMaterialBreakdown, getTotalMaterialCount } from '@/game/systems/materialLedger'
import type { ForgeRecipe, GameUISnapshot, ItemInstance, MaterialKey } from '@/game/types'
import { ModalFrame } from './ModalFrame'

interface AlchemyModalProps {
  open: boolean
  snapshot: GameUISnapshot
  onClose: () => void
  onCraft: (recipeId: string) => void
  onSynthesizeCards?: (cardUids: string[]) => void
  onExtractEssence?: (itemUid: string, affixIdx: number) => void
  onImbueEssence?: (targetUid: string, essenceId: string, replaceIdx: number) => void
}

const ALCHEMY_RECIPE_IDS = new Set([
  'alch_hp_potion',
  'alch_food_atk',
  'alch_oil_flame',
  'alch_oil_bleed',
  'alch_oil_frost',
  'alch_pure_whetstone',
  'alch_stabilizer',
  'alch_blessed_stabilizer',
  'alch_dragonward',
  'craft_dragonward_from_shards',
  'craft_card_extractor',
])

export function isAlchemyRecipe(r: ForgeRecipe): boolean {
  return ALCHEMY_RECIPE_IDS.has(r.id) || r.id.startsWith('alch_')
}

const COST_META: Record<string, { label: string; short: string; img?: string; icon?: typeof Gem; color: string }> = {
  gold: { label: 'Gold', short: 'G', img: '/stud-ui/icons_ink/gold_coin.svg', color: 'text-[#ffd624]' },
  wood: { label: 'Timber', short: 'Wood', icon: TreePine, color: 'text-[#fb923c]' },
  iron: { label: 'Iron', short: 'Iron', img: '/stud-ui/icons_ink/gear_ink.webp', color: 'text-[#e2e8f0]' },
  rune: { label: 'Rune', short: 'Rune', img: '/stud-ui/icons_ink/rune_ink.webp', color: 'text-[#60a5fa]' },
  mythril: { label: 'Mythril', short: 'Myth', icon: Gem, color: 'text-[#38bdf8]' },
  core: { label: 'Core', short: 'Core', img: '/stud-ui/icons_ink/chest_ink.webp', color: 'text-[#ff8aa1]' },
  arcaneDust: { label: 'Arcane Dust', short: 'Dust', img: '/stud-ui/icons_ink/arcane_dust_ink.webp', color: 'text-[#c084fc]' },
  herb: { label: 'Herb', short: 'Herb', icon: Leaf, color: 'text-[#4ade80]' },
  coral: { label: 'Coral', short: 'Coral', img: '/stud-ui/icons_ink/coral_ink.webp', color: 'text-[#2dd4bf]' },
  sunstone: { label: 'Sunstone', short: 'Sun', img: '/stud-ui/icons_ink/sunstone_ink.webp', color: 'text-[#fbbf24]' },
  frostcrystal: { label: 'Frostcrystal', short: 'Frost', img: '/stud-ui/icons_ink/frostcrystal_ink.webp', color: 'text-[#67e8f9]' },
  astralOre: { label: 'Astral Ore', short: 'Astral', img: '/stud-ui/icons_ink/astral_ore_ink.webp', color: 'text-[#a78bfa]' },
  dragonwardShard: { label: 'Ward Shard', short: 'Shard', img: '/stud-ui/icons_ink/wyvern_crest_ink.webp', color: 'text-[#fb7185]' },
  pureOre: { label: 'Pure Ore', short: 'Pure', img: '/stud-ui/icons_ink/pure_ore_ink.webp', color: 'text-[#22d3ee]' },
  alloyIron: { label: 'T1 Iron Alloy', short: 'T1 Alloy', img: '/stud-ui/icons_ink/alloy_iron_ink.webp', color: 'text-[#cbd5e1]' },
  reforgeShards: { label: 'Reforge Shard', short: 'R.Shard', img: '/stud-ui/icons_ink/reforge_shard_ink.webp', color: 'text-[#f472b6]' },
  cardExtractor: { label: 'Extractor', short: 'Extr', icon: Wrench, color: 'text-[#93c5fd]' },
}

function getCostEntries(cost: ForgeRecipe['cost']): Array<{ key: 'gold' | MaterialKey; need: number }> {
  const out: Array<{ key: 'gold' | MaterialKey; need: number }> = []
  if ((cost.gold ?? 0) > 0) out.push({ key: 'gold', need: cost.gold })
  for (const [k, v] of Object.entries(cost)) {
    if (k !== 'gold' && typeof v === 'number' && v > 0) out.push({ key: k as MaterialKey, need: v })
  }
  return out
}

function recipeToIcon(r: ForgeRecipe): Partial<ItemInstance> {
  const tpl = r.templateId ? ITEM_TEMPLATES[r.templateId] : undefined
  if (tpl) {
    return {
      templateId: tpl.templateId,
      name: r.name,
      rarity: r.rarity,
      icon: tpl.icon,
      iconUrl: tpl.iconUrl,
    }
  }
  if (r.matOutput?.key === 'dragonwardScroll') return { name: r.name, rarity: r.rarity, iconUrl: '/stud-ui/icons_ink/wyvern_crest_ink.webp' }
  if (r.matOutput?.key === 'stabilizer' || r.matOutput?.key === 'blessedStabilizer') {
    return { name: r.name, rarity: r.rarity, iconUrl: '/stud-ui/icons_ink/rune_ink.webp' }
  }
  return { name: r.name, rarity: r.rarity, iconUrl: '/stud-ui/icons_ink/potion_ink.webp' }
}

function AlchCostChip({
  matKey,
  need,
  snapshot,
}: {
  matKey: 'gold' | MaterialKey
  need: number
  snapshot: GameUISnapshot
}) {
  const have = matKey === 'gold' ? snapshot.gold : getTotalMaterialCount(snapshot, matKey)
  const bd = matKey === 'gold' ? undefined : getMaterialBreakdown(snapshot, matKey)
  const ok = have >= need
  const meta = COST_META[matKey]
  const IconComp = meta?.icon
  const tip =
    bd !== undefined
      ? `${meta?.label ?? matKey}: มี ${have}/${need} (เป้ ${bd.bag} · คลัง ${bd.vault})`
      : `${meta?.label ?? matKey}: มี ${have}/${need}`
  return (
    <span
      title={tip}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] border-2 border-[#161820] shadow-[0_1px_0_#161820] font-mono-code text-[10px] font-extrabold leading-none ${
        ok ? 'bg-[#1a202c] text-[#e2e8f0]' : 'bg-[#3a1620] text-[#ff9bb0]'
      }`}
    >
      {meta?.img ? (
        <img src={meta.img} alt="" draggable={false} className="w-3.5 h-3.5 object-contain shrink-0 pointer-events-none" />
      ) : IconComp ? (
        <IconComp className={`h-3 w-3 shrink-0 ${ok ? meta?.color : 'text-[#ff8aa1]'}`} />
      ) : matKey === 'gold' ? (
        <Coins className="h-3 w-3 shrink-0 text-[#ffd624]" />
      ) : null}
      <span className={ok ? 'text-[#9aa7bf] font-bold' : 'text-[#ff9bb0]'}>{meta?.short ?? matKey}</span>
      <span className={ok ? 'text-white' : 'text-[#ffd1db]'}>{ok ? need : `${have}/${need}`}</span>
    </span>
  )
}

type BrewCategory = 'all' | 'potion' | 'oil' | 'guard'

export function AlchemyModal({
  open,
  snapshot,
  onClose,
  onCraft,
  onSynthesizeCards,
  onExtractEssence,
  onImbueEssence,
}: AlchemyModalProps) {
  const [tab, setTab] = useState<'brew' | 'essence'>('brew')
  const [cat, setCat] = useState<BrewCategory>('all')
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>('alch_hp_potion')
  const [brewingId, setBrewingId] = useState<string | null>(null)
  const [synthPicked, setSynthPicked] = useState<string[]>([])
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [])

  const runBrew = (id: string, fn: () => void) => {
    if (brewingId) return
    setBrewingId(id)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      setBrewingId(null)
      fn()
    }, 360)
  }

  const allAlchemyRecipes = useMemo(() => FORGE_RECIPES.filter(isAlchemyRecipe), [])

  const matchCat = (r: ForgeRecipe, c: BrewCategory) => {
    if (c === 'all') return true
    if (c === 'potion') return r.id === 'alch_hp_potion' || r.id === 'alch_food_atk'
    if (c === 'oil') return r.id.startsWith('alch_oil_') || r.id === 'alch_pure_whetstone'
    return r.id.includes('stabilizer') || r.id.includes('dragonward') || r.id === 'craft_card_extractor'
  }

  const canCraft = (r: ForgeRecipe) =>
    getCostEntries(r.cost).every(({ key, need }) =>
      key === 'gold' ? snapshot.gold >= need : getTotalMaterialCount(snapshot, key) >= need,
    )

  const filtered = useMemo(
    () => allAlchemyRecipes.filter((r) => matchCat(r, cat)),
    [allAlchemyRecipes, cat],
  )

  const activeRecipe =
    filtered.find((r) => r.id === selectedRecipeId) ?? filtered[0] ?? allAlchemyRecipes[0] ?? null

  const TOTAL_SLOTS = 16
  const emptyCount = Math.max(0, TOTAL_SLOTS - filtered.length)

  const weaponTarget = snapshot.equipment.weapon
  const essences = snapshot.affixEssences ?? []
  const extractable = useMemo(
    () =>
      snapshot.gridItems
        .map((it) => ({ item: it, t3s: getExtractableT3Affixes(it) }))
        .filter((x) => x.t3s.length > 0),
    [snapshot.gridItems],
  )
  const unlockedCards = useMemo(
    () => snapshot.gridItems.filter((it) => Boolean(it.cardId) && !it.locked),
    [snapshot.gridItems],
  )

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="Sunhaven Alchemy"
      subtitle="โต๊ะปรุงยา · น้ำมันอาวุธ · ยันต์กันแตก · สกัด Affix & รวมการ์ด"
      icon={<FlaskConical className="h-4 w-4 text-[#dcfce7]" />}
      headerGradient="linear-gradient(180deg, #3df24c 0%, #12ab22 100%)"
      maxWidthClass="max-w-[920px]"
      heightClass="h-[min(86vh,680px,calc(100dvh-1.5rem))]"
    >
      {/* Tab Bar */}
      <div className="flex items-center gap-1.5 px-3.5 py-2 bg-[#1c2620] border-b-[3px] border-[#161820] shrink-0">
        <button
          type="button"
          onClick={() => setTab('brew')}
          className={`stud-btn px-3 py-1.5 text-[11px] font-display font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5 cursor-pointer ${
            tab === 'brew' ? 'stud-btn-green' : 'stud-btn-slate opacity-80'
          }`}
        >
          <FlaskConical className="h-3.5 w-3.5 drop-shadow-[0_1px_0_#161820]" />
          <span>ปรุงยา & น้ำมัน ({allAlchemyRecipes.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('essence')}
          className={`stud-btn px-3 py-1.5 text-[11px] font-display font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5 cursor-pointer ${
            tab === 'essence' ? 'stud-btn-blue' : 'stud-btn-slate opacity-80'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 drop-shadow-[0_1px_0_#161820]" />
          <span>สกัด & รวมการ์ด</span>
        </button>
        <div className="ml-auto hidden sm:flex items-center gap-2 font-mono-code text-[10.5px]">
          <span className="px-2 py-0.5 rounded bg-[#161820] text-[#ffd624] font-extrabold">
            {snapshot.gold.toLocaleString()} G
          </span>
          <span className="px-2 py-0.5 rounded bg-[#161820] text-[#4ade80] font-extrabold">
            Herb {getTotalMaterialCount(snapshot, 'herb')}
          </span>
          <span className="px-2 py-0.5 rounded bg-[#161820] text-[#c084fc] font-extrabold">
            Dust {snapshot.mats.arcaneDust}
          </span>
        </div>
      </div>

      {/* TAB 1: 4x4 SLOT GRID + CAULDRON WORKBENCH */}
      {tab === 'brew' && (
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#1f2924]/95">
          {/* Category Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'ทั้งหมด', Layers],
                ['potion', 'ยา & อาหาร', Leaf],
                ['oil', 'น้ำมันอาวุธ', Flame],
                ['guard', 'ของกันแตก', ShieldCheck],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setCat(id)}
                className={`stud-btn px-2.5 py-1 text-[10px] font-display font-extrabold stud-text-stroke-sm inline-flex items-center gap-1 cursor-pointer ${
                  cat === id ? 'stud-btn-gold' : 'stud-btn-slate opacity-85'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* 2-Zone Workbench: Left 4x4 Recipe Grid | Right Cauldron Preview */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
            {/* LEFT (7 cols): 4x4 RPG Recipe Slot Grid */}
            <div className="md:col-span-7 rpg-slot p-3 bg-[#18211d] space-y-2">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-display font-extrabold uppercase tracking-wider text-[#4ade80] stud-text-stroke-sm">
                  ชั้นวางสูตรปรุงยา (คลิกเลือก)
                </span>
                <span className="font-mono-code text-[#9ab5a8]">
                  ขอบเขียว = ของครบพร้อมปรุง
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2 p-2 rounded-[10px] border-2 border-[#161820] bg-[#121815] shadow-inner">
                {filtered.map((r) => {
                  const st = RARITY_STYLE[r.rarity] || RARITY_STYLE.common
                  const ok = canCraft(r)
                  const selected = activeRecipe?.id === r.id
                  return (
                    <button
                      key={r.id}
                      type="button"
                      title={r.name}
                      onClick={() => setSelectedRecipeId(r.id)}
                      className={`stud-card relative aspect-square rounded-[9px] flex items-center justify-center overflow-hidden cursor-pointer transition hover:scale-[1.04] active:scale-[0.98] ${
                        selected
                          ? 'ring-2 ring-[#ffd624] shadow-[0_0_0_2px_#161820,0_0_12px_rgba(255,214,36,0.45)]'
                          : ok
                            ? 'ring-2 ring-[#4ade80]'
                            : 'brightness-[0.82]'
                      }`}
                      style={{ background: st.studBg }}
                    >
                      <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                      <ItemIcon
                        item={recipeToIcon(r)}
                        showBurst={ok || selected}
                        imgClassName="w-[70%] h-[70%] object-contain pointer-events-none"
                        emojiClassName="text-3xl leading-none pointer-events-none"
                      />
                      {ok && (
                        <span className="absolute top-0.5 right-0.5 z-20 w-4 h-4 rounded-full bg-[#16a34a] border border-[#161820] flex items-center justify-center">
                          <Check className="h-2.5 w-2.5 text-white stroke-[3]" />
                        </span>
                      )}
                      {r.tradable && (
                        <span className="absolute top-0.5 left-0.5 z-20 px-1 rounded-[3px] bg-[#0ea5e9] border border-[#161820] font-mono-code text-[7px] font-extrabold text-white leading-tight">
                          KUB
                        </span>
                      )}
                      <span className="absolute bottom-0 inset-x-0 z-20 px-1 py-0.5 bg-[#101412]/80 font-display text-[8px] font-bold text-white truncate leading-tight">
                        {r.name.replace(/ Weapon Oil| Soul Card| ×\d+/, '')}
                      </span>
                    </button>
                  )
                })}
                {Array.from({ length: emptyCount }).map((_, idx) => (
                  <div
                    key={`alch_empty_${idx}`}
                    className="aspect-square rounded-[9px] border-2 border-[#161820] bg-[#161d19]/70 shadow-[inset_0_2px_4px_rgba(0,0,0,0.45)]"
                  />
                ))}
              </div>
            </div>

            {/* RIGHT (5 cols): Cauldron Preview */}
            <div className="md:col-span-5 rpg-slot p-3.5 bg-[#18211d] flex flex-col justify-between gap-3 relative overflow-hidden">
              {activeRecipe && (() => {
                const st = RARITY_STYLE[activeRecipe.rarity] || RARITY_STYLE.common
                const entries = getCostEntries(activeRecipe.cost)
                const ok = canCraft(activeRecipe)
                const missing = entries.filter(({ key, need }) =>
                  key === 'gold' ? snapshot.gold < need : getTotalMaterialCount(snapshot, key) < need,
                ).length
                return (
                  <>
                    <div
                      className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[260px] h-[180px] opacity-25 blur-2xl"
                      style={{ background: st.studBg }}
                    />
                    <div className="relative z-10 flex flex-col items-center text-center gap-2.5 pt-2">
                      <span
                        className="font-display text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-[5px] border-2 border-[#161820] text-white stud-text-stroke-sm"
                        style={{ background: st.studBadgeBg }}
                      >
                        {st.label}
                        {activeRecipe.tradable ? ' · KUB' : ''}
                      </span>

                      <div
                        className={`stud-card relative w-24 h-24 flex items-center justify-center overflow-hidden transition-transform ${
                          brewingId === activeRecipe.id ? 'scale-110 animate-pulse' : ''
                        }`}
                        style={{ background: st.studBg }}
                      >
                        <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-30" />
                        <img
                          src="/stud-ui/machines/burst.webp"
                          alt=""
                          draggable={false}
                          className="pointer-events-none absolute inset-0 w-[145%] h-[145%] max-w-none -translate-x-[15%] -translate-y-[15%] object-contain opacity-65"
                        />
                        <ItemIcon
                          item={recipeToIcon(activeRecipe)}
                          imgClassName="w-16 h-16 object-contain pointer-events-none"
                          emojiClassName="text-5xl leading-none pointer-events-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className={`font-display text-[15px] font-extrabold stud-text-stroke-sm ${st.text}`}>
                          {activeRecipe.name}
                        </div>
                        <p className="text-[10.5px] text-[#b4c9bf] leading-snug max-w-[260px]">
                          {activeRecipe.desc}
                        </p>
                      </div>
                    </div>

                    <div className="relative z-10 space-y-2.5">
                      <div className="rounded-[8px] border-2 border-[#161820] bg-[#121815] p-2.5 space-y-1.5">
                        <div className="text-[9px] font-display uppercase tracking-wider text-[#9ab5a8] font-extrabold">
                          วัตถุดิบที่ใช้ปรุง
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {entries.map(({ key, need }) => (
                            <AlchCostChip key={key} matKey={key} need={need} snapshot={snapshot} />
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!ok || Boolean(brewingId)}
                        onClick={() => runBrew(activeRecipe.id, () => onCraft(activeRecipe.id))}
                        className={`stud-btn w-full py-2.5 text-[12px] font-display font-extrabold stud-text-stroke-sm inline-flex items-center justify-center gap-2 ${
                          brewingId === activeRecipe.id
                            ? 'stud-btn-orange animate-pulse'
                            : ok
                              ? 'stud-btn-green cursor-pointer'
                              : 'stud-btn-slate opacity-65'
                        }`}
                      >
                        <FlaskConical className={`h-4 w-4 ${brewingId === activeRecipe.id ? 'animate-bounce' : ''}`} />
                        <span>
                          {brewingId === activeRecipe.id
                            ? 'กำลังปรุง...'
                            : ok
                              ? 'ปรุงเลย!'
                              : `ขาดวัตถุดิบ ${missing} อย่าง`}
                        </span>
                      </button>
                    </div>
                  </>
                )
              })()}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ESSENCE & SOUL CARD SYNTHESIS */}
      {tab === 'essence' && (
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#1f2924]/95">
          {/* Affix Essence */}
          <div className="rpg-slot p-3 space-y-2 bg-[#1b2420]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-display text-[12px] font-extrabold text-[#38bdf8] stud-text-stroke-sm">
                <Sparkles className="h-4 w-4" />
                <span>Affix Essence (มี {essences.length})</span>
              </span>
              <div className="flex gap-1">
                <AlchCostChip matKey="gold" need={ESSENCE_EXTRACT_COST.gold} snapshot={snapshot} />
                <AlchCostChip matKey="arcaneDust" need={ESSENCE_EXTRACT_COST.arcaneDust} snapshot={snapshot} />
              </div>
            </div>

            {essences.length > 0 && weaponTarget && canImbueEssenceOnItem(weaponTarget) && onImbueEssence && (
              <div className="rounded-[7px] border-2 border-[#161820] bg-[#142029] p-2 space-y-1.5">
                <div className="text-[10px] text-amber-200 font-semibold">
                  ถ่ายทอดลงอาวุธที่ใส่อยู่: <b>{weaponTarget.name}</b> ({ESSENCE_IMBUE_COST.gold}G + {ESSENCE_IMBUE_COST.arcaneDust}D + {ESSENCE_IMBUE_COST.reforgeShards}S)
                </div>
                <div className="flex flex-wrap gap-1">
                  {essences.map((ess) => (
                    <button
                      key={ess.id}
                      type="button"
                      disabled={
                        snapshot.gold < ESSENCE_IMBUE_COST.gold ||
                        snapshot.mats.arcaneDust < ESSENCE_IMBUE_COST.arcaneDust ||
                        snapshot.mats.reforgeShards < ESSENCE_IMBUE_COST.reforgeShards
                      }
                      onClick={() => runBrew('imbue', () => onImbueEssence(weaponTarget.uid, ess.id, 0))}
                      className="stud-btn stud-btn-blue px-2 py-1 text-[9.5px] font-extrabold stud-text-stroke-sm disabled:opacity-45 cursor-pointer"
                    >
                      ใส่ {ess.affix.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {onExtractEssence && extractable.length > 0 ? (
              <div className="space-y-1">
                <div className="text-[10px] text-[#b4c9bf]">สกัด Affix ทอง T3 จากอุปกรณ์ในกระเป๋า:</div>
                <div className="flex flex-wrap gap-1.5">
                  {extractable.flatMap(({ item, t3s }) =>
                    t3s.map(({ index, affix }) => (
                      <button
                        key={`${item.uid}_${index}`}
                        type="button"
                        disabled={
                          snapshot.gold < ESSENCE_EXTRACT_COST.gold ||
                          snapshot.mats.arcaneDust < ESSENCE_EXTRACT_COST.arcaneDust
                        }
                        onClick={() => runBrew('extract', () => onExtractEssence(item.uid, index))}
                        className="px-2 py-1 rounded-[6px] bg-amber-950/70 border-2 border-[#161820] text-amber-200 text-[9.5px] font-bold hover:bg-amber-900/70 disabled:opacity-45 cursor-pointer"
                      >
                        สกัด {affix.label} ({item.name})
                      </button>
                    )),
                  )}
                </div>
              </div>
            ) : (
              <div className="text-[10px] text-[#9ab5a8]">
                เมื่อดรอปอุปกรณ์ที่ติด Affix สีทอง (T3) สามารถสกัดเก็บไว้ยัดใส่อาวุธหลักได้ที่นี่
              </div>
            )}
          </div>

          {/* Soul Card Synthesis */}
          {onSynthesizeCards && (
            <div className="rpg-slot p-3 space-y-2 bg-[#1b2420]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-display text-[12px] font-extrabold text-[#fde68a] stud-text-stroke-sm">
                  <RefreshCw className="h-4 w-4" />
                  <span>Soul Card Synthesis (3→1)</span>
                </span>
                <div className="flex gap-1">
                  <AlchCostChip matKey="arcaneDust" need={10} snapshot={snapshot} />
                  <AlchCostChip matKey="gold" need={180} snapshot={snapshot} />
                </div>
              </div>
              {unlockedCards.length < 3 ? (
                <div className="text-[10px] text-[#9ab5a8]">
                  ต้องการ Soul Card ที่ปลดล็อกแล้ว 3 ใบในกระเป๋า (มี {unlockedCards.length})
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {unlockedCards.map((c) => {
                      const picked = synthPicked.includes(c.uid)
                      return (
                        <button
                          key={c.uid}
                          type="button"
                          onClick={() =>
                            setSynthPicked((prev) =>
                              prev.includes(c.uid) ? prev.filter((x) => x !== c.uid) : [...prev.slice(-2), c.uid],
                            )
                          }
                          className={`px-2 py-1 rounded-[6px] text-[10px] font-bold border-2 border-[#161820] cursor-pointer ${
                            picked ? 'bg-[#eab308] text-[#161820]' : 'bg-[#171f1b] text-[#cbd5e1]'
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
                    className="stud-btn stud-btn-gold w-full py-2 text-[11px] font-display font-extrabold stud-text-stroke-sm disabled:opacity-55 cursor-pointer"
                  >
                    รวมการ์ด 3→1 ({synthPicked.length}/3)
                  </button>
                </>
              )}
            </div>
          )}

          {/* Small note about Blacksmith */}
          <div className="rounded-[8px] border-2 border-[#161820] bg-[#16201b] px-3 py-2 flex items-center gap-2 text-[10px] text-[#9ab5a8]">
            <Shield className="h-3.5 w-3.5 text-[#ffd624] shrink-0" />
            <span>ต้องการหลอม Alloy, ตีอาวุธ/เกราะ หรือตีบวก +1..+15? ไปที่ <b>โรงตีเหล็ก [C]</b></span>
          </div>
        </div>
      )}
    </ModalFrame>
  )
}
