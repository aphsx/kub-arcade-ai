# Riftborn Performance Plan — iPad / มือถือ / เครื่องสเปกต่ำ (Living spec)

> **สถานะ:** v1 (2026-12-22) · ตรวจจากโค้ดบน `main` (`ddb772d`) ทุกบรรทัดที่อ้างอิง
> **เป้าหมาย:** เกมเล่นเหมือนเดิม 100% (gameplay, กลไก, on-chain, หน้าตาบนเครื่องแรง) แต่ใช้ CPU / GPU / RAM / แบตน้อยลงมาก เล่นนาน เดินไกล สู้หนัก ก็ไม่กระตุก ไม่รั่ว ไม่ร้อน
> **สัญลักษณ์:** ✅ ทำแล้วใน PR · 🔲 แผนถัดไป · 👍 ของเดิมดีอยู่แล้ว ไม่ต้องแก้
> **รอบที่ 3 (2026-12-22, English):** [`ARCHITECTURE_REFACTOR_R3.md`](./ARCHITECTURE_REFACTOR_R3.md), with the remaining-bottleneck audit, PRs #22–#25 and the next steps
> **ใช้คู่กับ:** `docs/world/exploration-design.md` ข้อ 8 (งบประสิทธิภาพ) — แผนนี้ไม่ขัดกับการตัดสินใจในเอกสารนั้น (บอสโซน 8 นาที, Abyssal Stalker 15 นาที, Director ไม่เกิดใหม่)

---

## สารบัญ

