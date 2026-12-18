import type { AffixEssence, ItemAffix, ItemInstance } from '@/game/types'

export const MAX_AWAKENING_STARS = 3

export interface RelicShelfBonus {
  atkPct?: number
  critPct?: number
  moveSpdPct?: number
  armorPenPct?: number
  maxHpFlat?: number
  cdrPct?: number
  aspdPct?: number
  bossDmgPct?: number
  magicFindPct?: number
}

export interface RelicArchiveShelf {
  id: string
  title: string
  subtitle: string
  entryIds: string[]
  bonusLabel: string
  bonus: RelicShelfBonus
}

/**
 * Natural Item Utility Loop #1 — Frontier Relic Archive.
 * Players permanently seal unlocked weapons, set armor, or Monster Soul Cards into
 * themed account-wide shelves to unlock permanent passive bonuses.
 */
export const RELIC_ARCHIVE_SHELVES: RelicArchiveShelf[] = [
  {
    id: 'shelf_emerald_arms',
    title: 'คลังศาสตราวุธแนวหน้า',
    subtitle: 'อาวุธระดับกลางจากป่าและเหมือง',
    entryIds: ['wpn_elven_bow', 'wpn_knight_sword', 'wpn_berserker_axe', 'wpn_arcane_staff'],
    bonusLabel: '+3% ATK ถาวร',
    bonus: { atkPct: 0.03 },
  },
  {
    id: 'shelf_mythril_arms',
    title: 'คลังศาสตรามิธริลและเพลิงมังกร',
    subtitle: 'อาวุธระดับสูง Z5–Z8',
    entryIds: ['wpn_mythril_bow', 'wpn_runeblade', 'wpn_titan_cleaver', 'wpn_astral_staff'],
    bonusLabel: '+4% Boss DMG ถาวร',
    bonus: { bossDmgPct: 0.04 },
  },
  {
    id: 'shelf_frontier_defense',
    title: 'เกราะนักรบชายแดน',
    subtitle: 'โล่ ผ้าคลุม และชุดเกราะหลัก',
    entryIds: ['off_iron_kite', 'head_mythril_crown', 'body_emerald_mail', 'cloak_crimson_royal'],
    bonusLabel: '+80 Max HP ถาวร',
    bonus: { maxHpFlat: 80 },
  },
  {
    id: 'shelf_arcane_relics',
    title: 'คัมภีร์และเครื่องรางเวท',
    subtitle: 'ของเสริมพลังคริและคูลดาวน์',
    entryIds: ['off_spell_tome', 'off_wind_quiver', 'cloak_astral_mantle', 'acc_ruby_ring'],
    bonusLabel: '+3% Crit Rate · -3% CDR ถาวร',
    bonus: { critPct: 0.03, cdrPct: 0.03 },
  },
  {
    id: 'shelf_cards_early',
    title: 'การ์ดวิญญาณแนวหน้า (Z1–Z3)',
    subtitle: 'การ์ดมอนสเตอร์ป่าและวิหารจมน้ำ',
    entryIds: ['card_goblin_scout', 'card_goblin_chieftain', 'card_moss_golem'],
    bonusLabel: '+4% Move Speed · +3% ASPD ถาวร',
    bonus: { moveSpdPct: 0.04, aspdPct: 0.03 },
  },
  {
    id: 'shelf_cards_high',
    title: 'การ์ดวิญญาณเขตอันตราย (Z4–Z6)',
    subtitle: 'การ์ดมอนสเตอร์ทะเลทราย เหมือง และหิมะ',
    entryIds: ['card_dreadtide', 'card_pharaoh_colossus', 'card_ironcrag_golem', 'card_frostpeak_sovereign'],
    bonusLabel: '+5% Armor Pen ถาวร',
    bonus: { armorPenPct: 0.05 },
  },
  {
    id: 'shelf_cards_apex',
    title: 'การ์ดวิญญาณราชันย์บอส (Z7–Z8)',
    subtitle: 'การ์ดบอสระดับสูงสุดของทวีป',
    entryIds: ['card_obsidian_colossus', 'card_elder_wyvern', 'card_abyssal_stalker'],
    bonusLabel: '+8% Magic Find · +4% Boss DMG ถาวร',
    bonus: { magicFindPct: 0.08, bossDmgPct: 0.04 },
  },
]

export function getArchiveEntryId(item: ItemInstance): string {
  return item.cardId || item.templateId
}

export function findArchiveShelfForItem(item: ItemInstance): RelicArchiveShelf | null {
  const entryId = getArchiveEntryId(item)
  return RELIC_ARCHIVE_SHELVES.find((s) => s.entryIds.includes(entryId)) ?? null
}

export function canSealToArchive(item: ItemInstance, sealedIds: string[] = []): boolean {
  if (item.locked || item.unextractedZone5 || item.origin === 'starter') return false
  const entryId = getArchiveEntryId(item)
  if (sealedIds.includes(entryId)) return false
  return RELIC_ARCHIVE_SHELVES.some((s) => s.entryIds.includes(entryId))
}

