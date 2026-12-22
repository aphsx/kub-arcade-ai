# Riftborn (KUB Arcade AI)

> Formerly **Verdant Realms: Frontier**. The repo name (`kub-arcade-ai`) and the live contract names (`VerdantRelicNFT`, `VerdantMarketplace`) keep their original names.

3D Fantasy Open-World ARPG web game built on **Next.js (App Router)**, **Three.js**, **Tailwind CSS**, and **wagmi / viem** for **AI Arcade on KUB Chain**.

- Read **`AGENTS.md`** (AI / build rules). **`SCOPE.md`** stays open until product decisions are made.
- Copy `.env.example` → `.env.local` and set `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` (optional for injected wallets).

## Commands

```bash
npm install
npm run dev       # http://localhost:3000
npm run build     # Next.js production build
npm run start     # Start production server
npm run typecheck # TypeScript check
npm run lint      # oxlint
npm run world:check # terrain integrity: bridges span the channel, anchors walkable + reachable (see scripts/world-check.mjs)
node scripts/bake-world-map.mjs # re-bake coast/zone grids from docs/world/island-map-v2-reference.webp
node scripts/build-riftborn-knight.mjs scripts/assets/riftborn-knight-source.glb public/models/riftborn/Knight_vN.glb # rebuild the Knight model + its walk/run clips
python scripts/blender/warrior_atlas.py <tmp> && blender -b --factory-startup -P scripts/blender/build_warrior.py -- <tmp> scripts/assets/riftborn-warrior-mesh.glb # remodel the Warrior (Blender 5 + Pillow)
node scripts/build-riftborn-knight.mjs scripts/assets/riftborn-knight-source.glb public/models/riftborn/Warrior_vN.glb scripts/assets/riftborn-warrior-mesh.glb # Warrior body on the Knight's rig and clips
```

## Folder Structure

```text
src/
├── app/                      # Next.js App Router (layout, globals.css, page, API routes)
├── config/                   # KUB Chain, contracts, economy & wagmi configuration
├── providers/                # SSR-safe Web3Providers (Wagmi + React Query)
├── components/
│   ├── wallet/               # ConnectWallet dock
│   └── game/                 # StartScreen, GameHud, GameShell, ItemIcon & modals (Stud UI)
│       └── modals/           # ForgeModal, InventoryModal, MarketModal, AtlasModal, StorageModal
└── game/
    ├── types.ts              # Shared TypeScript domain types
    ├── adapters/             # Future-proof Zero-Infra boundaries (Persistence, RNG, Mint, WS, Leaderboard)
    ├── combat/               # DamageFormula (5 stats, DEF, APS), SkillSystem (Q/E/R), StatusSystem
    ├── economy/              # AffixGenerator, Monster Soul Cards, +1..+15 EnhancementSystem, BountySystem
    ├── ai/                   # (see also) pathfinding.ts: grid A* fallback for stuck monsters
    ├── world/                # worldLayout (coordinate SSOT), worldMap + generated worldMapData (painted coast/zones); tree species/zone recipes live in rendering/world/treeSpecies.ts, BiomeField, Heightmap, SpatialHashGrid (O(1)), RiftManager
    ├── data/                 # 960x960 Zones, harvest sites (farm slots), quests, 5-class recipes, rarity styles, item/class catalog
    ├── systems/              # Audio synth, stat aggregation, Tetris grid, state, market sim
    ├── assets/               # GLTF manifest, AssetLibrary loader, procedural textures, icon baker
    ├── rendering/            # 3D equipment, PropInstancer (InstancedMesh), TerrainShader, 6-zone maps
    │   └── style/            # Character look: sky/tone-mapping pass, semi-chibi rig
    └── engine/               # Collision solver, entity spawners, Three.js GameEngine
hardhat/                      # Solidity 0.8.24 (evmVersion: istanbul) KUB Mainnet contracts
public/
└── models/                   # CC0 Kenney Nature/Town/Castle, KayKit, Quaternius (nature + village MegaKits)
```

Builder Hub: https://builder-hub-three.vercel.app/
