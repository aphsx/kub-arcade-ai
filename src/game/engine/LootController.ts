import * as THREE from 'three'
import type { MonsterRig } from '@/game/data/monsterRigs'
import { monsterSound } from '@/game/audio/cues'
import type { GameAdapters } from '@/game/adapters'
import { applyIconUrlToItem } from '@/game/assets/itemIconBaker'
import { getEnemyDef } from '@/game/ai/EnemyRegistry'
import { hasClassWeaponMastery } from '@/game/combat/DamageFormula'
import { hasEnemyStatus } from '@/game/combat/StatusSystem'
import { createItemInstance, ITEM_TEMPLATES } from '@/game/data/catalog'
import { getZoneAt } from '@/game/data/zones'
import { rollMonsterCardDrop } from '@/game/economy/AffixGenerator'
import type { VfxManager } from '@/game/rendering/vfx/VfxManager'
import type { AudioSynth } from '@/game/systems/audio'
import { ensureQuestSystem, recordQuestEvent } from '@/game/systems/QuestManager'
import { grantPhysicalMaterial } from '@/game/systems/materialLedger'
import { computePlayerStats } from '@/game/systems/stats'
import type {
  AnimController,
  AoeWarning,
  ClassId,
  EnemyEntity,
  EnemyType,
  GameState,
  ItemInstance,
  QuestCounts,
} from '@/game/types'
import { respawnDelayMs, scheduleBossRespawn } from '@/game/engine/bossRespawn'
import { releaseEnemyMesh } from '@/game/engine/entities'
import { getWalkableHeight } from '@/game/world/Heightmap'
import { getRiftEnemyMultipliers, RIFT_ARENA_CENTER } from '@/game/world/RiftManager'

export const ENEMY_LOOT_POOLS: Partial<
  Record<EnemyType, { tier: number; common: string[]; rare: string[] }>
