# AGENTS — AI Arcade on KUB Chain

Game name: **Riftborn** (formerly *Verdant Realms: Frontier*). Use Riftborn in all player-facing text; keep the repo name and the deployed contract names (`VerdantRelicNFT`, `VerdantMarketplace`) and existing storage keys as they are.

Read this before changing code. Prefer short diffs. Adjust `SCOPE.md` when product intent changes.

## Event constraints

- Network: **KUB Mainnet only** (chain ID `96`) for submission
- Must ship: playable web game + smart contract on Mainnet + **tx hash from the game**
- Scoring focus: KUB on-chain utility > polish graphics
- Deadline / form: [Builder Hub](https://builder-hub-three.vercel.app/)

## Stack (this repo)

| Layer | Choice |
|-------|--------|
| App | Next.js (App Router) + React + TypeScript + Tailwind CSS |
| 3D & World | Three.js (`src/game/engine/GameEngine.ts`, `src/game/rendering/world/`, `PropInstancer`, `TerrainShader`, `BiomeField`, `Heightmap`, `ChunkManager`, `SpatialHashGrid`) |
| Game Systems | `src/game/ai/` (`AiController`, `BossController`, `EnemyRegistry`), `src/game/combat/` (`DamageFormula`, `SkillSystem`, `StatusSystem`), `src/game/economy/` (`AffixGenerator`, `EnhancementSystem`, `BountySystem`), `src/game/adapters/` |
| Game UI | Modular React HUD & modals (`src/components/game/`) — **Stud UI theme** |
| Wallet | wagmi + viem (injected + WalletConnect) |
| Contracts | Live on KUB Mainnet `96` (`VerdantRelicNFT`, `VerdantMarketplace`, compiled with `evmVersion: "istanbul"`) |

## Chain params

| | Mainnet | Testnet (dev only) |
|--|---------|---------------------|
| Chain ID | `96` | `25925` |
| RPC | `https://rpc.bitkubchain.io` / `https://rpc.kubchain.io` | `https://rpc-testnet.bitkubchain.io` |
| Symbol | KUB | tKUB |
| Explorer | https://kubscan.com | https://testnet.kubscan.com |

## Hard rules (from official kits / docs)

- Prefer **`eth_sendTransaction`** over message signing (KUB Wallet = smart account / ERC-1271)
- Mainnet writes: **legacy tx** (`type: "legacy"`) + `gasPrice` from chain — do not hard-code
- Compile contracts with **`evmVersion: "istanbul"`** (Mainnet rejects PUSH0)
- wagmi `pollingInterval` ≥ ~12s (public RPC rate limits)
- Env: `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` from https://cloud.reown.com — allow `localhost:3000` + deploy origin

## External kits (do not duplicate; open when needed)

- Wallet: https://builder-hub-three.vercel.app/kits/kub-wallet-connect.md
- Hub kits: https://builder-hub-three.vercel.app/#kits
- Docs index: https://docs.kubchain.com/llms.txt
- Docs MCP: `https://docs.kubchain.com/~gitbook/mcp`
- Connect wallet guide: https://docs.kubchain.com/about-kub/connect-to-kub.md
- Build app guide: https://docs.kubchain.com/quickstart/build-an-app-on-kub.md

## UI Design System Rules (Stud UI — Mandatory)

- **Always match the Stud UI visual system** defined in `src/app/globals.css`:
  - Containers: `.rpg-frame`, `.rpg-slot`, `.stud-card` with thick `#161820` borders (`border-2` / `border-[3px]`) and hard bottom drop shadows (`shadow-[0_2px_0_#161820]` / `shadow-[0_3px_0_#161820]`).
  - Buttons: `.stud-btn` + color variant (`.stud-btn-gold`, `.stud-btn-green`, `.stud-btn-blue`, `.stud-btn-pink`, `.stud-btn-orange`) or `.stud-card` with `.stud-bg-pattern` overlay + vibrant 2-stop vertical gradients.
  - Text & Badges: `.font-display` + `.stud-text-stroke-sm` for labels, `.font-mono-code` for numbers, `.keycap` for hotkeys in top-right corners.
  - **Icons:** Use `lucide-react` white SVG icons with `drop-shadow-[0_2px_0_#161820]` or `/stud-ui/icons_ink/*` assets. **NEVER use raw emojis (`🔥`, `🔧`, `⚠️`, `🌀`) inside HUD buttons, tickers, or modal controls.**
  - **HUD Layout:** Keep all bottom-center bars (Resource bar, Main Hotbar Dock) inside the single `flex-col` dock stack so elements never overlap. Forge is camp-only (Sunhaven Citadel Zone 0) — do NOT put a Forge button on the global hotbar.
  - **Keep the HUD quiet:** on desktop, actions done with the mouse or movement keys (attack, heavy attack, run, dash) get no button, only a small cooldown mark. Materials live in the inventory, sound and version in Settings. The view switch (`V`) is the small button at the minimap's lower left; the choice is saved as `cameraPref`. Food and oil slots show only when owned.
  - **Keys:** one key does one job everywhere. Keys and labels live only in `src/game/config/keybinds.ts` and match `KeyboardEvent.code` (works with a Thai layout); never compare `e.key` for game keys. `F` interacts, `Q/E/R` only cast skills.
  - **Forge services:** one item on the anvil, one service at a time (`forge/EnhanceStation.tsx`). A new service adds a `stage` (what changes) and a `renderAction` panel (outcomes, cost, one button); give it `confirm` text whenever it can destroy an item or cannot be undone. Never stack several services on one page. Only three exist (enhance, evolve, combine duplicates): reforge, essence and corruption were removed as too much to learn, do not re-add them. Dragging is mouse/pen only and every drag has a tap equivalent; a refused drop says why under the slot.
  - **Results and refusals:** the HUD feed is hidden behind open windows. `pushFeed` shows its line through `NoticeToast` while a window is open (rose = refused, amber = warning), so never return silently from a refused action. Results that change or destroy an item use the `RewardOverlay` popup, including failures (`fail`, `broken`, `protected`).

## 3D Visual Style Rules (Anime JRPG — Mandatory)

- Target look: stylized **semi-chibi** characters (~3.5 heads) with **no ink outlines**, and a medieval fantasy world lit with **standard smooth PBR lighting** (ACES Filmic tone mapping). Reference games are style direction only — never copy their assets.
- **No toon / painted lighting patch.** The cel-banding + painted colour drift (`toonShading.ts`) was removed on 2026-12-22 at the owner's request — do not re-add a global `THREE.ShaderChunk` lighting patch. Renderers use `ACESFilmicToneMapping` (game 1.04, preview 1.08, portrait 1.22).
- **No outlines anywhere** (removed 2026-12-22 at the owner's request): no inverted-hull ink on characters/monsters/NPCs and no silhouette hull on resource nodes. Do not re-add them. The main view still renders through `InkOutlineRenderer` constructed with `edges: false`, which only paints the sky and applies tone mapping. Farmable nodes read through the gather-site pad, sheen and grade aura instead.
- Characters: clone through `AssetLibrary.cloneChar()` (binds the semi-chibi rig) and update mixers with `updateStylizedMixer(mixer, dt)` so proportions survive animation.
- Prefer saturated, warm palettes; let the hemisphere light supply cool shadow colour instead of darkening albedo.
- Foliage/rocks come from the Quaternius Stylized Nature MegaKit and houses from the Medieval Village MegaKit (both CC0). Add new pieces via `scripts/ingest-quaternius-stylized.mjs`, give real-world-scale props a `PROP_FIT` entry, and credit every new pack in `public/models/CREDITS.md`.

## Combat Tuning Rules

- Skill numbers live only in `src/game/combat/skillTuning.ts` and weapon numbers in `src/game/combat/weaponProfiles.ts`; never retype them in code or UI text (descriptions are built from them). The Knight's skill code (not its numbers) sits in `CombatController.ts`.
- Weapon stances and basic combos: poses in `scripts/riftborn-weapon-clips.mjs`, matching contact times in `src/game/combat/weaponStances.ts`. Change both together, and bump the `Weapon_Clips_vN.glb` name.
- Walk, run, strafe, back-step and dash belong to each hero: styles in `scripts/riftborn-gaits.mjs`, arms per weapon in `gaitArms` (`scripts/riftborn-weapon-clips.mjs`), played by `src/game/engine/HeroAnimator.ts`. Rebuild with `--gaits` and bump the `Hero_Gaits_vN.glb` name. A new hero needs an entry in `HERO_GAITS` and `src/game/data/heroGaits.ts`. Clips are made for the speeds in `HeroAnimator.ts` (`WALK_CYCLE_SPD` / `RUN_CYCLE_SPD`); keep them equal to `GAITS` in the build script or feet will slide.
- The project's own monsters (Goblin, Crystal Wolf, Undead Knight) are built by `scripts/build-monsters.mjs`; bump the `Monster_*_vN.glb` name on every rebuild. Clip names, contact times and stride speeds live in `src/game/data/monsterRigs.ts`; size, tint and `weaponKey` in `EnemyRegistry.ts`. Play their attacks with `strikeRate()` so the blow lands with the damage.
- Class skills go in `src/game/engine/ClassSkills.ts`. Delay hits with `skills.after()` (game time, cancelled on death), not `setTimeout`. Summons and decoys go through `AllyController.ts`, which pools their bodies; how summons follow, pick targets and fight is `src/game/ai/SummonBrain.ts` (numbers in `SUMMON_BEHAVIOUR`, `skillTuning.ts`). Give every new decision separate start and stop thresholds so they never jitter.

## Sound Rules

- Sounds are **recordings** (CC0, credited in `public/audio/CREDITS.md`), never synthesised in code and never retro / laser / zap files: the owner rejected both as arcade-like. Combat, hero, monster, footstep and world sounds are layers of clips in `src/game/audio/bank.ts`; interface sounds are `ClipId` in `systems/audio.ts`. Which weapon, class or monster gets which sound lives in `audio/cues.ts`.
- New clips: add the source to `scripts/ingest-sfx.mjs` and run it (it bakes `public/audio/sfx/` and `clips.generated.ts`; never edit those by hand).
- Keep repeated sounds dull and short: no ringing, glassy or jingling layers in footsteps, and no shouting on every swing.
- Loudness is set only in `src/game/audio/mix.ts` (a decibel row per kind of sound; a layer's `db` is relative to it). Sounds that many bodies make share a wait there (`crowdGate`).
- Play through `audio.play(id, { x, z, rate, gain, delay })`; pass a position for anything that is not the player's own body. Never create audio nodes elsewhere.
- Time sounds to the picture: start a swing `SWING_PEAK` before its contact time, delay skill hits with `skills.after()`, and footsteps come only from `HeroAnimator.footfalls`, read right after the animator updates.
- A new hero, skill, monster or surface needs its sound. Run `npm run audio:check` after changing sounds and listen at `/sound-lab`.

## Performance Rules (Mandatory)

- **Culling:** instanced props go through `InstanceCuller` (register with `add` once filled, never move their parent). The scene is a `WorldScene`: matrices of hidden direct children are not refreshed every frame, so call `updateWorldMatrix(true, true)` before reading world positions from a hidden object.
- **Shader warm-up:** boot compiles what is in the scene through `InkOutlineRenderer.compile`. Build effects once and `park()` them, so the first cast never compiles a shader.

Riftborn must stay cool on iPad / phones and smooth on low-end laptops. The full plan lives in `docs/perf/PERFORMANCE_PLAN.md`.

- **Quality tiers** live in `src/game/rendering/qualityTier.ts` (`high` = original look, `balanced`, `low`). Auto = High on desktop, Balanced on phones/tablets. Tiers may only change pixel ratio / MSAA / shadow-map size, never models, lights, shaders or effects, so switching never recompiles materials. Any new visual cost that is not free on a tablet goes behind a tier with `high` keeping today's look.
- **Frame pacing:** `GameEngine.animate` holds ~60 fps on 120 Hz+ screens and redraws ~5x/s while a modal is open (sim paused, world under the dialog backdrop). Keep all simulation dt-based so pacing never changes gameplay.
- **UI updates:** `GameEngine.emit()` only marks the snapshot dirty; all emits in one synchronous run publish once (microtask). Numbers already in `emitHud()`'s patch (HP, resource, cooldowns, boss bar, XP, gold) go through `emitHud()`, never a full `emit()` per frame. Touch controls write per-pointermove positions straight to the element; React state only for show/hide.
- **No per-event GPU allocations in hot paths** (kills, hits, projectiles, particles, loot): reuse shared geometry/materials or a pool. A geometry/material that belongs to one spawned instance must be flagged with `markOwnedGpuResource()` so its teardown (`disposeEnemyMesh`, etc.) can free it without touching shared template resources.
- **Never dispose a shared resource:** only dispose what you created for that one instance.
- **No tree searches or host objects per frame/hit:** read enemy bar fills with `enemyHpFill` / `enemyPoiseFill` (`src/game/engine/enemyBars.ts`), never `getObjectByName` in a hot path. Controller hosts in `GameEngine` are built once with live getters (`getCombatHost`, `getLootHost`, `getSpawnHost`, ...); keep new members as getters or delegating closures, never copied values.
- Turn on Settings → Show Perf Stats to see fps, CPU ms per frame, tier, pixel ratio, draw calls, visible/alive mobs and GPU geometry/texture counts (they must stay flat over a long session).

## World Layout Rules (Mandatory)

- Terrain-level coordinates (world size, biome seeds, set-piece landmarks, prop/enemy keep-out circles, bridge sites, Great River control points) live **only** in `src/game/world/worldLayout.ts` — a leaf module with no imports. Never retype those numbers as literals elsewhere.
- Gameplay anchors (`ZONES`, `WAYSTONES`, boss/camp posts, shrines, clearings, roads) stay authored in `src/game/data/zones.ts`.
- **Cliffs are fences both ways** (`src/game/world/groundBlock.ts`). Move walkers with `moveWithCollisions`, and call `settleOnGround` after a teleport; never add to a position and call `resolveCollisions` alone. An area enclosed by cliffs needs a ramp in `MOUNTAIN_PASSES` (`worldLayout.ts`).
- Any change to terrain, biomes, river, bridges, props or landmark positions: **bump `WORLD_GEN_VERSION`** (it keys the IndexedDB splatmap/atlas caches) and run `npm run world:check`. New problems fail the check; do not add to `scripts/world-check.known.json` to hide a regression — only to track a deliberately deferred fix.

- **Camps, lairs and monsters are data:** authored camps live in `WORLD_CAMPS` and boss surroundings in `BOSS_LAIRS` (`data/zones.ts`); each entry's `kind` picks its structure in `src/game/rendering/world/campStructures.ts` and also places its monsters, chest, dirt clearing and tree keep-out. Wild monsters live in **hunting grounds** (one kind per ground, scattered in singles, pairs and small groups by its habits in `data/wildHabits.ts`; never mix kinds in a group) and are **generated offline** into `src/game/data/wildPacks.generated.ts` by `npm run world:plan-packs` (never edit by hand, never spawn monsters at random on load); re-run it after moving camps, waystones or terrain. Plan: `docs/world/biome-placement.md`.
- **Respawns are per pack, never per monster** (`src/game/engine/PackRespawner.ts`): the whole pack returns together, only after the player has moved away. Do not add timers that bring a monster back next to the player. Rules and numbers: `docs/world/biome-placement.md` section 5.
- **Loot has a budget per hunting ground** (`src/game/economy/huntStock.ts`), monsters do not: never fix income by removing monsters or by changing card rates. What each monster carries is in `src/game/economy/monsterMaterials.ts`. Run `npm run economy:check` after changing drops, respawns, monster stats or enhancement costs. Numbers: `docs/world/biome-placement.md` section 6.
- Farmable resource nodes in zones 1-8 come from **Harvest Sites** in `src/game/data/harvestSites.ts` (centre, radius, slots, active count, band); do not hand-type node coordinates (only event/surge nodes are spawned ad hoc). Camps: authored Zone 1 camps live in `Z1_CAMPS` (data/zones.ts); no camps inside the 50u `SAFE_RING` around Sunhaven. Slots are computed by `getSiteSlots` and checked by `npm run world:check`.

## Painted Island Rules (Mandatory)

- The island outline, the Great River channel and the zone borders are **traced from `docs/world/island-map-v3.webp`** (the clean, label-free painting; `public/maps/island-map.webp` is the same file used as the Minimap + Atlas background; v2 is the older labelled copy with identical geometry). Never hand-edit `src/game/world/worldMapData.ts` (generated); change `scripts/world-map-cuts.json` / `scripts/bake-world-map.mjs` and run `node scripts/bake-world-map.mjs` (add `DEBUG_DIR=<dir>` for preview PNGs). Read the coast / zones only through `src/game/world/worldMap.ts` (`getCoastDistance`, `sampleZoneWeights`).
- Water exists only where the coast SDF says so (sea + the sea-level channel); `river.ts` no longer carves a spline (`RIVER_CONTROL` is empty). Bridges (`BRIDGE_SITES`) carry their own `len`; the central one is `broken` (visual ruin, never walkable).
- Mountain ranges / valley floors are `MASSIFS` in `worldLayout.ts` (painting px -> world via `fromPx`).

## Living Documentation Sync Rule (Mandatory)

Whenever you make a **major architectural, gameplay, UI, map, economy, or contract change**, you MUST update the corresponding `.md` file in the same turn so future agents never work off stale context:

| What Changed | Must Update |
|---|---|
| Product scope, game loops, economy, contracts, major features | `SCOPE.md` (add dated Change Log entry + update sections) |
| UI design system, HUD layout rules, stack, hard constraints | `AGENTS.md` |
| Folder layout, new top-level modules, commands | `README.md` |
| Pre-upgrade prompt snapshots (`docs/GAME_UPGRADE_PROMPT.md`, `docs/MAP_WORLD_DETAIL_PROMPT.md`) | Keep marked `[ARCHIVED SNAPSHOT]` — never treat them as live specs |

## Working order

Follow the human’s next request. Do not invent gameplay or contracts ahead of that.

Event reminder (when relevant): Mainnet `96` + playable game + contract + tx from the game.

## Commands

```bash
npm run dev
npm run build
npm run start
npm run typecheck
npm run lint
```

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
