import * as THREE from 'three'
import type { GameAdapters } from '@/game/adapters'
import { applyIconUrlToItem } from '@/game/assets/itemIconBaker'
import { createItemInstance, makeUid, resolveItemReqLevel } from '@/game/data/catalog'
import { hasClassWeaponMastery } from '@/game/combat/DamageFormula'
import { FORGE_RECIPES } from '@/game/data/recipes'
import { MONSTER_CARDS, rollAffixesForItem, synthesizeSoulCardResult } from '@/game/economy/AffixGenerator'
import {
  calcRepairRequirements,
  getEnhanceRule,
  getSalvageYield,
  resolveAbyssalCorruption,
  resolveEnhancement,
} from '@/game/economy/EnhancementSystem'
import {
  canAwakenWithFodder,
  canImbueEssenceOnItem,
  canSealToArchive,
  computeArchiveBonuses,
  createAffixEssence,
  ESSENCE_EXTRACT_COST,
  ESSENCE_IMBUE_COST,
  findArchiveShelfForItem,
  getArchiveEntryId,
  getAwakeningCost,
  MAX_AWAKENING_STARS,
} from '@/game/economy/ItemUtilitySystem'
import type { VfxManager } from '@/game/rendering/vfx/VfxManager'
import type { AudioSynth } from '@/game/systems/audio'
import {
  consumeMaterial,
  getTotalMaterialCount,
  grantPhysicalMaterial,
  syncPhysicalMatsMirror,
  type PhysicalMaterialKey,
} from '@/game/systems/materialLedger'
import { recordQuestEvent } from '@/game/systems/QuestManager'
import { syncEquippedWeaponRef } from '@/game/systems/state'
import { getPlayerAtk, getPlayerDef, getPlayerMaxHp } from '@/game/systems/stats'
import { addItemToGrid, autoPackGrid, canPlace, findFreeSpot } from '@/game/systems/tetris'
import type { EquipmentSlotId, GameState, ItemInstance, QuestCounts } from '@/game/types'

export interface ForgeHost {
  state: GameState
  playerGroup: THREE.Group
  adapters: GameAdapters
  vfxManager: VfxManager
  audio: AudioSynth
  pushFeed: (msg: string, colorClass?: string) => void
  persistWalletProfile: () => void
  refreshPlayerAppearance: () => void
  addItemToPlayerPack: (item: ItemInstance, silent?: boolean) => { ok: boolean }
  advanceQuest: (key: keyof QuestCounts, amount?: number) => void
  emit: () => void
}

function emitForgePopup(detail: Record<string, unknown>): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('vr:reward-popup', { detail }))
}

export async function enhanceSlot(
  host: ForgeHost,
  slotId: EquipmentSlotId,
  useProtection = false,
): Promise<void> {
  const item = host.state.equipment[slotId]
  if (!item) {
    host.pushFeed(`ไม่มีอุปกรณ์สวมใส่ในช่อง ${slotId}`, 'text-[#e5989b]')
    return
  }
  if (item.corrupted) {
    host.pushFeed(`${item.name} ถูก Abyssal Corrupt แล้ว — ไม่สามารถตีบวกต่อได้`, 'text-purple-300 font-bold')
    return
  }
  const rule = getEnhanceRule(item.plus || 0)
  if (!rule) {
    host.pushFeed(`${item.name} ตีบวกเต็ม +15 แล้ว!`, 'text-amber-300')
    return
  }
  if (
    getTotalMaterialCount(host.state, 'iron') < rule.ironCost ||
    host.state.gold < rule.goldCost ||
    host.state.mats.arcaneDust < rule.dustCost
  ) {
    host.pushFeed(
      `วัตถุดิบไม่พอ: Gold ${rule.goldCost} G · Iron ${rule.ironCost}${rule.dustCost ? ` · Dust ${rule.dustCost}` : ''}`,
      'text-[#e5989b]',
    )
    return
  }

  let canProtect = false
  if (useProtection && rule.protectionMat) {
    if (host.state.mats[rule.protectionMat] > 0) {
      host.state.mats[rule.protectionMat] -= 1
      canProtect = true
    } else {
      host.pushFeed(`ไม่มี ${rule.protectionLabel} ในคลัง`, 'text-[#e5989b]')
      return
    }
  }

  consumeMaterial(host.state, 'iron', rule.ironCost)
  host.state.gold -= rule.goldCost
  host.state.mats.arcaneDust -= rule.dustCost

  const { roll } = await host.adapters.rng.rollEnhancement(item.uid, item.plus || 0)
  const oldPlus = item.plus || 0
  const outcome = resolveEnhancement(item, roll, canProtect)
  host.audio.play(outcome.success ? 'forge' : 'forge_fail')
  host.vfxManager.spawnEnhanceResult(
    host.playerGroup.position.clone(),
    outcome.destroyed
      ? 'destroy'
      : outcome.success
        ? (item.plus || 0) >= 12
          ? 'mythic'
          : 'success'
        : 'fail',
  )
  host.advanceQuest('enhances', 1)

  if (outcome.destroyed) {
    host.state.equipment[slotId] = null
    syncEquippedWeaponRef(host.state)
    host.state.mats.arcaneDust += 12
    host.pushFeed(
      `💥 ตีบวกล้มเหลว! ${item.name} แตกสลายกลายเป็น +12 Arcane Dust`,
      'text-rose-400 font-bold',
    )
    emitForgePopup({
      kind: 'broken',
      badge: 'อุปกรณ์แตก!',
      title: item.name,
      change: { from: `+${oldPlus}`, to: 'แตก' },
      subtitle: `ตีบวกไม่สำเร็จ ชิ้นนี้หายไปแล้ว ครั้งหน้าใช้ ${rule.protectionLabel} กันแตกได้`,
      rarity: item.rarity,
      item,
      pills: [{ label: 'ได้คืน', value: '+12 Arcane Dust', colorClass: 'text-[#e879f9]' }],
    })
  } else if (outcome.success) {
    recordQuestEvent(host.state, { kind: 'enhance_plus', amount: outcome.newPlus })
    const statLabel = slotId === 'weapon' ? 'ATK' : 'DEF'
    const statVal = slotId === 'weapon' ? getPlayerAtk(host.state) : getPlayerDef(host.state)
    const statLine = `${statLabel} ${statVal}`
    host.pushFeed(
      `✨ ตีบวก ${item.name} เป็น +${outcome.newPlus} สำเร็จ! (${statLine})${outcome.milestoneUnlocked ? ` · ${outcome.milestoneUnlocked}` : ''}`,
      'text-[#f3d48c] font-semibold',
    )
    emitForgePopup({
      kind: 'enhance',
      badge: outcome.newPlus >= 12 ? 'Mythic Enhance!' : 'Enhance Success!',
      title: `${item.name} +${outcome.newPlus}`,
      subtitle: outcome.milestoneUnlocked || `ตีบวกสำเร็จ! พลัง ${statLine}`,
      rarity: item.rarity,
      item,
      pills: [
        { label: 'PLUS', value: `+${outcome.newPlus}`, colorClass: 'text-[#ffd624]' },
        { label: statLabel, value: String(statVal), colorClass: 'text-[#4ade80]' },
      ],
      buttonLabel: 'เยี่ยมเลย!',
    })
  } else {
    host.pushFeed(
      outcome.protectedUsed
        ? `🛡️ ตีบวกไม่ติด แต่ ${rule.protectionLabel} ป้องกันระดับ +${outcome.newPlus} ไว้ได้!`
        : outcome.newPlus < oldPlus
          ? `⚠️ ตีบวกไม่ติด — ${item.name} ลดระดับเหลือ +${outcome.newPlus}`
          : `⚠️ ตีบวกไม่ติด — ${item.name} ยังอยู่ที่ +${outcome.newPlus}`,
      'text-amber-300',
    )
    emitForgePopup({
      kind: outcome.protectedUsed ? 'protected' : 'fail',
      badge: outcome.protectedUsed ? 'ไม่ติด แต่กันไว้ได้' : 'ตีบวกไม่ติด',
      title: item.name,
      change: { from: `+${oldPlus}`, to: `+${outcome.newPlus}` },
      subtitle: outcome.protectedUsed
        ? `${rule.protectionLabel} รับผลเสียแทน ระดับไม่ลด`
        : outcome.newPlus < oldPlus
          ? `ระดับลดลง ${oldPlus - outcome.newPlus} ขั้น ใช้ ${rule.protectionLabel} กันระดับลดได้`
          : 'ระดับไม่ลด ลองใหม่ได้เลย',
      rarity: item.rarity,
      item,
      pills: [
        { label: 'ใช้ไป', value: `${rule.goldCost} G`, colorClass: 'text-[#ffd624]' },
        { label: '', value: `${rule.ironCost} Iron`, colorClass: 'text-[#cbd5e1]' },
        ...(rule.dustCost ? [{ label: '', value: `${rule.dustCost} Dust`, colorClass: 'text-[#e879f9]' }] : []),
      ],
    })
  }

  host.state.maxHp = getPlayerMaxHp(host.state)
  host.refreshPlayerAppearance()
  host.persistWalletProfile()
  host.emit()
}

