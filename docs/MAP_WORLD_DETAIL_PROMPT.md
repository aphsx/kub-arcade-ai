# Verdant Realms: Frontier — Complete Map, World & Environment Knowledge Base

> **[ARCHIVED PRE-UPGRADE SNAPSHOT — 2026-12-16]**
> This document captured the pre-upgrade `140×140` flat map before the `320×320` World Expansion, `PropInstancer`, `Heightmap`, RGBA Splatmap, and 6-Biome Overhaul were implemented. Read `AGENTS.md` and `SCOPE.md` for the live world state.

> **Purpose of this document:** Give another AI agent **100% exact ground-truth details** about the current 3D map, biome layouts, object placement logic, forest/wilds procedural generator, river/bridges, ground textures, assets, and performance limits in **Verdant Realms: Frontier** (`kub-arcade-ai`) so it can design a comprehensive **Map & Environment Upgrade Blueprint (`.md`)** (map expansion, denser lush forests, richer object placement, elevation/terrain, and bringing every biome up to or beyond the visual standard of Top-Right and Bottom-Right).

---

## 1. Brief for the Receiving Agent

Analyze the exact current map architecture below and design a **Map, Biome & Environment Upgrade Blueprint (`.md`)** focused on:
1. **Expanding the World Scale** (e.g., from `140×140` to `300×300` or `480×480` while keeping 60 FPS in browser Three.js).
2. **Significantly Increasing Lush Forest & Wilds Feel ("เพิ่มความเป็นป่าเข้ามาเยอะๆ"):** Dense multi-layered canopy, undergrowth, fallen logs, wildflowers, forest clearings, atmospheric light/fog, without blocking gameplay sightlines or tanking FPS.
3. **Elevating Object Placement & Biome Composition:** The user specifically notes that **Top-Right (`Ironcrag Mines`)** and **Bottom-Right (`Emerald Meadow`)** currently look the best — study *why* they read well below and apply + evolve those environmental storytelling principles across ALL zones (especially **Zone 2 Whispering Ruins**, **Zone 4 Ashen Caldera / Wyvern Sanctum**, and the brand-new **Zone 5 The Obsidian Frontier**).
4. **Zero-Infra Vercel Constraint:** Pure Three.js + procedural/existing `.glb` assets in `public/models/` — no external servers or paid asset pipelines required.

---

## 2. Current World Dimensions, Coordinate System & Layout

- **World Bounds (`src/game/data/zones.ts`):** `WORLD_HALF = 70` → total playable square is **`140 × 140` world units** (`x ∈ [-70, +70]`, `z ∈ [-70, +70]`).
- **Coordinate Orientation (Top-Down Camera looking from South `+Z` toward North `-Z`):**
  - **North (`-Z`):** Top of screen / minimap
  - **South (`+Z`):** Bottom of screen / minimap
  - **East (`+X`):** Right of screen / minimap
  - **West (`-X`):** Left of screen / minimap
- **Terrain Geometry (`src/game/rendering/world/biomes.ts`):**
  - Currently a **100% flat `Y = 0` plane** (`PlaneGeometry(140, 140)`) with repeating procedural grass texture + a single **`2048 × 2048` `CanvasTexture` decal overlay** (`y = 0.01`) painted at startup by `paintGround()`.
  - Note: A `Heightmap.ts` utility (`getTerrainHeight(x, z)`) now exists in `src/game/world/Heightmap.ts`, but the terrain mesh, props, roads, river, and entity Y positions are **not yet wired to heightmap elevation** (still rendered flat at `Y = 0`).

### Current 6-Zone Map Layout (ASCII Overhead)

