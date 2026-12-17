import { getEnemyDef } from '@/game/ai/EnemyRegistry'
import { hasClassWeaponMastery } from '@/game/combat/DamageFormula'
import { ITEM_TEMPLATES } from '@/game/data/catalog'
import type { ClassId, EnemyEntity, EnemyType, ItemInstance } from '@/game/types'

export const ENEMY_LOOT_POOLS: Partial<
  Record<EnemyType, { tier: number; common: string[]; rare: string[] }>
> = {
  goblin: {
    tier: 1,
    common: ['cons_hp_potion', 'good_spice', 'cloak_traveler', 'acc_lucky_charm'],
    rare: ['wpn_elven_bow', 'wpn_knight_sword', 'off_iron_kite', 'wpn_shadow_fang'],
  },
  chieftain: {
    tier: 2,
    common: ['wpn_knight_sword', 'wpn_elven_bow', 'off_iron_kite', 'good_silk', 'cons_elixir'],
    rare: ['body_emerald_mail', 'wpn_runeblade', 'off_wind_quiver', 'acc_ruby_ring'],
  },
  moss_golem: {
    tier: 2,
    common: ['wpn_arcane_staff', 'good_gem', 'cloak_crimson_royal', 'acc_ruby_ring', 'cons_elixir'],
    rare: ['wpn_runeblade', 'off_star_grimoire', 'cloak_astral_mantle', 'wpn_shadow_fang'],
  },
  stone_golem: {
    tier: 3,
    common: ['wpn_berserker_axe', 'good_gem', 'cons_elixir', 'body_emerald_mail'],
    rare: [
      'head_mythril_crown',
      'off_aegis_shield',
      'body_mythril_plate',
      'wpn_titan_cleaver',
      'wpn_astral_staff',
      'acc_kub_signet',
    ],
  },
  wyvern: {
    tier: 4,
    common: [
      'wpn_titan_cleaver',
      'wpn_astral_staff',
      'body_mythril_plate',
      'off_star_grimoire',
      'acc_kub_signet',
    ],
    rare: [
      'wpn_dragon_bow',
      'wpn_sunforged_blade',
      'wpn_void_fang',
      'wpn_inferno_cleaver',
      'wpn_celestial_staff',
      'body_dragonscale',
      'head_wyvern_crest',
      'cloak_wyvern_wings',
      'acc_dragon_amulet',
    ],
  },
  warlord: {
    tier: 2,
    common: ['wpn_knight_sword', 'wpn_elven_bow', 'body_emerald_mail', 'acc_ruby_ring'],
    rare: ['wpn_runeblade', 'wpn_berserker_axe', 'cloak_crimson_royal', 'off_wind_quiver'],
  },
  colossus: {
    tier: 3,
    common: ['wpn_berserker_axe', 'body_emerald_mail', 'good_gem', 'cons_elixir'],
    rare: ['head_mythril_crown', 'body_mythril_plate', 'off_aegis_shield', 'wpn_titan_cleaver'],
  },
  void_wraith: {
    tier: 4,
    common: ['mat_astral_ore', 'wpn_astral_staff', 'cloak_astral_mantle', 'acc_kub_signet'],
    rare: ['wpn_dragon_bow', 'wpn_sunforged_blade', 'wpn_void_fang', 'body_dragonscale', 'head_wyvern_crest'],
  },
}

export function resolveEnemyLootTable(e: EnemyEntity): {
  tier: number
  common: string[]
  rare: string[]
} {
  const def = getEnemyDef(e.type)
  return (
    ENEMY_LOOT_POOLS[e.type] ?? {
      tier: Math.max(1, Math.min(4, Math.ceil(def.zoneId / 2))),
      common: def.lootTable.length ? def.lootTable : ['cons_hp_potion', 'good_silk'],
      rare: def.lootTable.length ? def.lootTable : ['wpn_elven_bow', 'acc_ruby_ring'],
    }
  )
}

/** Picks a templateId from a drop list applying 60% Smart Loot Bias toward player's class. */
export function pickSmartLootTemplateId(pickList: string[], classId: ClassId): string {
  let tplId = pickList[Math.floor(Math.random() * pickList.length)]
  if (Math.random() < 0.6) {
    const classPreferred = pickList.filter((id) => {
      const t = ITEM_TEMPLATES[id]
      if (!t) return false
      if (t.slot === 'weapon') return hasClassWeaponMastery(classId, t as unknown as ItemInstance)
      return t.slot === 'body' || t.slot === 'head' || t.slot === 'cloak' || t.slot === 'accessory'
    })
    if (classPreferred.length > 0) {
      tplId = classPreferred[Math.floor(Math.random() * classPreferred.length)]
    }
  }
  return tplId
}