export function repairAllEquipped(host: ForgeHost): void {
  const items = Object.values(host.state.equipment)
  const req = calcRepairRequirements(items)
  if (req.gold <= 0) {
    host.pushFeed('อุปกรณ์ทุกชิ้นสภาพสมบูรณ์ 100%', 'text-slate-300')
    return
  }
  if (
    host.state.gold < req.gold ||
    host.state.mats.iron < req.iron ||
    host.state.mats.rune < req.rune ||
    host.state.mats.arcaneDust < req.arcaneDust
  ) {
    const parts = [`${req.gold} G`]
    if (req.iron > 0) parts.push(`${req.iron} Iron`)
    if (req.rune > 0) parts.push(`${req.rune} Rune`)
    if (req.arcaneDust > 0) parts.push(`${req.arcaneDust} Dust`)
    host.pushFeed(`วัตถุดิบไม่พอซ่อมแซม (ต้องการ ${parts.join(' + ')})`, 'text-rose-300')
    return
  }
  host.state.gold -= req.gold
  host.state.mats.iron -= req.iron
  host.state.mats.rune -= req.rune
  host.state.mats.arcaneDust -= req.arcaneDust
  for (const it of items) {
    if (it && it.slot) it.durability = it.maxDurability ?? 100
  }
  host.audio.play('forge')
  host.pushFeed(
    `ซ่อมแซมอุปกรณ์ทุกชิ้นเต็ม 100% (-${req.gold} G${req.iron ? `, -${req.iron} Iron` : ''}${req.rune ? `, -${req.rune} Rune` : ''}${req.arcaneDust ? `, -${req.arcaneDust} Dust` : ''})`,
    'text-emerald-300 font-semibold',
  )
  host.persistWalletProfile()
  host.emit()
}

export function toggleItemLock(host: ForgeHost, itemUid: string): void {
  const item =
    host.state.gridItems.find((x) => x.uid === itemUid) ||
    host.state.storageItems.find((x) => x.uid === itemUid) ||
    (Object.values(host.state.equipment).find((x) => x?.uid === itemUid) ?? null)
  if (!item) return
  item.locked = !item.locked
  host.audio.play('loot')
  host.pushFeed(
    item.locked ? `ล็อกไอเทม ${item.name} แล้ว (กันเผลอแยกส่วน)` : `ปลดล็อกไอเทม ${item.name} แล้ว`,
    'text-slate-200',
  )
  host.persistWalletProfile()
  host.emit()
}

