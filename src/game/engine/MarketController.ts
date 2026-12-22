import { formatKubPrice, sanitizeMarketPrice, shortAddress, suggestKubPrice } from '@/config/economy'
import {
  consumeMaterial,
  getTotalMaterialCount,
  grantPhysicalMaterial,
  isPhysicalMaterialKey,
  syncPhysicalMatsMirror,
} from '@/game/systems/materialLedger'
import type { GameAdapters } from '@/game/adapters'
import { applyIconUrlToItem } from '@/game/assets/itemIconBaker'
import { createItemInstance, ITEM_TEMPLATES, makeUid } from '@/game/data/catalog'
import type { AudioSynth } from '@/game/systems/audio'
import { addItemToGrid, findFreeSpot } from '@/game/systems/tetris'
import type {
  BuyOrder,
  GameState,
  ItemInstance,
  MarketCurrency,
  MarketFilter,
  MarketListing,
  MarketTab,
  MaterialKey,
  ModalId,
  QuestCounts,
} from '@/game/types'

export interface MarketHost {
  state: GameState
  audio: AudioSynth
  adapters: GameAdapters
  pushFeed: (msg: string, colorClass?: string) => void
  persistMarketBook: () => void
  persistWalletProfile: () => void
  openModal: (modal: ModalId) => void
  addItemToPlayerPack: (item: ItemInstance, silent?: boolean) => { ok: boolean }
  advanceQuest: (key: keyof QuestCounts, amount?: number) => void
  emit: () => void
}

export function openMarketForItem(host: MarketHost, itemUid: string): void {
  const inStorageIdx = host.state.storageItems.findIndex((x) => x.uid === itemUid)
  if (inStorageIdx >= 0) {
    const item = host.state.storageItems[inStorageIdx]
    const res = addItemToGrid(host.state.gridItems, { ...item })
    if (!res.ok) {
      host.pushFeed('กระเป๋าเต็ม! เคลียร์พื้นที่กระเป๋าก่อนส่งขายตลาด', 'text-[#e5989b]')
      host.audio.play('ui_deny')
      return
    }
    host.state.storageItems.splice(inStorageIdx, 1)
    host.persistWalletProfile()
  }
  host.state.marketFocusUid = itemUid
  host.state.marketTab = 'sell'
  host.openModal('market')
}

export function setMarketTab(host: MarketHost, tab: MarketTab): void {
  host.state.marketTab = tab
  if (tab !== 'sell') host.state.marketFocusUid = null
  host.emit()
}

export function setMarketFilter(host: MarketHost, partial: Partial<MarketFilter>): void {
  host.state.marketFilter = { ...host.state.marketFilter, ...partial }
  host.emit()
}

export function completeMarketBuyOnChain(
  host: MarketHost,
  listingId: string,
  kubPaidLabel: string,
  txHash: string,
): boolean {
  const idx = host.state.marketListings.findIndex((x) => x.id === listingId)
  if (idx < 0) return false
  const listing = host.state.marketListings[idx]

  const copy: ItemInstance = {
    ...listing.item,
    uid: makeUid('buy'),
    tradable: true,
    origin: 'market',
  }
  applyIconUrlToItem(copy)
  if (copy.matKey && isPhysicalMaterialKey(copy.matKey)) {
    const grant = grantPhysicalMaterial(host.state, copy.matKey, Math.max(1, copy.qty || 1), {
      origin: 'market',
      tradable: true,
    })
    if (grant.addedToBag === 0 && grant.overflowToVault === 0) {
      host.pushFeed(
        `กระเป๋าและคลังบ้านเต็ม! ไม่พอรับ ${copy.name} — เคลียร์ช่องก่อนซื้อ`,
        'text-[#e5989b]',
      )
      return false
    }
    if (grant.overflowToVault > 0) {
      host.pushFeed(
        `กระเป๋าเต็ม — ส่ง ${copy.name} ×${grant.overflowToVault} เข้าคลังบ้าน (Home Vault) แล้ว`,
        'text-cyan-300',
      )
    }
  } else if (copy.matKey) {
    host.state.mats[copy.matKey] = (host.state.mats[copy.matKey] ?? 0) + (copy.qty || 1)
  } else {
    const res = host.addItemToPlayerPack(copy, true)
    if (!res.ok) {
      host.pushFeed(
        `กระเป๋า Tetris เต็ม! ไม่พอใส่ ${copy.name} (${copy.w}×${copy.h}) — กด [I] เพื่อจัดเรียงก่อน`,
        'text-[#e5989b]',
      )
      return false
    }
  }

  host.state.marketListings.splice(idx, 1)
  host.persistMarketBook()
  host.persistWalletProfile()
  const itemName = listing.item.name
  const cur = listing.currency || 'KUB'
  host.state.marketHistory.unshift({
    id: makeUid('hist'),
    type: 'BUY',
    name: itemName,
    counterparty: listing.seller,
    amount: -listing.price,
    currency: cur,
    time: new Date().toLocaleTimeString(),
    txHash,
  })
  host.audio.play('coin')
  host.pushFeed(
    `⛓️ ซื้อ ${itemName} สำเร็จ (-${kubPaidLabel} ${cur}) — สวมใส่หรือขายต่อได้ทันที`,
    'text-[#7ee2b4] font-semibold',
  )
  host.emit()
  return true
}

