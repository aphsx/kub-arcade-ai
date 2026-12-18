# Sellable AI Agent Skills Vault

Standalone, clean-room `SKILL.md` packs extracted for AI coding agents (**Claude Code**, **Cursor**, **Antigravity**, **Codex**) and ready for marketplace publishing (Agensi.io, Gumroad, Lemon Squeezy).

> **Clean-Room Rule:** Every skill in this folder is 100% original TypeScript, CSS, Canvas2D, and workflow instructions — zero game-specific identifiers and zero third-party 3D models/CC0 packs bundled.

## Skill Catalog

| Skill Pack | Price Tier | What It Solves | Files |
|---|---|---|---|
| [threejs-3d-to-2d-stylized-icon-baker](threejs-3d-to-2d-stylized-icon-baker/README.md) | **\$7–\$9** (Single-purpose) | Runtime 3D `.glb` → 2D cartoon-ink inventory icons & rarity cards using 1 shared WebGL context + Multi-Pass Canvas2D + IndexedDB cache | `SKILL.md`, `README.md`, `references/iconBaker.ts`, `references/useBakedIcon.ts`, `demo-knife.html`, `assets/` |
| [stud-game-item-ui](stud-game-item-ui/README.md) | **\$9–\$15** (UI System Pack) | Complete tactile "Stud UI" game HUD, 5-tier rarity cards, item tiles/inspectors, `<dialog>` modals, and unified 2D/3D item icon styling | `SKILL.md`, `README.md`, `references/stud-ui-tokens.css`, `references/icon-baker-pipeline.ts` |

## Packaging Any Skill for Upload

Run from the repo root to produce a clean `.zip` ready for marketplace upload:

```bash
# Package threejs-3d-to-2d-stylized-icon-baker
(cd skills && zip -r threejs-3d-to-2d-stylized-icon-baker.zip threejs-3d-to-2d-stylized-icon-baker -x "*.DS_Store")

# Package stud-game-item-ui
(cd skills && zip -r stud-game-item-ui.zip stud-game-item-ui -x "*.DS_Store")
```

## Using These Skills Locally in Any Project

Symlink any skill from this folder into `~/.agents/skills/` or `~/.claude/skills/` so AI agents can invoke it directly from here:

```bash
ln -s /Users/aphsx/Documents/kub-arcade-ai/skills/threejs-3d-to-2d-stylized-icon-baker ~/.agents/skills/threejs-3d-to-2d-stylized-icon-baker
ln -s /Users/aphsx/Documents/kub-arcade-ai/skills/stud-game-item-ui ~/.agents/skills/stud-game-item-ui
```
