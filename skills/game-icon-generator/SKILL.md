---
name: game-icon-generator
description: Generate production-ready game and app item icons from a simple item name or brief (e.g. "Iron Sword", "Health Potion", "Wooden Shield"). Guides style selection across 4 art styles and 3 clean output modes (transparent, outline, card), enforces strict subject fidelity and consistent framing, and exports halo-free WebP/PNG icons via an included Node + sharp pipeline.
---

# Game Icon Generator (Text-to-Icon Pipeline)

Turn any item name or brief (e.g., *"Iron Sword"*, *"Health Potion"*, *"Wooden Shield"*) into a production-ready `.webp` or `.png` icon with consistent framing, art direction, and zero white-halo artifacts — **no 3D model required**.

## Pack Files (Progressive Disclosure)

- [references/prompt-recipes.md](references/prompt-recipes.md) — Deterministic prompt templates for all 4 art styles, framing angles, and strict subject/output fidelity rules. Read before crafting the generation prompt.
- [references/extractIcon.mjs](references/extractIcon.mjs) — Node + `sharp` CLI processor for highlight-safe 4-corner flood-fill transparency, tight cropping, deterministic `--outline`, and `--card` compositing.
- [assets/showcase-styles.png](assets/showcase-styles.png) — Reference visual of the 4 borderless art styles (`flat-vector` → `glossy-toy` → `stylized-rpg` → `realistic-3d`).
- [assets/showcase-sheet.png](assets/showcase-sheet.png) — Reference visual of the 3 output modes (`transparent` · `outline` · `card`).

---

## Strict Subject Fidelity (Always Enforce)

- **NEVER invent extra fantasy modifiers** (wings, glowing gems, fire, magic auras, gold trim, runes, or spikes) and **NEVER borrow example items** from this skill unless the user explicitly requested them.
- Depict **strictly what the user asked for**. If the user's request is generic (e.g., `"boots"`, `"sword"`, `"potion"`), clarify the exact item subtype in Step 0 instead of guessing a fantasy variant.

---

## Step 0: HARD STOP — Pre-Flight Choices

**HARD STOP:** Even for a 1-word item request (e.g., `"boots"`), **do NOT call any image generation tool** until the user confirms every missing choice below — **unless** the user explicitly says *"use defaults"* or *"just generate it"*.

- **Multilingual Rule:** Always ask Step 0 questions in the **user's language**, while writing the internal image-generation prompt in **English** for maximum visual accuracy.
- **Tool Agnostic:** Use an interactive multiple-choice tool if available; otherwise present a concise numbered list. Ask only the choices the user has not already specified, and always include concrete examples:

1. **Item Subtype** *(ask only if the item name is generic/ambiguous, e.g., `"boots"` or `"sword"`):*
   - Ask what kind of item they want (e.g., for `"boots"`: plain leather travel boots · iron armored greaves · modern casual sneakers).
2. **Art & Lighting Style (`look`):**
   - **`flat-vector`** — *Duolingo / modern mobile UI* (clean 2D geometric shapes, 2-tone color blocks).
   - **`glossy-toy`** — *Brawl Stars / Roblox Simulator* (100% lineless sculpted candy-plastic look, high-key vibrant shadows, zero dark creases or internal lines).
   - **`stylized-rpg`** — *World of Warcraft / Hearthstone* (hand-painted 3D fantasy materials, punchy contrast).
   - **`realistic-3d`** — *Diablo / Elden Ring / studio PBR* (forged brushed metal, stitched leather, neutral studio lighting).
3. **Output Mode (`frame`) — Strict Output Fidelity:**
   - **`transparent`** — Pure borderless transparent cutout (zero outline, zero shadow, zero background).
   - **`outline`** — Transparent cutout + crisp `#161820` cartoon ink outline + drop shadow (best for CSS/React inventory slots).
   - **`card`** — Full rounded gradient card background + radial sunburst rays + top-left sparkle + outer border frame.
4. **Format & Size:**
   - **`PNG 512×512`** — Master assets, NFTs, high-DPI showcases.
   - **`WebP 256×256`** — Web game HUDs & inventory grids (~70% smaller than PNG).
   - **`WebP 160×160`** — Compact hotbars & dense item lists.

*(If the user explicitly asks for defaults, use `glossy-toy` + `transparent` + `WebP 256×256`, and depict the simplest plain version of the requested item with zero invented embellishments.)*

---

## Step 1: Generate Clean Borderless Subject (Always in English)

Read [references/prompt-recipes.md](references/prompt-recipes.md) and compose a single-subject **English** prompt:
- **Strict Subject Fidelity:** Match only the user's confirmed item and subtype — zero unrequested wings, gems, flames, runes, or gold trim.
- **Weapons/tools:** 45° diagonal (tip top-right, handle bottom-left), ~12% margin.
- **Armor/props/consumables:** ¾ isometric front view, ~12% margin.
- **Borderless Raw Generation (Mandatory for ALL Modes):** Explicitly forbid card frames, rounded squares, dark stickers/outlines, UI slots, drop shadows, floor shadows, or colored/gradient backgrounds — **even when the user chose `outline` or `card` mode**. Always generate a single borderless subject on pure flat white (`#FFFFFF`) so `extractIcon.mjs` deterministically applies exact outlines, drop shadows, and rarity cards with zero double-borders.
- Never include text, numbers, logos, or watermarks.

---

## Step 2: Post-Process via `extractIcon.mjs`

First check that `sharp` is installed before running the script:

```bash
node -e "require('sharp')"
```

If that exits with an error, install `sharp` cleanly first (`npm install -D sharp` in the project, or in a temporary scratch directory if outside a Node project).

Then run [references/extractIcon.mjs](references/extractIcon.mjs):

```bash
# Mode 1: Pure Transparent Cutout
node references/extractIcon.mjs <raw-image> <out.webp> --size 256 --transparent

# Mode 2: Transparent + Crisp Ink Outline & Drop Shadow
node references/extractIcon.mjs <raw-image> <out.webp> --size 256 --transparent --outline

# Mode 3: Full Icon Card (Gradient + Sunburst + Sparkle + Border)
node references/extractIcon.mjs <raw-image> <out.png> --size 512 --transparent --outline --card --card-top "#38bdf8" --card-bot "#0284c7"
```

Supported CLI flags: `--size <px>`, `--transparent`, `--tolerance <0-100>`, `--pad-ratio <0-0.25>`, `--outline`, `--outline-color <hex>`, `--outline-radius <px>`, `--card`, `--card-top <hex>`, `--card-bot <hex>`, `--card-border <hex>`.

---

## Step 3: Mandatory Visual Verification

Open and inspect the final exported file before replying:
- [ ] Subject strictly matches the user's item brief and confirmed subtype (zero unrequested fantasy embellishments).
- [ ] Art direction matches the chosen `look` style.
- [ ] Strict fidelity: `transparent` has zero outline/shadow; `outline` has zero card background and no double-border; `card` has crisp border & framing.
- [ ] Zero white halo, zero eaten bright highlights (if a bright silver/white edge clips, lower `--tolerance 8`).
- [ ] Exact requested dimensions and extension (`.webp` or `.png`).
