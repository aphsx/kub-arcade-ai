# Riftborn architecture refactor — round 3 (living plan)

> **Status:** 2026-12-22 · audited on `main` @ `9c5ef92` (all line numbers below are from that commit)
> **Goal:** identical gameplay, mechanics, on-chain behaviour and look; less CPU, GPU, RAM and garbage per frame so iPads and low-end laptops stay smooth and cool through long sessions.
> **Builds on:** `docs/perf/PERFORMANCE_PLAN.md` (rounds 1–2, Thai). Everything listed there as done is on `main` (PRs #6–#21, including the enemy body pool and the 8 min / 15 min boss timers).
> **Legend:** ✅ shipped in a round 3 PR · 🔲 planned next · ⛔ deliberately not done (reason given) · 👍 already good, keep

---

## 0. Where the time goes now

Rounds 1–2 removed the big GPU and memory problems: 120 Hz double work, full-rate rendering behind modals, iPad starting at desktop resolution, monster count growth, per-kill GPU leaks, synchronous saves and terrain chunk spikes. What remains is mostly **many small costs that grow with the fight**. Each hit, kill and frame spends a little garbage-collector and main-thread time, and on Safari those costs add up to micro-stutter during heavy AoE combat:

1. **UI snapshot storms.** A full UI snapshot rebuild (player stats, inventory clone, signature string, save request) ran many times per frame in fights.
2. **Per-hit allocations.** Every hit built a ~80-closure host object, a boss context and a biome-noise zone lookup.
3. **Tree searches.** `getObjectByName` walked whole skinned rigs every frame for every damaged, burning or bleeding monster.
4. **Per-effect churn.** A new three.quarks particle system per hit, a new material per telegraph, and first-use shader compiles and texture uploads.

## 1. Full-stack bottleneck audit (what is left)

### 1.1 Game logic / CPU (per frame, per hit)

| # | Finding | Where (main @ 9c5ef92) | Cost | Status |
|---|---|---|---|---|
| L1 | `getObjectByName('hpFill' \| 'poiseFill')` does a depth-first search of the whole rig. It runs per regenerating, burning, bleeding or lava-hit enemy per frame, and on every hit | `FrameSimulation.ts:428, 884, 891, 918`, `AiController.ts:393, 812`, `CombatController.ts:153, 301` | ~100 node visits × enemies × frames | ✅ #22 |
| L2 | `getCombatHost()` builds ~80 getters/closures on **every hit**. The boss phase check builds another ~15-closure context | `GameEngine.ts:996`, `CombatController.ts:324` | thousands of allocations per AoE | ✅ #22 |
| L3 | "Is the player in Sunhaven" runs a full biome-noise lookup per hit and per enemy projectile per frame | `CombatController.ts:327`, `FrameSimulation.ts:377` | 6 noise octaves + polygon tests | ✅ #22 (`isSafeZoneAt`, exact) |
| L4 | Per-frame host object literals with closures (skill zones / rift, enemy status) | `GameEngine.ts:4349, 4374` | 2 objects + 9 closures per frame | ✅ #22 |
| L5 | The separation pass samples terrain height for mesh writes that the same pass overwrites | `FrameSimulation.ts:467-468` | 2 height samples per overlapping pair | ✅ #22 |
| L6 | Each player projectile tests every live enemy in the world with projection + `hypot` | `FrameSimulation.ts:320` | O(world enemies) per projectile per frame | ✅ #22 (exact bounding-box reject) |
| L7 | Item drops scan the pack grid every frame even when the player is far away | `FrameSimulation.ts:599` | grid scan per item drop per frame | ✅ #22 |
| L8 | AI cap sort allocates a comparator closure plus `.slice`. Class-skill tasks allocate a new array per frame | `GameEngine.ts:4736-4747`, `ClassSkills.ts:140` | small GC churn | ✅ #22 |
| L9 | Repeat hits on the same boss each trigger a full UI snapshot | `CombatController.ts:334-337` | full snapshot per hit | ✅ #22 |
| L10 | AI allocates a `moveToward` closure, `collisionOpts`, steering-probe objects and a probe-angle array per AI-ticked enemy per frame (≤30) | `AiController.ts:149, 218-274`, `SummonBrain.ts:470, 508-524` | ~10 allocations × 30 per frame | 🔲 R3-L10 (hoist to module functions + scratch; mechanical but touches 800 lines, so it gets its own PR and a replay check) |
| L11 | Chibi pose pass: `hips.updateMatrixWorld(true)` ×2 and `getWorldPosition`/`worldToLocal` per animated mob per frame | `chibiRig.ts:133-181` | matrix chain walks per mob | 🔲 R3-L11 (chain local matrices in hips-parent space; needs a pixel diff because it is math, not just allocation) |
| L12 | Separation is O(n²) over visible enemies | `FrameSimulation.ts:450` | ~1–2k pair checks at 60 visible | ⛔ for now. At today's caps this costs microseconds. A grid changes pair order, which moves monsters slightly. Revisit only if visible caps rise (exploration doc step 3) |
| L13 | Summon/ally target scans loop over all world enemies but only accept visible ones | `SummonBrain.ts:153`, `AllyController.ts:299, 314` | O(world) per summon per 0.25 s | 🔲 R3-L13 (pass `visibleEnemiesScratch`, same order) |
| L14 | Two `ensureQuestSystem` closures per frame; `discoveredLocations.includes` per spot per frame | `FrameSimulation.ts:678, 987-988` | small | 🔲 R3-L14 |
| L15 | Hit-flash expiry uses `enemies.find` | `GameEngine.ts:4767` | O(world) per expiring flash | 🔲 (map id→entity, tiny) |
| 👍 | AI capped at 30, off-screen mobs skip AI/animation, exact height memo, sliced terrain build, chunk sleep gating | rounds 1–2 | — | keep |

### 1.2 State / UI (React)

| # | Finding | Where | Cost | Status |
|---|---|---|---|---|
| U1 | `emit()` builds the full snapshot on every call. Kills, feed lines and pickups each call it, often 2–3 times, so an AoE kill of N mobs runs ~3N snapshot builds in one frame | `GameEngine.ts:913`, `pushFeed` `:3377-3381` | stats + inventory clone + signature + save request each | ✅ #23 (coalesced to one per microtask) |
| U2 | Skill/potion/heavy cooldown ticks trigger a full `emit()` every 250 ms in combat, which also requests a profile save every ~1.5–2.5 s | `GameEngine.ts:4367` | as above | ✅ #23 (`emitHud`, which already carries those numbers) |
| U3 | Floating damage numbers create and remove a DOM node per hit and run their own rAF at 120 Hz | `GameEngine.ts:3534-3664` | DOM churn + style recalc | ✅ #23 (40-element pool, 60 Hz pacing on 120 Hz) |
| U4 | Touch joystick: `setState` + `getBoundingClientRect()` on every pointermove (60–240 Hz on iPad) | `TouchControls.tsx:203-225, 582` | full TouchControls re-render + forced layout | ✅ #23 (ref transform, rect once per touch) |
| U5 | Dash cooldown fill writes `style.height` every frame | `GameEngine.ts:4420` | style invalidation per frame | ✅ #23 |
| U6 | `GameHud` (~1,500 lines) re-renders as one tree at up to 12 Hz and recomputes inventory counts on each render | `GameHud.tsx:269-279, 338, 344, 1401-1409` | reconciliation of the whole HUD | 🔲 R3-U6 (split into memoized panels; `useMemo` keyed on `gridItems`) |
| U7 | Inventory/Storage drag `setState` on every pointermove | `InventoryModal.tsx:345`, `StorageModal` | whole-modal re-render at pointer rate | 🔲 R3-U7 (rAF-coalesced drag ghost via ref) |
| U8 | Market/Forge icon lookups scan `ITEM_TEMPLATES` with regex per relic per render | `MarketModal.tsx:197-252`, `ForgeModal.tsx:145-180` | per keystroke | 🔲 R3-U8 (module Map cache) |
| U9 | `hudShallowEqual` skips `skillMaxCd*`, `potionMaxCd`, `rmbHeavyMaxCd` | `SnapshotStore.ts:100-136` | possible stale ring (correctness) | 🔲 (one-line fix, kept out of perf PRs) |
| 👍 | Two-channel snapshot store, position channel, no listener leaks found | `SnapshotStore.ts` | — | keep |

### 1.3 Rendering, VFX and assets

| # | Finding | Where | Cost | Status |
|---|---|---|---|---|
| V1 | The slash shader compiles on the first basic swing (material pool starts empty) | `VfxManager.ts:611-627` | first-swing hitch | ✅ #24 (hidden warm slash) |
| V2 | Particle textures upload on first draw | `VfxTextureBank.ts:160-185`, `GameEngine.ts:1503-1517` | first-cast hitch per texture | ✅ #24 (pre-uploaded with world textures) |
| V3 | `ParticlePool` re-uploads the full 768-instance buffer every frame | `ParticlePool.ts:103-104` | 49 KB+ upload per frame in fights | ✅ #24 (update ranges) |
| V4 | A new material per meteor | `VfxManager.ts:2431` | churn | ✅ #24 |
| V5 | **A new three.quarks `ParticleSystem` per hit/cast** (76 call sites). Up to 68 systems / 1,800 particles are simulated on the main thread, and every system and particle is a fresh object | `VfxManager.ts:470-584` | biggest remaining GC source in AoE fights | 🔲 R3-V5 (pool systems per texture × blend × render mode, `restart()` with the same numbers; needs reading three.quarks 0.18 internals first) |
| V6 | Enemy melee telegraphs and ground-ring AoEs build terrain-conforming geometry plus 1–2 new materials per enemy swing | `SpawnController.ts:57-111, 138` | per enemy attack | 🔲 R3-V6 (pool meshes; rewrite positions in place) |
| V7 | Summoner flecks: 114 separate meshes, ~100 draw calls during summoner play | `SummonSkillVfx.ts:10, 41-50` | draw calls | 🔲 R3-V7 (3 instanced meshes; needs an instanced star shader and a look check, because draw order of transparent flecks changes) |
| V8 | Ground decals re-sample terrain and recompute bounding spheres on every spawn | `VfxManager.ts:416-417`, `terrainDecal.ts:8-18` | 81–361 height samples per crit/cast | 🔲 R3-V8 |
| V9 | Heavenfall's second strike is built mid-cast | `HeavenfallVfx.ts:735-760` | buffer setup on overlapping casts | 🔲 R3-V9 (build both in the constructor) |
| V10 | Wyvern breath cone builds geometry + material per cast | `BossController.ts:112-125` | per cast | 🔲 |
| V11 | Particle textures are separate quarks batches (one draw call each) | `VfxTextureBank.ts` | draw calls | 🔲 P3 (pack into one atlas, `startTileIndex`) |
| V12 | Active effects are never frustum-culled (`park()` sets `frustumCulled = false`) | `BerserkerSkillVfx.ts:305` | off-screen effects still draw | 🔲 P3 |
| R1 | Main view = MSAA half-float target + full-screen composite (sky + tone mapping) | `style/InkOutlineRenderer.ts:38-60, 159-186` | one extra full-screen pass | ⛔ Rendering straight to the canvas would change how additive VFX blend (tone-mapped per fragment instead of after blending). Tiers already cut MSAA and pixel ratio on tablets |
| R2 | Ink outline hulls (old plan item R5) | — | — | ⛔ obsolete: outlines were removed on 2026-12-22 (AGENTS.md) |
| 👍 | Quality tiers, thermal guard, frame pacing, instanced props + culler, fixed light pool, shader prewarm | rounds 1–2 | — | keep |

### 1.4 Web3 / RPC

| # | Finding | Where | Status |
|---|---|---|---|
| W1 | The Market activity feed scans 40k blocks with 4 separate `getLogs` | `api/market/txs/route.ts:51-56` | ✅ #25 (one `getLogs({ events })`) |
| W2 | Each API request builds a new primary-only viem client | `api/market/txs:41`, `listings:39`, `nft:36` | ✅ #25 (`config/serverRpc.ts`, shared, with fallback) |
| W3 | Opening the Market fires listings, txs and my-relics twice (invalidate cancels the fetch that just started) | `useVerdantContracts.ts:163-170` | ✅ #25 |
| W4 | KUB→USDT quote runs at page load for every visitor | `useKubWallet.ts:168-177` | 🔲 (enable only while the Market swap or wallet swap panel is open) |
| W5 | Warm-instance incremental log cache (scan from `lastBlock + 1`) | `api/market/txs` | 🔲 optional |
| W6 | Receipt polling every 3 s is below the AGENTS.md ≥ 12 s guidance | `lib/kubTx.ts:24` | ⛔ left alone: part of the transaction flow, so it's your call |
| 👍 | Nothing RPC-related blocks the main thread; reads use multicall/batch; no polling outside the Market. **No Web Worker needed for RPC.** | — | keep |

## 2. Core logic and data structures: direction

- **Data-oriented where it pays, not an ECS rewrite.** The engine already separates simulation (`FrameSimulation`, controllers, AI) from rendering and React (snapshot store). A full ECS rewrite would touch every system and could not guarantee identical results. The rules instead:
  - no allocation in per-frame or per-hit paths: hosts are built once (✅ #22), scratch objects are reused, and every spawned thing is pooled;
  - direct references instead of tree searches (✅ #22);
  - one UI publish per frame (✅ #23).
- **Spatial partitioning:** `SpatialHashGrid` already backs static obstacles. For enemies, the exact-result wins are cheap rejects such as the projectile bounding box (✅ #22) and iterating the visible list instead of the world list (R3-L13). A grid over enemies changes iteration order, which changes pierce targets, separation and `Math.random` order. It should only come with a seeded replay test (section 6) and only if enemy caps rise.

## 3. Traversal, streaming and spawning

- Done in rounds 1–2: sliced terrain build with ring prefetch, chunk culling, monster body pool per type, director packs that never respawn, pooled combat particles, shared projectile resources.
- Remaining spawn churn, by impact: quarks systems (R3-V5), telegraph/AoE meshes (R3-V6), terrain decal re-sampling (R3-V8), projectile `Mesh` objects (geometry and material are already shared).
- Planned (P2 from round 2, still valid): prefetch expansion GLBs for the biome the player is walking into; bake the per-chunk height grid for cosmetic-only queries.

## 4. Rendering, assets and Web3

- GPU: tiers and thermal guard cover resolution, MSAA and shadow size. The remaining work is draw calls (V7, V11) and first-use costs (✅ V1, V2; 🔲 V9).
- Assets: KTX2 textures (round 2 P2-A1) remain the biggest VRAM win for iPad and need `KTX2Loader` plus a transcoder.
- Web3: done with #25 apart from W4/W5. Moving viem into a Web Worker would add complexity for no measurable frame gain.

## 5. Execution roadmap

Each step is its own PR off `main`, builds on Vercel, keeps gameplay identical, and merges cleanly with the others (checked with `git merge-tree`).

| Order | PR | What | Why first |
|---|---|---|---|
| 1 | **#22** `perf/combat-hot-paths` | L1–L9 | Per-hit and per-frame garbage plus tree searches in combat: the main iPad micro-stutter source left |
| 2 | **#23** `perf/ui-emit` | U1–U5 | Snapshot storms and DOM churn during fights; touch input cost on iPad |
| 3 | **#24** `perf/vfx-churn` | V1–V4 | First-swing and first-cast hitches; per-frame particle upload |
| 4 | **#25** `perf/market-reads` | W1–W3 | Fewer public RPC calls (rate limits), warm server client with fallback |
| 5 | next | R3-V5 quarks system pool | Largest remaining GC source; needs library internals |
| 6 | next | R3-V6 telegraph/AoE pool, R3-V8 decal reuse, R3-V9 | Per-enemy-attack churn |
| 7 | next | R3-U6 HUD panel split, R3-U7, R3-U8 | React work at 12 Hz and in modals |
| 8 | next | R3-L10 AI scratch, R3-L13 visible lists, R3-L14 | Mechanical, wide diffs; land after a replay test |
| 9 | later | R3-V7 summoner instancing, R3-L11 pose pass, KTX2, V11 atlas | Need visual diffing on device |

## 6. How to verify

- **Settings → Show Perf Stats**: CPU ms per frame, draw calls, and GPU geometry/texture counts must stay flat over a long session. Compare `main` and a PR branch in the same spot with the same fight, such as a camp pull with an AoE skill.
- **Real iPad checks (not possible from the cloud build):**
  1. A 20-minute soak in a busy zone with repeated AoE: watch whether Auto steps down, how warm the device gets, and whether micro-stutter appears on kills.
  2. Touch joystick and attack aim feel (#23).
  3. First basic swing and first cast of each class in a fresh session: no hitch (#24).
  4. Damage numbers look and move the same (#23).
  5. Market open: one request each in the network panel (#25).
- **Gameplay identity:** every round 3 change keeps values, iteration order and RNG call order. Before any 🔲 item that touches iteration order, add the replay test from `PERFORMANCE_PLAN.md` §6.3: seed `Math.random`, record 2 minutes of input, and compare HP/XP/kill order/positions between `main` and the branch.
