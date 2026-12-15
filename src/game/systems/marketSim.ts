import { createItemInstance, makeUid } from '@/game/data/catalog'
import type { ClassId, GameState } from '@/game/types'

const AI_BUYERS = ['Knight_BKK', 'Sora_Emerald', 'KubWhale_96', 'Freya_Archer', 'Merchant_Lao']

const RESTOCK_POOL = [
  'wpn_knight_sword',
  'wpn_elven_bow',
  'wpn_arcane_staff',
  'wpn_shadow_fang',
  'body_emerald_mail',
  'head_mythril_crown',
  'off_iron_kite',
  'cloak_crimson_royal',
  'acc_ruby_ring',
  'cons_hp_potion',
  'good_spice',
  'good_silk',
  'good_gem',
  'mat_mythril',
]

const RESTOCK_SELLERS: Array<{ name: string; cls: ClassId }> = [
  { name: 'Kaito_Blade', cls: 'knight' },
  { name: 'Lyra_Arcana', cls: 'mage' },
  { name: 'Bram_Iron', cls: 'barbarian' },
  { name: 'Vex_Shadow', cls: 'rogue' },
  { name: 'Nok_Trader', cls: 'ranger' },
]

export interface MarketSimCallbacks {
  onSale: (itemName: string, buyer: string, netKub: number) => void
  onChanged: () => void
  applyIconUrl?: (templateId: string) => string | null
}

/** Runs one periodic tick of simulated AI marketplace buyers + community restocking. */
export function tickMarketSimulation(state: GameState, cb: MarketSimCallbacks): void {
  if (!state.started) return
  let changed = false

  const mine = state.marketListings.filter((l) => l.isMine)
  if (mine.length > 0) {
    const listing = mine[0]
    const fair = (listing.suggest || 20) * 1.45
    if (listing.price <= fair && Math.random() < 0.65) {
      const idx = state.marketListings.indexOf(listing)
      if (idx >= 0) {
        state.marketListings.splice(idx, 1)
        const net = listing.price * 0.98
        state.kub += net
        const buyer = AI_BUYERS[Math.floor(Math.random() * AI_BUYERS.length)]
        const displayName = listing.name || listing.item.name
        state.marketHistory.unshift({
          id: makeUid('hist'),
          type: 'SELL',
          name: displayName,
          counterparty: buyer,
          amount: net,
          time: new Date().toLocaleTimeString(),
        })
        cb.onSale(displayName, buyer, net)
        changed = true
      }
    }
  }

  const others = state.marketListings.filter((l) => !l.isMine)
  if (others.length < 10 && Math.random() < 0.45) {
    const tplId = RESTOCK_POOL[Math.floor(Math.random() * RESTOCK_POOL.length)]
    const inst = createItemInstance(tplId)
    if (inst) {
      if (cb.applyIconUrl) {
        const url = cb.applyIconUrl(inst.templateId)
        if (url) inst.iconUrl = url
      }
      const seller = RESTOCK_SELLERS[Math.floor(Math.random() * RESTOCK_SELLERS.length)]
      const price = Math.max(8, Math.round((inst.suggestPrice || 30) * (0.88 + Math.random() * 0.25)))
      state.marketListings.push({
        id: makeUid('mkt'),
        seller: seller.name,
        sellerClass: seller.cls,
        item: inst,
        name: inst.name,
        price,
        suggest: inst.suggestPrice || price,
        isMine: false,
        createdAt: Date.now(),
      })
      changed = true
    }
  }

  if (changed) cb.onChanged()
}
