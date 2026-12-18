---
name: stud-game-item-ui
description: Design and implement a tactile, high-contrast "Stud UI" game interface with unified 2D + 3D item icons, rarity cards, item inspectors, native modal frames, and single-context WebGL 3D-to-2D cartoon-ink icon baking in React, Tailwind CSS, and Three.js. Use when building RPG/arcade HUDs, inventory grids, crafting/forge modals, item cards, rarity tooltips, or runtime 3D weapon/item icon generators.
---

# Stud Game & Hybrid 2D/3D Item UI System

A clean-room design system and rendering architecture for tactile, toy-arcade ("Stud UI") web games built with **React + Tailwind CSS + Three.js**. It unifies 2D vector icons and 3D `.glb` models into a single cohesive cartoon-ink visual language without WebGL context leaks or third-party raster asset dependencies.

## Reference Files in This Pack

Read these when implementing the corresponding layer:
- [stud-ui-tokens.css](references/stud-ui-tokens.css) — Complete copy-paste CSS tokens, pure-CSS procedural stud pattern (zero image assets), 8-way text strokes, chunky buttons, modal frames, and gauge bars.
- [icon-baker-pipeline.ts](references/icon-baker-pipeline.ts) — Single-context offscreen `WebGLRenderer` queue, `Box3` auto-framing studio stage, Canvas2D tight-crop + cartoon-ink outline stylizer, and failure-safe IndexedDB cache.

---

## 1. Visual Design Rules (Non-Negotiable)

Follow these rules across every HUD bar, modal, button, and item card:

1. **Thick Ink Borders & Hard Shadows:**
   - Primary ink color is `#161820`.
   - Containers use `border-[3px] border-[#161820]` (modals: `border-4`) and hard bottom drop shadows (`shadow-[0_3px_0_#161820]` or `0 4px 0 #161820`), never soft blurry SaaS shadows.
2. **2-Stop Vertical Gradients + Dual Inner Bevel:**
   - Every interactive surface (`.stud-card`, `.stud-btn`, `.rpg-frame`) combines a 2-stop vertical gradient with:
     - Top highlight: `inset 0 2px 0 rgba(255, 255, 255, 0.32)`
     - Bottom shade: `inset 0 -4px 0 rgba(0, 0, 0, 0.28)`
   - Recessed wells (`.rpg-slot`, `.rpg-bar-track`) invert the bevel: `inset 0 3px 6px rgba(0, 0, 0, 0.45)`.
3. **Typography & Contrast:**
   - Titles/labels: rounded display font (`.font-display`, e.g., Fredoka) + `.stud-text-stroke` or `.stud-text-stroke-sm` so white text stays legible over bright rarity gradients.
   - Numbers/stats/prices: monospace with `font-variant-numeric: tabular-nums` (`.font-mono-code`).
   - Hotkeys: `.keycap` badge pinned to top-right corners.
4. **Zero Raw Emojis in Controls:**
   - Use `lucide-react` (or crisp monochrome SVG) icons in white with `drop-shadow-[0_2px_0_#161820]`. Never put raw OS emojis (`🔥`, `⚔️`, `⚠️`) inside buttons, HUD bars, or modal headers.
5. **HUD Anti-Overlap Layout:**
   - Stack all bottom-center bars (resource bar, quick strip, main hotbar dock) inside a single `flex-col items-center gap-1.5` container so dynamic bars never collide across screen sizes.

---

## 2. Rarity Tier System (5 Tiers + Rainbow Mythic)

Use these exact high-contrast gradients for item tiles, recipe cards, and inspector headers:

| Tier | Label | Primary Hex | Card Gradient (`studBg`) | Badge Bg | Special |
|---|---|---|---|---|---|
| `common` | Common | `#1e90ff` | `linear-gradient(180deg, #2ca4ff 0%, #006be6 100%)` | `#0056bd` | — |
| `uncommon` | Masterwork | `#2be33e` | `linear-gradient(180deg, #3df24c 0%, #12ab22 100%)` | `#0c8218` | — |
| `rare` | Rare | `#ff9519` | `linear-gradient(180deg, #ffa629 0%, #e06200 100%)` | `#b84b00` | — |
| `epic` | Epic | `#9d40ff` | `linear-gradient(180deg, #a64dff 0%, #6818cc 100%)` | `#4c0f99` | Optional radial burst |
| `mythic` | Mythic | `#ffd000` | `linear-gradient(115deg, #ff2952 0%, #ff8f00 18%, #ffe600 36%, #2be33e 55%, #1e90ff 76%, #9b3dff 94%)` | `#ff1f57` | Radial burst + gold ring |

---

## 3. Unified 2D + 3D Item Icon Architecture

Never mix raw unstyled 3D renders with flat 2D icons. Both pipelines must output the same bold `#161820` ink-outlined silhouette with a hard bottom shadow.

### A. 3D Models (`.glb`/`.gltf`) → Runtime Stylized 2D Icons
Use the pipeline in [references/icon-baker-pipeline.ts](references/icon-baker-pipeline.ts):

1. **Single Shared Offscreen `WebGLRenderer` (Critical):**
   - Never create a `WebGLRenderer` per item card. Route all icon/portrait bakes through a single sequential promise queue (`enqueueOffscreenRender`).
   - Schedule automatic idle cleanup (`dispose()` + `forceContextLoss()`) after `6000ms` of inactivity so browsers never hit the 16-context WebGL limit.
2. **Studio Framing & Lighting:**
   - Auto-frame any mesh via `THREE.Box3().setFromObject(root)`: `dist = Math.max(size.x, size.y, size.z, 0.2) * 1.65`, camera at `center + (0.42, 0.28, 0.96) * dist`, dynamic `near = max(0.02, dist / 40)`, `far = dist * 12`.
   - 3-point cartoon lighting: Key (`#ffffff`, 2.7), Cool Fill (`#c4dcff`, 1.25), Warm Rim (`#fff1c2`, 1.8), Ambient (`#ffffff`, 1.35), with `SRGBColorSpace` + `ACESFilmicToneMapping` (`exposure: 1.22`).
3. **Canvas2D Cartoon-Ink Post-Process (`stylizeBakedIcon`):**
   - Scan alpha pixels (`a > 14`) to find the tight visible bounding box; scale to fill ~82% of the output tile leaving room for outline + shadow.
   - Draw the cropped 3D sprite with `ctx.filter = 'saturate(1.38) contrast(1.16) brightness(1.08)'`.
   - Extract a solid `#161820` silhouette mask via `globalCompositeOperation = 'source-in'`.
   - Composite onto output canvas in order:
     1. Hard bottom drop shadow (`globalAlpha = 0.65`, offset `y = outlineRadius + 3.5`).
     2. Two concentric rings of silhouette stamps (`20` steps at `r = 5.5px`, `12` steps at `r = 2.86px`) for a smooth, crisp cartoon ink stroke.
     3. Vivid 3D sprite on top.
4. **Versioned IndexedDB Cache + Non-Blocking Batches:**
   - Key format: `${ICON_CACHE_VER}:${templateId}`. Bump `ICON_CACHE_VER` whenever 3D models or lighting change.
   - Hydrate all cached icons in one batch (`getCachedMany`), then GPU-bake remaining items in slices of `4` yielded via `setTimeout(0)`.
   - Always call `disposeObjectResources(root)` after each bake so GPU memory stays flat.

### B. Unified `<ItemIcon />` Component (2D + 3D Resolution)
Resolve icon sources in strict priority order:
1. Explicit 2D art override (e.g., bespoke SVG/WebP consumables & materials)
2. Freshly baked 3D DataURL from memory/IndexedDB cache (`getBakedIconUrl(templateId)`)
3. Fallback `lucide-react` icon (white + `#161820` drop shadow)

Apply `style={{ filter: 'drop-shadow(0 3px 0 rgba(22,24,32,0.55))' }}` on the rendered `<img>` and render a subtle CSS radial starburst behind `epic` / `mythic` items (`showBurst`).