export function corruptItem(host: ForgeHost, itemUid: string): void {
  const item =
    host.state.gridItems.find((x) => x.uid === itemUid) ||
    (Object.values(host.state.equipment).find((x) => x?.uid === itemUid) ?? null)
  if (!item || !item.slot) return
  if (item.locked) {
    host.pushFeed('ปลดล็อกไอเทมก่อนใช้ Abyssal Corruption!', 'text-amber-300')
    return
  }
  if (item.corrupted) {
    host.pushFeed(`${item.name} ถูก Corrupt ไปแล้ว ไม่สามารถทำซ้ำได้`, 'text-purple-300')
    return
  }
  const tier = Math.max(1, Math.ceil((item.reqLevel ?? 1) / 12))
  const goldCost = 250 + tier * 150
  if ((host.state.mats.corruptionOrb ?? 0) < 1 || host.state.gold < goldCost) {
    host.pushFeed(`ต้องการ 1 Corruption Orb + ${goldCost} G สำหรับ Abyssal Corruption`, 'text-rose-300')
    return
  }
  host.state.mats.corruptionOrb = Math.max(0, (host.state.mats.corruptionOrb ?? 0) - 1)
  host.state.gold -= goldCost
  const res = resolveAbyssalCorruption(item, () => host.adapters.rng.nextFloat())
  host.audio.play(res.kind === 'brick' ? 'forge_fail' : 'boss_phase')
  host.vfxManager.spawnEnhanceResult(
    new THREE.Vector3(host.playerGroup.position.x, host.playerGroup.position.y + 1.2, host.playerGroup.position.z),
    res.kind === 'brick' ? 'destroy' : 'mythic',
  )
  host.pushFeed(`${res.headline} ${res.detail}`, res.kind === 'brick' ? 'text-rose-400 font-bold' : 'text-purple-300 font-bold')
  if (res.kind === 'brick') {
    emitForgePopup({
      kind: 'broken',
      badge: 'Corrupt ล้มเหลว!',
      title: item.name,
      subtitle: res.detail,
      rarity: item.rarity,
      item,
      pills: [{ label: 'STATE', value: 'BRICKED', colorClass: 'text-[#ff8aa1]' }],
    })
  } else {
    emitForgePopup({
      kind: 'nft',
      badge: 'Abyssal Corruption!',
      title: item.name,
      subtitle: `${res.headline} ${res.detail}`,
      rarity: item.rarity,
      item,
      pills: [{ label: 'STATE', value: 'CORRUPTED', colorClass: 'text-[#e879f9]' }],
      buttonLabel: 'รับพลังมืด!',
    })
  }
  recordQuestEvent(host.state, { kind: 'corrupt_item', amount: 1 })
  host.state.maxHp = getPlayerMaxHp(host.state)
  host.persistWalletProfile()
  host.emit()
}

export function synthesizeSoulCards(host: ForgeHost, cardUids: string[]): void {
  const unique = Array.from(new Set(cardUids)).slice(0, 3)
  if (unique.length < 3) {
    host.pushFeed('เลือก Monster Soul Card ที่ปลดล็อกแล้ว 3 ใบเพื่อสังเคราะห์', 'text-amber-300')
    return
  }
  const items = unique
    .map((uid) => host.state.gridItems.find((x) => x.uid === uid && x.cardId && !x.locked))
    .filter((x): x is ItemInstance => Boolean(x))
  if (items.length < 3) {
    host.pushFeed('การ์ดบางใบถูกล็อกหรือไม่อยู่ในกระเป๋า', 'text-rose-300')
    return
  }
  if (host.state.mats.arcaneDust < 10 || host.state.gold < 180) {
    host.pushFeed('ต้องการ 10 Arcane Dust + 180 G เพื่อสังเคราะห์ Soul Card', 'text-rose-300')
    return
  }
  host.state.mats.arcaneDust -= 10
  host.state.gold -= 180
  const burnedIds = items.map((x) => x.cardId!)
  for (const it of items) {
    const idx = host.state.gridItems.findIndex((x) => x.uid === it.uid)
    if (idx >= 0) {
      if (host.state.gridItems[idx].qty > 1) host.state.gridItems[idx].qty -= 1
      else host.state.gridItems.splice(idx, 1)
    }
  }
  const newCardId = synthesizeSoulCardResult(burnedIds, () => host.adapters.rng.nextFloat())
  const newCard = createItemInstance(newCardId, { tradable: true, origin: 'craft' })
  if (newCard) {
    applyIconUrlToItem(newCard)
    host.addItemToPlayerPack(newCard)
    host.audio.play('levelup')
    host.pushFeed(`สังเคราะห์ Soul Card สำเร็จ! ได้รับ ${newCard.name}`, 'text-amber-300 font-bold')
    emitForgePopup({
      kind: 'nft',
      badge: 'Card Synthesized!',
      title: newCard.name,
      subtitle: 'สังเคราะห์ Soul Card 3→1 สำเร็จ! เก็บเข้ากระเป๋าแล้ว',
      rarity: newCard.rarity,
      item: newCard,
      pills: [{ label: 'RARITY', value: newCard.rarity.toUpperCase(), colorClass: 'text-[#fde68a]' }],
      buttonLabel: 'เก็บการ์ด!',
    })
  }
  recordQuestEvent(host.state, { kind: 'synthesize_card', amount: 1 })
  host.persistWalletProfile()
  host.emit()
}

export function reforgeItemAffixes(
  host: ForgeHost,
  itemUid: string,
  lockedAffixIndex?: number,
): void {
  const item =
    host.state.gridItems.find((x) => x.uid === itemUid) ||
    (Object.values(host.state.equipment).find((x) => x?.uid === itemUid) ?? null)
  if (!item || !item.slot) return
  if (item.corrupted) {
    host.pushFeed(`${item.name} ถูก Abyssal Corrupt แล้ว — ไม่สามารถรีโรล Affix ได้`, 'text-purple-300 font-bold')
    return
  }
  const isLocked = typeof lockedAffixIndex === 'number' && lockedAffixIndex >= 0
  const dustNeed = isLocked ? 15 : 5
  const shardNeed = isLocked ? 3 : 1
  const runeNeed = isLocked ? 2 : 0
  const goldNeed = isLocked ? 350 : 120
  if (
    host.state.mats.arcaneDust < dustNeed ||
    host.state.mats.reforgeShards < shardNeed ||
    host.state.mats.rune < runeNeed ||
    host.state.gold < goldNeed
  ) {
    host.pushFeed(
      isLocked
        ? `Locked Reforge ต้องการ ${dustNeed} Dust + ${shardNeed} Shards + ${runeNeed} Runes + ${goldNeed} G`
        : `Reforge ต้องการ ${dustNeed} Dust + ${shardNeed} Shard + ${goldNeed} G`,
      'text-rose-300',
    )
    return
  }
  host.state.mats.arcaneDust -= dustNeed
  host.state.mats.reforgeShards -= shardNeed
  host.state.mats.rune -= runeNeed
  host.state.gold -= goldNeed
  rollAffixesForItem(item, isLocked ? 3 : 2, () => host.adapters.rng.nextFloat(), lockedAffixIndex)
  host.audio.play('forge')
  host.vfxManager.spawnEnhanceResult(
    new THREE.Vector3(host.playerGroup.position.x, host.playerGroup.position.y + 1.2, host.playerGroup.position.z),
    'success',
  )
  host.pushFeed(
    `${isLocked ? 'Locked ' : ''}รีโรล Affix ของ ${item.name} สำเร็จ! (Q${item.quality}%)`,
    'text-cyan-300 font-semibold',
  )
  emitForgePopup({
    kind: 'craft',
    badge: isLocked ? 'Locked Reforge!' : 'Reforge Complete!',
    title: item.name,
    subtitle: `สุ่มออฟชันใหม่เรียบร้อย (คุณภาพ Q${item.quality}%)`,
    rarity: item.rarity,
    item,
    pills: [
      { label: 'QUAL', value: `${item.quality}%`, colorClass: 'text-[#4ade80]' },
      ...(isLocked ? [{ label: 'MODE', value: 'LOCKED', colorClass: 'text-[#7dd3fc]' }] : []),
    ],
    buttonLabel: 'ตกลง!',
  })
  recordQuestEvent(host.state, { kind: 'reforge_item', amount: 1 })
  host.persistWalletProfile()
  host.emit()
}

