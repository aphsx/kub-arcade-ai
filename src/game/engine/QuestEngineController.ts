import type { GameAdapters } from '@/game/adapters'
import type { AudioSynth } from '@/game/systems/audio'
import {
  grantPhysicalMaterial,
  isPhysicalMaterialKey,
  type PhysicalMaterialKey,
} from '@/game/systems/materialLedger'
import {
  createHuntContractFromOffer,
  ensureQuestSystem,
  generateHuntContractBoard,
  getActiveMainAct,
  getQuestDef,
  resolveQuestTargetCoords,
} from '@/game/systems/QuestManager'
import type { EnemyEntity, EnemyType, GameState, ItemInstance, ModalId } from '@/game/types'

export interface QuestEngineHost {
  state: GameState
  adapters: GameAdapters
  audio: AudioSynth
  gainXp: (amount: number) => void
  rollFarmedItem: (tplId: string, tier: number) => ItemInstance | null
  addItemToPlayerPack: (item: ItemInstance, silent?: boolean) => { ok: boolean }
  spawnEnemy: (
    type: EnemyType,
    x: number,
    z: number,
    patrolX: number,
    patrolZ: number,
    isEvent?: boolean,
    isRift?: boolean,
  ) => EnemyEntity
  openModal: (modal: ModalId) => void
  pushFeed: (msg: string, colorClass?: string) => void
  persistWalletProfile: () => void
  emit: () => void
}

export function claimSagaQuest(host: QuestEngineHost, questId: string): void {
  const qs = ensureQuestSystem(host.state, () => host.adapters.rng.nextFloat())
  const def = getQuestDef(questId)
  const prog = qs.quests[questId]
  if (!def || !prog || !prog.completed || prog.claimed) return
  prog.claimed = true

  if (def.rewards.gold) host.state.gold += def.rewards.gold
  if (def.rewards.xp) host.gainXp(def.rewards.xp)
  if (def.rewards.statPts) host.state.statPts += def.rewards.statPts
  if (def.rewards.mats) {
    for (const [k, v] of Object.entries(def.rewards.mats) as Array<[keyof GameState['mats'], number]>) {
      if (!v) continue
      if (isPhysicalMaterialKey(k)) {
        grantPhysicalMaterial(host.state, k as PhysicalMaterialKey, v, {
          origin: 'farm',
          tradable: k === 'mythril' || k === 'astralOre',
        })
      } else {
        host.state.mats[k] = ((host.state.mats[k] as number) || 0) + v
      }
    }
  }
  if (def.rewards.rareGearRoll) {
    const rarePool = ['wpn_duelist_rapier', 'wpn_composite_bow', 'wpn_arcane_staff', 'wpn_shadow_fang', 'wpn_berserker_axe', 'cloak_crimson_royal']
    const inst = host.rollFarmedItem(rarePool[Math.floor(Math.random() * rarePool.length)], 2)
    if (inst) host.addItemToPlayerPack(inst)
  }

  if (def.layer === 'main') {
    const nextAct = getActiveMainAct(qs)
    qs.pinnedIds = qs.pinnedIds.filter((id) => id !== questId)
    if (nextAct && !qs.pinnedIds.includes(nextAct.id)) {
      qs.pinnedIds = [nextAct.id, ...qs.pinnedIds].slice(0, 2)
      qs.lastBanner = {
        id: `act_${Date.now()}`,
        badge: `ACT ${nextAct.actNumber} UNLOCKED`,
        title: nextAct.title,
        subtitle: nextAct.summary,
        tone: 'gold',
      }
    }
  } else {
    qs.pinnedIds = qs.pinnedIds.filter((id) => id !== questId)
  }

  host.audio.play('levelup')
  host.pushFeed(
    `รับรางวัลเควส "${def.title}" สำเร็จ!${def.rewards.statPts ? ` (+${def.rewards.statPts} Stat Pts)` : ''}`,
    'text-amber-300 font-bold',
  )
  host.persistWalletProfile()
  host.emit()
}

export function togglePinQuest(host: QuestEngineHost, questId: string): void {
  const qs = ensureQuestSystem(host.state, () => host.adapters.rng.nextFloat())
  if (qs.pinnedIds.includes(questId)) {
    qs.pinnedIds = qs.pinnedIds.filter((id) => id !== questId)
  } else {
    qs.pinnedIds = [questId, ...qs.pinnedIds].slice(0, 2)
  }
  host.persistWalletProfile()
  host.emit()
}

export function rerollHuntBoard(host: QuestEngineHost): void {
  const qs = ensureQuestSystem(host.state, () => host.adapters.rng.nextFloat())
  const cost = 80 + host.state.level * 10
  if (host.state.gold < cost) {
    host.pushFeed(`ต้องใช้ ${cost} G เพื่อรีโรลกระดานสัญญาออกล่า`, 'text-rose-300')
    return
  }
  host.state.gold -= cost
  qs.contractBoard = generateHuntContractBoard(host.state.level, () => host.adapters.rng.nextFloat())
  host.audio.play('coin')
  host.pushFeed(`รีโรลกระดานสัญญาออกล่าแล้ว (-${cost} G)`, 'text-cyan-300')
  host.persistWalletProfile()
  host.emit()
}

