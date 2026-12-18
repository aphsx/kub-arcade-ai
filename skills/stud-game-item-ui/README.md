# Stud Game & Hybrid 2D/3D Item UI System (AI Agent Skill)

A complete, clean-room design system and UI architecture for tactile, toy-arcade ("Stud UI") web games built with **React + Tailwind CSS + Three.js** — with **zero external raster image dependencies** (pure-CSS procedural stud patterns and radial bursts).

## What's Included
- `SKILL.md` — Full UI design rules (ink borders `#161820`, 2-stop vertical gradients, dual bevels, 5-tier + Rainbow Mythic rarity system, item tile corner-badge grammar, item inspector layout, native `<dialog>` top-layer portal rules, and verification checklist).
- `references/stud-ui-tokens.css` — Drop-in CSS tokens and pure-CSS `.stud-bg-pattern` / `.stud-item-burst` helpers.
- `references/icon-baker-pipeline.ts` — Single-context WebGL + Canvas2D cartoon-ink 3D-to-2D icon baker with IndexedDB caching.

## Installation

```bash
# Project-level
cp -r stud-game-item-ui .agents/skills/

# Or Claude Code global skills
cp -r stud-game-item-ui ~/.claude/skills/
```

## Example Prompts After Installing
- *"Build a Stud UI inventory modal with 5-tier rarity item cards, stat comparison pills, and a native `<dialog>` frame."*
- *"Style our crafting forge modal using the Stud UI tokens and unify our 2D SVG icons with baked 3D `.glb` weapon icons."*

## License
MIT — Clean-room original CSS, TypeScript, and agent workflow. Free for commercial and personal projects.