export function sealToArchive(host: ForgeHost, itemUid: string): void {
  const idx = host.state.gridItems.findIndex((it) => it.uid === itemUid)
  if (idx < 0) {
    host.pushFeed('ไม่พบไอเทมในกระเป๋า', 'text-rose-300')
    return
  }
  const item = host.state.gridItems[idx]
  const archive = host.state.relicArchive ?? []
  if (!canSealToArchive(item, archive)) {
    host.pushFeed('ไอเทมนี้ผนึกไม่ได้ (ล็อกอยู่, เป็นของเริ่มต้น, หรือผนึกไปแล้ว)', 'text-amber-300')
    return
  }
  const entryId = getArchiveEntryId(item)
  const shelf = findArchiveShelfForItem(item)
  const beforeCompleted = new Set(computeArchiveBonuses(archive).completedShelfIds)

  if (item.qty > 1) item.qty -= 1
  else host.state.gridItems.splice(idx, 1)

  host.state.relicArchive = [...archive, entryId]
  const afterCompleted = computeArchiveBonuses(host.state.relicArchive).completedShelfIds
  const newlyDone = shelf && afterCompleted.includes(shelf.id) && !beforeCompleted.has(shelf.id)

  recordQuestEvent(host.state, { kind: 'seal_archive', amount: 1 })
  host.state.maxHp = getPlayerMaxHp(host.state)
  host.audio.play(newlyDone ? 'levelup' : 'loot')
  if (newlyDone && shelf) {
    host.pushFeed(
      `ปลดล็อกโบนัสคลังโบราณ "${shelf.title}" สำเร็จ! (${shelf.bonusLabel})`,
      'text-amber-300 font-bold',
    )
  } else {
    host.pushFeed(`ผนึก ${item.name} เข้า Relic Archive แล้ว`, 'text-cyan-300 font-semibold')
  }
  host.persistWalletProfile()
  host.emit()
}

export function extractAffixEssence(host: ForgeHost, itemUid: string, affixIndex: number): void {
  const idx = host.state.gridItems.findIndex((it) => it.uid === itemUid)
  if (idx < 0) return
  const item = host.state.gridItems[idx]
  if (item.locked || item.unextractedZone5 || item.origin === 'starter') {
    host.pushFeed('ไม่สามารถสกัดจากไอเทมที่ล็อกหรือของเริ่มต้นได้', 'text-rose-300')
    return
  }
  if (host.state.gold < ESSENCE_EXTRACT_COST.gold || host.state.mats.arcaneDust < ESSENCE_EXTRACT_COST.arcaneDust) {
    host.pushFeed(
      `ต้องการ ${ESSENCE_EXTRACT_COST.gold} G + ${ESSENCE_EXTRACT_COST.arcaneDust} Arcane Dust เพื่อสกัด Affix Essence`,
      'text-rose-300',
    )
    return
  }
  const essence = createAffixEssence(item, affixIndex)
  if (!essence) {
    host.pushFeed('เลือกได้เฉพาะ Affix ระดับ T3 (สีทอง) เท่านั้น', 'text-amber-300')
    return
  }
  host.state.gold -= ESSENCE_EXTRACT_COST.gold
  host.state.mats.arcaneDust -= ESSENCE_EXTRACT_COST.arcaneDust
  host.state.gridItems.splice(idx, 1)
  host.state.affixEssences = [...(host.state.affixEssences ?? []), essence]
  recordQuestEvent(host.state, { kind: 'extract_essence', amount: 1 })
  host.audio.play('loot')
  host.pushFeed(
    `สกัดแก่นพลัง [${essence.affix.label}] สำเร็จ! นำไปถ่ายทอดใส่ของหลักได้ที่โรงตีเหล็ก`,
    'text-amber-300 font-bold',
  )
  host.persistWalletProfile()
  host.emit()
}

export function imbueAffixEssence(
  host: ForgeHost,
  targetUid: string,
  essenceId: string,
  replaceIndex = 0,
): void {
  const target =
    host.state.gridItems.find((it) => it.uid === targetUid) ??
    (Object.values(host.state.equipment).find((it) => it?.uid === targetUid) || null)
  if (!target || !canImbueEssenceOnItem(target)) {
    host.pushFeed('อุปกรณ์เป้าหมายไม่สามารถรับ Affix Essence ได้ (อาจล็อกหรือ Corrupted)', 'text-rose-300')
    return
  }
  const essences = host.state.affixEssences ?? []
  const eIdx = essences.findIndex((e) => e.id === essenceId)
  if (eIdx < 0) return
  if (
    host.state.gold < ESSENCE_IMBUE_COST.gold ||
    host.state.mats.arcaneDust < ESSENCE_IMBUE_COST.arcaneDust ||
    host.state.mats.reforgeShards < ESSENCE_IMBUE_COST.reforgeShards
  ) {
    host.pushFeed(
      `ต้องการ ${ESSENCE_IMBUE_COST.gold} G + ${ESSENCE_IMBUE_COST.arcaneDust} Dust + ${ESSENCE_IMBUE_COST.reforgeShards} Reforge Shard`,
      'text-rose-300',
    )
    return
  }
  const essence = essences[eIdx]
  host.state.gold -= ESSENCE_IMBUE_COST.gold
  host.state.mats.arcaneDust -= ESSENCE_IMBUE_COST.arcaneDust
  host.state.mats.reforgeShards -= ESSENCE_IMBUE_COST.reforgeShards
  essences.splice(eIdx, 1)
  host.state.affixEssences = [...essences]

  const list = target.affixes ? [...target.affixes] : []
  if (list.length < 3 && replaceIndex >= list.length) {
    list.push({ ...essence.affix })
  } else if (list.length > 0) {
    const clamped = Math.max(0, Math.min(list.length - 1, replaceIndex))
    list[clamped] = { ...essence.affix }
  } else {
    list.push({ ...essence.affix })
  }
  target.affixes = list
  recordQuestEvent(host.state, { kind: 'extract_essence', amount: 1 })
  host.state.maxHp = getPlayerMaxHp(host.state)
  host.audio.play('levelup')
  host.pushFeed(
    `ถ่ายทอด [${essence.affix.label}] ลงใน ${target.name} สำเร็จ!`,
    'text-amber-300 font-bold',
  )
  emitForgePopup({
    kind: 'enhance',
    badge: 'Essence Imbued!',
    title: target.name,
    subtitle: `ถ่ายทอดแก่นพลัง [${essence.affix.label}] สำเร็จ!`,
    rarity: target.rarity,
    item: target,
    pills: [{ label: 'AFFIX', value: essence.affix.label, colorClass: 'text-[#7dd3fc]' }],
    buttonLabel: 'เยี่ยมเลย!',
  })
  host.persistWalletProfile()
  host.emit()
}

