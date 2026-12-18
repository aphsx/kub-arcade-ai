---
name: threejs-3d-to-2d-stylized-icon-baker
description: Build a runtime 3D-to-2D icon baker for Three.js and React Three Fiber apps that turns .glb/.gltf 3D models into crisp 2D inventory icons, item portraits, and UI thumbnails using a single shared offscreen WebGLRenderer, multi-pass Canvas2D compositing (tight alpha crop, cartoon ink outline, drop shadow, rarity card frames), and versioned IndexedDB caching—without hitting browser WebGL context limits.
---

# Three.js 3D-to-2D Stylized Icon Baker

Runtime pipeline that turns any Three.js / React Three Fiber `Object3D` (`.glb`/`.gltf` weapons, props, items, characters) into crisp 2D PNG DataURLs using **one** shared offscreen WebGL context, **multi-pass Canvas2D compositing**, and **versioned IndexedDB persistence**.

## Pack Files (Progressive Disclosure)

Load only what you need for the user's project:
- [references/iconBaker.ts](references/iconBaker.ts) — Core Three.js + Canvas2D + IndexedDB module (`SharedOffscreenRenderer`, `renderPass1Cutout`, `compositeMultiPassIcon`, `RARITY_PRESETS`, `bakeIcon`).
- [references/useBakedIcon.ts](references/useBakedIcon.ts) — Drop-in React / Next.js hook (StrictMode & SSR safe).
- [demo-knife.html](demo-knife.html) — Standalone browser demo (procedural 3D dagger + Pass 1/2/3 + 5 rarity cards).

---

## Step 0: Mandatory Pre-Flight Questions (Ask Before Coding)

**STOP — before writing or modifying any code, ask the user these three brief, independent design choices:**

1. **Lighting & Color Look (`mode`):**
   - **`'faithful'`** — Neutral studio lighting, original colors/textures (closest to the real 3D model).
   - **`'stylized-icon'`** — Punchy 3-point RPG lighting with boosted saturation & contrast.
   - **`'glossy-toy'`** — Bright, hyper-vibrant, candy-glossy toy/arcade lighting & shading (high saturation + warm rim glow, zero dark mud).
2. **Outline & Shadow Style (`outlineStyle` — independent of lighting):**
   - **`'none'`** — No outline (clean cutout).
   - **`'ink'`** — Medium cartoon ink outline (`~4.5px`, `#161820`) + hard offset drop shadow.
   - **`'sticker'`** — Ultra-thick die-cut vinyl sticker outline (`~8.2%` of size, `#16102b`, 3 concentric rings) + soft blurred outer drop shadow.
3. **Output Pass Depth (`passDepth`):**
   - **Pass 1:** Transparent auto-framed 3D cutout only.
   - **Pass 2:** Cutout + chosen `outlineStyle` & shadow (transparent background — best for inventory/UI slots).
   - **Pass 3:** Full composited icon card (gradient background, optional sunburst rays, card border, top-left sparkle — best for NFT metadata, tooltips, or share cards).

Proceed only after the user confirms their choices (or asks for defaults).

---

## Step 1: Core Non-Negotiable Constraints

1. **Single Shared Offscreen Renderer:** Never create `new THREE.WebGLRenderer()` per icon or React card. Route all bakes through one lazy-initialized `SharedOffscreenRenderer` sequential promise queue.
2. **Idle Context Disposal:** Dispose the renderer and call `gl.getExtension('WEBGL_lose_context')?.loseContext()` after `6000ms` idle so Safari/mobile browsers never hit the ~16 WebGL context limit.
3. **Multi-Pass Separation (Bake 3D Once, Reuse Anywhere):** Separate WebGL rendering (**Pass 1**) from Canvas2D styling (**Pass 2**) and card framing (**Pass 3**). Cache Pass 1 cutouts in memory so swapping rarity cards runs purely in Canvas2D with **0 extra WebGL calls**.
4. **Versioned IndexedDB Persistence:** Key entries by `v{cacheVersion}:{mode}:{id}` (plus optional `:variantKey`) with silent `try/catch` fallbacks for SSR, private/incognito mode, and quota errors.
5. **Strict Memory Hygiene:** Clone the source `Object3D` cleanly (`cloneForBake`), render, copy pixels to 2D canvas, and dispose cloned geometries/materials in `finally` so the caller's live asset is never mutated and GPU memory stays flat.

---

## Step 2: Architecture & Implementation Workflow

