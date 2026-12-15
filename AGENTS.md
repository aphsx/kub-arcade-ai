# AGENTS — AI Arcade on KUB Chain

Read this before changing code. Prefer short diffs. Adjust `SCOPE.md` when product intent changes.

## Event constraints

- Network: **KUB Mainnet only** (chain ID `96`) for submission
- Must ship: playable web game + smart contract on Mainnet + **tx hash from the game**
- Scoring focus: KUB on-chain utility > polish graphics
- Deadline / form: [Builder Hub](https://builder-hub-three.vercel.app/)

## Stack (this repo)

| Layer | Choice |
|-------|--------|
| App | Next.js (App Router) + React + TypeScript + Tailwind CSS |
| 3D | Three.js (`src/game/engine/GameEngine.ts`, `src/game/rendering/`) |
| Game UI | Modular React HUD & modals (`src/components/game/`) |
| Wallet | wagmi + viem (injected + WalletConnect) |
| Contracts | undecided — only when asked (`evmVersion: istanbul` if/when we compile) |

## Chain params

| | Mainnet | Testnet (dev only) |
|--|---------|---------------------|
| Chain ID | `96` | `25925` |
| RPC | `https://rpc.bitkubchain.io` / `https://rpc.kubchain.io` | `https://rpc-testnet.bitkubchain.io` |
| Symbol | KUB | tKUB |
| Explorer | https://kubscan.com | https://testnet.kubscan.com |

## Hard rules (from official kits / docs)

- Prefer **`eth_sendTransaction`** over message signing (KUB Wallet = smart account / ERC-1271)
- Mainnet writes: **legacy tx** (`type: "legacy"`) + `gasPrice` from chain — do not hard-code
- Compile contracts with **`evmVersion: "istanbul"`** (Mainnet rejects PUSH0)
- wagmi `pollingInterval` ≥ ~12s (public RPC rate limits)
- Env: `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` from https://cloud.reown.com — allow `localhost:3000` + deploy origin

## External kits (do not duplicate; open when needed)

- Wallet: https://builder-hub-three.vercel.app/kits/kub-wallet-connect.md
- Hub kits: https://builder-hub-three.vercel.app/#kits
- Docs index: https://docs.kubchain.com/llms.txt
- Docs MCP: `https://docs.kubchain.com/~gitbook/mcp`
- Connect wallet guide: https://docs.kubchain.com/about-kub/connect-to-kub.md
- Build app guide: https://docs.kubchain.com/quickstart/build-an-app-on-kub.md

## Working order

Follow the human’s next request. Do not invent gameplay or contracts ahead of that.

Event reminder (when relevant): Mainnet `96` + playable game + contract + tx from the game.

## Commands

```bash
npm run dev
npm run build
npm run start
npm run typecheck
npm run lint
```
