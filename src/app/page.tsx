import { GameClientEntry } from '@/components/game/GameClientEntry'
import { ConnectWallet } from '@/components/wallet/ConnectWallet'
import { SolanaConnect } from '@/components/wallet/SolanaConnect'

export default function HomePage() {
  return (
    <main className="app-shell">
      <div className="wallet-dock flex items-center gap-1.5">
        <ConnectWallet />
        <SolanaConnect />
      </div>
      <GameClientEntry />
    </main>
  )
}
