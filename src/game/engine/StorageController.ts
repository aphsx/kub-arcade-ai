import type { AudioSynth } from '@/game/systems/audio'
import {
  depositAllMaterialsToVault,
  syncPhysicalMatsMirror,
} from '@/game/systems/materialLedger'
import { addItemToGrid, autoPackGrid, canPlace, getStorageTier, STORAGE_TIERS } from '@/game/systems/tetris'
import type { GameState, ItemInstance } from '@/game/types'

export interface StorageHost {
  state: GameState
  audio: AudioSynth
  isNearHome: () => boolean
  pushFeed: (msg: string, colorClass?: string) => void
  persistWalletProfile: () => void
  emit: () => void
}

export function depositItemToStorage(
  host: StorageHost,
  itemUid: string,
  gx?: number,
  gy?: number,
  rotated?: boolean,
): void {
  if (!host.isNearHome()) {
    host.pushFeed('🏠 ต้องอยู่ที่บ้านเพื่อฝากของเข้าคลัง!', 'text-[#e5989b]')
    return
  }
  const idx = host.state.gridItems.findIndex((x) => x.uid === itemUid)
  if (idx < 0) return
  const tier = getStorageTier(host.state.storageLevel)
  const item = host.state.gridItems[idx]
  const clone: ItemInstance = { ...item }
  const rot = rotated ?? item.rotated
  if (
    gx !== undefined &&
    gy !== undefined &&
    canPlace(host.state.storageItems, clone, gx, gy, rot, undefined, tier.cols, tier.rows)
  ) {
    clone.gx = gx
    clone.gy = gy
    clone.rotated = rot
    host.state.storageItems.push(clone)
  } else {
    const res = addItemToGrid(host.state.storageItems, clone, tier.cols, tier.rows)
    if (!res.ok) {
      host.pushFeed('คลังเก็บของเต็มแล้ว! อัปเกรดขยายคลังเพื่อเพิ่มพื้นที่', 'text-[#e5989b]')
      host.audio.play('ui_deny')
      return
    }
  }
  host.state.gridItems.splice(idx, 1)
  syncPhysicalMatsMirror(host.state)
  host.audio.play('loot')
  host.persistWalletProfile()
  host.emit()
}

export function withdrawItemFromStorage(
  host: StorageHost,
  itemUid: string,
  gx?: number,
  gy?: number,
  rotated?: boolean,
): void {
  if (!host.isNearHome()) {
    host.pushFeed('🏠 ต้องอยู่ที่บ้านเพื่อเบิกของจากคลัง!', 'text-[#e5989b]')
    return
  }
  const idx = host.state.storageItems.findIndex((x) => x.uid === itemUid)
  if (idx < 0) return
  const item = host.state.storageItems[idx]
  const clone: ItemInstance = { ...item }
  const rot = rotated ?? item.rotated
  if (gx !== undefined && gy !== undefined && canPlace(host.state.gridItems, clone, gx, gy, rot)) {
    clone.gx = gx
    clone.gy = gy
    clone.rotated = rot
    host.state.gridItems.push(clone)
  } else {
    const res = addItemToGrid(host.state.gridItems, clone)
    if (!res.ok) {
      host.pushFeed('กระเป๋าเต็ม! เคลียร์พื้นที่กระเป๋าก่อนเบิกของ', 'text-[#e5989b]')
      host.audio.play('ui_deny')
      return
    }
  }
  host.state.storageItems.splice(idx, 1)
  syncPhysicalMatsMirror(host.state)
  host.audio.play('loot')
  host.persistWalletProfile()
  host.emit()
}

export function moveStorageItem(
  host: StorageHost,
  itemUid: string,
  gx: number,
  gy: number,
  rotated: boolean,
): void {
  if (!host.isNearHome()) return
  const item = host.state.storageItems.find((x) => x.uid === itemUid)
  if (!item) return
  const tier = getStorageTier(host.state.storageLevel)
  if (!canPlace(host.state.storageItems, item, gx, gy, rotated, itemUid, tier.cols, tier.rows)) {
    return
  }
  item.gx = gx
  item.gy = gy
  item.rotated = rotated
  host.persistWalletProfile()
  host.emit()
}

export function depositAllToStorage(host: StorageHost, keepConsumables = true): void {
  if (!host.isNearHome()) {
    host.pushFeed('🏠 ต้องอยู่ที่บ้านเพื่อฝากของเข้าคลัง!', 'text-[#e5989b]')
    return
  }
  const tier = getStorageTier(host.state.storageLevel)
  const remaining: ItemInstance[] = []
  let movedCount = 0
  let blockedCount = 0

  for (const item of host.state.gridItems) {
    if (keepConsumables && (item.category === 'consumable' || item.healAmount > 0)) {
      remaining.push(item)
      continue
    }
    const clone: ItemInstance = { ...item }
    const res = addItemToGrid(host.state.storageItems, clone, tier.cols, tier.rows)
    if (res.ok) movedCount += 1
    else {
      remaining.push(item)
      blockedCount += 1
    }
  }

  host.state.gridItems = remaining
  if (movedCount > 0) {
    host.audio.play('loot')
    host.pushFeed(
      blockedCount > 0
        ? `📦 ฝากของเข้าคลัง ${movedCount} ชิ้น (เหลือ ${blockedCount} ชิ้นเพราะคลังเต็ม)`
        : `📦 ฝากของเข้าคลังทั้งหมด ${movedCount} ชิ้นเรียบร้อย`,
      'text-emerald-300',
    )
    host.persistWalletProfile()
    host.emit()
  } else if (blockedCount > 0) {
    host.audio.play('ui_deny')
    host.pushFeed('คลังเก็บของเต็มแล้ว! อัปเกรดขยายคลังเพื่อเก็บเพิ่ม', 'text-[#e5989b]')
  } else {
    host.pushFeed('ไม่มีไอเทมในกระเป๋าที่ต้องฝาก', 'text-[#c8bba6]')
  }
}

