import { ConnectWallet } from './components/ConnectWallet'
import { GameCanvas } from './components/GameCanvas'
import './App.css'

function App() {
  return (
    <div className="app">
      <div className="wallet-dock">
        <ConnectWallet />
      </div>
      <GameCanvas />
    </div>
  )
}

export default App
