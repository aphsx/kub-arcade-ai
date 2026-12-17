# Sunhaven Citadel — Redesign & CC0 Asset Blueprint

## 1. Reference Open-Source Asset Packs (100% CC0)

| Pack | Source URL | Role in Sunhaven Citadel | Target Folder |
| :--- | :--- | :--- | :--- |
| **Kenney Castle Kit** | https://kenney.nl/assets/castle-kit | 7-sided fortress walls, corner towers, 3 city gates, stone stairs, pennants/flags, outer base rocks | `public/models/town_v2/kenney_castle/` |
| **KayKit Dungeon Pack** | https://kaylousberg.itch.io/kaykit-dungeon-pack | Hero stonework, Rift archway & pillars, Waystone dais, lit torches, banners, gold chests, potion bottles, weapon racks, benches, crates, rubble | `public/models/town_v2/kaykit_dungeon/` |
| **Kenney Survival Kit** | https://kenney.nl/assets/survival-kit | Open-air Blacksmith frame & anvil/grindstone, canvas market stalls, campfire pit, low fences, signposts, `patch-dirt` gate transitions | `public/models/town_v2/kenney_survival/` |
| **Existing Town Houses** | `public/models/town/` (in-repo) | Storage House, Guild House, and South Cottages normalized via `fitToBounds` + 4-tone roof tinting | `public/models/town/` |

### Asset Fetch & Local Drop Helper

Run `node scripts/fetch-sunhaven-cc0.mjs` to:
1. Attempt downloading Kenney Castle Kit & Kenney Survival Kit into `public/models/town_v2/` (safe offline try/catch; never fails builds).
2. Scan `_incoming_assets/` for any dropped KayKit Dungeon `.glb` files and copy them into `public/models/town_v2/kaykit_dungeon/`.
3. Generate `public/models/town_v2/index.json` so `AssetLibrary` only fetches files present on disk (zero 404 console spam). When files are absent, `loadModelWithFallback` seamlessly falls back to existing `public/models/town/`, `castle/`, `props/`, or stylized diorama primitives.

### Registered `TOWN_V2_ASSETS` Mapping Table