export function depositAllMaterials(host: StorageHost): void {
  const { movedItems, skippedFull } = depositAllMaterialsToVault(host.state)
  if (movedItems > 0) {
    host.audio.play('loot')
    host.pushFeed(
      `เก็บแร่และวัตถุดิบทั้งหมดเข้าคลังบ้านแล้ว (${movedItems} กอง${skippedFull > 0 ? ` · เหลือ ${skippedFull} กองเพราะคลังเต็ม` : ''})`,
      'text-[#7ee2b4] font-semibold',
    )
    host.persistWalletProfile()
    host.emit()
  } else {
    host.pushFeed(
      skippedFull > 0
        ? 'คลังบ้านเต็ม! อัปเกรดคลังก่อนเก็บแร่เพิ่ม'
        : 'ไม่มีแร่/วัตถุดิบที่เก็บได้ในกระเป๋า (ไอเทม Zone 8 ต้อง Extract ก่อน)',
      'text-slate-300',
    )
  }
}

export function autoPackStorage(host: StorageHost): void {
  if (!host.isNearHome()) return
  const tier = getStorageTier(host.state.storageLevel)
  const ok = autoPackGrid(host.state.storageItems, tier.cols, tier.rows)
  syncPhysicalMatsMirror(host.state)
  if (ok) {
    host.audio.play('loot')
    host.persistWalletProfile()
  } else {
    host.audio.play('ui_deny')
    host.pushFeed('จัดคลังไม่สำเร็จ — ลองเบิกของออกบางชิ้นก่อน', 'text-amber-300')
  }
  host.emit()
}

export function withdrawAllFromStorage(host: StorageHost): void {
  if (!host.isNearHome()) {
    host.pushFeed('🏠 ต้องอยู่ที่บ้านเพื่อเบิกของจากคลัง!', 'text-[#e5989b]')
    return
  }
  const remaining: ItemInstance[] = []
  let movedCount = 0
  let blockedCount = 0

  for (const item of host.state.storageItems) {
    const clone: ItemInstance = { ...item }
    const res = addItemToGrid(host.state.gridItems, clone)
    if (res.ok) movedCount += 1
    else {
      remaining.push(item)
      blockedCount += 1
    }
  }

  host.state.storageItems = remaining
  if (movedCount > 0) {
    host.audio.play('loot')
    host.pushFeed(
      blockedCount > 0
        ? `🎒 เบิกของใส่กระเป๋า ${movedCount} ชิ้น (เหลือในคลัง ${blockedCount} ชิ้นเพราะกระเป๋าเต็ม)`
        : `🎒 เบิกของจากคลังทั้งหมด ${movedCount} ชิ้นเรียบร้อย`,
      'text-sky-300',
    )
    host.persistWalletProfile()
    host.emit()
  } else if (blockedCount > 0) {
    host.audio.play('ui_deny')
    host.pushFeed('กระเป๋าเต็ม! เคลียร์พื้นที่กระเป๋าก่อนเบิกของ', 'text-[#e5989b]')
  }
}

export function upgradeStorage(host: StorageHost): void {
  if (!host.isNearHome()) return
  const cur = getStorageTier(host.state.storageLevel)
  if (cur.upgradeCost <= 0 || host.state.storageLevel >= STORAGE_TIERS.length) {
    host.pushFeed('คลังเก็บของอัปเกรดถึงระดับสูงสุดแล้ว!', 'text-[#f2d69b]')
    return
  }
  if (host.state.gold < cur.upgradeCost) {
    host.pushFeed(`Gold ไม่พอ! ต้องใช้ ${cur.upgradeCost} G เพื่อขยายคลัง`, 'text-[#e5989b]')
    host.audio.play('ui_deny')
    return
  }
  host.state.gold -= cur.upgradeCost
  host.state.storageLevel += 1
  const next = getStorageTier(host.state.storageLevel)
  host.audio.play('levelup')
  host.pushFeed(
    `🏠 ขยายคลังเก็บของเป็น Lv.${next.level} ${next.label} (${next.cells} ช่อง) สำเร็จ!`,
    'text-[#f3d48c] font-semibold',
  )
  host.persistWalletProfile()
  host.emit()
}

export function depositVaultGold(host: StorageHost, amount: number): void {
  if (!host.isNearHome()) return
  const safe = Math.min(host.state.gold, Math.max(0, Math.floor(amount)))
  if (safe <= 0) return
  host.state.gold -= safe
  host.state.vaultGold += safe
  host.audio.play('coin')
  host.persistWalletProfile()
  host.emit()
}

export function withdrawVaultGold(host: StorageHost, amount: number): void {
  if (!host.isNearHome()) return
  const safe = Math.min(host.state.vaultGold, Math.max(0, Math.floor(amount)))
  if (safe <= 0) return
  host.state.vaultGold -= safe
  host.state.gold += safe
  host.audio.play('coin')
  host.persistWalletProfile()
  host.emit()
}
