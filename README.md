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
npm run audio:check # checks every recorded sound is baked and fits the volume table
npm run economy:check # plays an hour in every hunting ground and checks gold, cards, gear and materials stay in their bands
npm run world:check # terrain integrity: bridges span the channel, anchors walkable + reachable (see scripts/world-check.mjs)
npm run world:plan-packs # re-lay the wild monster packs on the terrain -> src/game/data/wildPacks.generated.ts
node scripts/bake-world-map.mjs # re-bake coast/zone grids from docs/world/island-map-v2-reference.webp
node scripts/build-riftborn-knight.mjs scripts/assets/riftborn-knight-source.glb public/models/riftborn/Knight_vN.glb # rebuild the Knight model + its walk/run clips
node scripts/build-riftborn-knight.mjs scripts/assets/riftborn-knight-source.glb public/models/riftborn/Weapon_Clips_vN.glb --clips # weapon stances + combos shared by every Riftborn hero (poses in scripts/riftborn-weapon-clips.mjs)
node scripts/build-riftborn-knight.mjs scripts/assets/riftborn-knight-source.glb public/models/riftborn/Hero_Gaits_vN.glb --gaits # how each hero walks, runs, strafes and dashes (styles in scripts/riftborn-gaits.mjs)
python scripts/blender/warrior_atlas.py <tmp> && blender -b --factory-startup -P scripts/blender/build_warrior.py -- <tmp> scripts/assets/riftborn-warrior-mesh.glb # remodel the Warrior (Blender 5 + Pillow)
node scripts/build-riftborn-knight.mjs scripts/assets/riftborn-knight-source.glb public/models/riftborn/Warrior_vN.glb scripts/assets/riftborn-warrior-mesh.glb # Warrior body on the Knight's rig and clips
python scripts/blender/bram_atlas.py <tmp> && blender -b --factory-startup -P scripts/blender/build_bram.py -- <tmp> scripts/assets/riftborn-bram-mesh.glb # Berserker in game: new head on the Warrior's outfit
python scripts/blender/berserker_atlas.py <tmp> && blender -b --factory-startup -P scripts/blender/build_berserker.py -- <tmp> scripts/assets/riftborn-berserker-mesh.glb # remodel the Berserker
blender -b --factory-startup -P scripts/blender/build_berserker_axe.py -- <tmp> public/models/riftborn/Berserker_Axe_vN.glb # his axe (run berserker_atlas.py first)
node scripts/build-riftborn-knight.mjs scripts/assets/riftborn-knight-source.glb public/models/riftborn/Berserker_vN.glb scripts/assets/riftborn-berserker-mesh.glb # rig and clips
node scripts/build-riftborn-knight.mjs scripts/assets/riftborn-knight-source.glb public/models/riftborn/Berserker_vN.glb scripts/assets/riftborn-bram-mesh.glb # rig and clips for that one
python scripts/blender/assassin_atlas.py <tmp> && blender -b --factory-startup -P scripts/blender/build_assassin.py -- <tmp> scripts/assets/riftborn-assassin-mesh.glb # remodel the Assassin
blender -b --factory-startup -P scripts/blender/build_assassin_dagger.py -- <tmp> public/models/riftborn/Assassin_Dagger_vN.glb # his dagger (run assassin_atlas.py first)
node scripts/build-riftborn-knight.mjs scripts/assets/riftborn-knight-source.glb public/models/riftborn/Assassin_vN.glb scripts/assets/riftborn-assassin-mesh.glb # rig and clips
python scripts/blender/ranger_atlas.py <tmp> && blender -b --factory-startup -P scripts/blender/build_ranger.py -- <tmp> scripts/assets/riftborn-ranger-mesh.glb # remodel the Ranger
blender -b --factory-startup -P scripts/blender/build_ranger_bow.py -- <tmp> public/models/riftborn/Ranger_Bow_vN.glb # her bow (run ranger_atlas.py first)
node scripts/build-riftborn-knight.mjs scripts/assets/riftborn-knight-source.glb public/models/riftborn/Ranger_vN.glb scripts/assets/riftborn-ranger-mesh.glb # rig and clips
python scripts/blender/mage_atlas.py <tmp> && blender -b --factory-startup -P scripts/blender/build_mage.py -- <tmp> scripts/assets/riftborn-mage-mesh.glb # remodel the Mage (parts in mage_head / mage_face / mage_outfit / mage_limbs.py)
python scripts/blender/mage_staff_atlas.py <tmp> && blender -b --factory-startup -P scripts/blender/build_mage_staff.py -- <tmp> public/models/riftborn/Mage_Staff_vN.glb # her staff
node scripts/build-riftborn-knight.mjs scripts/assets/riftborn-knight-source.glb public/models/riftborn/Mage_vN.glb scripts/assets/riftborn-mage-mesh.glb # rig and clips
python scripts/blender/summoner_atlas.py <tmp> && blender -b --factory-startup -P scripts/blender/build_summoner.py -- <tmp> scripts/assets/riftborn-summoner-mesh.glb # remodel the Summoner
node scripts/build-riftborn-knight.mjs scripts/assets/riftborn-knight-source.glb public/models/riftborn/Summoner_vN.glb scripts/assets/riftborn-summoner-mesh.glb # rig and clips
node scripts/build-monsters.mjs # game versions of the monsters in scripts/assets/MonsterPack.zip (Goblin, Crystal Wolf, Undead Knight)
python scripts/blender/summoner_weapon_atlas.py <tmp> && blender -b --factory-startup -P scripts/blender/build_summoner_weapons.py -- <tmp> public/models/riftborn/Summoner_Staff_vN.glb staff # her staff (last argument book = spellbook)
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
│       ├── forge/            # EnhanceStation (enhance, evolve, combine duplicates) + shared cost chips
│       └── modals/           # ForgeModal, InventoryModal, MarketModal, AtlasModal, StorageModal
└── game/
    ├── types.ts              # Shared TypeScript domain types
    ├── adapters/             # Future-proof Zero-Infra boundaries (Persistence, RNG, Mint, WS, Leaderboard)
    ├── combat/               # DamageFormula (5 stats, DEF, APS), SkillSystem (Q/E/R), skillTuning + weaponProfiles (all skill/weapon numbers), StatusSystem
    ├── economy/              # AffixGenerator, Monster Soul Cards, +1..+15 EnhancementSystem, BountySystem
    ├── ai/                   # (see also) pathfinding.ts: grid A* fallback for stuck monsters
    ├── world/                # worldLayout (coordinate SSOT), worldMap + generated worldMapData (painted coast/zones); tree species/zone recipes live in rendering/world/treeSpecies.ts, BiomeField, Heightmap, SpatialHashGrid (O(1)), RiftManager
    ├── data/                 # 960x960 Zones, harvest sites (farm slots), quests, 5-class recipes, rarity styles, item/class catalog
    ├── audio/                # Sound bank: layers of recorded clips, volume table, monster/weapon cues, footstep surface
    ├── systems/              # Sound player, stat aggregation, Tetris grid, state, market sim
    ├── assets/               # GLTF manifest, AssetLibrary loader, procedural textures, icon baker
    ├── rendering/            # 3D equipment, PropInstancer (InstancedMesh), TerrainShader, 6-zone maps
    │   └── style/            # Character look: sky/tone-mapping pass, semi-chibi rig
    └── engine/               # Collision solver, entity spawners, ClassSkills, AllyController (summons/decoys), HeavyAttacks, Three.js GameEngine
hardhat/                      # Solidity 0.8.24 (evmVersion: istanbul) KUB Mainnet contracts
public/
└── models/                   # CC0 Kenney Nature/Town/Castle, KayKit, Quaternius (nature + village MegaKits)
```

Builder Hub: https://builder-hub-three.vercel.app/
