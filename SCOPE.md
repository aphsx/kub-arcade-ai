# SCOPE

## Full Architecture — Wallet Identity · KUB & USDT P2P Market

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

### 4. Gameplay, World & Engine (Track A — Zero-Infra Vercel)
- **World (`320×320`, `WORLD_HALF = 160`):** 6 biomes with `Heightmap` elevation, 4-channel RGBA Splatmap ground shader, 4-layer lush instanced forests (`PropInstancer` + GLSL wind + Bayer Canopy Occlusion Fade), extended river with 3 bridges, animated GLSL lava in Ashen Caldera, and Zone 5 (`The Obsidian Frontier`) Extraction Zone.
- **Combat & Classes:** 5 core stats (`STR/AGI/INT/VIT/LUK`), diminishing-returns DEF (`100/(100+DEF)`), enemy DEF, asymptotic AGI APS, 5 differentiated classes with `Q/E/R` (`1/2/3`) active skills & Mana/Rage/Energy, status effects, 3-phase Elder Wyvern (`15,000 HP`), 2 regional Mini-Bosses (`Goblin Warlord`, `Obsidian Colossus`), and always-on-top billboard enemy HP bars.
- **Itemization & Endgame:** Quality rolls (`85–115%`), tiered Affixes, Sockets + Monster Soul Cards, 4 Armor Sets, full 5-class Forge & Alchemy (`+1..+15` risk enhancement + Salvage Dust + Durability/Repair, accessible only inside Sunhaven Citadel), UTC Daily/Weekly Bounties, Abyssal Rifts (`Tier 1–20+`), and Track B future-proof adapters (`src/game/adapters/`).

## Change log

- 2026-12-16: **HUD Layout Overhaul, Settings Menu & iPad Touch Controls** — Unified Top-Center banner stack (eliminated Wallet/Ticker/Rift/Boss overlaps), made Top-Left Quest card collapsible, scaled Top-Right Minimap & Currency Ledger cleanly for tablet widths, lifted Bottom-Left Feed above joystick in Touch Mode, added Stud UI `SettingsModal` (`vr_game_settings` with Control Mode `auto`/`desktop`/`touch`, Touch Scale `85%`/`100%`/`115%`, SFX, Camera Zoom), and Roblox-style dual-thumb `TouchControls.tsx` (360° analog thumbstick with facing-direction aim, outer-ring auto-sprint, hold-to-attack + `Dash` + `Q/E/R` skill arc + safe-town `ใช้งาน`, safe-area insets, and 2-finger pinch-to-zoom)
- 2026-12-16: **Map & Environment Overhaul** — Expanded world to `320×320` (6 biomes, 3 bridges), `PropInstancer` (`InstancedMesh` + GLSL wind + Canopy Occlusion Fade), `Heightmap` + RGBA Splatmap + GLSL Lava, dynamic per-zone fog, updated 6-zone Minimap, X-ray billboard enemy HP bars, and Stud UI HUD/Forge polish + Living-Doc Sync rules in `AGENTS.md`
- 2026-12-16: **Track A Core Upgrade** — 5-stat combat math (`DamageFormula.ts`), 5-class `Q/E/R` skills & `StatusSystem`, Affixes + Soul Cards + 4 Armor Sets, `+1..+15` risk Forge & Salvage/Durability sinks, Abyssal Rifts, UTC Bounties, Zone 5 Extraction, `SpatialHashGrid`, and `src/game/adapters/`
- 2026-12-15: Removed Solana cross-chain bonus (UI, passport, forge aura) — KUB-only
- 2026-12-15: Phase 2 contracts live on KUB Mainnet (96) — VerdantRelicNFT `0x6e0044EBfE54A948629CCFd9d4467570AC54EB26`, VerdantMarketplace `0xD74Fae0dCEb449Fa5D014CFf17b747E9bf3cA30F`; Vercel env set to `mainnet`
- 2026-12-15: Merged `origin/thep-dev` (`bad3d9b`: Verdant NFT/Marketplace contracts + USDT Boss Seal); resolved `MarketModal.tsx` conflict; added micro-pricing (`0.0000001 KUB` / `0.000001 USDT`) & KUB/USDT P2P direct settlement
- 2026-12-15: Wallet-as-Identity + Free Farming + Open P2P Market (Sell Listings + Buy Orders)
- 2026-12-15: Phase 1 KUB Chain (`96`) wallet, Multicall3, legacy tx, KUBLERX swap, Next.js App Router refactor
