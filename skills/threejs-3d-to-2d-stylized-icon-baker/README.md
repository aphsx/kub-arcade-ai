# Three.js 3D-to-2D Stylized Icon Baker (AI Agent Skill)

Turn any Three.js / React Three Fiber `.glb` or `.gltf` 3D model into crisp, auto-cropped, cartoon-ink-outlined 2D inventory icons and rarity cards at runtime—using **1 shared WebGL context**, **multi-pass Canvas2D compositing**, and **versioned IndexedDB caching**.

| Pass 2: Transparent Cutout + Ink Outline | Pass 3: Full Legendary Icon Card |
| :---: | :---: |
| ![Pass 2 Cutout](assets/knife-cutout-pass2.png) | ![Pass 3 Legendary Card](assets/knife-legendary-showcase.png) |

## What Problem This Solves
When you ask an AI coding agent to generate 2D icons from 3D models from scratch, it typically:
- Spawns a separate `WebGLRenderer` per icon card (crashing Safari/mobile at the ~16 WebGL context limit)
- Leaves huge empty margins around off-center models
- Produces dark, flat renders that clash with stylized 2D game UI
- Re-renders WebGL on every page reload or rarity change

This skill enforces a battle-tested, zero-leak architecture out of the box.

## What's Included
- `SKILL.md` — Agent instructions (mandatory Style Mode & Pass Depth pre-flight questions, constraints, footguns, verification checklist).
- `references/iconBaker.ts` — Drop-in TypeScript engine (`SharedOffscreenRenderer`, `renderPass1Cutout`, `compositeMultiPassIcon`, `RARITY_PRESETS`, IndexedDB cache, `bakeIcon`). Zero dependencies beyond `three`.
- `references/useBakedIcon.ts` — React 18/19 & Next.js StrictMode-safe hook.
- `demo-knife.html` — Live interactive browser demo (3D turntable + Pass 1/2/3 comparison + 5 rarity cards reusing 1 WebGL bake).
- `assets/` — Showcase PNG previews.

## Installation

### Claude Code / Cursor / Antigravity / Codex
Copy the `threejs-3d-to-2d-stylized-icon-baker/` folder into your project or global skills directory:

```bash
# Project-level (recommended for team repos)
cp -r threejs-3d-to-2d-stylized-icon-baker .agents/skills/

# Or Claude Code global skills
cp -r threejs-3d-to-2d-stylized-icon-baker ~/.claude/skills/
```

## Example Prompts After Installing
- *"Add a runtime 3D-to-2D icon baker for all `.glb` weapons in `public/models/weapons/` and display them in my React inventory grid."*
- *"Generate Legendary and Epic Pass 3 icon cards from my Three.js `SwordMesh` without leaking WebGL contexts."*

## Try the Interactive Demo Locally
```bash
python3 -m http.server 8765 -d .
# Open http://localhost:8765/demo-knife.html
```

## License
MIT — Clean-room original TypeScript, Canvas2D, and agent workflow. Free to use in commercial and personal projects.
