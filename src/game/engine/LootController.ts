import * as THREE from 'three'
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
  ResourceNode,
} from '@/game/types'
import { worldToChunk } from '@/game/world/ChunkManager'
import { getWalkableHeight } from '@/game/world/Heightmap'
import { getRiftEnemyMultipliers, RIFT_ARENA_CENTER } from '@/game/world/RiftManager'

export const ENEMY_LOOT_POOLS: Partial<
  Record<EnemyType, { tier: number; common: string[]; rare: string[] }>
> = {
  goblin: {
    tier: 1,
    common: ['cons_hp_potion', 'good_spice', 'cloak_traveler', 'acc_lucky_charm'],
    rare: ['wpn_elven_bow', 'wpn_knight_sword', 'wpn_spiked_mace', 'wpn_ember_wand', 'wpn_iron_knuckles', 'off_iron_kite', 'wpn_shadow_fang'],
  },
  chieftain: {
    tier: 2,
    common: ['wpn_knight_sword', 'wpn_elven_bow', 'wpn_spiked_mace', 'wpn_iron_knuckles', 'off_iron_kite', 'good_silk', 'cons_elixir'],
    rare: ['body_emerald_mail', 'wpn_runeblade', 'wpn_duelist_rapier', 'wpn_vanguard_spear', 'wpn_crag_morningstar', 'off_wind_quiver', 'acc_ruby_ring'],
  },
  moss_golem: {
    tier: 2,
    common: ['wpn_arcane_staff', 'wpn_ember_wand', 'good_gem', 'cloak_crimson_royal', 'acc_ruby_ring', 'cons_elixir'],
    rare: ['wpn_runeblade', 'wpn_vanguard_spear', 'off_star_grimoire', 'cloak_astral_mantle', 'wpn_shadow_fang'],
  },
  rootwoken_skeleton: {
    tier: 2,
    common: ['wpn_spiked_mace', 'wpn_ember_wand', 'wpn_iron_knuckles', 'good_silk', 'cons_hp_potion'],
    rare: ['wpn_duelist_rapier', 'wpn_vanguard_spear', 'wpn_shadow_fang', 'acc_ruby_ring'],
  },
  rootwoken_warden: {
    tier: 3,
    common: ['wpn_runeblade', 'wpn_vanguard_spear', 'wpn_crag_morningstar', 'cons_elixir', 'body_emerald_mail'],
    rare: [
      'wpn_sovereign_halberd',
      'wpn_colossus_warhammer',
      'wpn_starlight_wand',
      'wpn_shadow_claws',
      'off_aegis_shield',
      'cloak_astral_mantle',
    ],
  },
  stone_golem: {
    tier: 3,
    common: ['wpn_berserker_axe', 'wpn_crag_morningstar', 'good_gem', 'cons_elixir', 'body_emerald_mail'],
    rare: [
      'head_mythril_crown',
      'off_aegis_shield',
      'body_mythril_plate',
      'wpn_titan_cleaver',
      'wpn_colossus_warhammer',
      'wpn_sovereign_halberd',
      'wpn_starlight_wand',
      'wpn_shadow_claws',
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
  pushFeed: (msg: string, colorClass?: string) => void
  persistWalletProfile: () => void
  emit: () => void
}

export function tryDropLootFromEnemy(host: LootHost, e: EnemyEntity, goldMult = 1): void {
  const totalGold = Math.round(e.gold * goldMult)
  const coinCount =
    e.type === 'wyvern' ? 6 : e.type === 'chieftain' || e.type === 'stone_golem' ? 3 : 2
  const perCoin = Math.max(1, Math.round(totalGold / coinCount))
  for (let i = 0; i < coinCount; i++) {
    host.spawnWorldDrop({
      kind: 'gold',
      x: e.x,
      z: e.z,
      amount: i === coinCount - 1 ? Math.max(1, totalGold - perCoin * (coinCount - 1)) : perCoin,
      spread: e.type === 'wyvern' ? 6.5 : 3.2,
    })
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
  const lukBonus = Math.max(0, host.state.stats.luk - 1) * 0.005 + computed.magicFind * 0.15
  const table = resolveEnemyLootTable(e)
  const baseChance =
    e.type === 'wyvern'
      ? 1.0
      : e.role === 'boss'
        ? 0.85
        : e.isElite
          ? 0.9
          : e.type === 'chieftain'
            ? 0.45
            : e.type === 'stone_golem'
              ? 0.38
              : e.type === 'moss_golem'
                ? 0.32
                : 0.24

  const rolls = e.type === 'wyvern' ? 2 : e.isElite ? 2 : 1
  for (let r = 0; r < rolls; r++) {
    if (Math.random() >= Math.min(0.95, baseChance + lukBonus) && e.type !== 'wyvern') continue
    const rareChance =
      e.type === 'wyvern'
        ? Math.min(0.35, 0.18 + computed.magicFind * 0.1)
        : Math.min(0.4, 0.18 + lukBonus)
    const pickList = Math.random() < rareChance ? table.rare : table.common
    const tplId = pickSmartLootTemplateId(pickList, host.state.classId)
    const inst = host.rollFarmedItem(tplId, table.tier)
    if (!inst) continue
    if (e.type === 'void_wraith' && inst.matKey === 'astralOre') {
      inst.unextractedZone5 = true
    }
    host.spawnWorldDrop({
      kind: 'item',
      x: e.x,
      z: e.z,
      item: inst,
      spread: e.type === 'wyvern' ? 6.0 : 3.4,
    })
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
    host.state.mats.arcaneDust += 4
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
            host.scene.remove(host.enemies[i].mesh)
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
        host.audio.play('boss')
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
      if (Math.random() < (rift.juiced ? 0.55 : 0.35)) {
        host.state.mats.dragonwardScroll = (host.state.mats.dragonwardScroll ?? 0) + 1
        host.pushFeed('Rift Exclusive! รับ Dragonward Scroll +1', 'text-amber-300 font-bold')
      }
      const riftGearPool = [
        'wpn_sunforged_blade',
        'wpn_dragon_bow',
        'wpn_void_fang',
        'wpn_inferno_cleaver',
        'wpn_celestial_staff',
        'body_dragonscale',
        'head_wyvern_crest',
      ]
      const pick = riftGearPool[Math.floor(Math.random() * riftGearPool.length)]
      const dropItem = host.rollFarmedItem(pick, Math.min(4, 2 + Math.floor(rift.tier / 3)))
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
  if (eAnim) eAnim.play('death', { force: true, loop: false, lock: 1.0 })

  if (host.state.bossActive?.id === e.id) {
    host.state.bossActive = null
  }
  if (e.type === 'goblin' || e.type === 'chieftain') {
    host.advanceQuest('goblinKills', 1)
    const woodGain = e.type === 'chieftain' ? 2 : 1
    host.state.mats.wood += woodGain
    if (e.type === 'chieftain') {
      host.state.mats.iron += 1
      host.pushFeed(
        `⚔️ ปราบ Goblin Chieftain! ได้ +${woodGain} Wood, +1 Iron — เดินเก็บของดรอปบนพื้นได้เลย!`,
        'text-emerald-300',
      )
    }
  } else if (e.type === 'moss_golem') {
    host.state.mats.rune += 1
    host.advanceQuest('runesMined', 1)
    host.pushFeed('🔮 โกเล็มมอสดรอป Runestone +1 (🔒 Soulbound ใช้คราฟต์)', 'text-cyan-300')
  } else if (e.type === 'stone_golem') {
    host.state.mats.iron += 2
    if (Math.random() < 0.35 + Math.max(0, host.state.stats.luk - 1) * 0.008) {
      host.state.mats.mythril += 1
      host.advanceQuest('mythrilMined', 1)
      host.pushFeed(
        '💎 โชคดี! Ironcrag Golem ดรอป Mythril Ore +1 — ขายในตลาด KUB [B] ได้เลย!',
        'text-sky-300 font-bold',
      )
    }
  } else if (e.type === 'wyvern') {
    host.state.bossActive = null
    host.state.mats.core += 1
    host.advanceQuest('bossKills', 1)
    host.audio.play('levelup')
    host.pushFeed(
      '🔥 โค่น Elder Wyvern! รับ Dragonheart Core (MYTHIC) + น้ำพุไอเทม Mythic บนพื้น!',
      'text-amber-300 font-bold',
    )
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
  host.persistWalletProfile()
  e.despawnIn = 0.9

  if (e.type !== 'wyvern' && !e.isEvent) {
    host.scheduleTimeout(() => {
      const targetChunk = worldToChunk(e.homeX, e.homeZ)
      const sameChunkAlive = host.enemies.filter((x) => {
        if (x.dead) return false
        const c = worldToChunk(x.homeX, x.homeZ)
        return c.cx === targetChunk.cx && c.cz === targetChunk.cz
      }).length
      if (sameChunkAlive < 10) {
        host.spawnEnemy(
          e.type,
          e.homeX + (Math.random() - 0.5) * 4,
          e.homeZ + (Math.random() - 0.5) * 4,
          e.homeX,
          e.homeZ,
        )
      }
    }, 12000)
  }
  host.emit()
}

export function handleNodeHarvest(host: LootHost, n: ResourceNode): void {
  n.alive = false
  n.mesh.visible = false
  n.respawn = n.isEvent ? 999 : 16
  host.spawnParticles(
    n.x,
    1.0,
    n.z,
    n.kind === 'mythril' ? 0x38bdf8 : n.kind === 'rune' ? 0x22d3ee : 0xa16207,
    12,
  )
  host.audio.play('loot')

  if (n.kind === 'wood') {
    host.state.mats.wood += 2
    host.gainXp(16)
    host.spawnFloatingText(n.x, 1.8, n.z, '+2 🪵 Wood', 'text-emerald-300')
  } else if (n.kind === 'iron') {
    host.state.mats.iron += 2
    host.gainXp(24)
    host.spawnFloatingText(n.x, 1.8, n.z, '+2 🪨 Iron', 'text-stone-200')
  } else if (n.kind === 'rune') {
    host.state.mats.rune += 1
    host.gainXp(30)
    host.advanceQuest('runesMined', 1)
    recordQuestEvent(host.state, { kind: 'harvest_mat', targetKey: 'rune', zoneId: 3, amount: 1 })
    host.spawnFloatingText(n.x, 1.8, n.z, '+1 🔮 Runestone', 'text-cyan-300')
  } else if (n.kind === 'mythril') {
    host.state.mats.mythril += 1
    host.gainXp(45)
    host.advanceQuest('mythrilMined', 1)
    recordQuestEvent(host.state, { kind: 'harvest_mat', targetKey: 'mythril', zoneId: 5, amount: 1 })
    host.spawnFloatingText(n.x, 2.0, n.z, '+1 💎 Mythril', 'text-sky-300')
    host.pushFeed('💎 ขุดได้ Mythril Ore — เอาไปคราฟต์หรือตั้งขายในตลาด KUB [B] ได้เลย!', 'text-sky-300')
  } else if (n.kind === 'astralOre') {
    const oreItem = createItemInstance('mat_astral_ore', {
      tradable: true,
      origin: 'farm',
      unextractedZone5: true,
    })
    if (oreItem) {
      applyIconUrlToItem(oreItem)
      host.addItemToPlayerPack(oreItem)
    }
    host.gainXp(95)
    host.spawnFloatingText(n.x, 2.1, n.z, '+1 Astral Ore (Unextracted)', 'text-purple-300 font-bold')
    host.pushFeed(
      'ขุดได้ Astral Ore! เดินไปที่ Extraction Shrine เพื่อเก็บเข้าคลังอย่างปลอดภัย (ห้ามใช้ [H] วาร์ป)',
      'text-purple-300 font-semibold',
    )
  } else if (n.kind === 'herb') {
    host.state.mats.herb = (host.state.mats.herb ?? 0) + 2
    host.gainXp(18)
    host.spawnFloatingText(n.x, 1.8, n.z, '+2 Wild Herb', 'text-emerald-300')
  } else if (n.kind === 'coral') {
    host.state.mats.coral = (host.state.mats.coral ?? 0) + 2
    host.gainXp(26)
    host.spawnFloatingText(n.x, 1.8, n.z, '+2 Sea Coral', 'text-rose-300')
  } else if (n.kind === 'sunstone') {
    host.state.mats.sunstone = (host.state.mats.sunstone ?? 0) + 1
    host.gainXp(38)
    host.spawnFloatingText(n.x, 1.9, n.z, '+1 Sunstone', 'text-amber-300')
  } else if (n.kind === 'frostcrystal') {
    host.state.mats.frostcrystal = (host.state.mats.frostcrystal ?? 0) + 1
    host.gainXp(55)
    host.spawnFloatingText(n.x, 2.0, n.z, '+1 Frostcrystal', 'text-sky-200')
  }
  host.persistWalletProfile()
  host.emit()
}
