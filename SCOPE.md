# SCOPE

Product / gameplay / contracts: **not fixed yet**. Follow what the human asks in chat.

Do not invent game loops, economy design, or contract shapes until asked.

## Repo status

- Next.js (App Router) + React + TypeScript + Tailwind CSS + wallet (wagmi v3 / viem / WalletConnect v2)
- Phase 1 KUB Chain integration live: KUB Mainnet (`96`) wallet connect (EIP-6963 + KUB Wallet WC v2), Multicall3 + fallback RPC, live KUB & Bridged USDT balances synced to HUD/Market, legacy tx check-in, and KUBLERX 1-tx `KUB → USDT` swap
- Modular 3D ARPG web game under `src/game/` (engine, data, systems, assets, rendering) and `src/components/game/` (StartScreen, HUD, Forge, Tetris Inventory, KUB Market, Atlas) — Phase 2 smart contracts (NFT items + P2P Marketplace) pending
- Free CC0 props in `public/models/` (Kenney Nature/Town + KayKit adventurers/skeletons)

## Change log

- 2026-12-15: Phase 1 KUB Chain connection — KUB Mainnet (`96`) config, Multicall3 + fallback RPC, legacy tx & USDT/KUBLERX helpers, RPG KUB Chain Hub modal, live KUB/USDT HUD & compact Market sync

- 2026-12-15: Refactored monolithic `public/game.html` + `public/js/*` into modular Next.js App Router project ready to deploy
- 2026-12-15: KayKit anim controller — walk/run/dash/shoot/melee/hit/death (+ combat GLBs)
- 2026-12-15: wire `CHAR_URLS` to KayKit — old `/models/chars` deleted on thep-dev but paths were not updated
- 2026-12-15: initial scaffold; game/contract scope deferred