export function canReceiveMarketBuy(
  host: MarketHost,
  listingId: string,
): { ok: boolean; reason?: string; listing?: MarketListing } {
  const listing = host.state.marketListings.find((x) => x.id === listingId)
  if (!listing) return { ok: false, reason: 'รายการหมดแล้ว' }
  if (listing.isMine) return { ok: false, reason: 'ไม่สามารถซื้อรายการของตัวเองได้', listing }
  const spot = findFreeSpot(host.state.gridItems, listing.item)
  if (!spot) {
    return {
      ok: false,
      reason: `กระเป๋าเต็ม (${listing.item.w}×${listing.item.h}) — จัด [I] ก่อน`,
      listing,
    }
  }
  return { ok: true, listing }
}

export function listGridItem(
  host: MarketHost,
  itemUid: string,
  rawPrice: number,
  currency: MarketCurrency = 'KUB',
): void {
  if (!host.state.walletAddress) {
    host.pushFeed('เชื่อม KUB Wallet ก่อนตั้งขาย เพื่อให้คนซื้อโอนเงินเข้ากระเป๋าคุณได้', 'text-[#e5989b]')
    return
  }
  const idx = host.state.gridItems.findIndex((x) => x.uid === itemUid)
  if (idx < 0) return
  const it = host.state.gridItems[idx]

  if (!it.tradable) {
    host.pushFeed('ไอเทม Starter / Soulbound ขายบนตลาดไม่ได้ (ย่อยเป็น Gold ได้)', 'text-[#e5989b]')
    return
  }
  if (it.unextractedZone5) {
    host.pushFeed('ไอเทม Zone 8 ที่ยังไม่ Extract ขายไม่ได้ — นำไปที่ Extraction Shrine ก่อน!', 'text-rose-400 font-bold')
    return
  }

  const [removed] = host.state.gridItems.splice(idx, 1)
  syncPhysicalMatsMirror(host.state)
  const suggest = suggestKubPrice(removed.suggestPrice, removed.qty, removed.plus)
  const price = sanitizeMarketPrice(
    Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : suggest,
    currency,
  )
  const displayName = `${removed.name}${removed.plus ? ` +${removed.plus}` : ''}${removed.qty > 1 ? ` ×${removed.qty}` : ''}`
  host.state.marketListings.unshift({
    id: makeUid('mkt'),
    seller: `${host.state.playerName} (${shortAddress(host.state.walletAddress)})`,
    sellerAddress: host.state.walletAddress,
    sellerClass: host.state.classId,
    item: removed,
    name: displayName,
    price,
    currency,
    suggest,
    isMine: true,
    createdAt: Date.now(),
  })
  host.persistMarketBook()
  host.persistWalletProfile()
  host.state.marketFocusUid = null
  host.advanceQuest('marketListed', 1)
  host.audio.play('coin')
  host.pushFeed(
    `ตั้งขาย ${displayName} ราคา ${formatKubPrice(price, currency)} ${currency} แล้ว (เงินเข้ากระเป๋า ${shortAddress(host.state.walletAddress)})`,
    'text-[#7ee2b4]',
  )
  host.state.marketTab = 'mine'
  host.emit()
}

