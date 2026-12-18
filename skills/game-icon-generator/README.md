# Game Icon Generator — AI Agent Skill

Turn any item name (e.g., *"Iron Sword"*, *"Health Potion"*, *"Wooden Shield"*) into a crisp, halo-free, game-ready `.webp` or `.png` icon — **no 3D model required**.

![Art & Lighting Styles](assets/showcase-styles.png)

![3 Output Modes](assets/showcase-sheet.png)

## Why Developers Buy This Skill
Asking an AI to generate game icons from scratch usually gives you inconsistent camera angles, jagged white halos, accidental borders, and mismatched styles across your inventory. This skill enforces a deterministic, studio-grade pipeline:

- **4 Consistent Art Styles:** `flat-vector` → `glossy-toy` → `stylized-rpg` → `realistic-3d`
- **3 Strict Output Modes:** `transparent` (borderless cutout) · `outline` (ink contour + drop shadow) · `card` (gradient + sunburst + sparkle + frame)
- **Highlight-Safe Transparency CLI:** Included Node + `sharp` script (`extractIcon.mjs`) uses 4-corner auto-color flood-fill so bright silver blades and crisp white highlights are never erased.
- **Deterministic Outlines & Cards:** Generate a clean borderless icon once, then apply pixel-identical `--outline` and `--card` frames across your entire 50+ item catalog.

## Compatibility
Works out of the box with **Claude Code**, **Cursor**, **Antigravity**, **Codex**, and **Windsurf**.

## What's Included
```text
game-icon-generator/
├── SKILL.md                      # Agent workflow & strict fidelity rules
├── README.md                     # Setup & usage guide
├── LICENSE                       # MIT License (commercial-friendly)
├── references/
│   ├── prompt-recipes.md         # Deterministic style & framing prompt templates
│   └── extractIcon.mjs           # Node + sharp CLI (--transparent, --outline, --card)
└── assets/
    ├── showcase-styles.png       # 4 art styles reference sheet
    ├── showcase-sheet.png        # 3 output modes reference sheet
    └── style-1..4-*.png          # Individual 512x512 transparent samples
```

## Quick Install

```bash
# Project-level (recommended for team repos)
cp -r game-icon-generator .agents/skills/

# Global (Claude Code / Antigravity / Codex)
cp -r game-icon-generator ~/.agents/skills/
# or: cp -r game-icon-generator ~/.claude/skills/
```

**Requirement for post-processing CLI:** Node.js 18+ and `sharp` (`npm i -D sharp`).

## Example Prompts
- `/game-icon-generator Leather Boots`
- `/game-icon-generator Health Potion, glossy-toy, outline, 256px webp`
- `/game-icon-generator Iron Sword, stylized-rpg, card, 512px png`

## Standalone CLI Usage
```bash
# 1. Pure transparent cutout
node references/extractIcon.mjs raw.jpg icon.webp --size 256 --transparent

# 2. Transparent + uniform ink outline & drop shadow
node references/extractIcon.mjs raw.jpg icon.webp --size 256 --transparent --outline

# 3. Full icon card (customizable gradient)
node references/extractIcon.mjs raw.jpg card.png --size 512 --transparent --outline --card --card-top "#fbbf24" --card-bot "#d97706"
```

## License
MIT — Clean-room original workflow, prompt templates, and Node.js script. Free for commercial and personal projects.
