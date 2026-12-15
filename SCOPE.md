# SCOPE

Product / gameplay / contracts: **not fixed yet**. Follow what the human asks in chat.

Do not invent game loops, economy design, or contract shapes until asked.

## Repo status

- Next.js (App Router) + React + TypeScript + Tailwind CSS + wallet (wagmi / viem)
- Modular 3D ARPG web game under `src/game/` (engine, data, systems, assets, rendering) and `src/components/game/` (StartScreen, HUD, Forge, Tetris Inventory, KUB Market, Atlas) — local economy, not on-chain yet
- Free CC0 props in `public/models/` (Kenney Nature/Town + KayKit adventurers/skeletons)

## Change log

- 2026-12-15: Refactored monolithic `public/game.html` + `public/js/*` into modular Next.js App Router project ready to deploy
- 2026-12-15: KayKit anim controller — walk/run/dash/shoot/melee/hit/death (+ combat GLBs)
- 2026-12-15: wire `CHAR_URLS` to KayKit — old `/models/chars` deleted on thep-dev but paths were not updated
- 2026-12-15: initial scaffold; game/contract scope deferred