export function listPouchMaterial(
  host: MarketHost,
  matKey: MaterialKey,
  tplId: string,
  rawQty: number,
  rawPrice: number,
  unitSuggest: number,
  currency: MarketCurrency = 'KUB',
): void {
  if (!host.state.walletAddress) {
    host.pushFeed('เชื่อม KUB Wallet ก่อนตั้งขาย เพื่อให้คนซื้อโอนเงินเข้ากระเป๋าคุณได้', 'text-[#e5989b]')
    return
  }
  const have = getTotalMaterialCount(host.state, matKey)
  if (have <= 0) return
  const qty = Math.max(1, Math.min(have, Math.floor(rawQty) || 1))
  const fallback = unitSuggest * qty
  const price = sanitizeMarketPrice(
    Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : fallback,
    currency,
  )
  if (!consumeMaterial(host.state, matKey, qty)) return
  const inst = createItemInstance(tplId, { qty, tradable: true, origin: 'farm' })
  if (!inst) return
  applyIconUrlToItem(inst)
  const displayName = `${inst.name}${qty > 1 ? ` ×${qty}` : ''}`
  host.state.marketListings.unshift({
    id: makeUid('mkt'),
    seller: `${host.state.playerName} (${shortAddress(host.state.walletAddress)})`,
    sellerAddress: host.state.walletAddress,
    sellerClass: host.state.classId,
    item: inst,
    name: displayName,
    price,
    currency,
    suggest: fallback,
    isMine: true,
    createdAt: Date.now(),
  })
  host.persistMarketBook()
  host.persistWalletProfile()
  host.advanceQuest('marketListed', 1)
  host.audio.play('coin')
  host.pushFeed(
    `ตั้งขาย ${displayName} ราคา ${formatKubPrice(price, currency)} ${currency} บนตลาด P2P แล้ว`,
    'text-[#7ee2b4]',
  )
  host.state.marketTab = 'mine'
  host.emit()
}

export function consumeGridItemAfterOnChainList(
  host: MarketHost,
  itemUid: string,
  txLabel: string,
  matKey?: MaterialKey | null,
): void {
  const idx = host.state.gridItems.findIndex((x) => x.uid === itemUid)
  if (idx >= 0) {
    host.state.gridItems.splice(idx, 1)
  } else if (matKey && (host.state.mats[matKey] || 0) > 0) {
    host.state.mats[matKey] -= 1
  }
  host.persistWalletProfile()
  host.audio.play('coin')
  host.pushFeed(`⛓️ ${txLabel} (ขึ้น Blockchain แล้ว)`, 'text-[#7ee2b4] font-semibold')
  host.emit()
}

export function receiveBoughtOnChainRelic(
  host: MarketHost,
  relic: {
    name: string
    rarity: ItemInstance['rarity']
    atk: number
    def: number
    critBps: number
    multishot: number
    plusLevel: number
  },
): void {
  const inst = createItemInstance('wpn_runeblade', {
    name: relic.name,
    rarity: relic.rarity,
    baseAtk: relic.atk || 0,
    baseDef: relic.def || 0,
    baseCrit: relic.critBps ? relic.critBps / 10000 : 0,
    multishot: relic.multishot > 1 ? relic.multishot : 1,
    plus: relic.plusLevel || 0,
    tradable: true,
    origin: 'market',
  })
  if (inst) {
    applyIconUrlToItem(inst)
    addItemToGrid(host.state.gridItems, inst)
  }
  host.persistWalletProfile()
  host.audio.play('levelup')
  host.pushFeed(`⛓️ ได้รับ ${relic.name} จาก KUB Blockchain เข้ากระเป๋าแล้ว!`, 'text-[#7ee2b4] font-semibold')
  host.emit()
}

export function cancelListing(host: MarketHost, listingId: string): void {
  const idx = host.state.marketListings.findIndex((x) => x.id === listingId)
  if (idx < 0) return
  const l = host.state.marketListings[idx]
  if (l.item.matKey && host.state.mats[l.item.matKey] !== undefined && l.item.category === 'goods') {
    host.state.mats[l.item.matKey] += l.item.qty || 1
  } else {
    const res = host.addItemToPlayerPack({ ...l.item, uid: makeUid('ret') }, true)
    if (!res.ok) {
      host.pushFeed('กระเป๋า Tetris เต็ม! ไม่สามารถรับไอเทมคืนได้', 'text-[#e5989b]')
      return
    }
  }
  host.state.marketListings.splice(idx, 1)
  host.persistMarketBook()
  host.persistWalletProfile()
  host.emit()
}

