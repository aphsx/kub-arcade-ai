# SCOPE

## Full Architecture — Wallet Identity · KUB & USDT P2P Market · Solana Cross-Chain

### 1. Identity (Wallet = Login)
- **No separate password/SIWE login** (KUB Wallet is an ERC-1271 smart account — `eth_sendTransaction` only).
- Connecting a **KUB Mainnet (`96`) wallet** on `StartScreen` is the player's identity (`0x...`): binds per-wallet character save (`level`, `gold`, `mats`, `gridItems`) and Market ownership (`isMine`). Guest mode is view-only.

### 2. Free Farming & Micro-Pricing (`0.0000001 KUB` / `0.000001 USDT`)
- **Gold** (in-game only): quests, mobs, Forge enhance/craft, NPC salvage. Never converts to KUB.
- **Free Farming:** No paywall or drop cap. Mobs, Mythril mines, Wyvern Boss, and Forge crafts produce tradable items. Starter gear is Soulbound.
- **Micro-pricing:** Sellers & buyers can set any price down to **`0.0000001 KUB`** or **`0.000001 USDT`** so testing on Mainnet costs pennies.

### 3. Dual Market Modes (`[B]`)
- **P2P Free Market (live right now, no contract deploy required):**
  - **Sell Listings (`ซื้อ` / `ตั้งขาย`)** & **Buy Orders (`ตั้งรับ`)** in **KUB** or **Bridged USDT**.
  - Buying sends real KUB or real Bridged USDT **directly to `sellerAddress`** (legacy tx on Chain `96`; sample listings settle to `0x2fcB…1966`).
- **On-Chain NFT Contract Market (`VerdantRelicNFT` + `VerdantMarketplace`):**
  - ERC-721 weapon minting & enhancing in Forge `[C]`, escrow listings in **KUB & USDT**, and **0.05 USDT Boss Summoning Seal**.
- **KUBLERX Swap:** 1-tx `KUB → Bridged USDT` swap inside Wallet Hub & Market.

### 4. Solana Cross-Chain Bonus (`+250 pts`)
- `SolanaConnect` + `useSolanaPassport` (Phantom / Solflare) — Solana Memo Passport + `solanaBlessed` NFT forging flag.

## Change log

- 2026-12-15: Phase 2 contracts live on KUB Mainnet (96) — VerdantRelicNFT `0x6e0044EBfE54A948629CCFd9d4467570AC54EB26`, VerdantMarketplace `0xD74Fae0dCEb449Fa5D014CFf17b747E9bf3cA30F`; Vercel env set to `mainnet`

- 2026-12-15: Merged `origin/thep-dev` (`bad3d9b`: Solana Passport + Verdant NFT/Marketplace contracts + USDT Boss Seal); resolved `MarketModal.tsx` conflict; added micro-pricing (`0.0000001 KUB` / `0.000001 USDT`) & KUB/USDT P2P direct settlement
- 2026-12-15: Wallet-as-Identity + Free Farming + Open P2P Market (Sell Listings + Buy Orders)
- 2026-12-15: Phase 1 KUB Chain (`96`) wallet, Multicall3, legacy tx, KUBLERX swap, Next.js App Router refactor