| Pack | Manifest Key | File (`public/models/town_v2/...`) | Built-in Fallback |
| :--- | :--- | :--- | :--- |
| Kenney Castle | `kc_wall` | `kenney_castle/wall.glb` | `cwall` |
| Kenney Castle | `kc_wall_half` | `kenney_castle/wall-half.glb` | `cwall_half` |
| Kenney Castle | `kc_tower_build_a` | `kenney_castle/tower-square-build-a.glb` | `ctower_base` |
| Kenney Castle | `kc_tower_mid` | `kenney_castle/tower-square-mid.glb` | `ctower_mid` |
| Kenney Castle | `kc_gate` | `kenney_castle/gate.glb` | `cgate` |
| Kenney Castle | `kc_stairs_stone` | `kenney_castle/stairs-stone.glb` | `cstairs` |
| Kenney Castle | `kc_flag_banner_long` | `kenney_castle/flag-banner-long.glb` | `cflag_banner` |
| Kenney Castle | `kc_rocks_small` | `kenney_castle/rocks-small.glb` | `rock_c` |
| Kenney Castle | `kc_rocks_large` | `kenney_castle/rocks-large.glb` | `rock_a` |
| KayKit Dungeon | `kk_floor_tile_large` | `kaykit_dungeon/floor_tile_large.glb` | `wall_block` |
| KayKit Dungeon | `kk_floor_foundation_allsides` | `kaykit_dungeon/floor_foundation_allsides.glb` | `wall_block` |
| KayKit Dungeon | `kk_wall_arched` | `kaykit_dungeon/wall_arched.glb` | `cgate` |
| KayKit Dungeon | `kk_pillar_decorated` | `kaykit_dungeon/pillar_decorated.glb` | `pillar` |
| KayKit Dungeon | `kk_pillar` | `kaykit_dungeon/pillar.glb` | `pillar` |
| KayKit Dungeon | `kk_rubble_half` | `kaykit_dungeon/rubble_half.glb` | `rock_c` |
| KayKit Dungeon | `kk_torch_lit` | `kaykit_dungeon/torch_lit.glb` | `lantern` |
| KayKit Dungeon | `kk_torch_mounted` | `kaykit_dungeon/torch_mounted.glb` | `lantern` |
| KayKit Dungeon | `kk_chest_gold` | `kaykit_dungeon/chest_gold.glb` | Stylized diorama chest |
| KayKit Dungeon | `kk_chest` | `kaykit_dungeon/chest.glb` | Stylized diorama chest |
| KayKit Dungeon | `kk_keg` | `kaykit_dungeon/keg.glb` | Stylized diorama keg |
| KayKit Dungeon | `kk_coin_stack` | `kaykit_dungeon/coin_stack.glb` | Stylized gold stack |
| KayKit Dungeon | `kk_rack_weapons` | `kaykit_dungeon/rack_weapons.glb` | Stylized weapon rack |
| KayKit Dungeon | `kk_crates_stacked` | `kaykit_dungeon/crates_stacked.glb` | Stylized stacked crates |
| KayKit Dungeon | `kk_table_medium` | `kaykit_dungeon/table_medium.glb` | Stylized timber table |
| KayKit Dungeon | `kk_bench` | `kaykit_dungeon/bench.glb` | Stylized plaza bench |
| KayKit Dungeon | `kk_banner_red` | `kaykit_dungeon/banner_red.glb` | `banner` |
| KayKit Dungeon | `kk_banner_blue` | `kaykit_dungeon/banner_blue.glb` | `banner` |
| KayKit Dungeon | `kk_banner_yellow` | `kaykit_dungeon/banner_yellow.glb` | `banner` |
| KayKit Dungeon | `kk_bottle_a_brown` | `kaykit_dungeon/bottle_A_brown.glb` | Stylized glowing vials |
| KayKit Dungeon | `kk_candle_triple` | `kaykit_dungeon/candle_triple.glb` | Stylized candle cluster |
| Kenney Survival | `ks_structure_wood` | `kenney_survival/structure-wood.glb` | `wall_wood` |
| Kenney Survival | `ks_structure_roof` | `kenney_survival/structure-roof.glb` | `roof` |
| Kenney Survival | `ks_workbench_anvil` | `kenney_survival/workbench-anvil.glb` | Stylized iron anvil |
| Kenney Survival | `ks_workbench_grind` | `kenney_survival/workbench-grind.glb` | Stylized grindstone |
| Kenney Survival | `ks_tent_canvas` | `kenney_survival/tent-canvas.glb` | `stall_g` |
| Kenney Survival | `ks_campfire_pit` | `kenney_survival/campfire-pit.glb` | `campfire` |
| Kenney Survival | `ks_resource_iron` | `kenney_survival/resource-iron.glb` | `rock_c` |
| Kenney Survival | `ks_resource_wood` | `kenney_survival/resource-wood.glb` | `log_stack` |
| Kenney Survival | `ks_barrel` | `kenney_survival/barrel.glb` | Stylized quench barrel |
| Kenney Survival | `ks_box` | `kenney_survival/box.glb` | Stylized wooden box |
| Kenney Survival | `ks_box_large` | `kenney_survival/box-large.glb` | Stylized wooden crate |
| Kenney Survival | `ks_fence` | `kenney_survival/fence.glb` | `hedge` |
| Kenney Survival | `ks_signpost` | `kenney_survival/signpost.glb` | Stylized signpost |
| Kenney Survival | `ks_patch_dirt` | `kenney_survival/patch-dirt.glb` | Feathered dirt decal |

---

## 2. Exact 7-Sided Fortress Polygon & 3 Gates

All coordinates are relative to `SUNHAVEN_CENTER (0, 82)`:
- **Vertices (CW in XZ):** `V0(-14,-24)`, `V1(+11,-26)`, `V2(+27,-8)`, `V3(+24,+15)`, `V4(+6,+27)`, `V5(-15,+23)`, `V6(-27,+2)`
- **North / West / East Walls (`V6->V0->V1->V2->V3`):** Thickness `1.6u`, height `3.2u` + merlons, corner towers `4.6–5.2u`.
- **South Walls (`V3->V4->V5->V6`):** Camera-safe low parapet `1.6u` + flat coping cap (no tall merlons) and low corner piers `2.2u` so top-down 3/4 camera is never obstructed.
- **3 Gates:**
  - **North Gate:** `(-1.5, -25.0)` — gap `5.6u`
  - **East Gate:** `(+25.5, +3.5)` — gap `5.2u`
  - **South Gate:** `(-4.5, +25.0)` — gap `6.0u`, low arch `<= 3.6u`

