---
name: game-icon-generator
description: Generate production-ready game and app item icons from a simple item name or brief (e.g. "Royal Knight Sword", "Health Potion", "Golden Trophy"). Handles style selection, consistent framing, AI image generation, corner flood-fill transparent background extraction, tight cropping, and WebP/PNG export in one seamless workflow.
---

# Game Icon Generator Skill (Text-to-Icon, No 3D Model Required)

Turn a single item name or brief (e.g., *"ค้อน"*, *"Royal Knight Sword"*, *"Health Potion"*) directly into a crisp, production-ready `.webp` or `.png` icon — **no `.glb` or 3D model required**.

## Pack Files

- [references/extractIcon.mjs](references/extractIcon.mjs) — Reusable Node + `sharp` post-processor (corner flood-fill background removal that preserves interior highlights, 1px halo cleanup, tight alpha crop, square padding, and `.webp`/`.png` export).
- [assets/showcase-styles.png](assets/showcase-styles.png) — Visual reference of the 4 borderless art styles (`1. flat-vector` → `2. glossy-toy` → `3. stylized-rpg` → `4. realistic-3d`).
- [assets/showcase-sheet.png](assets/showcase-sheet.png) — Visual reference of the 3 output modes (`1. transparent` · `2. outline` · `3. card`).

---

## Step 0: Interactive Pre-Flight Loop (Always Include Concrete Examples!)

**STOP — before generating any image**, use `ask_question` (multiple-choice) to ask only the options the user hasn't already specified. **Never ask vague/abstract labels** — always include concrete visual references and examples in every choice:

1. **Lighting & Art Style (`look`):**
   - **`flat-vector`** — *Example: Duolingo / modern mobile UI badges.* Clean 2D cel-shaded shapes, crisp color blocks, minimal gradients, instant readability at small sizes.
   - **`glossy-toy`** — *Example: Brawl Stars / Roblox Simulator / Candy Crush items.* Chunky rounded proportions, hyper-vibrant candy colors, smooth plastic/gold specular sheen, warm bright highlights, zero gritty texture.
   - **`stylized-rpg`** — *Example: World of Warcraft / Hearthstone / Hades inventory icons.* Hand-painted 3D fantasy look, sculpted metal/leather/gem details, punchy 3-point lighting, rich contrast.
   - **`realistic-3d`** — *Example: Diablo / Elden Ring / e-commerce 3D product thumbnails.* Neutral studio PBR lighting, realistic brushed metal & leather textures, accurate proportions.
2. **Outline & Background (`frame`) — 3 Clean Output Modes (Strict Fidelity):**
   - **`transparent`** — *Example: clean floating 3D/2D icon.* Pure transparent cutout with **ZERO** outline, **ZERO** drop shadow, and **ZERO** background.
   - **`outline`** — *Example: RPG inventory / arcade sprite.* Transparent background + crisp `#161820` cartoon ink outline + hard drop shadow (best when placed inside your own CSS rarity slots).
   - **`card`** — *Example: full gacha / NFT / collectible badge.* Solid rounded gradient card background + radial sunburst rays + top-left 4-point sparkle + outer border frame. *(Ask color/rarity only if not specified.)*
3. **Output Format & Size:**
   - **`PNG 512×512`** — *Best for:* master assets, Marketplace/NFT cards, high-DPI UI.
   - **`WebP 256×256`** — *Best for:* web game HUDs, inventory grids, fast loading (~70% smaller than PNG).
   - **`WebP 160×160`** — *Best for:* compact RPG hotbars and dense item lists.

*(If the user says "just make it" without choosing, default to `glossy-toy` + `transparent` + `WebP 256×256`.)*

---

## Step 1: Build the Generation Prompt (Strict Fidelity Rule)

**STRICT OUTPUT FIDELITY:** Show **ONLY** what the user asked for:
- **`transparent`**: explicitly prompt *"NO outline, NO dark border, NO drop shadow, NO background card"* — output must be a clean, borderless transparent object.
- **`outline`**: output ONLY the transparent object with a crisp `#161820` cartoon ink outline + drop shadow — **NEVER** add a background card behind it.
- **`card`**: output the full composited card with the requested gradient background, sunburst rays, sparkle, and rounded frame.

Construct a deterministic, single-subject prompt using these framing rules:

- **Angle & Framing:**
  - Weapons/tools (swords, daggers, staves, axes, wands): angled diagonally at **45°** (tip top-right, handle bottom-left), centered with ~12% margin.
  - Props/consumables/armor (potions, chests, trophies, hats, boots, orbs, shields): **¾ isometric front view**, centered with ~12% margin.
- **Background Rule (for Clean Cutouts):**
  - For `transparent` and `outline`, ALWAYS prompt: *"isolated cleanly on a flat solid pure white (`#FFFFFF`) background with no floor, no gradient, no card frame, no text, and no watermarks."*
- **Never** include text, numbers, logos, or watermarks.

Generate the image using your available image-generation tool/subagent.

---

## Step 2: Post-Process to Production Asset

Run [references/extractIcon.mjs](references/extractIcon.mjs) (requires `sharp`):

```bash
# Transparent WebP icon for web game UI (160x160 or 256x256)
node references/extractIcon.mjs <raw-image> <output.webp> --size 256 --transparent

# Transparent PNG master icon
node references/extractIcon.mjs <raw-image> <output.png> --size 512 --transparent

# Full Pass-3 rarity card (no transparency extraction, exact resize)
node references/extractIcon.mjs <raw-image> <output.png> --size 512
```

**Why corner flood-fill matters:** Simple color-keying destroys bright silver blades and white specular highlights inside the icon. Corner flood-fill removes ONLY connected exterior background pixels and feathers 1px anti-aliased edge halos before tight-cropping (`trim()`) and centering.

---

## Step 3: Visual Verification (Mandatory)

1. Open and visually inspect the final output image before finishing.
2. Verify:
   - [ ] Subject matches the requested item and chosen `look` style.
   - [ ] Outline & background match the chosen `frame` (no unwanted border if `transparent-clean` was chosen).
   - [ ] Zero white halo or clipped edges on transparent outputs.
   - [ ] Correct dimensions and file extension (`.webp` or `.png`) saved at the requested path.
