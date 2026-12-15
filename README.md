# KUB Arcade AI — Verdant Realms: Frontier

3D Fantasy Open-World ARPG web game built on **Next.js (App Router)**, **Three.js**, **Tailwind CSS**, and **wagmi / viem** for **AI Arcade on KUB Chain**.

- Read **`AGENTS.md`** (AI / build rules). **`SCOPE.md`** stays open until product decisions are made.
- Copy `.env.example` → `.env.local` and set `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` (optional for injected wallets).

## Commands

```bash
npm install
npm run dev       # http://localhost:3000
npm run build     # Next.js production build
npm run start     # Start production server
npm run typecheck # TypeScript check
npm run lint      # oxlint
```

## Folder Structure

```text
src/
├── app/                      # Next.js App Router (layout, globals.css, page)
├── config/                   # KUB Chain & wagmi configuration
├── providers/                # SSR-safe Web3Providers (Wagmi + React Query)
├── components/
│   ├── wallet/               # ConnectWallet dock
│   └── game/                 # StartScreen, GameHud, GameShell, ItemIcon & modals
│       └── modals/           # ForgeModal, InventoryModal, MarketModal, AtlasModal
└── game/
    ├── types.ts              # Shared TypeScript domain types
    ├── data/                 # Zones, quests, recipes, rarity styles, item/class catalog
    ├── systems/              # Audio synth, stat math, Tetris grid, state, market sim
    ├── assets/               # GLTF manifest, AssetLibrary loader, procedural textures, icon baker
    ├── rendering/            # 3D equipment attachments, 3D previewer, 2D maps, world builders
    └── engine/               # Collision solver, entity spawners, Three.js GameEngine
public/
└── models/                   # CC0 Kenney Nature/Town & KayKit 3D models
```

Builder Hub: https://builder-hub-three.vercel.app/