```text
          -X (West)                       0                        +X (East)
   -70 ┌──────────────────────┬───────────────────────┬────────────────────────┐
       │  ZONE 5 (Top-Left)   │   ZONE 4 (Top-Center) │   ZONE 3 (Top-Right)   │
       │  The Obsidian        │   Ashen Caldera       │   Ironcrag Mines ★     │
       │  Frontier (Extract)  │   (Wyvern Sanctum)    │   [LOOKS GOOD]         │
       │  x <= -34, z <= -22  │   x <= 14, z <= -22   │   x > 14, z < 4        │
       │  (NO biome props yet)│   (9 cones + altar)   │   (Cliff rim + shaft)  │
   -22 ├──────────────────────┴──────[Stone Br]───────┴──[Wood Br]─────────────┤
       │ ~~~~~~~~~~~~~~~~~~~~~~~~~~ WINDING RIVER ~~~~~~~~~~~~~~~~~~~~~~~~~~~~ │
       ├──────────────────────┬───────────────────────┬────────────────────────┤
       │  ZONE 2 (Mid-Left)   │   ZONE 0 (Bot-Center) │   ZONE 1 (Bot-Right)   │
       │  Whispering Ruins    │   Sunhaven Citadel    │   Emerald Meadow ★     │
       │  x < -16, z > -22    │   x∈[-19,19],z∈[22,58]│   [LOOKS GOOD]         │
       │  (Pillar ring + pond)│   (Walled Safe Hub)   │   (2 Camps + Forest)   │
   +70 └──────────────────────┴───────────────────────┴────────────────────────┘
```

---

## 3. Exact Biome-by-Biome Breakdown & Why Top-Right / Bottom-Right Look Best

### Zone 0: Sunhaven Citadel (South-Center Safe Hub: `x ∈ [-19, 19], z ∈ [22, 58]`)
- **Structure:** Walled stone fortress built from Kenney Castle Kit (`cwall`, `ctower`, `cgate`, `cflag`), 3 gates (South/North-facing exit at `z=22`, East gate to Meadow, West gate to Ruins).
- **Interior Objects:** Central Fountain (`0, 40`), Quest Board (`0, 33.2`), Blacksmith Forge (`[C]`), KUB Market stalls (`[B]`), Player Home & Storage Vault (`-12, 30.8`), Tudor houses, Windmill, Lanterns, **Abyssal Rift Portal (`11.5, 29.5`)**, **Training Dummy (`9.5, 42`)**.
- **Ground:** Cobble plaza + dirt verge clearings.

### ★ Zone 1: Emerald Meadow (Bottom-Right: `+X, +Z`) — *User Likes This Biome*
- **Why It Looks Good (Code Reasons):**
  1. **Extra Forest Density Bonus:** `wilds.ts` line 65 explicitly boosts trees here: `if (x > 22 && z > -8) d += 0.07`.
  2. **Authored Road Verge Dressing:** Bushes are placed rhythmically along both sides of the East Gate road (`x = 22..40`, every `3.2` units) and along the camp spine (`z = 22..36`, every `3.5` units), making trails feel natural and lived-in.
  3. **Storytelling Landmarks:** 2 authored Goblin Camps (`(46, 40)` with large tent + campfire, `(46, 18)` with small tent + campfire), connected by a **Path Pond (`40.5, 29.5`)** with shoreline rocks/bushes.
  4. **Clearing-Rim Resource Placement:** 7 Timber nodes sit at the outer rim of clearings instead of floating randomly.

### ★ Zone 3: Ironcrag Mines (Top-Right: `x > 14, z < 4`) — *User Likes This Biome*
- **Why It Looks Good (Code Reasons):**
  1. **Dramatic Framing Silhouette (Cliff Rim):** 8 huge rock formations (`scale 4.0–5.8`) curve around the NE boundary (`[24,-54]` to `[60,-12]`), giving strong visual enclosure and vertical framing.
  2. **Authored Focal Point (Mine Shaft):** Built at `(48, -46)` with dark tunnel opening, timber support beams, mine cart (`cart.glb`), 3 lantern posts, and bush pockets.
  3. **Readable Progression Path:** 4 Iron veins (`(30,-30)` to `(34,-40)`) lead visually toward 3 glowing Mythril veins (`(50,-36)`, `(54,-28)`, `(44,-24)`) + Obsidian Colossus boss ledge.