export function postBuyOrder(
  host: MarketHost,
  templateId: string,
  rawQty: number,
  rawPrice: number,
  currency: MarketCurrency = 'KUB',
): void {
  if (!host.state.walletAddress) {
    host.pushFeed('เชื่อม KUB Wallet ก่อนตั้งรับซื้อ เพื่อระบุตัวตนผู้รับซื้อ', 'text-[#e5989b]')
    return
  }
  const tpl = ITEM_TEMPLATES[templateId]
  if (!tpl) return
  const qty = Math.max(1, Math.min(99, Math.floor(rawQty) || 1))
  const priceKub = sanitizeMarketPrice(
    Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : 0.00001,
    currency,
  )
  const order: BuyOrder = {
    id: makeUid('bid'),
    buyer: `${host.state.playerName} (${shortAddress(host.state.walletAddress)})`,
    buyerAddress: host.state.walletAddress,
    templateId: tpl.templateId,
    itemName: tpl.name,
    rarity: tpl.rarity,
    qty,
    priceKub,
    currency,
    isMine: true,
    createdAt: Date.now(),
  }
  host.state.buyOrders.unshift(order)
  host.persistMarketBook()
  host.audio.play('coin')
  host.pushFeed(
    `ตั้งรับซื้อ ${tpl.name}${qty > 1 ? ` ×${qty}` : ''} ราคา ${formatKubPrice(priceKub, currency)} ${currency} แล้ว`,
    'text-[#7dd3fc]',
  )
  host.state.marketTab = 'bids'
  host.emit()
}

export function cancelBuyOrder(host: MarketHost, orderId: string): void {
  const idx = host.state.buyOrders.findIndex((x) => x.id === orderId)
  if (idx < 0) return
  host.state.buyOrders.splice(idx, 1)
  host.persistMarketBook()
  host.emit()
}

export function fulfillBuyOrder(host: MarketHost, orderId: string): boolean {
  if (!host.state.walletAddress) {
    host.pushFeed('เชื่อม KUB Wallet ก่อนขายให้คำสั่งรับซื้อ', 'text-[#e5989b]')
    return false
  }
  const idx = host.state.buyOrders.findIndex((x) => x.id === orderId)
  if (idx < 0) return false
  const order = host.state.buyOrders[idx]
  if (order.isMine) {
    host.pushFeed('ไม่สามารถขายให้คำสั่งรับซื้อของตัวเองได้', 'text-[#e5989b]')
    return false
  }

  const tpl = ITEM_TEMPLATES[order.templateId]
  if (tpl?.matKey && (host.state.mats[tpl.matKey] || 0) >= order.qty) {
    host.state.mats[tpl.matKey] -= order.qty
  } else {
    const bagIdx = host.state.gridItems.findIndex(
      (it) => it.templateId === order.templateId && it.tradable && (it.qty || 1) >= order.qty,
    )
    if (bagIdx < 0) {
      host.pushFeed(
        `ไม่มี ${order.itemName} (Tradable ×${order.qty}) ในกระเป๋าสำหรับส่งมอบ`,
        'text-[#e5989b]',
      )
      return false
    }
    const found = host.state.gridItems[bagIdx]
    if ((found.qty || 1) > order.qty) {
      found.qty -= order.qty
    } else {
      host.state.gridItems.splice(bagIdx, 1)
    }
  }

  host.state.buyOrders.splice(idx, 1)
  host.persistMarketBook()
  host.persistWalletProfile()
  host.state.marketHistory.unshift({
    id: makeUid('hist'),
    type: 'SELL',
    name: `${order.itemName}${order.qty > 1 ? ` ×${order.qty}` : ''}`,
    counterparty: order.buyer,
    amount: order.priceKub,
    time: new Date().toLocaleTimeString(),
  })
  host.advanceQuest('marketListed', 1)
  host.audio.play('coin')
  host.pushFeed(
    `🤝 ส่งมอบ ${order.itemName} ให้ ${order.buyer} ที่ราคา ${formatKubPrice(order.priceKub)} KUB แล้ว (Escrow on-chain Phase 2)`,
    'text-[#7ee2b4] font-semibold',
  )
  host.emit()
  return true
}
