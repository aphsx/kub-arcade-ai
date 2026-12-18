---
name: threejs-3d-to-2d-stylized-icon-baker
description: Build a runtime 3D-to-2D icon baker for Three.js and React Three Fiber apps that turns .glb/.gltf 3D models into crisp 2D inventory icons, item portraits, and UI thumbnails using a single shared offscreen WebGLRenderer, multi-pass Canvas2D compositing (tight alpha crop, cartoon ink outline, drop shadow, rarity card frames), and versioned IndexedDB caching—without hitting browser WebGL context limits.
---

# Three.js 3D-to-2D Stylized Icon Baker

A clean-room, production-ready pipeline for baking Three.js / React Three Fiber `Object3D` meshes into crisp 2D PNG DataURLs at runtime. Uses **one** shared offscreen WebGL context, **multi-pass Canvas2D compositing**, and **versioned IndexedDB persistence**.

## Pack Contents

- [references/iconBaker.ts](references/iconBaker.ts) — Complete, copy-pasteable TypeScript implementation (`SharedOffscreenRenderer`, `renderPass1Cutout`, `compositeMultiPassIcon`, IndexedDB helpers, `RARITY_PRESETS`, and `bakeIcon`). Read this before generating code.
- [demo-knife.html](demo-knife.html) — Self-contained interactive demo (procedural 3D dagger + live turntable + Pass 1/2/3 comparison + 5 rarity cards reusing 1 WebGL bake).
- [assets/knife-legendary-showcase.png](assets/knife-legendary-showcase.png) — 512×512 Pass 3 Legendary card showcase preview.
- [assets/knife-cutout-pass2.png](assets/knife-cutout-pass2.png) — 256×256 Pass 2 transparent ink-outlined cutout example.

---

## Step 0: Mandatory Pre-Flight Questions (Ask Before Coding)

**STOP — before writing or modifying any code, always ask the user these two brief questions:**

1. **Visual Style Mode:**
   - **Option 1 — Faithful 3D Mode (`'faithful'`):** Neutral studio lighting, original colors/textures, minimal or no outline, transparent background.
   - **Option 2 — Stylized Game Icon Mode (`'stylized-icon'`):** Punchy 3-point lighting, boosted saturation/contrast, bold dark ink outline, hard offset drop shadow, optional glossy rounded card background with sunburst rays, rarity border, and top-left sparkle.
2. **Output Pass Depth:**
   - **Pass 1 only:** Transparent auto-framed 3D cutout.
   - **Pass 2:** Tight-cropped cutout with ink outline + drop shadow (transparent background).
   - **Pass 3:** Full composited icon card (gradient background, optional sunburst rays, border frame, sparkle).

Proceed only after the user confirms both choices (or requests defaults).

---

## Core Non-Negotiable Constraints

1. **Single Shared Offscreen Renderer:** Never create `new THREE.WebGLRenderer()` per icon or React card. Route all offscreen renders through **one** lazy-initialized `SharedOffscreenRenderer` with a sequential promise queue.
2. **Idle Context Disposal:** Dispose the renderer and call `gl.getExtension('WEBGL_lose_context')?.loseContext()` after an idle timeout (default `6000ms`) so mobile/Safari browsers never hit the ~16 WebGL context limit.
3. **Multi-Pass Separation (Bake 3D Once, Reuse Anywhere):** Keep WebGL rendering (**Pass 1**) separate from Canvas2D styling (**Pass 2**) and card framing (**Pass 3**). Cache Pass 1 cutouts in memory so swapping rarity backgrounds runs purely in Canvas2D without re-initializing WebGL.
4. **Versioned IndexedDB Persistence:** Key entries by `v{cacheVersion}:{mode}:{id}` (plus optional `:variantKey`) with silent `try/catch` fallbacks for SSR, private/incognito mode, and quota errors.
5. **Strict Memory Hygiene:** Clone the source `Object3D` cleanly (`cloneForBake`), remove it from the temporary scene, and dispose every cloned geometry/material in a `finally` block right after copying pixels to 2D canvas.

---

## Architecture & Data Flow

```text
bakeIcon(id, sourceObject, options)
   │
   ├─► 1. In-Memory Map Hit? ───────────────────────────────► return DataURL
   │
   ├─► 2. IndexedDB Hit (`v{cacheVersion}:{mode}:{id}`)? ──► warm memory ─► return DataURL
   │
   ├─► 3. Pass 1 Cutout Cache Hit? (same 3D model, new card style)
   │        │
   │        └─ (miss) ─► Sequential SharedOffscreenRenderer Queue (1 WebGL context)
   │                        └─► Pass 1: Box3 Auto-Frame + Mode Lighting + WebGL Render
   │                                    └─► Copy to 2D Canvas + Dispose Cloned 3D Resources
   │                                    └─► Schedule 6000ms Idle WEBGL_lose_context
   │
   ├─► 4. Pass 2 (Canvas2D): Tight Alpha Crop -> Saturation/Contrast -> Drop Shadow -> 16-Step Ink Outline
   │
   ├─► 5. Pass 3 (Canvas2D, optional): Rounded Card BG -> Sunburst Rays -> Top-Left Sparkle -> Card Border
   │
   └─► 6. Write to In-Memory Map + IndexedDB ───────────────► return PNG DataURL
```

---

## Quick-Start Usage

Copy [references/iconBaker.ts](references/iconBaker.ts) into your project (requires only `three`), then call `bakeIcon()`:

```ts
import { bakeIcon, RARITY_PRESETS } from './iconBaker'

// 1. Faithful 3D transparent cutout (Pass 1)
const faithfulUrl = await bakeIcon('dagger_01', gltf.scene, {
  mode: 'faithful',
  passDepth: 1,
  size: 128,
})

// 2. Stylized outlined cutout on transparent background (Pass 2)
const outlinedUrl = await bakeIcon('dagger_01', gltf.scene, {
  mode: 'stylized-icon',
  passDepth: 2,
  size: 128,
  outlineColor: '#161820',
  outlineRadius: 4.5,
})

// 3. Full stylized rarity icon card (Pass 3 — reuses Pass 1 with 0 extra WebGL calls!)
const legendaryCardUrl = await bakeIcon('dagger_01', gltf.scene, {
  mode: 'stylized-icon',
  passDepth: 3,
  size: 160,
  variantKey: 'legendary',
  ...RARITY_PRESETS.legendary,
})
```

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

## Verification Checklist

- [ ] Asked Step 0 (Visual Style Mode & Output Pass Depth) before writing code.
- [ ] Baking 50+ icons creates only **1** `WebGLRenderer` and disposes + triggers `WEBGL_lose_context` after idle timeout.
- [ ] `renderer.info.memory.geometries` and `textures` stay flat across repeated bakes; caller's source `Object3D` is never mutated.
- [ ] Transparent models crop tightly (`alpha > alphaThreshold`) to `fillRatio` without clipping outlines/shadows.
- [ ] Swapping rarity backgrounds (`variantKey`) reuses Pass 1 without re-initializing WebGL.
- [ ] Reloading serves cached icons from IndexedDB with zero WebGL startup.
- [ ] Bumping `cacheVersion` or switching `mode` cleanly separates/invalidates stale entries.