---

## 3. Natural Stone Floor & Gate Transitions

- **Stone-Paved Interior (NO interior grass):** Exact 7-sided `ShapeGeometry` with world-space low-frequency weathering noise:
  1. **Central Fountain Plaza (`r = 5.8u`):** Lighter radial flagstone + raised stone curb ring.
  2. **Main Walkways (`w = 3.4u`):** Warmer worn cobblestone linking all 3 gates and every functional zone.
  3. **Outer Corners & Wall Seams:** Darker weathered stone + foundation grime.
- **Outer Transitions:** All 3 gates feather outward `6–8u` (`Town Stone -> Rubble (rubble_half) + Packed Dirt -> Dirt Trail -> Grass`). Outer wall base blends a dirt/gravel skirt with instanced `rocks-small` / `rocks-large` kept `>= 3.8u` clear of gate openings.

---

## 4. Single Source of Truth (`SUNHAVEN_LANDMARKS`)

Defined in `src/game/world/town/sunhavenLandmarks.ts`. Every functional structure stores `{ id, label, x, z, rotY, size: [W, H, D], roofColor?, localInteractOffset, interactRadius, labelYOffset }` with `getLandmarkInteractWorldPos(landmark)`.

| Landmark ID | Thai Label | Relative `(x, z)` | Size `[W, H, D]` | Roof Tone |
| :--- | :--- | :--- | :--- | :--- |
| `fountain` | น้ำพุรักษา | `(0, 0)` | `[4.7, 2.4, 4.7]` | — |
| `storage_house` | บ้าน & คลังเก็บของ | `(-11, -5)` | `[4.6, 3.8, 4.2]` | `#A84638` |
| `forge` | โรงตีเหล็ก | `(-13, +4)` | `[5.0, 3.6, 3.8]` | `#464C54` |
| `market` | ตลาด KUB | `(+12, +3)` | `[5.8, 3.0, 4.6]` | `#D6983A` |
| `rift_portal` | Abyssal Rift | `(-10, -16)` | `[6.4, 4.2, 6.4]` | — |
| `waystone` | Waystone | `(0, -17)` | `[4.6, 4.2, 4.6]` | — |
| `guild_house` | หอกิลด์ Sunhaven | `(+11, -14)` | `[5.6, 4.2, 4.8]` | `#3D556E` |
| `bounty_board` | กระดานภารกิจ | `(+7.2, -10.5)` | `[1.8, 2.0, 0.7]` | — |
| `alchemy` | โต๊ะปรุงยา | `(-9, +15)` | `[4.2, 3.6, 3.6]` | `#7A5438` |
| `se_cottage` | กระท่อมนักเดินทาง | `(+12, +14)` | `[4.2, 3.6, 3.6]` | `#7A5438` |
| `training_dummy` | Training Dummy | `(-5.5, +8.0)` | `[1.2, 2.2, 1.2]` | — |

---

## 5. Performance & Guardrails

- **Instancing:** Wall relief segments, outer base rocks (`rocks-small`, `rocks-large`), gate/rift rubble (`rubble_half`), and plaza lamps (`torch_lit`) route through `PropInstancer.ts` (`InstancedMesh`).
- **Lighting Cap:** Strictly capped at `<= 5` dynamic `PointLight`s inside Sunhaven Citadel (Fountain, Forge, Market, Rift, Campfire). Torches, lanterns, and candles use emissive materials + additive glow sprites.
- **Scale Normalization:** `fitToBounds(group, W, H, D)` in `src/game/assets/assetLoader.ts` enforces Heroic Diorama scale (player height `1.8u`) with `box.min.y === 0`.
- **Strict Boundary:** Zero changes to KUB Chain, wagmi/viem, smart contracts, `src/app/api/*`, `DamageFormula.ts`, or save schema.
