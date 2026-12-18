# Sellable AI Agent Skills Vault

Standalone, clean-room `SKILL.md` packs extracted for AI coding agents (**Claude Code**, **Cursor**, **Antigravity**, **Codex**) and ready for marketplace publishing (Agensi.io, Gumroad, Lemon Squeezy).

> **Clean-Room Rule:** Every skill in this folder is 100% original TypeScript, CSS, Canvas2D, and workflow instructions — zero game-specific identifiers and zero third-party 3D models/CC0 packs bundled.

## Skill Catalog

| Skill Pack | Price Tier | What It Solves | Files |
|---|---|---|---|
| [3d-to-icon](3d-to-icon/README.md) | **\$7–\$9** (Single-purpose) | Runtime 3D (`.glb`/`.gltf`/etc.) → 2D icons & rarity cards using 1 shared WebGL context + Multi-Pass Canvas2D + IndexedDB cache (decoupled lighting & outline options) | `SKILL.md`, `README.md`, `references/iconBaker.ts`, `references/useBakedIcon.ts`, `demo-knife.html`, `assets/` |
| [game-icon-generator](game-icon-generator/README.md) | **\$5–\$9** (Single-purpose) | One-prompt game/app icon generator with decoupled style & outline options + highlight-safe transparent `.webp`/`.png` extraction script | `SKILL.md`, `README.md`, `references/extractIcon.mjs` |
| [stud-game-item-ui](stud-game-item-ui/README.md) | **\$9–\$15** (UI System Pack) | Complete tactile "Stud UI" game HUD, 5-tier rarity cards, item tiles/inspectors, `<dialog>` modals, and unified 2D/3D item icon styling | `SKILL.md`, `README.md`, `references/stud-ui-tokens.css`, `references/icon-baker-pipeline.ts` |

## Packaging Any Skill for Upload

Run from the repo root to produce a clean `.zip` ready for marketplace upload:

```bash
# Package 3d-to-icon
(cd skills && zip -r 3d-to-icon.zip 3d-to-icon -x "*.DS_Store")

# Package game-icon-generator
(cd skills && zip -r game-icon-generator.zip game-icon-generator -x "*.DS_Store")

# Package stud-game-item-ui
(cd skills && zip -r stud-game-item-ui.zip stud-game-item-ui -x "*.DS_Store")
```

## Using These Skills Locally in Any Project

Symlink any skill from this folder into `~/.agents/skills/` or `~/.claude/skills/` so AI agents can invoke it directly from here:

```bash
ln -s /Users/aphsx/Documents/kub-arcade-ai/skills/3d-to-icon ~/.agents/skills/3d-to-icon
ln -s /Users/aphsx/Documents/kub-arcade-ai/skills/game-icon-generator ~/.agents/skills/game-icon-generator
ln -s /Users/aphsx/Documents/kub-arcade-ai/skills/stud-game-item-ui ~/.agents/skills/stud-game-item-ui
```