### Zone 2: Whispering Ruins (Mid-West: `x < -16, z > -22`) — *Needs More Atmosphere / Forest Overgrowth*
- **Current Objects:** East processional gate (`-26.5, 18`) with broken lintel + 2 lanterns + 5 bush/rock pairs, 8-pillar circular ruin (`cx=-42, cz=18, r=12` with 2 fallen pillars), central Obelisk + floating cyan crystal, side reflection pool (`-42, 6.5`), 6 outer boulders, 4 Runestone nodes, 1 chest.
- **Weaknesses:** Huge exclusion radius (`21` units around `(-42, 18)`) keeps all forest trees far away, making the ruins sit in a flat bare dirt clearing instead of feeling like ancient moss-overgrown jungle/forest ruins.

### Zone 4: Ashen Caldera / Wyvern Sanctum (Top-Center: `x <= 14, z <= -22`) — *Needs Major Visual Upgrade*
- **Current Objects:** Only **9 primitive `ConeGeometry` dark spikes** in a `r = 21` circle around `(-14, -45)` + 1 central Wyvern Altar (`RingGeometry` + `CylinderGeometry` + floating `OctahedronGeometry`).
- **Weaknesses:** Looks very basic/primitive compared to Ironcrag Mines & Emerald Meadow. No volcanic cliff rim, no lava cracks/pools, no scorched dead trees, no dragon bones/ruined bridgehead, and a massive `26`-unit tree exclusion zone.

### Zone 5: The Obsidian Frontier (Top-Left: `x <= -34, z <= -22`) — *Brand New, Needs Full Biome Art*
- **Current Objects:** Only 3 glowing `Astral Ore` nodes (`(-52,-40)`, `(-44,-52)`, `(-58,-48)`), 2 `Extraction Shrines` (`(-48,-34)`, `(-58,-52)`), and 3 `Void Wraith` spawns.
- **Weaknesses:** **Zero biome architecture or custom ground tinting yet** — it currently shares green grass and sparse wilds trees, with no dark obsidian fortress ruins, purple fog/ash ground, dead twisted forest, or clear visual boundary signaling "High-Risk Extraction Zone".

---

## 4. Exact River, Roads, Pools & Forest/Wilds Procedural System

### 4.1 Winding River & Bridges (`src/game/rendering/world/river.ts`)
- **Curve:** `CatmullRomCurve3` with 13 control points from `(-84, -15)` to `(84, -4)`, sampled into `240` spaced points.
- **Width:** Variable half-width `hw = 2.5..5.1` units using value noise, narrowing smoothly to `2.8` near bridges.
- **Water Rendering:** Custom `buildWaterGeometry` with vertex colors (`shallow 0x64d8ff` → `deep 0x1e88e5`, alpha fade at shore) + scrolling procedural ripple texture (`MeshPhongMaterial`).
- **Bridges (2 total):**
  - Stone arched bridge at `(-8, -16)` (`rot: 0.25`) → leads to Ashen Caldera / Wyvern Sanctum.
  - Wooden arched bridge at `(28, -16)` (`rot: 0`) → leads to Ironcrag Mines.
  - *(Note: No direct western bridge into Zone 5 Obsidian Frontier yet!)*

### 4.2 Roads & Clearings (`src/game/data/zones.ts` & `wilds.ts`)
- **10 Rectangular Road Segments (`ROADS`)** + **17 Circular Clearings (`CLEARINGS`)** are NOT meshes — they are painted softly onto the `2048×2048` ground decal canvas with noise-wobbled dirt edges so trails look organic.