### C. Live 3D Character / Item Preview Inside Modals
When embedding a live interactive 3D preview (e.g., Inventory character doll or Item inspect turntable):
- Mount `WebGLRenderer` on modal open; **always call `dispose()` in the `useEffect` cleanup on close**.
- Support live equipment/item swaps (`updateEquipment`) **without resetting the user's drag rotation**.
- Use a procedural `CanvasTexture` glowing rune ring pedestal (zero external texture files).

---

## 4. Item Tile, Inspector & Modal Anatomy

### A. Item Tile (Inventory Grid / Equip Slot / Crafting Recipe / Market Card)
Every item tile uses `.stud-card` with `style={{ background: rarity.studBg }}` + `.stud-bg-pattern` overlay (`opacity-25`). Keep corner metadata strictly separated so badges never overlap:

```text
+-----------------------------------+
| [TL: Tradable dot / Lock] [TR: +15]|
|                                   |
|           <ItemIcon />            |
|        (optional item name        |
|         when tile height >= 2)    |
|                                   |
| [BL: ★★★ / Class]   [BR: x99/2x2] |
+-----------------------------------+
```
- **Selected state:** `ring-2 ring-[#ffe600] z-20`.
- **Hover state:** `hover:brightness-110`.
- **Enhancement badge (`+N`):** `bg-[#ffd624] border-2 border-[#161820] font-mono-code text-[8.5px] font-extrabold stud-text-stroke-sm`.

### B. Item Inspector / Detail Panel
Structure the inspector top-to-bottom for instant scannability:
1. **Header Strip:** Large `ItemIcon` inside a rarity `.stud-card` frame (`56×56px`) + Item Name (`.font-display .stud-text-stroke-sm`) + Rarity pill + Archetype / Mastery pills (e.g., `Mastery +25%`).
2. **Stat Comparison Row (`StatDeltaPill`):** Dark recessed pill (`bg-[#222631] border-2 border-[#161820] shadow-[0_2px_0_#161820]`) showing `LABEL VALUE` + green `(+delta)` or pink `(-delta)` compared to currently equipped gear.
3. **Affix / Socket / Set Block:** Recessed `.rpg-slot` panel listing rolled affixes (color-coded by tier), socketed cards, or set thresholds.
4. **Action Footer:** Color-coded `.stud-btn-*` row (Primary action: `.stud-btn-green` / `.stud-btn-gold`; Secondary: `.stud-btn-blue`; Destructive: `.stud-btn-pink`).

### C. Native `<dialog>` `ModalFrame` + Top-Layer Portal Rule
- Build modals on native `<dialog className="rpg-dialog">` with `dialog.showModal()` and fixed height `h-[min(82vh,calc(100dvh-1.5rem))]` so content scrolls internally without shifting layout.
- Include a pointerdown/pointerup outside-click fallback for Safari (where `closedby="any"` may not be supported).
- **Critical Gotcha for Drag-and-Drop / Floating Tooltips:** Anything rendered via `createPortal(..., document.body)` appears **behind** an open `<dialog>` top-layer! Always portal drag ghosts and tooltips into `dialogRef.current` instead of `document.body`.

---

## 5. Implementation & Verification Checklist

Before finishing any UI built with this skill, verify:
- [ ] **Zero raw emojis** in HUD buttons, headers, badges, or modal controls.
- [ ] **Pure CSS / SVG self-contained** — no broken image URLs; `.stud-bg-pattern` renders cleanly with CSS gradients.
- [ ] **Single WebGL context** for all 3D icon bakes; verify `renderer.info.memory.geometries` does not grow across 20+ baked items.
- [ ] **IndexedDB cache works** — second page load hydrates icons in `< 50ms` without re-invoking WebGL; incognito/SSR degrades silently.
- [ ] **Dialog top-layer check** — drag ghosts and tooltips render *above* `<dialog>` modals on both Chrome and Safari.
- [ ] **Contrast check** — all text over bright gradients (`Common` blue, `Uncommon` green, `Mythic` rainbow) uses `.stud-text-stroke-sm` or sits inside a `#161820`/`#222631` pill.