export function awakenGear(host: ForgeHost, targetUid: string, fodderUid: string): void {
  const target =
    host.state.gridItems.find((it) => it.uid === targetUid) ??
    (Object.values(host.state.equipment).find((it) => it?.uid === targetUid) || null)
  const fIdx = host.state.gridItems.findIndex((it) => it.uid === fodderUid)
  if (!target || fIdx < 0) return
  const fodder = host.state.gridItems[fIdx]
  if (!canAwakenWithFodder(target, fodder)) {
    host.pushFeed('ไม่สามารถ Awaken ด้วยไอเทมนี้ได้ (ต้องเป็นช่องเดียวกัน/ปลดล็อกแล้ว และยังไม่ครบ ★3)', 'text-rose-300')
    return
  }
  const currentStars = target.awakeningStars || 0
  const cost = getAwakeningCost(currentStars)
  if (!cost) return
  if (host.state.gold < cost.gold || host.state.mats.arcaneDust < cost.arcaneDust) {
    host.pushFeed(`ต้องการ ${cost.gold} G + ${cost.arcaneDust} Arcane Dust เพื่อ Awaken`, 'text-rose-300')
    return
  }
  host.state.gold -= cost.gold
  host.state.mats.arcaneDust -= cost.arcaneDust
  host.state.gridItems.splice(fIdx, 1)
  target.awakeningStars = Math.min(MAX_AWAKENING_STARS, currentStars + 1)
  recordQuestEvent(host.state, { kind: 'awaken_gear', amount: 1 })
  host.state.maxHp = getPlayerMaxHp(host.state)
  host.audio.play('levelup')
  host.pushFeed(
    `Awaken ${target.name} สำเร็จ! ระดับ ★${target.awakeningStars} (+${target.awakeningStars * 6}% Base Stat)`,
    'text-amber-300 font-bold',
  )
  emitForgePopup({
    kind: 'enhance',
    badge: 'Awakening Success!',
    title: `${target.name} ★${target.awakeningStars}`,
    subtitle: `ปลุกพลังสำเร็จ! Base Stat +${target.awakeningStars * 6}%`,
    rarity: target.rarity,
    item: target,
    pills: [
      { label: 'STARS', value: `★${target.awakeningStars}`, colorClass: 'text-[#ffd624]' },
      { label: 'BONUS', value: `+${target.awakeningStars * 6}%`, colorClass: 'text-[#4ade80]' },
    ],
    buttonLabel: 'สุดยอด!',
  })
  host.persistWalletProfile()
  host.emit()
}

export function extractCardFromEquipped(
  host: ForgeHost,
  targetSlot: EquipmentSlotId,
  cardIdx = 0,
): void {
  const target = host.state.equipment[targetSlot]
  if (!target || !target.socketedCards || target.socketedCards.length <= cardIdx) {
    host.pushFeed('ไม่มีการ์ดวิญญาณในอุปกรณ์นี้', 'text-rose-300')
    return
  }
  if ((host.state.mats.cardExtractor ?? 0) < 1) {
    host.pushFeed('ต้องการ Card Extractor ×1 (คราฟต์ได้ที่โรงตีเหล็ก)', 'text-rose-300')
    return
  }
  const cardId = target.socketedCards[cardIdx]
  const cardInst = createItemInstance(cardId, { tradable: true, origin: 'farm' })
  if (!cardInst) return
  applyIconUrlToItem(cardInst)
  const placed = addItemToGrid(host.state.gridItems, cardInst)
  if (!placed.ok) {
    host.pushFeed('กระเป๋าเต็ม! เคลียร์ช่องว่างก่อนถอดการ์ด', 'text-rose-300')
    return
  }
  host.state.mats.cardExtractor = Math.max(0, (host.state.mats.cardExtractor ?? 0) - 1)
  target.socketedCards = target.socketedCards.filter((_, idx) => idx !== cardIdx)
  host.audio.play('loot')
  host.pushFeed(`ถอด ${cardInst.name} ออกจาก ${target.name} สำเร็จ!`, 'text-amber-300 font-bold')
  host.persistWalletProfile()
  host.emit()
}

export function salvageAllJunk(host: ForgeHost): void {
  let count = 0
  let totalGold = 0
  let totalDust = 0
  let totalShards = 0
  for (let i = host.state.gridItems.length - 1; i >= 0; i--) {
    const it = host.state.gridItems[i]
    if (!it.slot) continue
    if (it.rarity !== 'common' && it.rarity !== 'uncommon') continue
    if (it.locked || it.plus > 0 || (it.socketedCards && it.socketedCards.length > 0)) continue
    const yld = getSalvageYield(it.rarity, it.plus)
    const qty = Math.max(1, it.qty || 1)
    totalGold += yld.gold * qty
    totalDust += yld.arcaneDust * qty
    totalShards += yld.reforgeShards * qty
    host.state.gridItems.splice(i, 1)
    count += qty
  }
  if (count === 0) {
    host.pushFeed('ไม่มีอุปกรณ์ Common/Uncommon (+0) ที่แยกส่วนได้ในกระเป๋า', 'text-slate-400')
    return
  }
  host.state.gold += totalGold
  host.state.mats.arcaneDust += totalDust
  host.state.mats.reforgeShards += totalShards
  host.audio.play('salvage')
  host.pushFeed(
    `แยกส่วนอุปกรณ์ ${count} ชิ้น รับ +${totalGold} G, +${totalDust} Dust${totalShards > 0 ? `, +${totalShards} Shards` : ''}`,
    'text-[#f3d48c] font-semibold',
  )
  recordQuestEvent(host.state, { kind: 'salvage_item', amount: count })
  host.persistWalletProfile()
  host.emit()
}