### 4.3 Procedural Wilds & Forest Generator (`src/game/rendering/world/wilds.ts`)
1. **Organic Water Pools:** Scanned on a `7×7` grid; spawns oval wobbled water pools (`r = 2.2..4.0`) with shoreline bushes & small rocks (`>= 14` units apart).
2. **Trees & Undergrowth Loop:**
   - Grid cell size: `CELL = 2.4` units across `[-70, +70]`.
   - Forest density function:
     ```ts
     let d = noise.fbm(x * 0.05, z * 0.05)
     d += (noise.vnoise(x * 0.22 + 40, z * 0.22 + 40) - 0.5) * 0.16
     d -= 0.3 * Math.exp(-roadDist(x, z) / 3.5)       // clears trees near roads
     d += 0.16 * Math.exp(-riverDist / 4)             // denser trees near river
     d += 0.12 * Math.exp(-poolDist / 4)              // denser trees near pools
     if (x > 22 && z > -8) d += 0.07                  // Emerald Meadow boost!
     ```
   - Spawn probability: `p = smoothstep(0.5, 0.68, forestDensity(x, z))`.
   - **Why forests currently feel sparse outside Emerald Meadow:**
     - `fbm` centers around `0.5`, so `smoothstep(0.5, 0.68, d)` outputs `0` across ~50% of the map!
     - `inLandmark()` + `CLEARINGS` + `roadDist < 1.7` exclude large blank circles around every zone.
     - Only **1 layer** of undergrowth (`plantBush` when `0.08 < p < 0.6`, 22% chance) — no dense fern/grass tufts, fallen logs, tree stumps, mushrooms, moss rocks, or canopy clusters.
   - Tree species: 9 green tree `.glb` models (`tree_oak`, `tree_detailed`, `tree_tall`, `tree_pine`, `tree_pine_round`, `tree_fat`, `tree_simple`, `tree_plateau`, `tree_small`) + 2 autumn variants (`tree_oak_fall`, `tree_detailed_fall`, spawned where `fbm > 0.63`).
   - Tree scale: `DESIGN.treeRoad (5.6) * (0.8 + 0.35 * p) * random(0.82..1.18)`.
3. **Ground Decal Painting (`paintGround`):**
   - Draws a `2048×2048` canvas at startup: dark olive forest floor (`52,62,28`) under high `forestDensity`, dirt pattern along roads/clearings/riverbanks/pools, and dark ash (`48,34,30`) under Wyvern Sanctum.

---

## 5. Available 3D Environment Assets Already in `public/models/`

Any map upgrade can immediately use these **66 pre-installed `.glb` models** (`src/game/assets/assetManifest.ts`) with zero new downloads:
- **Trees (11):** `tree_oak`, `tree_oak_fall`, `tree_detailed`, `tree_detailed_fall`, `tree_tall`, `tree_pine`, `tree_pine_round`, `tree_fat`, `tree_simple`, `tree_small`, `tree_plateau`
- **Nature & Rocks (8):** `bush`, `bush_sm`, `rock_a`, `rock_b`, `rock_c`, `rock_tall`, `rock_tall2`, `rock_tall3`
- **Camp & Bridge (4):** `bridge_wood`, `campfire`, `tent`, `tent_sm`
- **Town & Ruins Props (25):** `cart`, `fountain`, `stall_g`, `stall_r`, `stall`, `banner`, `lantern`, `chimney`, `wall`, `wall_door`, `wall_win`, `wall_shut`, `wall_wood`, `wall_wood_door`, `wall_wood_win`, `wall_corner`, `wall_block`, `roof`, `roof_point`, `roof_hi_point`, `windmill`, `watermill`, `hedge`, `pillar`
- **Castle / Fortress Kit (18):** `cwall`, `cwall_half`, `cwall_corner`, `cwall_door`, `cwall_narrow`, `cwall_ngate`, `cwall_pillar`, `cgate`, `cmetal_gate`, `ctower_base`, `ctower_mid`, `ctower_mid_win`, `ctower_roof`, `ctower`, `cflag`, `cflag_banner`, `cstairs`

*(And procedural Three.js meshes/shaders can be added for grass blades, flowers, fallen logs, lava pools, waterfalls, ruins arches, fog volumes, fireflies/leaf particles, etc.)*

---

## 6. Lighting, Camera, Minimap & Current Performance Bottlenecks