export function activateHuntContract(host: QuestEngineHost, offerId?: string, juiced = false): void {
  const qs = ensureQuestSystem(host.state, () => host.adapters.rng.nextFloat())
  if (qs.activeContract && !qs.activeContract.completed) {
    host.pushFeed('มี Hunt Contract กำลังดำเนินอยู่แล้ว — ปราบเป้าหมายปัจจุบันก่อน!', 'text-amber-300')
    return
  }
  const offer =
    (offerId ? qs.contractBoard.find((o) => o.id === offerId) : qs.contractBoard[0]) ??
    qs.contractBoard[0]
  if (!offer) return
  if (host.state.gold < offer.goldFee) {
    host.pushFeed(`ต้องการ ${offer.goldFee} G เพื่อเปิดสัญญาออกล่า`, 'text-rose-300')
    return
  }
  if (juiced) {
    const owned = (host.state.mats[offer.juiceMat] as number) || 0
    if (owned < offer.juiceQty) {
      host.pushFeed(`ต้องการ ${offer.juiceLabel} เพื่อ Juice สัญญาออกล่า`, 'text-rose-300')
      return
    }
    host.state.mats[offer.juiceMat] = Math.max(0, owned - offer.juiceQty)
  }
  host.state.gold -= offer.goldFee
  const { contract, spawnTypes } = createHuntContractFromOffer(offer, juiced, () =>
    host.adapters.rng.nextFloat(),
  )
  const spawnedIds: string[] = []
  spawnTypes.forEach((t, i) => {
    const ang = (i / Math.max(1, spawnTypes.length)) * Math.PI * 2
    const sx = contract.targetX + Math.cos(ang) * 4.5
    const sz = contract.targetZ + Math.sin(ang) * 4.5
    const mob = host.spawnEnemy(t, sx, sz, contract.targetX, contract.targetZ, true, true)
    mob.name = juiced ? `[APEX] ${mob.name}` : `[HUNT] ${mob.name}`
    if (juiced) {
      mob.maxHp = Math.round(mob.maxHp * 1.35)
      mob.hp = mob.maxHp
      mob.dmg = Math.round(mob.dmg * 1.2)
    }
    spawnedIds.push(mob.id)
  })
  contract.enemyIds = spawnedIds
  qs.activeContract = contract
  qs.lastBanner = {
    id: `hc_${Date.now()}`,
    badge: juiced ? `APEX HUNT · Z${contract.zoneId}` : `HUNT CONTRACT · Z${contract.zoneId}`,
    title: contract.title,
    subtitle: `เป้าหมายปรากฏตัวที่โซน ${contract.zoneId} — ดูหมุดสีทองบนแผนที่!`,
    tone: 'purple',
  }
  host.audio.play('alert_horn')
  host.pushFeed(`เริ่ม Hunt Contract: ${contract.title} (โซน ${contract.zoneId})!`, 'text-purple-300 font-bold')
  host.persistWalletProfile()
  host.emit()
}

export function claimHuntContract(host: QuestEngineHost): void {
  const qs = ensureQuestSystem(host.state, () => host.adapters.rng.nextFloat())
  const c = qs.activeContract
  if (!c || !c.completed || c.claimed) return
  c.claimed = true
  const mult = c.juiced ? 1.65 : 1.0
  const xpGain = Math.round((750 + c.tier * 500) * mult)
  const shardsGain = Math.round((2 + c.tier) * mult)
  const dustGain = Math.round((6 + c.tier * 4) * mult)
  host.gainXp(xpGain)
  host.state.mats.reforgeShards += shardsGain
  host.state.mats.arcaneDust += dustGain
  if (c.juiced || Math.random() < 0.45) {
    host.state.mats.riftKey += 1
  }
  if (c.tier >= 3 || c.juiced) {
    host.state.mats.dragonwardShard = (host.state.mats.dragonwardShard ?? 0) + (c.juiced ? 2 : 1)
  }
  if (Math.random() < (c.juiced ? 0.65 : 0.35)) {
    host.state.mats.corruptionOrb = (host.state.mats.corruptionOrb ?? 0) + 1
    host.pushFeed('โบนัส Hunt Contract! รับ Abyssal Corruption Orb ×1!', 'text-purple-300 font-bold')
  }
  qs.contractsCompleted += 1
  qs.activeContract = null
  qs.contractBoard = generateHuntContractBoard(host.state.level, () => host.adapters.rng.nextFloat())
  host.audio.play('levelup')
  host.pushFeed(
    `ปิดสัญญา "${c.title}" สำเร็จ! รับ +${xpGain} XP · +${shardsGain} Shards · +${dustGain} Dust`,
    'text-amber-300 font-bold',
  )
  host.persistWalletProfile()
  host.emit()
}

export function toggleCompass(host: QuestEngineHost): void {
  const qs = ensureQuestSystem(host.state, () => host.adapters.rng.nextFloat())
  qs.compassEnabled = !qs.compassEnabled
  host.persistWalletProfile()
  host.emit()
}

export function pingQuestOnAtlas(host: QuestEngineHost, questId?: string): void {
  const qs = ensureQuestSystem(host.state, () => host.adapters.rng.nextFloat())
  const target = resolveQuestTargetCoords(qs, questId)
  if (target) {
    host.state.atlasPingPos = { x: target.x, z: target.z, label: target.label }
  }
  host.openModal('atlas')
}