> = {
  // === ZONE 1: Emerald Deepwood (T0/T1 cap — NO T2/T3 weapons!) ===
  goblin: {
    tier: 1,
    common: ['cons_hp_potion', 'good_spice', 'cloak_traveler'],
    rare: ['wpn_iron_blade', 'wpn_rusty_bow', 'wpn_rogue_dagger', 'head_ranger_hood', 'acc_lucky_charm'],
  },
  goblin_archer: {
    tier: 1,
    common: ['cons_hp_potion', 'good_spice', 'off_hunter_quiver'],
    rare: ['wpn_elven_bow', 'off_hunter_quiver', 'acc_lucky_charm'],
  },
  forest_wolf: {
    tier: 1,
    common: ['cons_hp_potion', 'good_silk', 'cloak_traveler'],
    rare: ['head_bear_pelt', 'body_leather_jerkin', 'acc_lucky_charm'],
  },
  chieftain: {
    tier: 1,
    common: ['cons_hp_potion', 'good_silk', 'cloak_traveler', 'off_oak_shield'],
    rare: ['wpn_knight_sword', 'wpn_elven_bow', 'wpn_spiked_mace', 'wpn_ember_wand', 'wpn_iron_knuckles', 'off_iron_kite'],
  },
  warlord: {
    tier: 1,
    common: ['wpn_knight_sword', 'wpn_spiked_mace', 'wpn_elven_bow', 'wpn_iron_knuckles', 'off_iron_kite'],
    rare: ['wpn_duelist_rapier', 'wpn_berserker_axe', 'wpn_composite_bow', 'cloak_crimson_royal', 'acc_lucky_charm'],
  },

  // === ZONE 2: Sunlit Coast (T1/T2 cap) ===
  tideclaw_crab: {
    tier: 2,
    common: ['cons_hp_potion', 'good_gem', 'cloak_traveler'],
    rare: ['off_iron_kite', 'acc_lucky_charm', 'wpn_spiked_mace'],
  },
  smuggler_marauder: {
    tier: 2,
    common: ['cons_hp_potion', 'good_silk', 'cloak_traveler'],
    rare: ['wpn_knight_sword', 'wpn_iron_knuckles', 'wpn_ember_wand', 'acc_lucky_charm'],
  },
  captain_dreadtide: {
    tier: 2,
    common: ['wpn_duelist_rapier', 'wpn_shadow_fang', 'wpn_composite_bow', 'cloak_crimson_royal'],
    rare: ['wpn_vanguard_spear', 'off_wind_quiver', 'acc_ruby_ring', 'acc_prospector_ring'],
  },

  // === ZONE 3: Whispering Jungle Ruins (T2 cap) ===
  moss_golem: {
    tier: 2,
    common: ['cons_hp_potion', 'good_gem', 'off_spell_tome'],
    rare: ['wpn_arcane_staff', 'wpn_ember_wand', 'cloak_crimson_royal', 'acc_ruby_ring'],
  },
  jungle_spider: {
    tier: 2,
    common: ['cons_hp_potion', 'good_silk', 'body_shadow_garb'],
    rare: ['wpn_shadow_fang', 'off_wind_quiver', 'acc_lucky_charm'],
  },
  rootwoken_skeleton: {
    tier: 2,
    common: ['cons_hp_potion', 'good_silk', 'head_iron_helm'],
    rare: ['wpn_duelist_rapier', 'wpn_berserker_axe', 'wpn_shadow_fang', 'wpn_arcane_staff'],
  },
  rootwoken_warden: {
    tier: 2,
    common: ['wpn_arcane_staff', 'wpn_duelist_rapier', 'wpn_berserker_axe', 'wpn_composite_bow', 'body_emerald_mail'],
    rare: ['wpn_vanguard_spear', 'wpn_runeblade', 'cloak_crimson_royal', 'off_wind_quiver', 'acc_ruby_ring'],
  },

  // === ZONE 4: Sunscarred Badlands (T2/T3 cap) ===
  dune_scorpion: {
    tier: 3,
    common: ['cons_hp_potion', 'good_gem', 'good_spice'],
    rare: ['wpn_shadow_fang', 'wpn_berserker_axe', 'acc_ruby_ring'],
  },
  sunscarred_mummy: {
    tier: 3,
    common: ['cons_elixir', 'good_silk', 'good_gem'],
    rare: ['wpn_runeblade', 'wpn_crag_morningstar', 'wpn_mythril_bow', 'body_emerald_mail'],
  },
  pharaoh_colossus: {
    tier: 3,
    common: ['wpn_runeblade', 'wpn_crag_morningstar', 'wpn_shadow_claws', 'body_emerald_mail'],
    rare: ['wpn_starlight_wand', 'wpn_mythril_bow', 'off_aegis_shield', 'cloak_astral_mantle', 'acc_kub_signet'],
  },

  // === ZONE 5: Ironcrag Highlands (T3 cap) ===
  stone_golem: {
    tier: 3,
    common: ['cons_elixir', 'good_gem', 'body_emerald_mail'],
    rare: ['wpn_crag_morningstar', 'wpn_runeblade', 'wpn_mythril_bow', 'off_iron_kite', 'acc_prospector_ring', 'card_goblin_miner'],
  },
  crystal_stalker: {
    tier: 3,
    common: ['cons_elixir', 'good_gem', 'cloak_crimson_royal'],
    rare: ['wpn_shadow_claws', 'wpn_starlight_wand', 'off_wind_quiver', 'acc_ruby_ring'],
  },
  colossus: {
    tier: 3,
    common: ['wpn_crag_morningstar', 'wpn_runeblade', 'body_emerald_mail', 'off_aegis_shield'],
    rare: ['wpn_colossus_warhammer', 'body_mythril_plate', 'head_mythril_crown', 'off_aegis_shield', 'acc_kub_signet'],
  },

  // === ZONE 6: Frostpeak Tundra (T3/T4 cap) ===
  frostfang_wolf: {
    tier: 4,
    common: ['cons_elixir', 'good_gem', 'cloak_crimson_royal'],
    rare: ['wpn_mythril_bow', 'wpn_shadow_claws', 'body_emerald_mail'],
  },
  glacial_yeti: {
    tier: 4,
    common: ['cons_elixir', 'good_gem', 'body_emerald_mail'],
    rare: ['wpn_titan_cleaver', 'wpn_sovereign_halberd', 'body_mythril_plate'],
  },
  frostpeak_sovereign: {
    tier: 4,
    common: ['wpn_titan_cleaver', 'wpn_sovereign_halberd', 'wpn_astral_staff', 'body_mythril_plate'],
    rare: ['wpn_storm_recurve', 'wpn_phantom_dagger', 'off_star_grimoire', 'cloak_astral_mantle', 'head_mythril_crown'],
  },

  // === ZONE 7: Ashen Caldera (T4 base, Wyvern has 4% Mythic jackpot) ===
  flame_drake: {
    tier: 4,
    common: ['cons_elixir', 'good_gem', 'cloak_astral_mantle'],
    rare: ['wpn_storm_recurve', 'wpn_astral_staff', 'body_mythril_plate'],
  },
  ash_templar: {
    tier: 4,
    common: ['cons_elixir', 'good_gem', 'body_mythril_plate'],
    rare: ['wpn_titan_cleaver', 'wpn_colossus_warhammer', 'wpn_sovereign_halberd', 'head_mythril_crown'],
  },
  wyvern: {
    tier: 4,
    common: [
      'wpn_titan_cleaver',
      'wpn_sovereign_halberd',
      'wpn_storm_recurve',
      'wpn_astral_staff',
      'wpn_phantom_dagger',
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

  // === ZONE 8: Obsidian Frontier (T4 base, Stalker has 4% Mythic jackpot) ===
  void_wraith: {
    tier: 4,
    common: ['cons_elixir', 'good_gem', 'cloak_astral_mantle'],
    rare: ['wpn_astral_staff', 'wpn_phantom_dagger', 'off_star_grimoire', 'acc_kub_signet'],
  },
  blighted_knight: {
    tier: 4,
    common: ['cons_elixir', 'good_gem', 'body_mythril_plate'],
    rare: ['wpn_sovereign_halberd', 'wpn_titan_cleaver', 'head_mythril_crown', 'cloak_astral_mantle'],
  },
  abyssal_stalker: {
    tier: 4,
    common: [
      'wpn_phantom_dagger',
      'wpn_astral_staff',
      'wpn_titan_cleaver',
      'cloak_astral_mantle',
      'head_mythril_crown',
      'acc_kub_signet',
    ],
    rare: [
      'wpn_void_fang',
      'wpn_celestial_staff',
      'wpn_inferno_cleaver',
      'wpn_sunforged_blade',
      'wpn_dragon_bow',
      'body_dragonscale',
      'head_wyvern_crest',
      'cloak_wyvern_wings',
      'acc_dragon_amulet',
    ],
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

/** Picks a templateId from a drop list applying tuned Smart Loot Bias toward player's class. */
export function pickSmartLootTemplateId(pickList: string[], classId: ClassId, bias = 0.25): string {
  let tplId = pickList[Math.floor(Math.random() * pickList.length)]
  if (Math.random() < bias) {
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

export interface LootHost {
  state: GameState
  scene: THREE.Scene
  enemies: EnemyEntity[]
  aoeWarnings: AoeWarning[]
  enemyFlashTimers: Map<string, number>
  adapters: GameAdapters
  vfxManager: VfxManager
  audio: AudioSynth
  killStreak: number
  killStreakTimer: number
  spawnWorldDrop: (opts: {
    kind: 'gold' | 'hp_orb' | 'item'
    x: number
    z: number
    amount?: number
    item?: ItemInstance
    spread?: number
  }) => void
  rollFarmedItem: (tplId: string, tier: number) => ItemInstance | null
  spawnGroundRingAoe: (opts: {
    x: number
    z: number
    r: number
    timer: number
    dmg: number
    color: number
    fxColor?: number
    hitLabel?: string
    knockback?: number
    sourceId?: string
  }) => void
  spawnEnemy: (
    type: EnemyType,
    x: number,
    z: number,
    patrolX?: number,
    patrolZ?: number,
    isEvent?: boolean,
    isRift?: boolean,
  ) => EnemyEntity
  applyHitToEnemy: (
    e: EnemyEntity,
    rawDmg: number,
    isCrit?: boolean,
    silent?: boolean,
    poiseDmg?: number,
  ) => void
  hasMythicPassive: (needle: string) => boolean
  hasSet4pc: (setId: string) => boolean
  clearEnemyPendingAttack: (e: EnemyEntity) => void
  restoreEnemyFlash: (e: EnemyEntity) => void
  disposeObject3D: (obj: THREE.Object3D) => void
  spawnParticles: (x: number, y: number, z: number, colorHex: number, count?: number) => void
  spawnFloatingText: (x: number, y: number, z: number, text: string, colorClass?: string) => void
  triggerCamShake: (amount: number) => void
  gainXp: (amount: number) => void
  advanceQuest: (key: keyof QuestCounts, amount?: number) => void
  addItemToPlayerPack: (item: ItemInstance, silent?: boolean) => { ok: boolean }
  scheduleTimeout: (fn: () => void, ms: number) => void
  onPackMemberKilled: (e: EnemyEntity) => void
  pushFeed: (msg: string, colorClass?: string) => void
  persistWalletProfile: () => void
  emit: () => void
}

export function tryDropLootFromEnemy(host: LootHost, e: EnemyEntity, goldMult = 1): void {
  // Redesigned Gold Economy:
  // - Normal trash mobs: 40% chance for small pocket change (15% base gold) -> encourages Quests, Contracts, Bosses & Salvage
  // - Elites: 100% drop at 40% base gold + Arcane Dust
  // - Zone/World Bosses: 100% full Gold Fountain (100% base gold)
  const isBoss = e.role === 'boss' || e.type === 'wyvern'
  const shouldDropGold = isBoss || e.isElite || Math.random() < 0.4
  if (shouldDropGold) {
    const tierGoldFactor = isBoss ? 1.0 : e.isElite ? 0.4 : 0.15
    const totalGold = Math.max(1, Math.round(e.gold * tierGoldFactor * goldMult))
    const coinCount = isBoss ? 6 : e.isElite ? 3 : 1
    const perCoin = Math.max(1, Math.round(totalGold / coinCount))
    for (let i = 0; i < coinCount; i++) {
      host.spawnWorldDrop({
        kind: 'gold',
        x: e.x,
        z: e.z,
        amount: i === coinCount - 1 ? Math.max(1, totalGold - perCoin * (coinCount - 1)) : perCoin,
        spread: isBoss ? 6.5 : 3.0,
      })
    }
  }

  const hpRatio = host.state.hp / Math.max(1, host.state.maxHp)
  if (e.type === 'wyvern') {
    for (let i = 0; i < 2; i++) {
      host.spawnWorldDrop({
        kind: 'hp_orb',
        x: e.x,
        z: e.z,
        amount: Math.round(host.state.maxHp * 0.35),
        spread: 5.5,
      })
    }
  } else {
    const orbChance =
      e.type === 'chieftain' || e.type === 'stone_golem'
        ? hpRatio < 0.85
          ? 0.85
          : 0.45
        : hpRatio < 0.7
          ? 0.42
          : 0.22
    if (Math.random() < orbChance) {
      host.spawnWorldDrop({
        kind: 'hp_orb',
        x: e.x,
        z: e.z,
        amount: Math.round(host.state.maxHp * 0.2),
        spread: 3.0,
      })
    }
  }

  const computed = computePlayerStats(host.state)
  const lukBonus = Math.max(0, host.state.stats.luk - 1) * 0.002 + computed.magicFind * 0.06
  const table = resolveEnemyLootTable(e)
  const isEndgameBoss = e.type === 'wyvern' || e.type === 'abyssal_stalker'
  const isZoneBoss = e.role === 'boss' && !isEndgameBoss
  const isBruiser = e.role === 'bruiser'

  // Layer 1 Heartbeat: steady Arcane Dust income prevents enhancement bottlenecks despite tighter gear drops
  if (isEndgameBoss) {
    host.state.mats.arcaneDust += 20
  } else if (isZoneBoss) {
    host.state.mats.arcaneDust += 10
  } else if (e.isElite) {
    host.state.mats.arcaneDust += 5
    if (Math.random() < 0.35) host.state.mats.reforgeShards += 1
  } else if (isBruiser) {
    if (Math.random() < 0.35) host.state.mats.arcaneDust += 2
  } else if (Math.random() < 0.22) {
    host.state.mats.arcaneDust += 1
  }

  // Layer 2 Disciplined Gear Drop Rates: Trash 3.8%, Bruiser 11%, Elite 36%, Boss 100%
  const baseChance = isEndgameBoss || isZoneBoss
    ? 1.0
    : e.isElite
      ? 0.36
      : isBruiser
        ? 0.11
        : 0.038

  const smartBias = isZoneBoss ? 0.38 : e.isElite || isEndgameBoss ? 0.35 : isBruiser ? 0.3 : 0.25

  if (isEndgameBoss || isZoneBoss || Math.random() < Math.min(0.65, baseChance + lukBonus)) {
    const rareChance = isEndgameBoss
      ? 0 // Main roll stays in T4 pool; separate 4% Mythic jackpot roll below
      : isZoneBoss
        ? Math.min(0.45, 0.32 + lukBonus)
        : e.isElite
          ? Math.min(0.38, 0.28 + lukBonus)
          : isBruiser
            ? Math.min(0.28, 0.2 + lukBonus)
            : Math.min(0.18, 0.12 + lukBonus)
    const pickList = Math.random() < rareChance ? table.rare : table.common
    const tplId = pickSmartLootTemplateId(pickList, host.state.classId, smartBias)
    const inst = host.rollFarmedItem(tplId, table.tier)
    if (inst) {
      if (e.type === 'void_wraith' && inst.matKey === 'astralOre') {
        inst.unextractedZone5 = true
      }
      host.spawnWorldDrop({
        kind: 'item',
        x: e.x,
        z: e.z,
        item: inst,
        spread: isEndgameBoss ? 6.0 : 3.4,
      })
      if (inst.rarity === 'mythic' || (isZoneBoss && inst.rarity === 'epic')) {
        host.vfxManager.spawnPortalSwirl(
          new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z) + 0.5, e.z),
          inst.rarity === 'mythic' ? 0xfbbf24 : 0xa855f7,
        )
        host.audio.play('levelup')
        host.pushFeed(
          `RELIC DROP! ดรอป${inst.rarity === 'mythic' ? ' Mythic' : ' Epic'}: ${inst.name}`,
          inst.rarity === 'mythic' ? 'text-amber-300 font-bold' : 'text-purple-300 font-semibold',
        )
      }
    }
  }

  // Layer 3 Endgame Boss Mythic Jackpot Roll (4% base + small Magic Find scaling)
  if (isEndgameBoss) {
    const mythicChance = Math.min(0.1, 0.04 + computed.magicFind * 0.04)
    if (Math.random() < mythicChance) {
      const mTplId = pickSmartLootTemplateId(table.rare, host.state.classId, 0.35)
      const mInst = host.rollFarmedItem(mTplId, 4)
      if (mInst) {
        host.spawnWorldDrop({ kind: 'item', x: e.x, z: e.z, item: mInst, spread: 5.5 })
        host.vfxManager.spawnPortalSwirl(
          new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z) + 0.5, e.z),
          0xfbbf24,
        )
        host.audio.play('levelup')
        host.pushFeed(`JACKPOT! บอสดรอปไอเทม Mythic: ${mInst.name}!`, 'text-amber-300 font-bold')
      }
    }
  }

  const cardId = rollMonsterCardDrop(
    e.type,
    computed.magicFind,
    host.state.activeRift?.tier ?? 0,
    () => host.adapters.rng.nextFloat(),
  )
  if (cardId) {
    const cardInst = createItemInstance(cardId, { tradable: true, origin: 'farm' })
    if (cardInst) {
      applyIconUrlToItem(cardInst)
      host.spawnWorldDrop({ kind: 'item', x: e.x, z: e.z, item: cardInst, spread: 3.5 })
      host.audio.play('levelup')
      host.pushFeed(`🃏 JACKPOT! ดรอปการ์ดวิญญาณหายาก: ${cardInst.name}!`, 'text-amber-300 font-bold')
    }
  }

  if (e.isElite) {
    // Elite Arcane Dust & Shard granted in tryDropLootFromEnemy
  }
  if (e.role === 'boss' && !host.state.defeatedBosses.includes(e.type)) {
    host.state.defeatedBosses.push(e.type)
  }
  if (e.isRift && host.state.activeRift && !host.state.activeRift.completed) {
    const rift = host.state.activeRift
    if (rift.mutators.some((m) => m.includes('Volatile Dead'))) {
      host.spawnGroundRingAoe({
        x: e.x,
        z: e.z,
        r: 3.4,
        timer: 0.9,
        dmg: Math.round(e.dmg * 1.1),
        color: 0xef4444,
        fxColor: 0xf97316,
        hitLabel: 'Volatile Dead!',
        sourceId: e.id,
      })
    }
    if (!rift.guardianSpawned) {
      rift.kills += e.isElite ? 2 : 1
      if (rift.kills >= rift.targetKills) {
        rift.guardianSpawned = true
        for (let i = host.enemies.length - 1; i >= 0; i--) {
          if (host.enemies[i].isRift && host.enemies[i].id !== e.id) {
            releaseEnemyMesh(host.enemies[i].mesh)
            host.enemies.splice(i, 1)
          }
        }
        const cx = rift.arenaX ?? RIFT_ARENA_CENTER.x
        const cz = rift.arenaZ ?? RIFT_ARENA_CENTER.z
        const guardianTypes: EnemyType[] = ['colossus', 'frostpeak_sovereign', 'abyssal_stalker']
        const gType = guardianTypes[(rift.tier - 1) % guardianTypes.length]
        const mults = getRiftEnemyMultipliers(rift.tier, rift.mutators, rift.juiced, rift.pushedDeeper)
        const guardian = host.spawnEnemy(gType, cx, cz - 8, cx, cz, true)
        guardian.isRift = true
        guardian.maxHp = Math.round(guardian.maxHp * mults.hpMult * 0.9)
        guardian.hp = guardian.maxHp
        guardian.dmg = Math.round(guardian.dmg * mults.dmgMult)
        guardian.name = `RIFT GUARDIAN (T${rift.tier})`
        host.state.bossActive = guardian
        host.triggerCamShake(0.45)
        host.audio.play('alert_horn')
        host.pushFeed(
          `RIFT GUARDIAN ปรากฏตัวแล้ว! ปราบเพื่อรับน้ำพุไอเทม Abyssal Rift Tier ${rift.tier}`,
          'text-purple-300 font-bold',
        )
      }
    } else if (rift.guardianSpawned && e.role === 'boss') {
      rift.completed = true
      rift.portalsSpawned = true
      const clearSec = Math.round(rift.maxTime - rift.timeLeft)
      const mults = getRiftEnemyMultipliers(rift.tier, rift.mutators, rift.juiced, rift.pushedDeeper)
      host.state.riftBestTier = Math.max(host.state.riftBestTier, rift.tier)
      const bonusGold = Math.round((180 + rift.tier * 65) * mults.goldMult)
      const bonusDust = Math.round((12 + rift.tier * 4) * mults.dustMult)
      const bonusShards = Math.round((2 + Math.floor(rift.tier / 2)) * mults.dustMult)
      const bonusXp = Math.round((450 + rift.tier * 140) * (rift.pushedDeeper ? 1.5 : 1))
      host.gainXp(bonusXp)
      rift.unbankedGold = (rift.unbankedGold ?? 0) + bonusGold
      rift.unbankedDust = (rift.unbankedDust ?? 0) + bonusDust
      rift.unbankedShards = (rift.unbankedShards ?? 0) + bonusShards
      if (rift.tier >= 8 && Math.random() < (rift.juiced ? 0.42 : 0.22)) {
        host.state.mats.dragonwardScroll = (host.state.mats.dragonwardScroll ?? 0) + 1
        host.pushFeed('Rift Exclusive! รับ Dragonward Scroll +1', 'text-amber-300 font-bold')
      } else if (rift.tier >= 4 && Math.random() < (rift.juiced ? 0.75 : 0.45)) {
        host.state.mats.dragonwardShard = (host.state.mats.dragonwardShard ?? 0) + 1
        host.pushFeed('Rift Bonus! รับ Dragonward Shard +1', 'text-amber-300 font-semibold')
      }
      // Tier-scaled Rift Guardian gear pool (NO guaranteed Mythic at Rift T1!)
      let riftGearPool: string[]
      let riftRollTier = 2
      if (rift.tier >= 12) {
        const mythicChance = Math.min(0.12, 0.015 + (rift.tier - 12) * 0.008 + (rift.juiced ? 0.02 : 0))
        if (Math.random() < mythicChance) {
          riftGearPool = [
            'wpn_sunforged_blade',
            'wpn_dragon_bow',
            'wpn_void_fang',
            'wpn_inferno_cleaver',
            'wpn_celestial_staff',
            'body_dragonscale',
            'head_wyvern_crest',
            'cloak_wyvern_wings',
            'acc_dragon_amulet',
          ]
          riftRollTier = 4
        } else {
          riftGearPool = [
            'wpn_titan_cleaver',
            'wpn_sovereign_halberd',
            'wpn_storm_recurve',
            'wpn_astral_staff',
            'wpn_phantom_dagger',
            'body_mythril_plate',
            'head_mythril_crown',
            'cloak_astral_mantle',
          ]
          riftRollTier = 4
        }
      } else if (rift.tier >= 8) {
        riftGearPool = [
          'wpn_titan_cleaver',
          'wpn_colossus_warhammer',
          'wpn_sovereign_halberd',
          'wpn_storm_recurve',
          'wpn_astral_staff',
          'wpn_phantom_dagger',
          'body_mythril_plate',
          'off_aegis_shield',
          'off_star_grimoire',
        ]
        riftRollTier = 3
      } else if (rift.tier >= 4) {
        riftGearPool = [
          'wpn_runeblade',
          'wpn_crag_morningstar',
          'wpn_vanguard_spear',
          'wpn_mythril_bow',
          'wpn_starlight_wand',
          'wpn_shadow_claws',
          'body_emerald_mail',
          'acc_kub_signet',
        ]
        riftRollTier = 3
      } else {
        riftGearPool = [
          'wpn_duelist_rapier',
          'wpn_berserker_axe',
          'wpn_composite_bow',
          'wpn_arcane_staff',
          'wpn_shadow_fang',
          'cloak_crimson_royal',
          'off_wind_quiver',
          'acc_ruby_ring',
        ]
        riftRollTier = 2
      }
      const pick = riftGearPool[Math.floor(Math.random() * riftGearPool.length)]
      const dropItem = host.rollFarmedItem(pick, riftRollTier)
      if (dropItem) {
        rift.unbankedItems = [...(rift.unbankedItems ?? []), dropItem]
      }
      const cx = rift.arenaX ?? RIFT_ARENA_CENTER.x
      const cz = rift.arenaZ ?? RIFT_ARENA_CENTER.z
      const ay = getWalkableHeight(cx, cz) + 0.5
      host.vfxManager.spawnPortalSwirl(new THREE.Vector3(cx - 4, ay, cz), 0x38bdf8)
      host.vfxManager.spawnPortalSwirl(new THREE.Vector3(cx + 4, ay, cz), 0xef4444)
      host.audio.play('levelup')
      recordQuestEvent(host.state, { kind: 'clear_rift', amount: 1 })
      if (host.state.walletAddress) {
        void host.adapters.leaderboard.submitRiftClear({
          walletAddress: host.state.walletAddress,
          playerName: host.state.playerName,
          classId: host.state.classId,
          highestTier: rift.tier,
          bestClearSec: clearSec,
          updatedAt: Date.now(),
        })
      }
      host.pushFeed(
        `เคลียร์ Rift T${rift.tier} ใน ${clearSec}s! เลือก Blue Portal (เก็บของปลอดภัย) หรือ Red Portal (Push Deeper T${rift.tier + 1} 2×)!`,
        'text-amber-300 font-bold',
      )
    }
  }
}

export function handleEnemyKill(host: LootHost, e: EnemyEntity): void {
  if (e.dead) return
  const wasBurning = hasEnemyStatus(e, 'burn')
  e.dead = true
  const cry = monsterSound(e.type, 'die')
  host.audio.play(cry.id, { x: e.x, z: e.z, rate: cry.rate })
  if (e.role === 'boss') host.audio.play('body_fall', { x: e.x, z: e.z, rate: 0.6, delay: 0.7 })
  host.clearEnemyPendingAttack(e)
  host.restoreEnemyFlash(e)
  host.enemyFlashTimers.delete(e.id)

  if (wasBurning && host.hasMythicPassive('explode on death')) {
    host.vfxManager.spawnFireballExplosion(new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z) + 0.5, e.z), 3.6)
    for (const other of host.enemies) {
      if (other.dead || other.id === e.id) continue
      if (Math.hypot(other.x - e.x, other.z - e.z) <= 3.6 + other.r) {
        host.applyHitToEnemy(other, 0.4, false, false, 8)
      }
    }
  }

  if (host.hasSet4pc('shadowstalker')) {
    host.state.dashCd = 0
  }

  for (let i = host.aoeWarnings.length - 1; i >= 0; i--) {
    if (host.aoeWarnings[i].sourceId === e.id) {
      host.disposeObject3D(host.aoeWarnings[i].mesh)
      host.aoeWarnings.splice(i, 1)
    }
  }

  host.killStreak = host.killStreakTimer > 0 ? host.killStreak + 1 : 1
  host.killStreakTimer = 7.5
  const streakBonus = Math.min(0.4, Math.max(0, host.killStreak - 1) * 0.08)
  const xpGain = Math.round(e.xp * (1 + streakBonus))

  host.spawnParticles(e.x, 1.2, e.z, 0xef4444, e.type === 'wyvern' ? 32 : 14)
  if (e.type === 'wyvern') host.triggerCamShake(0.65)
  else if (e.role === 'bruiser') host.triggerCamShake(0.22)

  host.gainXp(xpGain)
  const streakTag = host.killStreak >= 2 ? `  🔥×${host.killStreak}` : ''
  host.spawnFloatingText(
    e.x,
    e.type === 'wyvern' ? 4.2 : 2.3,
    e.z,
    `+${xpGain} XP${streakTag}`,
    host.killStreak >= 3 ? 'text-amber-300 font-bold' : 'text-amber-200',
  )
  const eAnim = e.mesh.userData.anim as AnimController | undefined
  if (eAnim) {
    const rig = e.mesh.userData.rig as MonsterRig | undefined
    eAnim.play('death', { force: true, loop: false, lock: 1.0, speed: rig ? rig.deathLen / 0.85 : 1 })
  }

  if (host.state.bossActive?.id === e.id) {
    host.state.bossActive = null
  }
  if (e.type === 'goblin' || e.type === 'chieftain') {
    host.advanceQuest('goblinKills', 1)
    const woodGain = e.type === 'chieftain' ? 2 : Math.random() < 0.4 ? 1 : 0
    if (woodGain > 0) grantPhysicalMaterial(host.state, 'wood', woodGain, { origin: 'farm', tradable: false })
    if (e.type === 'chieftain') {
      grantPhysicalMaterial(host.state, 'iron', 1, { origin: 'farm', tradable: false })
      host.pushFeed(
        `ปราบ Goblin Chieftain! ได้ +${woodGain} Wood, +1 Iron`,
        'text-emerald-300',
      )
    }
  } else if (e.type === 'moss_golem') {
    grantPhysicalMaterial(host.state, 'rune', 1, { origin: 'farm', tradable: false })
    host.advanceQuest('runesMined', 1)
    host.pushFeed('โกเล็มมอสดรอป Runestone +1', 'text-cyan-300')
  } else if (e.type === 'stone_golem') {
    grantPhysicalMaterial(host.state, 'iron', 2, { origin: 'farm', tradable: false })
    if (Math.random() < 0.35 + Math.max(0, host.state.stats.luk - 1) * 0.008) {
      grantPhysicalMaterial(host.state, 'mythril', 1, { origin: 'farm', tradable: true })
      host.advanceQuest('mythrilMined', 1)
      host.pushFeed(
        'Ironcrag Golem ดรอป Mythril Ore +1 — ขายในตลาด KUB [B] ได้!',
        'text-sky-300 font-bold',
      )
    }
  } else if (e.type === 'wyvern') {
    host.state.bossActive = null
    grantPhysicalMaterial(host.state, 'core', 1, { origin: 'farm', tradable: false })
    host.advanceQuest('bossKills', 1)
    host.audio.play('levelup')
    host.pushFeed(
      'โค่น Elder Wyvern! รับ Dragonheart Core (MYTHIC) + รางวัลบนพื้น!',
      'text-amber-300 font-bold',
    )
  } else if (e.type === 'abyssal_stalker') {
    host.state.bossActive = null
    grantPhysicalMaterial(host.state, 'astralOre', 2, { origin: 'farm', tradable: true })
    if (Math.random() < 0.35) {
      host.state.mats.dragonwardShard = (host.state.mats.dragonwardShard ?? 0) + 1
      host.pushFeed('Abyssal Stalker ดรอป Ward Shard +1!', 'text-purple-300 font-bold')
    }
    host.audio.play('levelup')
    host.pushFeed('โค่น Abyssal Stalker! รับ Astral Ore ×2', 'text-purple-300 font-bold')
  } else if (e.role === 'boss') {
    const zId = getZoneAt(e.x, e.z).id
    if (zId === 2) grantPhysicalMaterial(host.state, 'coral', 3, { origin: 'farm', tradable: true })
    else if (zId === 3) grantPhysicalMaterial(host.state, 'rune', 3, { origin: 'farm', tradable: false })
    else if (zId === 4) grantPhysicalMaterial(host.state, 'sunstone', 3, { origin: 'farm', tradable: true })
    else if (zId === 5) grantPhysicalMaterial(host.state, 'mythril', 2, { origin: 'farm', tradable: true })
    else if (zId === 6) grantPhysicalMaterial(host.state, 'frostcrystal', 3, { origin: 'farm', tradable: true })
  } else {
    // Layer 1 Heartbeat: zone material chance from normal/bruiser kills
    const matChance = e.role === 'bruiser' ? 0.55 : 0.28
    if (Math.random() < matChance) {
      const zId = getZoneAt(e.x, e.z).id
      if (zId === 1) grantPhysicalMaterial(host.state, 'wood', 1, { origin: 'farm', tradable: false })
      else if (zId === 2) grantPhysicalMaterial(host.state, 'coral', 1, { origin: 'farm', tradable: true })
      else if (zId === 3) grantPhysicalMaterial(host.state, 'herb', 1, { origin: 'farm', tradable: false })
      else if (zId === 4) grantPhysicalMaterial(host.state, 'sunstone', 1, { origin: 'farm', tradable: true })
      else if (zId === 5) grantPhysicalMaterial(host.state, 'iron', 1, { origin: 'farm', tradable: false })
      else if (zId === 6) grantPhysicalMaterial(host.state, 'frostcrystal', 1, { origin: 'farm', tradable: true })
      else if (zId === 7) host.state.mats.arcaneDust += 2
    }
  }

  const killZone = getZoneAt(e.x, e.z).id
  recordQuestEvent(host.state, {
    kind: 'kill_zone_mobs',
    zoneId: killZone,
    amount: 1,
    isElite: e.isElite,
    isBoss: e.role === 'boss',
  })
  recordQuestEvent(host.state, {
    kind: 'kill_enemy',
    targetKey: e.type,
    zoneId: killZone,
    amount: 1,
    isElite: e.isElite,
    isBoss: e.role === 'boss',
  })
  const qsNow = ensureQuestSystem(host.state, () => host.adapters.rng.nextFloat())
  if (qsNow.activeContract && !qsNow.activeContract.completed && qsNow.activeContract.enemyIds.includes(e.id)) {
    qsNow.activeContract.slainTargets += 1
    if (qsNow.activeContract.slainTargets >= qsNow.activeContract.totalTargets) {
      qsNow.activeContract.completed = true
      qsNow.lastBanner = {
        id: `hc_done_${Date.now()}`,
        badge: 'HUNT CONTRACT COMPLETE',
        title: qsNow.activeContract.title,
        subtitle: 'กดรับรางวัลที่ Quest Tracker ด้านขวา หรือ [J]',
        tone: 'purple',
      }
      host.audio.play('levelup')
      host.pushFeed('ปราบเป้าหมาย Hunt Contract ครบแล้ว! กดรับรางวัลได้เลย', 'text-purple-300 font-bold')
    }
  }

  tryDropLootFromEnemy(host, e, 1 + streakBonus)
  // No synchronous full-profile save per kill (it stalled the kill frame on tablets): host.emit()
  // at the end schedules the debounced idle-time save, flushed on tab hide / page close.
  e.despawnIn = 0.9

  // Director packs are pacing, not population: they never respawn, so they cannot turn into
  // permanent camps and grow the world's enemy count (docs/world/exploration-design.md 5.2)
  if (e.type !== 'wyvern' && !e.isEvent && e.source !== 'director') {
    if (e.role === 'boss') {
      // Zone bosses 8 min, Abyssal Stalker 15 min (exploration-design 5.2); saved, so a reload can't skip it
      scheduleBossRespawn(host.state, e.type, e.homeX, e.homeZ, Date.now() + respawnDelayMs(e), host.scheduleTimeout, host)
    } else {
      host.onPackMemberKilled(e)
    }
  }
  host.emit()
}
