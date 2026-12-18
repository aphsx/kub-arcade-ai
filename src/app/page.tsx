import { GameClientEntry } from '@/components/game/GameClientEntry'
import { ConnectWallet } from '@/components/wallet/ConnectWallet'

export default function HomePage() {
  return (
    <main className="app-shell">
      <ConnectWallet hideBar />
      <GameClientEntry />
    </main>
  )
}
