import { isAddress, parseEther, type Address } from 'viem'
import type { BuyOrder, ItemInstance, MarketListing, PlayerMaterials, Rarity } from '@/game/types'

/**
 * Verdant Realms — Wallet Identity & P2P Free Market Economy
 *
 * 1. Identity = Wallet Address (KUB Mainnet 96):
 *    - Connecting a wallet identifies the player (`0x...`) and binds their character save.
 *    - Switching wallets = switching player identity, inventory, and market orders.
 *
 * 2. Free Farming, Free Pricing:
 *    - No entry paywall, no artificial drop cap. Farm mobs/mines/bosses/craft freely.
 *    - The game NEVER prints or gives away KUB. Gold is strictly in-game (Forge / NPC).
 *    - Players set ANY KUB price they want — both Sell Listings (ตั้งขาย) and Buy Orders (ตั้งรับซื้อ).
 *
 * 3. Direct P2P Settlement:
 *    - Buying a player's Sell Listing sends real native KUB directly to `listing.sellerAddress`
 *      via legacy `eth_sendTransaction` on KUB Mainnet (96).
 *    - Seeded sample listings settle to `DEFAULT_MARKET_RECIPIENT` (`0x2fcB…1966`).
 */

const FALLBACK_RECIPIENT = '0x2fcBCB3A5867bea03b2A1592Dee670FB65BF1966' as Address

function resolveDefaultRecipient(): Address {
  const raw = process.env.NEXT_PUBLIC_FRONTIER_TREASURY?.trim()
  if (raw && isAddress(raw)) return raw
  return FALLBACK_RECIPIENT
}

/** Fallback recipient for sample listings without a separate player wallet. */
export const DEFAULT_MARKET_RECIPIENT: Address = resolveDefaultRecipient()

export function shortAddress(addr: string | null | undefined): string {
  if (!addr) return 'Guest'
  if (addr.length < 12) return addr
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`
}

/** Reference price hint only — players can set any KUB price (>= 0.0001). */
export function suggestKubPrice(rawSuggest: number, qty = 1, plus = 0): number {
  const base = Math.max(0.05, Number((rawSuggest || 20) * 0.0025))
  const scaled = base * Math.max(1, qty) * (1 + plus * 0.25)
  return Math.round(scaled * 100) / 100
}

/** NPC Salvage value in Gold (in-game only, never KUB). */
export function npcSalvageGold(rarity: Rarity, plus = 0, qty = 1): number {
  const base: Record<Rarity, number> = {
    common: 15,
    uncommon: 35,
    rare: 75,
    epic: 150,
    mythic: 320,
  }
  return Math.round((base[rarity] || 15) * (1 + plus * 0.25) * Math.max(1, qty))
}

export function formatKubPrice(kub: number): string {
  if (!Number.isFinite(kub) || kub <= 0) return '0.00'
  if (kub < 0.01) return kub.toFixed(4)
  return kub.toFixed(2)
}

export function kubPriceToWei(kub: number): bigint {
  const safe = Math.max(0.0001, Number.isFinite(kub) ? kub : 0.01)
  return parseEther(safe.toFixed(4))
}

// ---------------------------------------------------------------------------
// Shared P2P Market orderbook (localStorage + cross-tab sync)
// Phase 2 swaps this read/write layer to an on-chain Orderbook contract.
// ---------------------------------------------------------------------------

export const SHARED_MARKET_STORAGE_KEY = 'vr:p2p-market:v1'

export interface SharedMarketBook {
  listings: MarketListing[]
  buyOrders: BuyOrder[]
  updatedAt: number
}

export function readSharedMarket(): SharedMarketBook | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(SHARED_MARKET_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SharedMarketBook>
    if (!Array.isArray(parsed.listings) || !Array.isArray(parsed.buyOrders)) return null
    return {
      listings: parsed.listings,
      buyOrders: parsed.buyOrders,
      updatedAt: parsed.updatedAt || Date.now(),
    }
  } catch {
    return null
  }
}

export function writeSharedMarket(listings: MarketListing[], buyOrders: BuyOrder[]): void {
  if (typeof window === 'undefined') return
  try {
    const payload: SharedMarketBook = {
      listings,
      buyOrders,
      updatedAt: Date.now(),
    }
    window.localStorage.setItem(SHARED_MARKET_STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // Ignore storage quota errors
  }
}

// ---------------------------------------------------------------------------
// Per-Wallet Player Identity Save (wallet address = player account)
// ---------------------------------------------------------------------------

const WALLET_SAVE_PREFIX = 'vr:wallet-save:v1:'

export interface WalletPlayerSave {
  playerName: string
  level: number
  xp: number
  xpNext: number
  statPts: number
  gold: number
  mats: PlayerMaterials
  gridItems: ItemInstance[]
  updatedAt: number
}

export function readWalletSave(address: string): WalletPlayerSave | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(`${WALLET_SAVE_PREFIX}${address.toLowerCase()}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<WalletPlayerSave>
    if (typeof parsed.gold !== 'number' || !Array.isArray(parsed.gridItems)) return null
    return parsed as WalletPlayerSave
  } catch {
    return null
  }
}

export function writeWalletSave(address: string, save: WalletPlayerSave): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      `${WALLET_SAVE_PREFIX}${address.toLowerCase()}`,
      JSON.stringify(save),
    )
  } catch {
    // Ignore storage quota errors
  }
}