```text
bakeIcon(id, sourceObject, options)
  ├─► In-Memory Map Hit? ─────────────────────────────► return DataURL
  ├─► IndexedDB Hit (`v{ver}:{mode}:{id}`)? ─────────► warm memory ─► return DataURL
  ├─► Pass 1 Cutout Hit? (same 3D id, new card style)
  │     └─ (miss) ─► SharedOffscreenRenderer Queue (1 WebGL context)
  │                    └─► Box3 Auto-Frame + Mode Lighting ─► 2D Canvas + Dispose ─► 6s Idle Loss
  ├─► Pass 2 (Canvas2D): Tight Alpha Crop -> Saturation/Contrast -> Drop Shadow -> 16-Step Ink Outline
  ├─► Pass 3 (Canvas2D): Rounded Gradient Card -> Sunburst Rays -> Top-Left Sparkle -> Border
  └─► Write Memory + IndexedDB ───────────────────────► return PNG DataURL
```

1. Copy [references/iconBaker.ts](references/iconBaker.ts) into the project's graphics/assets folder (depends only on `three`).
2. If the project uses React or Next.js, also copy [references/useBakedIcon.ts](references/useBakedIcon.ts).
3. Wire `bakeIcon()` with the user's chosen `mode` and `passDepth`:
   - For **inventory grids / dynamic UI cards**, default to `passDepth: 2` (transparent PNG) so CSS/React handles rarity backgrounds, badges, and hover rings.
   - For **standalone cards / NFTs / share previews**, use `passDepth: 3` with `RARITY_PRESETS` and a `variantKey` (e.g., `'legendary'`).
4. When baking a catalog of 20+ items on startup, hydrate IndexedDB first and bake remaining items sequentially in small batches (e.g., 4 per `setTimeout(0)` tick) so the main thread never freezes.

---

## Rarity Preset Reference (Pass 3)

| Preset | `bgGradient` (`[top, bottom]`) | `cardBorderColor` | `bgSunburst` | `addSparkle` |
|---|---|---|---|---|
| **Common** | `['#5c6b7a', '#353f4b']` | `#1e242c` | `false` | `false` |
| **Uncommon** | `['#34d399', '#059669']` | `#064e3b` | `false` | `false` |
| **Rare** | `['#38bdf8', '#0284c7']` | `#0c4a6e` | `true` | `false` |
| **Epic** | `['#a855f7', '#6b21a8']` | `#3b0764` | `true` | `true` |
| **Legendary** | `['#fbbf24', '#d97706']` | `#78350f` | `true` | `true` |

---

## Common Footguns & Fixes

| Symptom | Root Cause | Fix |
|---|---|---|
| Main 3D canvas goes black after opening inventory | Too many `WebGLRenderer` instances (>16 contexts) | Route every preview/icon through `sharedIconRenderer` + 6s idle `loseContext()` |
| Baked icons look dark/washed out | Missing sRGB output or tone mapping | Keep `outputColorSpace = THREE.SRGBColorSpace` and `ACESFilmicToneMapping` |
| Live 3D weapon disappears after baking its icon | Disposing shallow-cloned geometry/material | Always use `cloneForBake()` before `disposeBakedTree()` |
| White/broken frame in Safari | `canvas.toDataURL('image/webp')` unsupported in older WebKit | Always export `outCanvas.toDataURL('image/png')` at runtime |
| Infinite re-bake loop in React | Passing fresh inline `options` object to `useEffect` | Depend on primitive option fields (see [references/useBakedIcon.ts](references/useBakedIcon.ts)) |

---

## Step 3: Verification Checklist

- [ ] Asked Step 0 (Visual Style Mode & Output Pass Depth) before coding.
- [ ] Baking 50+ icons creates only **1** `WebGLRenderer` and disposes + triggers `WEBGL_lose_context` after idle timeout.
- [ ] `renderer.info.memory.geometries` and `textures` stay flat across repeated bakes; caller's source `Object3D` is uncorrupted.
- [ ] Models crop tightly (`alpha > alphaThreshold`) to `fillRatio` without clipping outlines or shadows.
- [ ] Swapping rarity backgrounds (`variantKey`) reuses Pass 1 with **0** extra WebGL calls.
- [ ] Reloading serves cached icons from IndexedDB with zero WebGL startup.
- [ ] Bumping `cacheVersion` or switching `mode` cleanly invalidates stale entries.