0. [สรุปสั้น](#0-สรุปสั้น)
1. [Full-stack bottleneck audit](#1-full-stack-bottleneck-audit)
2. [Core game logic และ data structures](#2-core-game-logic-และ-data-structures)
3. [Long-distance traversal, world streaming, spawning และ GC](#3-long-distance-traversal-world-streaming-spawning-และ-gc)
4. [Rendering, GPU, assets และ Web3](#4-rendering-gpu-assets-และ-web3)
5. [Execution roadmap](#5-execution-roadmap)
6. [วิธีวัดผล](#6-วิธีวัดผล)
7. [สิ่งที่ตั้งใจไม่ทำ และเหตุผล](#7-สิ่งที่ตั้งใจไม่ทำ-และเหตุผล)

---

## 0. สรุปสั้น

ตัวการหลักของ **iPad / Mac ร้อน** ไม่ใช่ RPC และไม่ใช่ React (สองส่วนนี้ออกแบบมาดีแล้ว) แต่คือ:

1. **GPU ทำงานเต็ม 100% ตลอดเวลา** — เรนเดอร์ 120 fps บนจอ 120 Hz, เรนเดอร์โลกเต็ม 60 fps ทั้งที่มี modal เปิดบังอยู่ (และ WebKit ต้องเบลอฉากหลังใหม่ทุกเฟรม), iPad ใช้งบความละเอียดเท่าเดสก์ท็อป
2. **ของรั่วและโตตามเวลา** — มอนจาก Director กลายเป็นค่ายถาวร (จำนวนมอนโตขึ้นเรื่อยๆ), มอนที่ตายแล้วทิ้ง GPU data ไว้, ทุกการระเบิดอนุภาคสร้าง geometry/material ใหม่แล้วไม่ทิ้ง
3. **งานหนักแบบ synchronous ในจังหวะที่หนักอยู่แล้ว** — เซฟโปรไฟล์ทั้งก้อนทุกครั้งที่ฆ่ามอน, คำนวณความสูงพื้น (noise 14 ชั้น) ซ้ำจุดเดิมหลายร้อยครั้งต่อเฟรม

PR ชุดแรก (ทุก PR เปิดไว้ให้รีวิว ยังไม่ merge):

| PR | เรื่อง | ผลที่คาด |
|---|---|---|
| [#6](https://github.com/aphsx/kub-arcade-ai/pull/6) | หยุดมอนโต + คืน GPU memory ของมอนที่หายไป | จำนวนมอน, geometry, texture คงที่ตลอดเซสชัน |
| [#7](https://github.com/aphsx/kub-arcade-ai/pull/7) | 60 fps บนจอ 120 Hz, โลกพักตอนเปิด modal, graphics tier, perf HUD | Mac 120 Hz งานลด ~50%; เปิด modal GPU ลด ~90%; iPad พิกเซลลด ~30% และ MSAA 4→2 |
| [#8](https://github.com/aphsx/kub-arcade-ai/pull/8) | Pool อนุภาค + แชร์ asset กระสุน + หยุดลบ template ของ loot | ไม่มี GPU allocation ตอนสู้, draw call ของอนุภาคเหลือ 2 |
| [#9](https://github.com/aphsx/kub-arcade-ai/pull/9) | memo ความสูงพื้นแบบ exact + เลิกเซฟ sync ทุก kill + จุดเล็กๆ ในลูป | CPU ส่วน heightmap ลด ~85% (0.66 → 0.10 ms/เฟรม บน desktop); kill ไม่กระตุก |

ทั้ง 4 PR merge รวมกันได้โดยไม่ชนกัน (ลอง merge จำลองแล้ว)

---

## 1. Full-stack bottleneck audit

เรียงตามผลกระทบ (ผลต่อความร้อน/เฟรมเรตบน iPad มากสุดก่อน) อ้างอิงบรรทัดจาก `main` @ `ddb772d`

### 1.1 GPU / Rendering

| # | สิ่งที่พบ | หลักฐาน | ผลกระทบ | สถานะ |
|---|---|---|---|---|
| R1 | **เรนเดอร์ทุก refresh ของจอ** — บนจอ 120/144 Hz ลูปจำลอง+เรนเดอร์ 120+ ครั้ง/วินาที แม้ gameplay เป็น dt-based | `GameEngine.ts:3710-3712` (`requestAnimationFrame` แล้วทำงานเต็มทุกครั้ง) | Mac ProMotion ทำงานซ้ำ 2 เท่า = สาเหตุหลักของ "Mac ร้อน" | ✅ #7 |
| R2 | **เรนเดอร์โลกเต็ม 60 fps ตอนเปิด modal** — ทุก modal ตั้ง `paused = true` แต่ยังวาดฉากเต็ม ภายใต้ `::backdrop` ดำ 72% + `blur(6px)` | `GameEngine.ts:2106`, `globals.css:259-262`, `ModalFrame.tsx:45` | ผู้เล่นใช้เวลานานใน Inventory/Market/Forge; Safari ต้องเบลอ canvas ใหม่ทุกเฟรม | ✅ #7 |
| R3 | **iPad ใช้งบเท่าเดสก์ท็อป** — pixel ratio 1.5 + MSAA 4x ใน half-float render target + full-screen composite | `GameEngine.ts:481`, `InkOutlineRenderer.ts:45-46` | fill-rate สูงสุดในเกม; ระบบลดความละเอียดจะทำงานก็ต่อเมื่อเฟรม > 22 ms คือ "ร้อนจนตกเฟรมแล้ว" | ✅ #7 (tier Balanced บน tablet) |
| R4 | อนุภาค 1 ชิ้น = 1 mesh = 1 draw call (ฆ่ามอน 14, Wyvern 32, ฝูงละหลายร้อย) | `GameEngine.ts:2976-2992, 2995-3027` | draw call พุ่งตอนสู้หนัก | ✅ #8 |
| R5 | ทุก skinned character วาด 3 รอบ (ตัวจริง + ink hull + shadow pass) × หลาย submesh | `chibiRig.ts` (inverted hull), `GameEngine.ts:505-518` (sun shadow) | 40 มอนในจอ ≈ หลายร้อย draw call | 🔲 P2-R5 |
| R6 | PointLight pool 6 ดวงอยู่ในทุก fragment shader ที่ lit ตลอด | `LightBudgetManager.ts:21, 49` | ต้นทุนต่อพิกเซลสูงบน GPU มือถือ | 🔲 P2-R6 (tier Low ใช้ 3 ดวง ต้องเลือกตอน boot) |
| R7 | perf HUD นับ draw call ผิด (นับเฉพาะ quad สุดท้าย เพราะ `info` reset ทุก `render()`) | `GameEngine.ts:640`, `InkOutlineRenderer.ts:174-179` | วัดผลไม่ได้ | ✅ #7 |
| 👍 | Fixed PointLight pool (ไม่มี shader recompile), chunk culling 3×3, landmark distance culling, `PropInstancer` (InstancedMesh + wind ใน shader), adaptive resolution, shader prewarm | `LightBudgetManager.ts`, `ChunkManager.ts`, `PropInstancer.ts`, `GameEngine.ts:4390`, `:1265` | ดีอยู่แล้ว ต่อยอดได้ | — |

### 1.2 Memory leaks / ของที่โตตามเวลา

| # | สิ่งที่พบ | หลักฐาน | ผลกระทบ | สถานะ |
|---|---|---|---|---|
| M1 | **มอน Director กลายเป็นค่ายถาวร** — ตายแล้วเข้ากฎเกิดใหม่ 12 วิ แต่ Director ลบออกจาก `mine` จึงไม่ติดตามอีก | `EncounterDirector.ts:79`, `LootController.ts:800-817` | จำนวนมอนบนแมพโตไม่หยุด (ถึงเพดาน 10/chunk) = CPU/AI/draw call โตตามเวลาเล่น | ✅ #6 |
| M2 | **มอนที่หายไปไม่คืน GPU data** — bone texture ของ skeleton ที่ clone, material ที่ clone เพื่อย้อมสี (ทุกตัว), elite ring, poise bar | `FrameSimulation.ts:1012`, `assetLoader.ts:668`, `entities.ts:1347` | ทุก kill + respawn = ของใหม่ 1 ชุด ของเก่าค้าง | ✅ #6 |
| M3 | อนุภาคสร้าง geometry + material ใหม่ทุกครั้งแล้วไม่ dispose | `GameEngine.ts:2977-2978` | รั่วทุกการตี/ฆ่า | ✅ #8 |
| M4 | **เก็บ loot แล้ว dispose geometry/material ของ template ที่แชร์** (drop ที่ใช้โมเดล GLB) | `SpawnController.ts:250-254` + `GameEngine.ts:3050-3059` | GPU ต้อง upload ใหม่ และอาจ compile shader ใหม่ตอน drop ถัดไป = กระตุกตอนได้ของ | ✅ #8 |
| M5 | กระสุนทุกนัดสร้าง geometry + material ใหม่ (dispose ถูก แต่ allocate/upload ทุกนัด) | `SpawnController.ts:347-356`, `CombatController.ts:614, 641` | GC + buffer upload ทุกการยิง | ✅ #8 |
| M6 | Slash ribbon สร้าง geometry + ShaderMaterial ใหม่ทุกการฟัน | `VfxManager.ts:504-519` | allocate หลายครั้ง/วินาทีตอนสู้ระยะประชิด | ✅ #8 |
| M7 | Floating damage text สร้าง/ลบ `<div>` ทุกครั้ง (cap 40) | `GameEngine.ts:3164` | DOM churn + style recalc ตอนสู้หนัก | 🔲 P2-M7 (DOM pool) |
| 👍 | Fog of War ใช้ dirty flag + throttle เซฟ 4.5 วิ, VfxManager มีงบ burst/particle + material cache, HP bar geometry/material แชร์ | `FogOfWar.ts:83-87, 231`, `VfxManager.ts:264-300`, `entities.ts getSharedHpGeo` | ดีอยู่แล้ว | — |

### 1.3 CPU / Main thread

| # | สิ่งที่พบ | หลักฐาน | ผลกระทบ | สถานะ |
|---|---|---|---|---|
| C1 | **เซฟโปรไฟล์ทั้งก้อนแบบ sync ทุกครั้งที่ฆ่า / เก็บของ / ขุดโหนด** (copy inventory + market history → `JSON.stringify` → `localStorage.setItem` ×2) | `LootController.ts:797`, `FrameSimulation.ts:592`, `GatheringController.ts:508`, `PersistenceController.ts:113-140` | กระตุกตรงเฟรมที่ VFX การฆ่าเกิดพอดี; มี debounce 1.5 วิอยู่แล้วแต่จุดร้อนเรียกข้ามไป | ✅ #9 |
| C2 | **`getTerrainHeight` หนัก** (biome weights + FBM 4 + ridged 4+3+3 + massif loop) ≈ 2.8 µs/ครั้งบน desktop และถูกเรียกซ้ำจุดเดิมหลายร้อยครั้งต่อเฟรม (AI, separation, วางตำแหน่ง mesh, กระสุน, ป้ายลอย, aim raymarch 18 ครั้ง) | `Heightmap.ts:176`, `AiController.ts:117-308`, `FrameSimulation.ts:410-430`, `Heightmap.ts:454` | 0.5–2 ms/เฟรมบน iPad | ✅ #9 (exact memo) · 🔲 P2-C2b (bake grid) |
| C3 | Enemy separation O(n²) บนมอนที่มองเห็น | `FrameSimulation.ts:410` | n ≤ ~40-60 → ราว 1-2k คู่/เฟรม ยังรับได้; จะหนักถ้าเพดานมอนเพิ่มตาม exploration doc | 🔲 P2-C3 (ใช้ SpatialHashGrid) |
| C4 | หลาย loop สแกนมอนทั้งโลก (~400 ตัว) ทุกเฟรม: cursor aim, projectile hit, minimap, flash timer `find` | `GameEngine.ts:3308`, `FrameSimulation.ts:267-360`, `GameEngine.ts:4290` | O(N) ต่อเฟรม ต่อกระสุน | ✅ บางส่วน #9 (aim ใช้ squared distance + scratch) · 🔲 P2-C4 |
| C5 | ลูปหลักสร้าง object/array/closure ทุกเฟรม: host ของ Director, `[...visibleEnemies]`, `new Vector3` ×2 ใน aim, `getSpawnHost()` ทุกนัด | `GameEngine.ts:4221-4230, 4262, 3305-3306, 3078` | GC minor ถี่ = micro-stutter | ✅ #6, #9 (สามจุดแรก) · 🔲 `getSpawnHost` / `getLootHost` cache |
| C6 | เขียน `textContent` พิกัดลง DOM ทุกเฟรม | `FrameSimulation.ts:194` | style/layout invalidation ทุกเฟรม | ✅ #9 |
| C7 | Terrain chunk สร้าง sync ทันทีที่ข้ามขอบ chunk ขณะวิ่ง (trickle หยุดตอนวิ่ง) | `ChunkManager.ts:250`, `GameEngine.ts:1316` | 37×37 vertex × 5 height call ต่อ chunk, ข้ามขอบทีละ 3 chunk = spike ตอนวิ่งไกล | 🔲 P1-C7 (prefetch วงนอก + memo ช่วยแล้วบางส่วน) |
| 👍 | AI จำกัด 30 ตัว, มอนนอกจอไม่รัน AI/animation, minimap 15 fps + dirty check, LightBudget throttle 100 ms | `GameEngine.ts:4258-4275`, `FrameSimulation.ts:1002-1018`, `GameEngine.ts:4336` | ดีอยู่แล้ว | — |

### 1.4 State / React UI

| # | สิ่งที่พบ | หลักฐาน | ผลกระทบ | สถานะ |
|---|---|---|---|---|
| 👍 | แยก 2 ช่อง: `uiChannel` (event-driven, signature diff) กับ `hudChannel` (≤12 Hz + shallow equal) | `SnapshotStore.ts:53, 205-300` | game loop แยกจาก React แล้ว | — |
| U1 | `GameHud` (~1,600 บรรทัด) re-render ทั้งต้นที่ 12 Hz ตลอดที่เดิน เพราะ `playerX/playerZ` (ปัดเป็นจำนวนเต็ม) เปลี่ยนทุก ~80 ms แต่ใช้แค่คำนวณระยะเควส | `SnapshotStore.ts:85-86`, `GameHud.tsx:230-237, 952, 1007` | 12 reconcile/วินาทีของ HUD ทั้งต้นบน iPad | 🔲 P1-U1 (แยก quest-distance เป็น component เล็กที่ subscribe เอง + `memo` แผงที่ไม่เปลี่ยน) |
| U2 | `emit()` สร้าง snapshot เต็ม + `computeUiSignature` (join string + `JSON.stringify(devCheats)`) ทุก event; `pushFeed` เรียก 2 ครั้ง | `GameEngine.ts:720-731`, `SnapshotStore.ts:139-202`, `GameEngine.ts:2965-2973` | ตอนฆ่าต่อเนื่องหลายครั้ง/วินาที | 🔲 P2-U2 (coalesce emit เป็น 1 ครั้ง/เฟรมด้วย dirty flag) |

### 1.5 Web3 / RPC

| # | สิ่งที่พบ | หลักฐาน | สถานะ |
|---|---|---|---|
| 👍 | wagmi `pollingInterval` 12 s, HTTP `batch: true` + fallback RPC, query ของตลาด/NFT เปิดเฉพาะตอนเปิด Market/Forge, `refetchOnWindowFocus: false`, ไม่ retry เมื่อโดน rate limit, API route มี `s-maxage` (edge cache แชร์ข้ามผู้เล่น), อ่าน listing ใช้ `multicall` | `wagmi.ts:64-77`, `useVerdantContracts.ts:90-160`, `Web3Providers.tsx`, `api/market/*` | ไม่มี RPC call ในเกมลูป ไม่มี blocking call — **ไม่ใช่สาเหตุของความร้อน** |
| W1 | `/api/market/txs` ยิง `getLogs` 4 ครั้งแยก event | `api/market/txs/route.ts:52-55` | 🔲 P2-W1 รวมเป็น `getLogs({ events: [...] })` ครั้งเดียว (ลด RPC ฝั่ง server 4→1) |
| W2 | KUB→USDT quote 60 s staleTime โหลดตั้งแต่เข้าเกม | `useKubWallet.ts:168-177` | 🔲 P3 เปิดเฉพาะตอนเปิด Market (ประหยัด RPC ต่อเซสชันเล็กน้อย) |

---

## 2. Core game logic และ data structures

### 2.1 ทิศทาง: "Data-oriented เท่าที่คุ้ม" ไม่ใช่เขียน ECS ใหม่ทั้งเกม

เกมใช้ controller pattern (`*Controller.ts` + host object) มี type ของ entity ชัดเจน การรื้อเป็น ECS เต็มรูป (archetype storage, systems scheduler) จะแตะ ~65k บรรทัดและเสี่ยงต่อ "gameplay เหมือนเดิม 100%" มาก ผลที่ได้จริงบน JS engine จะมาจาก 4 อย่างนี้มากกว่า:

1. **ไม่ allocate ในลูป** — scratch object/array ต่อระบบ, host object สร้างครั้งเดียว (✅ เริ่มแล้วใน #6/#9), pool ทุกอย่างที่ spawn (✅ #8, 🔲 ส่วนที่เหลือข้อ 3)
2. **Struct-of-arrays สำหรับของจำนวนมากที่ไม่มี logic เฉพาะตัว** — อนุภาค (✅ `ParticlePool` เป็น SoA แล้ว), floating text, world drop bobbing
3. **Spatial index สำหรับคำถามเชิงระยะ** — มี `SpatialHashGrid` อยู่แล้ว (ใช้กับ obstacle) ให้ใช้กับมอนด้วย (ข้อ 2.2)
4. **Coalesce งาน UI** — emit ครั้งเดียวต่อเฟรม (U2)

### 2.2 Spatial partitioning สำหรับมอน 🔲 P2-C3/C4

- ใช้ `SpatialHashGrid` (cell 8u) เก็บมอนที่ยังไม่ตาย อัปเดตเมื่อมอนข้าม cell (บันทึก cell key ไว้บน entity เพื่อเทียบ O(1))
- แทนที่: separation O(n²) → เทียบเฉพาะ 9 cell รอบตัว; projectile hit → query รัศมี `radius + maxEnemyR`; `alertNearbyAllies` / `alertEnemiesNear` / AoE / cursor aim → query รัศมี
- **รักษาพฤติกรรม:** ลำดับการวนต้องเหมือนเดิมในจุดที่ผลขึ้นกับลำดับ (เช่น projectile pierce ชนตัวแรกตามลำดับ array) → query คืนผลแล้ว sort ตาม index ใน `enemies` ก่อนใช้
- ทดสอบ: replay seed เดียวกัน เทียบผลดาเมจ/ลำดับ kill กับของเดิม (ดูข้อ 6.3)

### 2.3 แยก simulation ออกจาก rendering และ UI

| ชั้น | ตอนนี้ | เป้า |
|---|---|---|
| Simulation | dt-based, จำกัด dt 50 ms 👍 | คงเดิม; frame pacing (✅ #7) ทำให้ sim รันที่ ~60 Hz สม่ำเสมอทุกจอ |
| Render | `inkOutline.render` ท้าย `animate` | คงเดิม; โหมด modal-idle ข้ามการวาด (✅ #7) |
| HUD React | 12 Hz channel 👍 | U1: แยก component ที่เปลี่ยนบ่อย, `memo` ส่วนนิ่ง |
| UI structural | signature diff 👍 | U2: dirty flag + flush ครั้งเดียวท้ายเฟรม |

ไม่แนะนำ fixed-timestep rewrite ตอนนี้: dt-based ปัจจุบันให้ผลเหมือนเดิมอยู่แล้ว และการเปลี่ยนจะเปลี่ยน feel ของ combat

---

## 3. Long-distance traversal, world streaming, spawning และ GC

### 3.1 สภาพปัจจุบัน (ตรวจแล้ว)

- โลก**จำกัดขนาด** 960×960 (`ChunkManager.ts:3-6`, 12×12 chunk ละ 80u) ไม่ใช่โลกไม่สิ้นสุด → memory ของ terrain มีเพดานแน่นอน (144 chunk × 1,369 vertex)
- Terrain สร้างแบบ lazy + idle trickle ทีละ chunk (`GameEngine.ts:1306-1330`) และ**ไม่เคยลบ** — ถูกต้องสำหรับโลกขนาดนี้: ลบแล้วสร้างใหม่จะเสีย CPU มากกว่าเก็บไว้ (ทั้งโลก ≈ 144 × 37² × (pos+normal+uv) ≈ ~8 MB)
- การมองเห็น: chunk 3×3 รอบผู้เล่น (5×5 เมื่อซูมออก) + landmark culling ตามระยะ + มอนแสดงผล ≤66u (บอส ≤92u)

**สรุป:** ปัญหา "เดินไกลแล้วหน่วง" ไม่ได้มาจาก terrain สะสม แต่มาจาก **มอนโต (M1)** และ **GPU data ของมอนที่ตายแล้วค้าง (M2)** ซึ่งแก้ใน #6

### 3.2 สิ่งที่ต้องทำต่อ

| # | งาน | วิธี (รักษาพฤติกรรม) | สถานะ |
|---|---|---|---|
| T1 | Prefetch terrain วงนอก | เมื่อผู้เล่นเข้าใกล้ขอบ chunk ≤ 20u ให้ trickle สร้าง chunk ฝั่งที่กำลังเดินไปล่วงหน้า แม้ขณะวิ่ง (จำกัด 1 chunk ต่อ idle slice) แทนการสร้าง sync 3 chunk ตอนข้ามขอบ | 🔲 P1-C7 |
| T2 | Bake height grid ต่อ chunk ตอนสร้าง terrain | เก็บ Float32 ความสูง 37×37 ที่คำนวณไปแล้วตอนสร้าง mesh ไว้ใช้กับ query ที่ยอมรับค่า bilinear (เช่นเอฟเฟกต์ ป้ายลอย) — **ไม่ใช้กับ gameplay** (การเดิน/ชน) เพราะค่า bilinear ต่างจากค่าจริงเล็กน้อย | 🔲 P2-C2b |
| T3 | Dispose texture/geometry ของ landmark ที่ไกลมาก | ไม่แนะนำ: landmark มีจำนวนจำกัดและ cull ด้วย `visible = false` แล้ว (ไม่เสีย GPU ต่อเฟรม) การ dispose/โหลดใหม่จะทำให้กระตุกตอนกลับมา | ตั้งใจไม่ทำ |
| T4 | Expansion model (lazy GLB) | โหลดตอนใช้ครั้งแรกอยู่แล้ว (`assetLoader.ts preloadExpansionKey`) → ควร prefetch ตามไบโอมที่ผู้เล่นกำลังเดินเข้า เพื่อไม่ให้ parse GLB ตอนมอนโผล่ | 🔲 P2 |

### 3.3 Object pooling — สถานะทุกประเภทที่ spawn

| ประเภท | ก่อน | หลัง | สถานะ |
|---|---|---|---|
| อนุภาค debris / fire stream | Mesh+Geo+Mat ต่อครั้ง (รั่ว) | `ParticlePool` SoA + InstancedMesh 2 ชุด | ✅ #8 |
| กระสุนผู้เล่น/มอน/สกิล | Geo+Mat ใหม่ทุกนัด | Geo/Mat แชร์ (Mesh ยังสร้างใหม่ = JS object เล็ก) | ✅ #8 · 🔲 pool Mesh ด้วย |
| Slash ribbon | Geo+ShaderMat ใหม่ทุกการฟัน | Geo cache + Mat pool 16 | ✅ #8 |
| quarks burst (VfxManager) | `ParticleSystem` ใหม่ต่อ burst, มีงบ 45 burst / 1,200 particle | — | 🔲 P2: pool ระบบตาม preset (spark, hit, muzzle) แล้ว `restart()` |
| Ground sprite / shockwave | geometry ตามพื้นที่ (terrain-conforming) ต่อครั้ง | — | 🔲 P3: cache ตาม segment count แล้วปรับ Y ใน shader |
| มอน | clone rig + mixer ใหม่ทุก respawn | dispose ถูกต้องแล้ว (#6) | 🔲 P1-E1: pool ต่อ `EnemyType` — คืน mesh เข้าคิวตอน despawn, respawn ดึงจากคิว รีเซ็ต scale/elite ring/animation; ตัด `SkeletonUtils.clone` (หนักที่สุดของการ spawn) ออกจากเส้นทาง respawn |
| World drop (เหรียญ, orb, gem, halo, beam) | Geo+Mat ใหม่ต่อ drop | M4 แก้แล้ว | 🔲 P2: แชร์ geo/mat ของ coin/orb/halo/beam |
| Floating text | `<div>` ใหม่ต่อครั้ง | — | 🔲 P2-M7: DOM pool 40 ตัว |
| Telegraph / AoE warning | Geo+Mat ใหม่ต่อครั้ง (dispose ถูก) | — | 🔲 P3 |

---

## 4. Rendering, GPU, assets และ Web3

### 4.1 Graphics tiers ✅ #7

`src/game/rendering/qualityTier.ts` — เปลี่ยนได้ที่ Settings → คุณภาพกราฟิก

| Tier | Pixel ratio สูงสุด | MSAA สูงสุด | Shadow map | ค่าเริ่มต้นของ |
|---|---|---|---|---|
| High | 1.5 | 4 | 1024 | PC / Mac (= หน้าตาเดิม) |
| Balanced | 1.25 | 2 | 1024 | iPad, มือถือ, แท็บเล็ต |
| Low | 1.0 | 0 | 512 | เลือกเอง |

กฎ: tier เปลี่ยนได้แค่ pixel ratio / MSAA / ขนาด shadow map เท่านั้น ไม่เปลี่ยนโมเดล แสง shader หรือเอฟเฟกต์ → ไม่มี shader recompile ตอนสลับ และหน้าตาเดิมบนเครื่องแรง ระบบลดความละเอียดอัตโนมัติ (`adaptResolution`) ยังทำงานภายในเพดานของ tier

### 4.2 Frame pacing ✅ #7

- จอ ≥105 Hz: เรนเดอร์ทุก N refresh (`N = round(16.67 / interval)`) → 120 Hz = 60 fps, 240 Hz = 60 fps, 144 Hz = 72 fps; ระยะห่างเฟรมเท่ากันเป๊ะ (ไม่ใช้ timer)
- จอ 60/75/90/100 Hz ไม่ถูกแตะ (ไม่เกิด judder)
- Modal เปิด: ~5 fps และไม่นับเข้าสถิติของ resolution scaler

### 4.3 งานถัดไปฝั่ง GPU

| # | งาน | ผลที่คาด | ความเสี่ยงต่อหน้าตา |
|---|---|---|---|
| P1-G1 | **Thermal guard**: ถ้า CPU+GPU frame time สูงต่อเนื่องหรือ resolution scaler ลงถึงพื้นนาน > 20 วิ ให้ลด tier อัตโนมัติ 1 ขั้น (เฉพาะโหมด Auto) และบอกผู้เล่นใน feed | iPad ไม่ร้อนสะสมในเซสชันยาว | ต่ำ (เฉพาะ Auto) |
| P2-R5a | ตัด ink hull ออกจาก shadow pass (`castShadow = false` บน hull mesh) | ลด draw call ของ shadow ราว 1/2 ต่อตัวละคร | ไม่มี (hull เป็น back-face ไม่ควรมีเงาอยู่แล้ว) — ต้องตรวจด้วยตา |
| P2-R5b | มอน > 40u ไม่ cast shadow (tier Balanced/Low) | ลด shadow pass ในฉากมอนแน่น | เงามอนไกลหาย (เล็กมากในจอ) |
| P2-R6 | tier Low ใช้ PointLight pool 3 ดวง (ต้องตั้งตอน boot เพราะเปลี่ยนจำนวนแสง = recompile) | fragment cost ลด ~20-30% | ไฟตะเกียงใกล้กันบางดวงไม่ติด |
| P2-R7 | Shadow map อัปเดตครึ่งความถี่บน tier Low (`shadowMap.autoUpdate = false` + `needsUpdate` ทุก 2 เฟรม) | ลด shadow pass ครึ่งหนึ่ง | เงาตามตัวละครช้า 1 เฟรม |
| P3-R8 | Instanced / VAT (vertex animation texture) skinned crowds สำหรับมอนธรรมดาที่ไกล > 30u | draw call มอนลดหลายเท่า | ต้องทำ asset pipeline ใหม่ — งานใหญ่ |
| P3-R9 | `antialias` เดิมปิดแล้ว 👍; พิจารณา FXAA แทน MSAA บน tier Low | — | ขอบภาพนุ่มต่างไปเล็กน้อย |

### 4.4 Assets

- 👍 มี `assets:optimize` (gltf-transform + meshoptimizer + sharp) และ `assets:prune:dry` อยู่แล้ว
- 🔲 P2-A1: ตรวจว่าทุก texture ใน `public/models` ผ่าน `assets:optimize` แล้ว (KTX2/Basis สำหรับ texture ใหญ่ → ลด VRAM บน iPad ได้มาก) — ต้องเพิ่ม `KTX2Loader` + transcoder ใน `assetLoader.ts`
- 🔲 P2-A2: preload expansion GLB ตามไบโอมถัดไป (ข้อ 3.2 T4)

### 4.5 Web3 / RPC

ตรวจแล้ว **ไม่มี RPC ในเกมลูปและไม่มี polling ตอนเล่นปกติ** (ดู 1.5) งานที่เหลือเป็นการลดภาระ RPC ฝั่ง server เล็กน้อย (W1, W2) ไม่กระทบความลื่นบนเครื่องผู้เล่น

**เรื่อง Web Worker:** ไม่แนะนำย้าย viem/wagmi ไป worker — call มีน้อยและ async อยู่แล้ว การย้ายจะทำให้ wallet connector (injected / WalletConnect ต้องอยู่ main thread) ซับซ้อนโดยไม่ได้ประโยชน์ งานที่**ควร**ย้ายไป worker ถ้าต้องการลด main thread ต่อ:

| งาน | ทำไมเหมาะกับ worker | สถานะ |
|---|---|---|
| สร้าง terrain chunk (height + normal 37×37) | pure function, ส่ง Float32Array กลับแบบ transferable | 🔲 P2-WK1 (ต้องให้ Heightmap ไม่ import `three` ใน path ที่ worker ใช้) |
| `JSON.stringify` + บีบอัด save | ใหญ่และไม่ต้องรอ | 🔲 P3-WK2 (localStorage ยังต้องเขียนจาก main thread) |
| A* pathfinding ของมอน (`pathfinding.ts`) | ถ้าเพิ่มจำนวนมอนตาม exploration doc | 🔲 P3 |

---

## 5. Execution roadmap

เรียงจากผลกระทบมากสุด ทุกข้อเป็น PR แยก ผ่าน build บน Vercel และรีวิวว่า gameplay ไม่เปลี่ยน

### P0 — ทำแล้ว (PR #6–#9 รอรีวิว)

| # | งาน | PR |
|---|---|---|
| P0-1 | Director ไม่เกิดใหม่ → จำนวนมอนคงที่ (exploration doc 5.2 / ขั้น 1) | #6 |
| P0-2 | `disposeEnemyMesh` คืน bone texture / material ที่ clone / elite ring / poise bar | #6 |
| P0-3 | Frame pacing 60 fps บนจอ 120 Hz+ | #7 |
| P0-4 | โลกพักการวาดตอนเปิด modal (~5 fps) | #7 |
| P0-5 | Graphics tier + Balanced เป็นค่าเริ่มต้นบน iPad/มือถือ | #7 |
| P0-6 | เลิกเซฟ sync ทุก kill / pickup / ขุด (ยังเซฟทันทีเมื่อได้ Mythic/Epic) + flush ตอน `pagehide` | #9 |
| P1-1 | `ParticlePool` (InstancedMesh SoA) | #8 |
| P1-2 | Geometry/material แชร์สำหรับกระสุน | #8 |
| P1-3 | ไม่ dispose template ที่แชร์ตอนเก็บ loot | #8 |
| P1-4 | Slash ribbon geometry cache + material pool | #8 |
| P1-5 | Exact height memo | #9 |
| P1-T | Perf HUD นับ draw call ถูก + CPU ms, tier, pixel ratio, มอน, geometry/texture | #7 |

### P1 — รอบที่ 2 (ทำแล้ว merge เข้า main แล้ว)

| # | งาน | PR |
|---|---|---|
| P1-E1 | Pool ร่างมอนต่อ EnemyType — respawn ไม่ clone rig ทั้งตัวอีก (`SkeletonUtils.clone` + chibi rig + material tint) | [#11](https://github.com/aphsx/kub-arcade-ai/pull/11) (ต่อจาก #6) |
| P1-G1 | Thermal guard — โหมด Auto ลด tier ทีละขั้นเมื่อเฟรมเกินงบต่อเนื่อง ~30 วิ | [#12](https://github.com/aphsx/kub-arcade-ai/pull/12) (ต่อจาก #7) |
| P1-C7 | สร้าง terrain chunk แบบแบ่งช่วง + prefetch วงนอก (เดิมข้ามขอบ chunk = สร้าง 3-5 chunk × ~18 ms ในเฟรมเดียว) | [#13](https://github.com/aphsx/kub-arcade-ai/pull/13) |
| P1-U1 | HUD ไม่ re-render ทั้งต้นตอนเดิน (ระยะเควสแยกเป็น component ที่ subscribe ตำแหน่งเอง) | [#14](https://github.com/aphsx/kub-arcade-ai/pull/14) |
| gameplay | บอสโซน 8 นาที / Abyssal Stalker 15 นาที (บันทึกใน save + นับถอยหลังบน Atlas) — PR gameplay แยก | [#15](https://github.com/aphsx/kub-arcade-ai/pull/15) (ต่อจาก #11) |

PR #6–#15 merge เข้า `main` ครบแล้ว

### P2 — micro / ต่อยอด

C3/C4 spatial hash สำหรับมอน · U2 coalesce emit · M7 DOM pool ของ damage text · R5a/b เงา · R6 light pool tier Low · W1 รวม getLogs · drop geo/mat แชร์ · quarks burst pool · KTX2 · worker สำหรับ terrain chunk · cache `getSpawnHost`/`getLootHost` · LightBudget ไม่สร้าง object candidate ทุก 100 ms (`LightBudgetManager.ts:136`)

### P3 — งานใหญ่ (ทำเมื่อจำเป็น)

VAT/instanced crowds · save ใน worker · A* ใน worker

---

## 6. วิธีวัดผล

### 6.1 Perf HUD (Settings → Show Perf Stats)

| ค่า | ความหมาย | เป้า |
|---|---|---|
| FPS / avg | ระยะห่างระหว่างเฟรมที่เรนเดอร์จริง | 60 / ≤ 17 ms บน Mac, ≤ 22 ms บน iPad (exploration doc 1.2) |
| spike | เฟรมยาวสุดใน 2 วิ | ≤ 33 ms ตอนฆ่า/เก็บของ |
| cpu | เวลา main thread ต่อเฟรม (sim + ส่งคำสั่งเรนเดอร์) | ≤ 8 ms iPad |
| calls | draw call ทั้งเฟรม (scene + shadow + composite) | ติดตามก่อน/หลัง; ไม่พุ่งตอนสู้ |
| tier ×ratio 1/N | tier, pixel ratio ตอนนี้, ตัวหาร refresh | iPad: `balanced ×1.25`; Mac 120 Hz: `1/2` |
| mobs v/a | มอนที่มองเห็น / มีชีวิตทั้งโลก | alive คงที่ ~380–420 หลังเล่น 30 นาที (เดิมโตขึ้นเรื่อยๆ) |
| geo / tex | จำนวน geometry / texture บน GPU | ขึ้นตอนโหลด แล้ว**คงที่** ตลอดเซสชัน |

### 6.2 Soak test (ทดสอบความร้อน) — ต้องทำบน iPad จริง

ตาม exploration doc 8.3: วิ่งสำรวจ Z3 ต่อเนื่อง 15 นาที + อยู่ Z8 5 นาที จด HUD ทุก 1 นาที (fps, cpu, ratio, mobs, geo/tex) แล้วเปิด Inventory ค้าง 2 นาทีดูว่าเครื่องเย็นลง เทียบ `main` กับ branch ที่ merge ครบ

### 6.3 ยืนยันว่า gameplay ไม่เปลี่ยน

- Height memo: ค่าเท่ากันทุกบิต (ทดสอบ 80k จุดแล้ว 0 mismatch)
- เทสต์ replay ที่แนะนำ (🔲): ล็อก `Math.random` ด้วย seed + บันทึก input 2 นาที แล้วเทียบ HP/XP/kill order/ตำแหน่งผู้เล่นระหว่าง `main` กับ branch — ใช้ก่อน merge งาน P2 ที่แตะลำดับการวนมอน (spatial hash)

---

## 7. สิ่งที่ตั้งใจไม่ทำ และเหตุผล

| ข้อเสนอ | เหตุผลที่ไม่ทำ |
|---|---|
| รื้อทั้งเกมเป็น ECS | เสี่ยงต่อ gameplay 100% และต้องเขียนใหม่ ~65k บรรทัด; ผลด้านความเร็วได้จากข้อ 2.1 ได้เกือบทั้งหมดโดยไม่รื้อ |
| Unload/reload terrain chunk ที่ไกล | โลกจำกัดขนาด (~8 MB ทั้งโลก) การสร้างใหม่แพงกว่าเก็บไว้ |
| ย้าย RPC ไป Web Worker | ไม่มี RPC ในเกมลูป และ wallet connector ต้องอยู่ main thread |
| จำกัดจำนวนมอนแสดงผลบน iPad (24 ตัวตาม exploration doc 8.1) ในรอบนี้ | เปลี่ยนสิ่งที่ผู้เล่นเห็น — ให้ทำพร้อมระบบ "เงาในหมอก" ของ exploration doc ขั้น 3 ตามที่ออกแบบไว้ |
| Fixed-timestep simulation | dt-based ตอนนี้ให้ผลเหมือนเดิม; เปลี่ยนแล้ว feel ของ combat จะต่าง |
