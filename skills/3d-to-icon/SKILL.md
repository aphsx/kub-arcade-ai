---
name: 3d-to-icon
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

## Step 0: HARD STOP — Mandatory Pre-Flight Questions

**HARD STOP:** Before writing or editing any code, **STOP** and ask the user these three brief, independent design choices using an interactive multiple-choice tool if available; otherwise present a concise numbered list — **unless** the user explicitly asks for defaults.

- **Multilingual Rule:** Always ask Step 0 questions in the **user's language**.
- **Concrete Examples Only:** Never ask vague/abstract labels — always include concrete visual references and examples:

1. **Lighting & Color Look (`mode`):**
   - **`'faithful'`** — *Example: e-commerce 3D viewer / realistic RPG (Diablo, Elden Ring).* Neutral studio lighting, original colors/textures, closest to the raw 3D model.
   - **`'stylized-icon'`** — *Example: World of Warcraft / Hearthstone / stylized fantasy RPG.* Punchy 3-point lighting with boosted saturation & contrast (`sat 1.35`, `con 1.14`).
   - **`'glossy-toy'`** — *Example: Brawl Stars / Roblox Simulator / casual arcade.* High-key sculpted candy-plastic lighting (`sat 1.48`, `con 1.12`, `bri 1.08`, warm-bounce `HemisphereLight(0xffffff, 0xff9e5e, 1.45)`, `metalness <= 0.2`, `roughness 0.25–0.30`, self-colored `emissiveIntensity: 0.16`, zero grey/black mud).
2. **Outline & Shadow Style (`outlineStyle` — independent of lighting):**
   - **`'none'`** — *Example: clean borderless 3D render.* Strictly zero outline and zero drop shadow.
   - **`'ink'`** — *Example: comic / RPG inventory sprite.* Medium `#161820` cartoon ink outline (`~4.5px`) + hard offset drop shadow.
   - **`'sticker'`** — *Example: die-cut vinyl sticker badge.* Thick `#16102B` dark-indigo contour (`~6.8%` of size, multi-ring) + soft blurred outer drop shadow.
3. **Output Pass Depth (`passDepth`) — Strict Output Fidelity:**
   - **Pass 1:** Transparent auto-framed 3D cutout ONLY (no outline, no card background).
   - **Pass 2:** Transparent cutout + chosen `outlineStyle` & shadow ONLY (no card background — best for React/CSS inventory slots).
   - **Pass 3:** Full composited icon card WITH background (rarity gradient + optional sunburst rays + card border + sparkle — best for NFT metadata, tooltips, or share cards).

**STRICT OUTPUT FIDELITY:** Only render a background card if the user chose **Pass 3**, and only render an outline if the user chose **`ink`** or **`sticker`**. Never leak unwanted borders or backgrounds into the output.

Proceed only after the user confirms their choices (or asks for defaults).

---

## Step 1: Core Non-Negotiable Constraints

1. **Single Shared Offscreen Renderer:** Never create `new THREE.WebGLRenderer()` per icon or React card. Route all bakes through one lazy-initialized `SharedOffscreenRenderer` sequential promise queue.
2. **Idle Context Disposal:** Dispose the renderer and call `gl.getExtension('WEBGL_lose_context')?.loseContext()` after `6000ms` idle so Safari/mobile browsers never hit the ~16 WebGL context limit.
3. **Multi-Pass Separation (Bake 3D Once, Reuse Anywhere):** Separate WebGL rendering (**Pass 1**) from Canvas2D styling (**Pass 2**) and card framing (**Pass 3**). Cache Pass 1 cutouts in memory so swapping rarity cards runs purely in Canvas2D with **0 extra WebGL calls**.
4. **Versioned IndexedDB Persistence:** Key entries by the canonical key `v{cacheVersion}:{mode}:{outlineStyle}:p{passDepth}:{size}:{id}:{variantKey ?? 'default'}` with silent `try/catch` fallbacks for SSR, private/incognito mode, and quota errors.
5. **Strict Memory Hygiene:** Clone the source `Object3D` cleanly (`cloneForBake`), render, copy pixels to 2D canvas, and dispose cloned geometries/materials in `finally` so the caller's live asset is never mutated and GPU memory stays flat.

---

## Step 2: Architecture & Implementation Workflow

```text
bakeIcon(id, sourceObject, options)
  ├─► In-Memory Map Hit? ──────────────────────────────────────────────────────► return DataURL
  ├─► IndexedDB Hit (`v{ver}:{mode}:{outline}:p{depth}:{size}:{id}:{var}`)? ──► warm memory ─► return DataURL
  ├─► Pass 1 Cutout Hit? (same 3D id, new outline/card style)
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

- [ ] Asked Step 0 (`mode`, `outlineStyle`, and `passDepth`) in the user's language before writing or editing any code.
- [ ] Baking 50+ icons creates only **1** `WebGLRenderer` and disposes + triggers `WEBGL_lose_context` after idle timeout.
- [ ] `renderer.info.memory.geometries` and `textures` stay flat across repeated bakes; caller's source `Object3D` is uncorrupted.
- [ ] Models crop tightly (`alpha > alphaThreshold`) to `fillRatio` without clipping outlines or shadows.
- [ ] Swapping rarity backgrounds (`variantKey`) reuses Pass 1 with **0** extra WebGL calls.
- [ ] Reloading serves cached icons from IndexedDB with zero WebGL startup.
- [ ] Canonical cache key (`v{cacheVersion}:{mode}:{outlineStyle}:p{passDepth}:{size}:{id}:{variantKey ?? 'default'}`) cleanly separates every visual configuration and invalidates stale entries on `cacheVersion` bump.
