# SCOPE

## Identity & P2P Free Market Economy

**Wallet Address = Player Identity. Free Farming. Open P2P Market (Sell Listings + Buy Orders) in Real KUB.**

### 1. Identity (Who is who)
- Players connect a **KUB Mainnet (`96`) wallet** on `StartScreen` to enter (`Guest` view-only fallback available; trading requires a connected wallet).
- `walletAddress` (`0x...`) is the player ID: binds character save (`level`, `gold`, `mats`, `gridItems`) and tags ownership (`isMine`) on all Market Sell Listings & Buy Orders.

### 2. Free Farming, Zero KUB Printing
- **Gold** (in-game only): mob kills, quests, weapon enhance, Forge craft, NPC salvage. Never converts to KUB.
- **Free Farming:** No paywall or artificial Vault cap. Mobs, Mythril mines, Wyvern Boss, and Forge crafts drop/create **Tradable** items normally. Starter gear remains Soulbound.
- **No KUB printing:** The game never gives out or buys back KUB. All KUB comes strictly from player wallets.

### 3. Open P2P Market (`[B]`)
- **Sell Listings (`ซื้อ` / `ตั้งขาย`):** Players list any tradable item or farmed material at **any KUB price** they choose. Buying sends real native KUB **directly to `sellerAddress`** (`eth_sendTransaction`, legacy tx, Chain `96`; seeded Genesis listings settle to `0x2fcB…1966`).
- **Buy Orders (`ตั้งรับ`):** Players post Buy Orders for any catalog item at **any KUB price** they're willing to pay; sellers holding the item can fulfill the order.
- **Cross-tab / multi-wallet sync:** Shared orderbook in `localStorage` + `storage` events (Phase 2 moves orderbook + escrow on-chain).

## Repo status

- Next.js (App Router) + React + TypeScript + Tailwind + wagmi v3 / viem / WalletConnect v2
- Phase 1 live: KUB Mainnet (`96`) wallet identity, per-wallet save, KUB/USDT balances, KUBLERX `KUB → USDT` swap, open P2P Market (Sell Listings + Buy Orders) with direct wallet-to-wallet real KUB tx
- Phase 2 pending: On-chain Orderbook/Escrow + KAP-721 item contract

## Change log

- 2026-12-15: Simplified to Wallet-as-Identity + Free Farming + Open P2P Free Market (Sell Listings & Buy Orders, direct seller KUB payout); removed Farming Pass / Vault cap
- 2026-12-15: Phase 1 KUB Chain connection — KUB Mainnet (`96`), Multicall3, legacy tx, KUBLERX swap
- 2026-12-15: Next.js App Router refactor + KayKit anim controller + initial scaffold
