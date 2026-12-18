# Game Icon Generator (AI Agent Skill)

Just name the item you want (e.g., *"Fantasy Dagger"*, *"Health Potion"*, *"Golden Trophy"*) and let your AI coding agent handle style selection, consistent 45°/isometric framing, generation, highlight-safe transparent background extraction, tight cropping, and `.webp`/`.png` export.

![Art & Lighting Styles](assets/showcase-styles.png)

![Icon Output Options](assets/showcase-sheet.png)

## 4 Built-In Art & Lighting Styles (Pure Borderless Examples)

Outlines (`none` / `ink` / `sticker`) and rarity cards are **completely independent** from the art style below:

| 1. `flat-vector` | 2. `glossy-toy` | 3. `stylized-rpg` | 4. `realistic-3d` |
| :---: | :---: | :---: | :---: |
| ![flat-vector](assets/style-4-flat-vector.png) | ![glossy-toy](assets/style-1-glossy-toy.png) | ![stylized-rpg](assets/style-2-stylized-rpg.png) | ![realistic-3d](assets/style-3-realistic-3d.png) |
| Clean 2D geometric vector (Duolingo / UI) | Candy-glossy 3D toy sheen (Brawl Stars / Roblox) | Hand-painted 3D fantasy (WoW / Hearthstone) | Studio PBR realism (Diablo / Elden Ring) |

### Optional Outline & Card Add-Ons (Independent Axis)
- `transparent-clean` — Pure borderless cutout (shown above)
- `transparent-ink` — Medium `#161820` cartoon ink outline + hard drop shadow
- `transparent-sticker` — Thick `#16102b` die-cut sticker contour ([example](assets/example-stylized-rpg-sticker.png))
- `rarity-card` — Full gradient card + sunburst + sparkle + border ([example](assets/example-rarity-card.png))

## What's Included
- `SKILL.md` — Interactive workflow with concrete examples in every pre-flight choice + strict output fidelity rules.
- `references/extractIcon.mjs` — Node + `sharp` CLI script with auto corner-color flood-fill (`--tolerance 10` preserves bright silver/white blade highlights!), tight `.trim()`, and centered `.webp`/`.png` export.
- `assets/` — Clean 4-style borderless dagger showcase + optional sticker/card add-on previews.

## Installation
```bash
cp -r game-icon-generator .agents/skills/
# or global:
cp -r game-icon-generator ~/.agents/skills/
```

## Example Prompts
- `/game-icon-generator Health Potion`
- `/game-icon-generator Dragon Shield, glossy-toy, transparent-clean, 256px webp`
- `/game-icon-generator Legendary Fire Staff card`

## License
MIT — Clean-room original workflow and script.