### Lighting & Atmosphere (`GameEngine.ts`)
- Sky background: `0x8bc6e8` (daylight blue) + `THREE.FogExp2(0x9bd0ec, 0.0068)`.
- Fixed single daytime lighting (no per-zone fog/color grading transition when entering dark Zone 4/5 or deep forest, no dappled forest light or fireflies/ash particles).
- Camera: Perspective camera (`camZoom` `5.5..40`, default `11`), angled top-down follow.

### Minimap & World Map (`src/game/rendering/mapRenderer.ts`)
- Currently hardcoded to `WORLD_HALF = 70` with 4 colored rectangles for Zones 1–4 + Sunhaven box + River line + 2 Bridges.
- **Note:** Zone 5 (`The Obsidian Frontier`), Shrines of Power, Extraction Shrines, and new expanded zones are **not yet painted on the minimap/atlas**!

### Performance Bottlenecks Blocking Map Expansion & Dense Forests
1. **No `THREE.InstancedMesh`:** Every single tree (`~300–500` trees) and bush is a separately cloned `THREE.Object3D` added to `scene`. Increasing forest density 3× or expanding the map from `140×140` to `300×300` / `480×480` will spawn `2,000–5,000+` draw calls and crash FPS unless identical trees/rocks/bushes are batched into `InstancedMesh` + vertex-shader wind sway!
2. **JS Tree Sway Loop (`animatedProps`):** Every tree pushes `{ mesh, kind: 'sway' }` into `animatedProps` and rotates in JS every frame.
3. **Single `2048×2048` Ground Decal Canvas:** At `140×140`, resolution is `~14.6 px/unit`. Expanding to `480×480` drops resolution to `4.2 px/unit` (very blurry) unless replaced with a **tiled/chunked RGBA Splatmap Shader**!
4. **Collision (Already Upgraded!):** `SpatialHashGrid` (`8×8` cells) is **already implemented and wired** in `collision.ts`, so adding thousands of trees/rock obstacles has `O(1)` collision cost!
5. **Terrain Elevation:** `Heightmap.ts` exists but needs to be applied to terrain mesh vertices, prop Y placement, roads/riverbeds, and player/enemy Y coordinates.

---

## 7. Questions for the Receiving Agent to Design the Map Upgrade Blueprint

Using all the exact facts above, please produce a **Map, Forest & Environment Upgrade Blueprint (`.md`)** covering:
1. **Target Map Size & Zone Topology:** Optimal expanded `WORLD_HALF` (e.g., `160` = `320×320` or `240` = `480×480`), zone boundaries, road network, river extension, and new bridges (including western access to Zone 5).
2. **Lush Forest & Biome Density System ("เพิ่มความเป็นป่า"):** Multi-layered forest algorithm (dense outer woods, woodland glades/clearings, roadside verges, riverbank groves, undergrowth grass/bushes/rocks/logs, pine vs. oak vs. autumn vs. dead-wood biome palettes) that feels lush and immersive while keeping combat sightlines readable.
3. **Zone-by-Zone Environmental Storytelling:** How to upgrade **Zone 2 (Overgrown Forest Ruins)**, **Zone 4 (Volcanic Caldera + Lava + Obsidian Cliffs)**, and **Zone 5 (Cursed Obsidian Frontier + Ruined Fortress + Extraction Shrines)** to match/exceed **Ironcrag Mines** and **Emerald Meadow** using the 66 existing `.glb` assets + procedural accents.
4. **Atmospheric & Rendering Upgrades:** Per-zone fog/lighting tinting, ambient particles (forest leaves/fireflies, ruin wisps, caldera embers, obsidian mist), `THREE.InstancedMesh` + GLSL wind sway, chunked/splatmap ground shader, and `Heightmap` elevation integration.
5. **Minimap, Atlas & Implementation Order:** Updating `mapRenderer.ts`, `zones.ts`, `biomes.ts`, `river.ts`, and `wilds.ts` in clean, shippable phases on Zero-Infra Vercel.
