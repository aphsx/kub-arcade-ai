# Riftborn (ex-Verdant Realms: Frontier) — Master Upgrade Blueprint (Zero-Infra Vercel Edition)

> **CRITICAL DEPLOYMENT CONSTRAINT:** Hosted on **Vercel** with live KUB Mainnet (`chainId: 96`) contracts. **Zero new `.env` variables, zero external DBs, zero separate WebSocket servers, zero contract redeployments** for Track A. Track B is isolated behind `src/game/adapters/` interfaces with `TODO(FUTURE-...)` markers.

## Scope Summary
- **Phase 1 (Foundation):** 5-stat combat math (`DamageFormula.ts`), diminishing-returns DEF, enemy DEF, asymptotic AGI APS, polynomial XP, Death Penalty, rebalanced Lv.1 DPS & 15,000 HP Wyvern, full 5-class Tier 1–4 weapon recipes + armor enhancement, `src/game/adapters/` + JSON save backup/restore.
- **Phase 2 (Core Fun & Economy):** 5-class `Q/E/R` skills + Mana/Rage/Energy + Passives + Weapon Mastery (`SkillSystem.ts`), `StatusSystem.ts`, `AffixGenerator.ts` (Quality, Prefixes/Suffixes, Sockets, Mythic Passives), Monster Soul Cards, 4 Craftable Armor Sets, Alchemy Bench, `+1..+15` risk enhancement + 3D glow auras + Salvage/Dust + Durability/Repair, Training Dummy, Live On-Chain Market Ticker (`/api/market/txs`).
- **Phase 3 (Scale, 60 FPS & Endgame):** Engine modularization, `SpatialHashGrid`, `InstancedMesh` + GLSL wind, RGBA Splatmap + `Heightmap`, Object Pools, throttled `HudBridge`, Hit-stop, procedural Zone BGM, `480×480` world expansion + POIs + Zone 5 Extraction, 3-Phase Elder Wyvern + 2 Mini-Bosses + Elite Affixes, UTC Daily/Weekly Bounties, Abyssal Rifts Tier 1–20+.
- **Phase 4 (`[FUTURE / DEFERRED]`):** PostgreSQL/Supabase, KUB Mainnet V2 contracts (`mintWithPermit`, `DURIAN_ENTROPY`, ERC-1155), WebSocket Social Hub & Co-op.
