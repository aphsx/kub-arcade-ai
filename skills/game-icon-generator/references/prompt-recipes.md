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
```text
2D casual mobile game UI icon of [ITEM DESCRIPTION — strictly faithful, no unrequested wings/magic/runes],
[ANGLE: 45-degree diagonal for weapons/tools OR 3/4 isometric front view for armor/props/hats],
centered with ~12% empty white margin on all sides on a pure flat solid #FFFFFF white background.

Visual style (interior look only):
sculpted glossy vinyl plastic toy figure, ultra-simplified chunky geometric shapes with thick puffy rounded bevels
(strictly zero realistic leather/fabric/wood/metal scratches, zero stitching, zero creases, zero grime, zero painterly brushwork).
High-key neon-vibrant candy-glossy palette: [ITEM COLOR PALETTE WITH BRIGHT HUE-SHIFTED SATURATED SHADOWS]
(strictly NO muddy brown, NO dull grey, NO black core shadows),
bold razor-sharp bright white and pale-yellow specular highlight strips running along the top-left beveled edges,
and crisp luminous bounce rim light along the lower edges.

Strict borderless rules (for clean extraction):
100% lineless interior AND strictly borderless exterior — ZERO outer sticker contour, ZERO dark outline,
ZERO ink line around the silhouette, ZERO drop shadow, ZERO cast shadow on the floor, ZERO floating sparkles,
ZERO card frame, ZERO UI slot. Clean crisp colored edges directly meeting the pure flat #FFFFFF white background.
No text, no numbers, no logos, no watermarks.
```

#### Material Color Override (`glossy-toy`)

| Material | Avoid (Muddy / Painterly) | Override (Candy-Plastic Target) |
|---|---|---|
| **Leather** | Dark brown, scuffed grain, visible stitching | Warm bright caramel/tangerine (`#ff9f43`) with golden-peach shadows (`#f368e0` / `#ff6b35` hue-shift), smooth molded vinyl |
| **Wood** | Desaturated grey-brown bark, fine woodgrain lines | Sunny honey-amber (`#ffbe55`) with coral-orange bevel shadows (`#e17026`), chunky rounded blocks, zero grain noise |
| **Fabric / Cloaks** | Maroon/charcoal creases, thin realistic cloth folds | Candy-bright primary hue (e.g., cherry `#ff3355`, sky `#29b6ff`) with warm luminous shadows, 2–3 thick sculpted ribbon lobes only |
| **Metal / Armor** | Dark gunmetal, scratched chrome, black AO seams | Toy-enamel pastel/sky blue or bright silver-lavender (`#60c8ff` / `#dfe8ff`) with crisp white-yellow top-left gloss bands, zero metallic mud |
| **Glass / Potions** | Dark opaque cores, noisy caustic textures | Translucent neon-jelly glow (lime, cyan, magenta) with pure white bean-shaped specular highlight and bright rim bounce |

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
