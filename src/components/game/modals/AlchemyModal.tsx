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
  Search,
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
  const [onlyCraftable, setOnlyCraftable] = useState(true)
  const [search, setSearch] = useState('')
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allAlchemyRecipes.filter((r) => {
      if (!matchCat(r, cat)) return false
      if (onlyCraftable && !canCraft(r)) return false
      if (q && !r.name.toLowerCase().includes(q) && !r.desc.toLowerCase().includes(q)) return false
      return true
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allAlchemyRecipes, cat, onlyCraftable, search, snapshot.gold, snapshot.mats, snapshot.gridItems, snapshot.storageItems])

  const craftableCount = useMemo(
    () => allAlchemyRecipes.filter(canCraft).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allAlchemyRecipes, snapshot.gold, snapshot.mats, snapshot.gridItems, snapshot.storageItems],
  )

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
      heightClass="h-[min(86vh,700px,calc(100dvh-1.5rem))]"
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

      {/* TAB 1: BREWING */}
      {tab === 'brew' && (
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#1f2924]/95">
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

            <button
              type="button"
              onClick={() => setOnlyCraftable((v) => !v)}
              className={`stud-btn px-2.5 py-1 text-[10px] font-display font-extrabold stud-text-stroke-sm inline-flex items-center gap-1 cursor-pointer ${
                onlyCraftable ? 'stud-btn-green' : 'stud-btn-slate opacity-85'
              }`}
            >
              <Check className="h-3 w-3" />
              <span>ปรุงได้ ({craftableCount})</span>
            </button>

            <div className="relative ml-auto min-w-[150px] flex-1 sm:flex-none">
              <Search className="pointer-events-none h-3.5 w-3.5 text-[#8ca398] absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหายา/น้ำมัน..."
                className="w-full rounded-[6px] border-2 border-[#161820] bg-[#141c18] pl-7 pr-2 py-1 text-[10.5px] text-white placeholder-[#738a7f] focus:outline-none focus:border-[#4ade80]"
              />
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-[8px] border-2 border-dashed border-[#344b3f] bg-[#16201b]/70 py-8 px-3 text-center space-y-2.5">
              <div className="text-[11px] text-[#9ab5a8]">
                {onlyCraftable
                  ? 'ยังไม่มีสูตรที่วัตถุดิบพอในหมวดนี้'
                  : 'ไม่พบสูตรที่ตรงเงื่อนไข'}
              </div>
              {onlyCraftable && (
                <button
                  type="button"
                  onClick={() => setOnlyCraftable(false)}
                  className="stud-btn stud-btn-slate px-3 py-1.5 text-[10.5px] font-display font-extrabold stud-text-stroke-sm cursor-pointer"
                >
                  ดูสูตรทั้งหมด ({allAlchemyRecipes.length})
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {filtered.map((r) => {
                const st = RARITY_STYLE[r.rarity] || RARITY_STYLE.common
                const entries = getCostEntries(r.cost)
                const ok = canCraft(r)
                const missing = entries.filter(({ key, need }) =>
                  key === 'gold' ? snapshot.gold < need : getTotalMaterialCount(snapshot, key) < need,
                ).length
                return (
                  <div
                    key={r.id}
                    className={`rounded-[10px] border-2 border-[#161820] shadow-[0_3px_0_#161820] p-2.5 flex items-center gap-2.5 ${
                      ok ? 'bg-[#1b2922]' : 'bg-[#171f1b]/95 opacity-95'
                    }`}
                  >
                    <div
                      className="stud-card relative w-14 h-14 shrink-0 flex items-center justify-center overflow-hidden"
                      style={{ background: st.studBg }}
                    >
                      <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-25" />
                      <ItemIcon
                        item={recipeToIcon(r)}
                        showBurst={ok}
                        imgClassName="w-11 h-11 object-contain pointer-events-none"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className={`font-display text-[12px] font-extrabold stud-text-stroke-sm truncate max-w-full ${st.text}`}>
                          {r.name}
                        </span>
                        <span
                          className="font-display text-[8px] font-extrabold uppercase px-1.5 py-0.5 rounded-[4px] border border-[#161820] text-white stud-text-stroke-sm leading-none"
                          style={{ background: st.studBadgeBg }}
                        >
                          {st.label}
                        </span>
                        {r.tradable && (
                          <span className="font-mono-code text-[8px] font-extrabold px-1 py-0.5 rounded-[4px] border border-[#161820] bg-[#0ea5e9] text-white leading-none">
                            KUB
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-[#b4c9bf] line-clamp-2 leading-snug">{r.desc}</div>
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {entries.map(({ key, need }) => (
                          <AlchCostChip key={key} matKey={key} need={need} snapshot={snapshot} />
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!ok || Boolean(brewingId)}
                      onClick={() => runBrew(r.id, () => onCraft(r.id))}
                      className={`stud-btn min-w-[64px] px-2.5 py-2 text-[10.5px] font-display font-extrabold stud-text-stroke-sm inline-flex flex-col items-center justify-center gap-0.5 shrink-0 ${
                        brewingId === r.id ? 'stud-btn-orange animate-pulse' : ok ? 'stud-btn-green cursor-pointer' : 'stud-btn-slate opacity-60'
                      }`}
                    >
                      <FlaskConical className={`h-3.5 w-3.5 ${brewingId === r.id ? 'animate-bounce' : ''}`} />
                      <span>{brewingId === r.id ? 'กำลังปรุง' : ok ? 'ปรุง' : `ขาด ${missing}`}</span>
                    </button>
                  </div>
                )
              })}
            </div>
          )}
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
