# Prompt Recipes & Art Direction Reference

Use these deterministic English prompt templates so every icon in a game or app shares identical camera angle, lighting, and silhouette quality.

---

## 0. Strict Subject Fidelity (Non-Negotiable)

- **Depict strictly what the user asked for.** NEVER invent extra fantasy modifiers — no unrequested wings, glowing gems, fire, magic auras, gold trim, runes, or spikes — and NEVER borrow example items from this skill.
- If the user asks for `"leather boots"`, generate plain leather boots. If the user asks for `"iron sword"`, generate a plain iron sword. Only include magical or ornate details when explicitly requested.

---

## 1. Framing Rules (Pick by Item Category)

| Category | Examples | Mandatory Framing |
|---|---|---|
| **Weapons & Tools** | Swords, daggers, axes, staves, wands, bows, hammers | Angled diagonally at **45°** (tip top-right, handle bottom-left), centered with ~12% margin. |
| **Armor, Props & Consumables** | Boots, helmets, shields, potions, chests, trophies, orbs, rings | **¾ isometric front view**, centered with ~12% margin. |

---

## 2. Art & Lighting Style Blocks (`look`)

### 1. `flat-vector`
> Clean geometric flat 2D game UI vector icon (Duolingo / modern minimalist mobile UI style). Crisp 2-tone color blocks, clean geometric highlights, zero 3D noise, instant readability at small sizes.

### 2. `glossy-toy`
> Chunky, rounded, super-glossy 3D toy-arcade game item icon (Brawl Stars / Roblox Simulator style). Hyper-vibrant candy colors, smooth beveled enamel/lacquer sheen, bright warm specular highlights, zero gritty noise.

### 3. `stylized-rpg`
> Stylized hand-painted 3D fantasy RPG item icon (World of Warcraft / Hearthstone / Hades style). Rich sculpted metal, wood, and leather materials (add gems or glow ONLY if explicitly requested), punchy 3-point studio lighting, crisp painterly highlights and deep contrast.

### 4. `realistic-3d`
> Realistic 3D PBR studio render of a game item (Diablo / Elden Ring / studio product thumbnail style). Physically-based brushed metal, weathered stitched leather, subtle surface grain, neutral studio reflections.

---

## 3. Mandatory Borderless Raw Generation Block (ALL Modes)

Always append this exact block to the image-generation prompt — **even when the user chose `outline` or `card` mode** — to prevent double-borders and guarantee mathematically identical framing:

> **CRITICAL:** STRICTLY NO OUTLINE, NO DARK BORDER, NO BLACK STROKE, NO STICKER CONTOUR, NO DROP SHADOW, NO FLOOR SHADOW, NO CARD FRAME, NO ROUNDED SQUARE, NO UI SLOT, NO COLORED OR GRADIENT BACKGROUND. Single clean borderless subject only, isolated cleanly on a flat solid pure white (`#FFFFFF`) background with no floor, no text, no numbers, and no watermarks.

### Post-Processing Mapping (`references/extractIcon.mjs`)
- **`transparent`:** Run `--transparent` (pure borderless cutout).
- **`outline`:** Run `--transparent --outline` (uniform `#161820` cartoon ink contour + drop shadow).
- **`card`:** Run `--transparent --outline --card --card-top "<hex>" --card-bot "<hex>"` (pixel-identical rounded gradient card, sunburst rays, sparkle, and outer frame).
