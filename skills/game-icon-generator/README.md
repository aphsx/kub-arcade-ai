# Game Icon Generator (AI Agent Skill)

Just name the item you want (e.g., *"Royal Knight Sword"*, *"Mana Potion"*, *"Golden Trophy"*) and let your AI coding agent handle style selection, consistent 45°/isometric framing, generation, highlight-safe transparent background extraction, tight cropping, and `.webp`/`.png` export.

## What's Included
- `SKILL.md` — Interactive workflow with decoupled lighting/style (`glossy-toy`, `stylized-rpg`, `realistic-3d`, `flat-vector`) and outline/frame (`transparent-clean`, `transparent-ink`, `transparent-sticker`, `rarity-card`) choices.
- `references/extractIcon.mjs` — Node + `sharp` CLI script using 4-corner flood-fill (never erases silver/white blade highlights), 1px halo cleanup, tight `.trim()`, and centered `.webp`/`.png` export.

## Installation
```bash
cp -r game-icon-generator .agents/skills/
# or global:
cp -r game-icon-generator ~/.agents/skills/
```

## Example Prompts
- `/game-icon-generator Health Potion`
- `/game-icon-generator Dragon Shield, glossy-toy, transparent-sticker, 256px webp`
- `/game-icon-generator Legendary Fire Staff card`

## License
MIT — Clean-room original workflow and script.