export function computeArchiveBonuses(sealedIds: string[] = []): {
  atkPct: number
  critPct: number
  moveSpdPct: number
  armorPenPct: number
  maxHpFlat: number
  cdrPct: number
  aspdPct: number
  bossDmgPct: number
  magicFindPct: number
  completedShelfIds: string[]
} {
  const out = {
    atkPct: 0,
    critPct: 0,
    moveSpdPct: 0,
    armorPenPct: 0,
    maxHpFlat: 0,
    cdrPct: 0,
    aspdPct: 0,
    bossDmgPct: 0,
    magicFindPct: 0,
    completedShelfIds: [] as string[],
  }
  if (!sealedIds || sealedIds.length === 0) return out
  const set = new Set(sealedIds)
  for (const shelf of RELIC_ARCHIVE_SHELVES) {
    if (shelf.entryIds.every((id) => set.has(id))) {
      out.completedShelfIds.push(shelf.id)
      if (shelf.bonus.atkPct) out.atkPct += shelf.bonus.atkPct
      if (shelf.bonus.critPct) out.critPct += shelf.bonus.critPct
      if (shelf.bonus.moveSpdPct) out.moveSpdPct += shelf.bonus.moveSpdPct
      if (shelf.bonus.armorPenPct) out.armorPenPct += shelf.bonus.armorPenPct
      if (shelf.bonus.maxHpFlat) out.maxHpFlat += shelf.bonus.maxHpFlat
      if (shelf.bonus.cdrPct) out.cdrPct += shelf.bonus.cdrPct
      if (shelf.bonus.aspdPct) out.aspdPct += shelf.bonus.aspdPct
      if (shelf.bonus.bossDmgPct) out.bossDmgPct += shelf.bonus.bossDmgPct
      if (shelf.bonus.magicFindPct) out.magicFindPct += shelf.bonus.magicFindPct
    }
  }
  return out
}

/**
 * Natural Item Utility Loop #2 — Affix Essence Extraction & Imbuing.
 * Distill any T3 Gold Affix off an unlocked gear piece into a reusable AffixEssence,
 * then imbue that exact T3 roll onto a target weapon or armor piece.
 */
export const ESSENCE_EXTRACT_COST = { gold: 150, arcaneDust: 4 }
export const ESSENCE_IMBUE_COST = { gold: 250, arcaneDust: 8, reforgeShards: 1 }

export function getExtractableT3Affixes(item: ItemInstance): Array<{ index: number; affix: ItemAffix }> {
  if (!item.slot || item.locked || item.unextractedZone5 || item.origin === 'starter') return []
  if (!item.affixes || item.affixes.length === 0) return []
  const res: Array<{ index: number; affix: ItemAffix }> = []
  item.affixes.forEach((affix, index) => {
    if (affix.tier === 3) {
      res.push({ index, affix })
    }
  })
  return res
}

export function createAffixEssence(item: ItemInstance, affixIndex: number): AffixEssence | null {
  const affix = item.affixes?.[affixIndex]
  if (!affix || affix.tier !== 3) return null
  return {
    id: `ess_${Date.now().toString(36)}_${Math.floor(Math.random() * 9999)}`,
    affix: { ...affix },
    sourceName: item.name,
    createdAt: Date.now(),
  }
}

export function canImbueEssenceOnItem(target: ItemInstance): boolean {
  if (!target.slot || target.locked || target.corrupted || target.unextractedZone5) return false
  return true
}

/**
 * Natural Item Utility Loop #3 — Duplicate Awakening (★1 -> ★3).
 * Fuse an unlocked duplicate or same-slot/same-rarity gear piece into the target
 * to boost base ATK/DEF/HP by +6% / +12% / +18%.
 */
export function getAwakeningMultiplier(stars = 0): number {
  const clamped = Math.max(0, Math.min(MAX_AWAKENING_STARS, stars))
  return 1 + clamped * 0.06
}

export function getAwakeningCost(currentStars = 0): { gold: number; arcaneDust: number } | null {
  if (currentStars >= MAX_AWAKENING_STARS) return null
  const table = [
    { gold: 180, arcaneDust: 6 },
    { gold: 360, arcaneDust: 12 },
    { gold: 640, arcaneDust: 22 },
  ]
  return table[currentStars] ?? null
}

export function canAwakenWithFodder(target: ItemInstance, fodder: ItemInstance): boolean {
  if (!target.slot || !fodder.slot) return false
  if (target.uid === fodder.uid) return false
  if ((target.awakeningStars || 0) >= MAX_AWAKENING_STARS) return false
  if (fodder.locked || fodder.unextractedZone5 || fodder.origin === 'starter') return false
  if (target.slot !== fodder.slot) return false
  // Exact template match OR same slot + same rarity (keeps duplicate gear useful)
  return target.templateId === fodder.templateId || target.rarity === fodder.rarity
}