export function splitGridItemStack(host: ForgeHost, itemUid: string): void {
  const item = host.state.gridItems.find((x) => x.uid === itemUid)
  if (!item || !item.stackable || (item.qty || 1) <= 1) return
  const splitQty = Math.floor(item.qty / 2)
  if (splitQty < 1) return
  const clone: ItemInstance = { ...item, uid: makeUid('split'), qty: splitQty }
  const spot = findFreeSpot(host.state.gridItems, clone)
  if (!spot) {
    host.pushFeed('กระเป๋าเต็ม! ไม่มีช่องว่างสำหรับแยกกองไอเทม', 'text-rose-300')
    return
  }
  item.qty -= splitQty
  clone.gx = spot.gx
  clone.gy = spot.gy
  clone.rotated = spot.rotated
  host.state.gridItems.push(clone)
  host.audio.play('loot')
  host.persistWalletProfile()
  host.emit()
}

export function socketCardIntoEquipped(
  host: ForgeHost,
  cardUid: string,
  targetSlot: EquipmentSlotId,
): void {
  const idx = host.state.gridItems.findIndex((x) => x.uid === cardUid)
  const target = host.state.equipment[targetSlot]
  if (idx < 0 || !target || !target.sockets) {
    host.pushFeed('อุปกรณ์นี้ไม่มีช่อง Socket ว่าง', 'text-rose-300')
    return
  }
  const cardItem = host.state.gridItems[idx]
  if (!cardItem.cardId || !MONSTER_CARDS[cardItem.cardId]) return
  const existing = target.socketedCards ?? []
  if (existing.length >= target.sockets) {
    host.pushFeed(`ช่อง Socket ของ ${target.name} เต็มแล้ว`, 'text-rose-300')
    return
  }
  target.socketedCards = [...existing, cardItem.cardId]
  if (cardItem.qty > 1) cardItem.qty -= 1
  else host.state.gridItems.splice(idx, 1)
  host.audio.play('levelup')
  host.pushFeed(`🃏 ใส่ ${cardItem.name} ลงใน ${target.name} สำเร็จ!`, 'text-amber-300 font-bold')
  recordQuestEvent(host.state, { kind: 'socket_card', amount: 1 })
  host.persistWalletProfile()
  host.emit()
}

export function craftRecipe(host: ForgeHost, recipeId: string): void {
  const r = FORGE_RECIPES.find((x) => x.id === recipeId)
  if (!r) return
  const { gold } = host.state
  const costEntries = Object.entries(r.cost) as Array<['gold' | import('@/game/types').MaterialKey, number]>
  const missing: string[] = gold < r.cost.gold ? ['Gold'] : []
  for (const [k, need] of costEntries) {
    if (k === 'gold' || !need || need <= 0) continue
    if (getTotalMaterialCount(host.state, k) < need) missing.push(k)
  }
  if (missing.length > 0) {
    host.pushFeed(`คราฟต์ ${r.name} ไม่ได้ — ขาด ${missing.join(', ')}`, 'text-rose-300')
    host.audio.play('ui_deny')
    return
  }
  // Kept so a craft that does not fit in the pack can be undone in full
  const before = structuredClone({
    gold: host.state.gold,
    mats: host.state.mats,
    gridItems: host.state.gridItems,
    storageItems: host.state.storageItems,
  })
  host.state.gold -= r.cost.gold
  for (const [k, need] of costEntries) {
    if (k === 'gold' || !need || need <= 0) continue
    consumeMaterial(host.state, k, need)
  }

  if (r.type === 'seal') {
    host.state.mats.seal += 1
    host.pushFeed('คราฟต์ Boss Summoning Seal สำเร็จ — นำไปใช้ที่แท่นบูชาทางเหนือ', 'text-[#fca5a5]')
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('vr:reward-popup', {
          detail: {
            kind: 'craft',
            badge: 'Forge Success!',
            title: r.name,
            subtitle: 'หลอมตราซัมมอนบอสสำเร็จ — นำไปใช้ที่แท่นบูชาทางเหนือ',
            rarity: r.rarity,
            item: { templateId: 'mat_seal', matKey: 'seal', name: r.name, rarity: r.rarity, icon: '🔑' },
            pills: [
              { label: 'SEAL', value: `${host.state.mats.seal}`, colorClass: 'text-[#ff8aa1]', iconSrc: '/stud-ui/icons_ink/key_ink.webp' },
            ],
            buttonLabel: 'เก็บเข้ากระเป๋า!',
          },
        }),
      )
    }
  } else if (r.type === 'material' && r.matOutput) {
    host.state.mats[r.matOutput.key] = (host.state.mats[r.matOutput.key] || 0) + r.matOutput.qty
    host.pushFeed(`🧪 หลอมสำเร็จ: ${r.name} ×${r.matOutput.qty}`, 'text-cyan-300 font-semibold')
    const matIconMap: Record<string, string> = {
      riftKey: '/stud-ui/icons_ink/key_ink.webp',
      dragonwardScroll: '/stud-ui/icons_ink/wyvern_crest_ink.webp',
      stabilizer: '/stud-ui/icons_ink/rune_ink.webp',
      blessedStabilizer: '/stud-ui/icons_ink/rune_ink.webp',
      cardExtractor: '/stud-ui/icons_ink/gear_ink.webp',
    }
    const iconSrc = matIconMap[r.matOutput.key] || '/stud-ui/icons_ink/potion_ink.webp'
    emitForgePopup({
      kind: r.id.startsWith('alch_') ? 'quest' : 'craft',
      badge: r.id.startsWith('alch_') ? 'Brew Success!' : 'Craft Success!',
      title: `${r.name} ×${r.matOutput.qty}`,
      subtitle: r.desc,
      rarity: r.rarity,
      item: { matKey: r.matOutput.key, name: r.name, rarity: r.rarity, iconUrl: iconSrc },
      fallbackIconSrc: iconSrc,
      pills: [
        { label: 'HAVE', value: `${host.state.mats[r.matOutput.key]}`, colorClass: 'text-[#4ade80]', iconSrc },
      ],
      buttonLabel: 'เก็บเข้ากระเป๋า!',
    })
    host.persistWalletProfile()
  } else {
    const tplId = r.templateId
    const item = tplId
      ? createItemInstance(tplId, {
          tradable: r.tradable,
          origin: r.tradable ? 'craft' : 'soulbound',
          qty: r.id === 'alch_hp_potion' ? 3 : r.id === 'alch_pure_whetstone' ? 2 : 1,
        })
      : null
    if (item) {
      if (item.slot) {
        rollAffixesForItem(item, r.tier ?? 2, () => host.adapters.rng.nextFloat())
      }
      applyIconUrlToItem(item)
      const res = host.addItemToPlayerPack(item, true)
      if (!res.ok) {
        Object.assign(host.state, before)
        host.audio.play('ui_deny')
        host.pushFeed(`กระเป๋าเต็ม! คราฟต์ ${r.name} ไม่ได้ — คืนวัตถุดิบให้แล้ว`, 'text-rose-300')
        host.emit()
        return
      }
      host.pushFeed(
        `หลอมสำเร็จ: ${item.name}${item.quality ? ` (Q${item.quality}%)` : ''} — เก็บเข้ากระเป๋าแล้ว`,
        'text-[#7ee2b4] font-semibold',
      )
      if (typeof window !== 'undefined') {
        const pills: Array<{ label: string; value: string; colorClass?: string }> = []
        if (item.baseAtk) pills.push({ label: 'ATK', value: String(item.baseAtk), colorClass: 'text-[#ffd624]' })
        if (item.baseDef) pills.push({ label: 'DEF', value: String(item.baseDef), colorClass: 'text-[#60a5fa]' })
        if (item.quality) pills.push({ label: 'QUAL', value: `${item.quality}%`, colorClass: 'text-[#4ade80]' })
        if (item.multishot > 1) {
          pills.push({ label: 'SHOTS', value: `×${item.multishot}`, colorClass: 'text-[#ff8aa1]' })
        }
        window.dispatchEvent(
          new CustomEvent('vr:reward-popup', {
            detail: {
              kind: 'craft',
              badge: (item.quality ?? 100) >= 110 ? 'Masterwork Forge!' : 'Forge Success!',
              title: item.name,
              subtitle: item.tradable ? 'หลอมสำเร็จ! สวมใส่หรือขายบนตลาด KUB ได้' : 'หลอมสำเร็จ! เก็บเข้ากระเป๋าแล้ว',
              rarity: item.rarity,
              item,
              pills,
              buttonLabel: 'เก็บเข้ากระเป๋า!',
            },
          }),
        )
      }
    }
  }
  recordQuestEvent(host.state, { kind: 'craft_item', amount: 1 })
  host.audio.play('forge')
  host.persistWalletProfile()
  host.emit()
}

