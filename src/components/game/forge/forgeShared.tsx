'use client'

import { Coins, Flame, Gem, Leaf, Shield, ShieldCheck, Sparkles, TreePine, Wrench } from 'lucide-react'
import { ITEM_TEMPLATES } from '@/game/data/catalog'
import type { ItemInstance, MaterialKey } from '@/game/types'
import type { OwnedOnChainRelic } from '@/hooks/useVerdantContracts'

export const COST_ICON_META: Record<
  'gold' | MaterialKey,
  { label: string; short: string; img?: string; icon?: typeof Gem; color: string }
> = {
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
  dragonwardScroll: { label: 'Dragonward', short: 'Scroll', icon: ShieldCheck, color: 'text-[#fda4af]' },
  pureOre: { label: 'Pure Ore', short: 'Pure', img: '/stud-ui/icons_ink/pure_ore_ink.webp', color: 'text-[#22d3ee]' },
  pristineOre: { label: 'Pristine Ore', short: 'Pristine', img: '/stud-ui/icons_ink/pristine_ore_ink.webp', color: 'text-[#fde047]' },
  reforgeShards: { label: 'Reforge Shard', short: 'R.Shard', img: '/stud-ui/icons_ink/reforge_shard_ink.webp', color: 'text-[#f472b6]' },
  corruptionOrb: { label: 'Corruption Orb', short: 'C.Orb', icon: Flame, color: 'text-[#e879f9]' },
  riftKey: { label: 'Rift Key', short: 'Key', img: '/stud-ui/icons_ink/key_ink.webp', color: 'text-[#e879f9]' },
  seal: { label: 'Boss Seal', short: 'Seal', icon: Shield, color: 'text-[#f59e0b]' },
  cardExtractor: { label: 'Extractor', short: 'Extr', icon: Wrench, color: 'text-[#93c5fd]' },
  alloyIron: { label: 'T1 Iron Alloy', short: 'T1 Alloy', img: '/stud-ui/icons_ink/alloy_iron_ink.webp', color: 'text-[#cbd5e1]' },
  alloyRunesteel: { label: 'T2 Runesteel', short: 'T2 Alloy', img: '/stud-ui/icons_ink/alloy_runesteel_ink.webp', color: 'text-[#60a5fa]' },
  alloySunMythril: { label: 'T3 Sun-Mythril', short: 'T3 Alloy', img: '/stud-ui/icons_ink/alloy_sun_mythril_ink.webp', color: 'text-[#fbbf24]' },
  alloyDragonfrost: { label: 'T4 Dragonfrost', short: 'T4 Alloy', img: '/stud-ui/icons_ink/alloy_dragonfrost_ink.webp', color: 'text-[#67e8f9]' },
  alloyAstralVoid: { label: 'T5 Astral-Void', short: 'T5 Alloy', img: '/stud-ui/icons_ink/alloy_astral_void_ink.webp', color: 'text-[#c084fc]' },
  pelt: { label: 'Pelt', short: 'Pelt', img: '/stud-ui/icons_ink/bear_pelt_ink.webp', color: 'text-[#d6b48a]' },
  rawOre: { label: 'Raw Ore', short: 'Raw', icon: Gem, color: 'text-[#94a3b8]' },
  ember: { label: 'Ember', short: 'Ember', icon: Flame, color: 'text-[#fb923c]' },
  stabilizer: { label: 'Stabilizer Stone', short: 'Stabilizer', icon: ShieldCheck, color: 'text-[#7dd3fc]' },
  blessedStabilizer: { label: 'Blessed Stabilizer', short: 'Blessed', icon: ShieldCheck, color: 'text-[#fde047]' },
  shadowDust: { label: 'Shadow Dust', short: 'Shadow', icon: Sparkles, color: 'text-[#a78bfa]' },
} as Record<string, { label: string; short: string; img?: string; icon?: typeof Gem; color: string }>

export function CostChip({
  label,
  need,
  have,
  bag,
  vault,
  matKey,
  showHaveWhenShort,
}: {
  label?: string
  need: number
  have: number
  bag?: number
  vault?: number
  matKey?: 'gold' | MaterialKey
  showHaveWhenShort?: boolean
}) {
  const ok = have >= need
  const meta = matKey ? COST_ICON_META[matKey] : undefined
  const displayLabel = label ?? meta?.short ?? matKey ?? ''
  const IconComp = meta?.icon
  const tipName = meta?.label ?? displayLabel
  const tip =
    bag !== undefined && vault !== undefined
      ? `${tipName}: มี ${have}/${need} (เป้ ${bag} · คลัง ${vault})`
      : `${tipName}: มี ${have}/${need}`
  return (
    <span
      title={tip}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] border-2 border-[#161820] shadow-[0_1px_0_#161820] font-mono-code text-[10px] font-extrabold leading-none ${
        ok
          ? 'bg-[#1a202c] text-[#e2e8f0]'
          : 'bg-[#3a1620] text-[#ff9bb0]'
      }`}
    >
      {meta?.img ? (
        <img
          src={meta.img}
          alt=""
          draggable={false}
          className="w-3.5 h-3.5 object-contain shrink-0 pointer-events-none"
        />
      ) : IconComp ? (
        <IconComp className={`h-3 w-3 shrink-0 ${ok ? meta?.color ?? 'text-[#e2e8f0]' : 'text-[#ff8aa1]'}`} />
      ) : matKey === 'gold' ? (
        <Coins className="h-3 w-3 shrink-0 text-[#ffd624]" />
      ) : null}
      <span className={ok ? 'text-[#9aa7bf] font-bold' : 'text-[#ff9bb0]'}>{displayLabel}</span>
      <span className={ok ? 'text-white' : 'text-[#ffd1db]'}>
        {showHaveWhenShort && !ok ? `${have}/${need}` : need}
      </span>
    </span>
  )
}

export function relicToIconItem(relic: OwnedOnChainRelic): Partial<ItemInstance> {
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
