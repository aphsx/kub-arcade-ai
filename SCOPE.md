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
- **World (`560×560`, `WORLD_HALF = 280`):** 9 domain-warped Voronoi biomes (`BiomeField`), polar-warped continent edge (Southern Ocean Coastline + Northern Mountain/Glacier/Basalt Ridges), 7-sided tilted Sunhaven Hilltop Citadel, `7×7` chunked terrain (`ChunkManager` + 6-weight dual-splat `TerrainShader`), Mother-Child instanced forests (`PropInstancer` + GLSL wind + Canopy Occlusion Fade + vertex distance-faded grass), `CatmullRomCurve3` spline roads with `+25%` Road Sprint Buff, 9 Waystones with `1.5s` Fast Travel, and a cached `1024×1024` Organic Topographic Atlas.
- **Combat, Bestiary & Bosses:** 5 core stats (`STR/AGI/INT/VIT/LUK`), diminishing-returns DEF (`100/(100+DEF)`), 5 classes with `Q/E/R` skills, `StatusSystem` (Slow/Freeze/Stun/Burn/Bleed/Armor Break wired into `AiController`), 23-monster data-driven bestiary (`EnemyRegistry`), 6 unique bosses (Goblin Warlord, Captain Dreadtide, Pharaoh's Colossus, Obsidian Colossus, Frostpeak Sovereign, 3-Phase Elder Wyvern) + Zone 8 roaming Abyssal Stalker, 180+ chunk-gated spawns, and 250-particle per-biome ambient weather.
- **CC0 Asset Pipeline & Endgame:** Automated `scripts/fetch-kenney-cc0.mjs` + `scripts/ingest-assets.mjs` (Node GLB JSON auto-scale & animation mapper) with zero-crash `loadModelWithFallback` lazy loading, Affixes + Soul Cards + 4 Armor Sets, Forge `+1..+15`, UTC Daily/Weekly Bounties, Abyssal Rifts, and Zone 8 Extraction.

## Change log

- 2026-12-17: **Ashen Caldera / Wyvern Sanctum Overhaul + Dev Console Cleanup** — Carved 3 organic FBM-warped lava basins + fissure into Zone 7 heightmap (`y ≈ -1.65`, arena floor stays `+0.4`) with a single shared animated magma plane at `y = -0.55` replacing all flat lava discs; upgraded lava shader to dual-layer domain-warped FBM (yellow-white cores → orange rivers → dark crust) and added molten ember shoreline + pulsing Voronoi magma cracks to the Ashen splat channel (charcoal basalt `#2a2430→#463d47`). Rebuilt `buildWyvernSanctum`: hexagonal basalt crater rim (~200 instanced columns), dragon ribcage `TubeGeometry` arches, charred deadwood snags, 3-tier stepped obsidian dais with cardinal stairs, counter-rotating additive rune rings (2.5× spin + pulse boost on dais/boss), 6 flaming obelisks, Dragonheart crystal beacon, shattered dragon gate, 3 flickering PointLights, and basin ember particles. Excluded all green flora inside Caldera weight/arena/lava proximity in `wilds.ts`; added lava burn hazard (`height < -0.50`) + enemy repel in `GameEngine`; retuned Zone 7 lighting/fog (violet-slate hemi, amber sun, plum `FogExp2`) brighter for readability. Fixed `N 4 Issues` dev errors (WalletConnect double-init → wagmi config singleton) and `PCFSoftShadowMap` deprecation.

- 2026-12-17: **Phases A–D Precision Overhaul** — Fixed `TerrainShader.ts:103` bug & cleared all 21 lint warnings, wired 6 combat/economy hooks (`getPlayerCrit`, `getPlayerCritDmg`, `hasClassWeaponMastery`, `getEnemySpeedMultiplier`, `hasEnemyStatus`, `generateUtcBounties`), extracted `AiController`, `BossController`, `ChunkManager`; expanded world to organic `560×560` (`WORLD_HALF = 280`, 9 domain-warped biomes, polar coastline/mountain boundary, 7-sided Sunhaven, curved spline roads + Road Sprint Buff, 9 Waystones, `1024×1024` Topographic Atlas); added CC0 fetch/ingest CLI pipeline + `loadModelWithFallback` lazy loader; added `EnemyRegistry` (23 monsters, 6 bosses + Abyssal Stalker), 188 organic spawns with per-chunk caps, and 250-particle per-biome ambient weather/lighting.

- 2026-12-16: **HUD Layout Overhaul, Settings Menu & iPad Touch Controls** — Unified Top-Center banner stack (eliminated Wallet/Ticker/Rift/Boss overlaps), made Top-Left Quest card collapsible, scaled Top-Right Minimap & Currency Ledger cleanly for tablet widths, lifted Bottom-Left Feed above joystick in Touch Mode, added Stud UI `SettingsModal` (`vr_game_settings` with Control Mode `auto`/`desktop`/`touch`, Touch Scale `85%`/`100%`/`115%`, SFX, Camera Zoom), and Roblox-style dual-thumb `TouchControls.tsx` (360° analog thumbstick with facing-direction aim, outer-ring auto-sprint, hold-to-attack + `Dash` + `Q/E/R` skill arc + safe-town `ใช้งาน`, safe-area insets, and 2-finger pinch-to-zoom)
- 2026-12-16: **Map & Environment Overhaul** — Expanded world to `320×320` (6 biomes, 3 bridges), `PropInstancer` (`InstancedMesh` + GLSL wind + Canopy Occlusion Fade), `Heightmap` + RGBA Splatmap + GLSL Lava, dynamic per-zone fog, updated 6-zone Minimap, X-ray billboard enemy HP bars, and Stud UI HUD/Forge polish + Living-Doc Sync rules in `AGENTS.md`
- 2026-12-16: **Track A Core Upgrade** — 5-stat combat math (`DamageFormula.ts`), 5-class `Q/E/R` skills & `StatusSystem`, Affixes + Soul Cards + 4 Armor Sets, `+1..+15` risk Forge & Salvage/Durability sinks, Abyssal Rifts, UTC Bounties, Zone 5 Extraction, `SpatialHashGrid`, and `src/game/adapters/`
- 2026-12-15: Removed Solana cross-chain bonus (UI, passport, forge aura) — KUB-only
- 2026-12-15: Phase 2 contracts live on KUB Mainnet (96) — VerdantRelicNFT `0x6e0044EBfE54A948629CCFd9d4467570AC54EB26`, VerdantMarketplace `0xD74Fae0dCEb449Fa5D014CFf17b747E9bf3cA30F`; Vercel env set to `mainnet`
- 2026-12-15: Merged `origin/thep-dev` (`bad3d9b`: Verdant NFT/Marketplace contracts + USDT Boss Seal); resolved `MarketModal.tsx` conflict; added micro-pricing (`0.0000001 KUB` / `0.000001 USDT`) & KUB/USDT P2P direct settlement
- 2026-12-15: Wallet-as-Identity + Free Farming + Open P2P Market (Sell Listings + Buy Orders)
- 2026-12-15: Phase 1 KUB Chain (`96`) wallet, Multicall3, legacy tx, KUBLERX swap, Next.js App Router refactor