export function equipFromGrid(
  host: ForgeHost,
  itemUid: string,
  targetSlot?: EquipmentSlotId,
): void {
  const idx = host.state.gridItems.findIndex((x) => x.uid === itemUid)
  if (idx < 0) return
  const item = host.state.gridItems[idx]
  const slot = targetSlot || item.slot
  if (!slot || item.slot !== slot) {
    host.pushFeed(`ใส่ ${item.name} ในช่องนี้ไม่ได้`, 'text-[#e5989b]')
    host.audio.play('ui_deny')
    return
  }
  const reqLv = resolveItemReqLevel(item)
  if (host.state.level < reqLv) {
    host.pushFeed(`ใส่ ${item.name} ไม่ได้ — ต้อง Lv.${reqLv} (ตอนนี้ Lv.${host.state.level})`, 'text-rose-400 font-bold')
    host.audio.play('ui_deny')
    return
  }
  const prev = host.state.equipment[slot]
  host.state.gridItems.splice(idx, 1)
  if (prev) {
    let placed = false
    if (canPlace(host.state.gridItems, prev, item.gx, item.gy, false)) {
      prev.gx = item.gx
      prev.gy = item.gy
      prev.rotated = false
      host.state.gridItems.push(prev)
      placed = true
    } else {
      const spot = findFreeSpot(host.state.gridItems, prev)
      if (spot) {
        prev.gx = spot.gx
        prev.gy = spot.gy
        prev.rotated = spot.rotated
        host.state.gridItems.push(prev)
        placed = true
      }
    }
    if (!placed) {
      host.state.gridItems.splice(idx, 0, item)
      host.pushFeed('กระเป๋าไม่มีที่ว่างพอเก็บอุปกรณ์ชิ้นเดิม จัดกระเป๋าก่อน', 'text-[#e5989b]')
      return
    }
  }
  host.state.equipment[slot] = item
  host.refreshPlayerAppearance()
  host.audio.play('loot')
  host.pushFeed(
    `สวมใส่ ${item.icon || ''} ${item.name} แล้ว (ATK ${getPlayerAtk(host.state)} · DEF ${getPlayerDef(host.state)})`,
    'text-[#8ecae6]',
  )
  if (slot === 'weapon' && !hasClassWeaponMastery(host.state.classId, item)) {
    host.pushFeed(`${item.name} ไม่ตรงอาชีพ — ใส่ได้ แต่ใช้สกิล Q / E / R ไม่ได้`, 'text-amber-300')
  }
  host.emit()
}

export function unequipToGrid(
  host: ForgeHost,
  slotId: EquipmentSlotId,
  targetGx?: number,
  targetGy?: number,
  preferredRot?: boolean,
): void {
  const item = host.state.equipment[slotId]
  if (!item) return
  let placed = false
  if (typeof targetGx === 'number' && typeof targetGy === 'number') {
    const tryRots = preferredRot ? [true, false] : [false, true]
    for (const rot of tryRots) {
      if (canPlace(host.state.gridItems, item, targetGx, targetGy, rot)) {
        item.gx = targetGx
        item.gy = targetGy
        item.rotated = rot
        host.state.gridItems.push(item)
        placed = true
        break
      }
    }
  }
  if (!placed) {
    const spot = findFreeSpot(host.state.gridItems, item)
    if (!spot) {
      host.pushFeed('กระเป๋า Tetris เต็ม! ไม่สามารถถอดอุปกรณ์ออกได้', 'text-[#e5989b]')
      return
    }
    item.gx = spot.gx
    item.gy = spot.gy
    item.rotated = spot.rotated
    host.state.gridItems.push(item)
  }
  host.state.equipment[slotId] = null
  host.refreshPlayerAppearance()
  host.audio.play('ui_deny')
  host.pushFeed(`ถอด ${item.name} เก็บลงกระเป๋าแล้ว`, 'text-[#c8bba6]')
  host.emit()
}

export function moveGridItem(
  host: ForgeHost,
  itemUid: string,
  gx: number,
  gy: number,
  rotated: boolean,
): void {
  const item = host.state.gridItems.find((x) => x.uid === itemUid)
  if (!item) return
  if (!canPlace(host.state.gridItems, item, gx, gy, rotated, itemUid)) return
  item.gx = gx
  item.gy = gy
  item.rotated = rotated
  host.emit()
}

export function autoPackPack(host: ForgeHost): void {
  const ok = autoPackGrid(host.state.gridItems)
  syncPhysicalMatsMirror(host.state)
  if (ok) {
    host.audio.play('loot')
    host.persistWalletProfile()
  } else {
    host.audio.play('ui_deny')
    host.pushFeed('จัดกระเป๋าไม่สำเร็จ — ลองย่อยของหรือฝากเข้าคลังบางชิ้นก่อน', 'text-amber-300')
  }
  host.emit()
}

export function consumeItem(host: ForgeHost, itemUid: string): void {
  const idx = host.state.gridItems.findIndex((x) => x.uid === itemUid)
  if (idx < 0) return
  const item = host.state.gridItems[idx]
  if (item.category !== 'consumable' && !(item.healAmount > 0)) return
  const heal = item.healAmount || 60
  host.state.hp = Math.min(host.state.maxHp, host.state.hp + heal)
  if (item.templateId === 'cons_food_atk') {
    host.state.foodBuffType = 'atk'
    host.state.foodBuffTime = 900
    host.pushFeed('ทาน Frontier Feast! ATK +15% เป็นเวลา 15 นาที', 'text-amber-300 font-semibold')
  } else if (item.templateId === 'cons_food_hp') {
    host.state.foodBuffType = 'hp'
    host.state.foodBuffTime = 900
    host.state.maxHp = getPlayerMaxHp(host.state)
    host.pushFeed('ทาน Hearty Stew! Max HP +20% เป็นเวลา 15 นาที', 'text-emerald-300 font-semibold')
  } else if (item.templateId === 'cons_oil_flame') {
    host.state.oilBuffType = 'flame'
    host.state.oilBuffTime = 600
    host.pushFeed('เคลือบอาวุธด้วย Flame Oil! โจมตีติด Burn 10 นาที', 'text-orange-300 font-semibold')
  } else if (item.templateId === 'cons_oil_bleed') {
    host.state.oilBuffType = 'bleed'
    host.state.oilBuffTime = 600
    host.pushFeed('เคลือบอาวุธด้วย Venom Oil! โจมตีติด Bleed 10 นาที', 'text-rose-300 font-semibold')
  } else if (item.templateId === 'cons_oil_frost') {
    host.state.oilBuffType = 'frost'
    host.state.oilBuffTime = 600
    host.pushFeed('เคลือบอาวุธด้วย Frost Oil! โจมตีติด Slow 10 นาที', 'text-sky-300 font-semibold')
  } else if (item.templateId === 'oil_pure_whetstone') {
    host.state.oilBuffType = 'whetstone'
    host.state.oilBuffTime = 900
    host.pushFeed('ลับคมอาวุธด้วย Pure Whetstone! +12% ATK & +10% Crit DMG นาน 15 นาที', 'text-cyan-300 font-bold')
  } else {
    host.pushFeed(`ดื่ม ${item.name} ฟื้นฟู +${heal} HP`, 'text-[#7ee2b4]')
  }
  if (item.qty > 1) item.qty -= 1
  else host.state.gridItems.splice(idx, 1)
  host.audio.play('levelup')
  host.persistWalletProfile()
  host.emit()
}

export function dropItem(host: ForgeHost, itemUid: string): void {
  const idx = host.state.gridItems.findIndex((x) => x.uid === itemUid)
  if (idx < 0) return
  const [removed] = host.state.gridItems.splice(idx, 1)
  syncPhysicalMatsMirror(host.state)
  host.pushFeed(`ทิ้งไอเทม ${removed.name} ออกจากกระเป๋าแล้ว`, 'text-[#9e9384]')
  host.emit()
}

export function salvageItemForGold(host: ForgeHost, itemUid: string): void {
  let removed: ItemInstance | undefined
  const gridIdx = host.state.gridItems.findIndex((x) => x.uid === itemUid)
  if (gridIdx >= 0) {
    ;[removed] = host.state.gridItems.splice(gridIdx, 1)
  } else {
    const storageIdx = host.state.storageItems.findIndex((x) => x.uid === itemUid)
    if (storageIdx >= 0) {
      ;[removed] = host.state.storageItems.splice(storageIdx, 1)
    }
  }
  if (!removed) return
  if (removed.locked) {
    host.pushFeed('ไอเทมนี้ถูกล็อกอยู่ — ปลดล็อกก่อนแยกส่วน', 'text-amber-300')
    return
  }
  const yld = getSalvageYield(removed.rarity, removed.plus)
  const qty = Math.max(1, removed.qty || 1)
  host.state.gold += yld.gold * qty
  host.state.mats.arcaneDust += yld.arcaneDust * qty
  host.state.mats.reforgeShards += yld.reforgeShards * qty
  // Modular Forging 2.0 Salvage Sink: return 1 Alloy Ingot of Tier - 1 (or alloyIron for T1)
  let alloyNote = ''
  if (removed.forgedTier && removed.forgedTier >= 1) {
    const returnKey: PhysicalMaterialKey =
      removed.forgedTier >= 5
        ? 'alloyDragonfrost'
        : removed.forgedTier === 4
          ? 'alloySunMythril'
          : removed.forgedTier === 3
            ? 'alloyRunesteel'
            : 'alloyIron'
    grantPhysicalMaterial(host.state, returnKey, 1, { origin: 'craft', tradable: true })
    alloyNote = `, +1 ${returnKey.replace('alloy', '')} Alloy`
  }
  syncPhysicalMatsMirror(host.state)
  host.audio.play('salvage')
  recordQuestEvent(host.state, { kind: 'salvage_item', amount: qty })
  host.pushFeed(
    `ขาย ${removed.name} รับ +${yld.gold * qty} G, +${yld.arcaneDust * qty} Arcane Dust${yld.reforgeShards ? `, +${yld.reforgeShards * qty} Reforge Shards` : ''}${alloyNote}`,
    'text-[#f3d48c]',
  )
  host.persistWalletProfile()
  host.emit()
}
