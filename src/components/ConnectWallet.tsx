import { useAccount, useConnect, useDisconnect, useSwitchChain } from 'wagmi'
import { kubMainnet } from '../config/chains'

export function ConnectWallet() {
  const { address, isConnected, isConnecting, isReconnecting, chainId } =
    useAccount()
  const { connectors, connect, isPending } = useConnect()
  const { disconnect } = useDisconnect()
  const { switchChain, isPending: isSwitching } = useSwitchChain()

  if (isReconnecting) {
    return <div className="wallet-bar">Reconnecting…</div>
  }

  if (!isConnected) {
    return (
      <div className="wallet-bar">
        {connectors.map((connector) => (
          <button
            key={connector.uid}
            type="button"
            disabled={isConnecting || isPending}
            onClick={() => connect({ connector, chainId: kubMainnet.id })}
          >
            Connect {connector.name}
          </button>
        ))}
        {!import.meta.env.VITE_WALLETCONNECT_PROJECT_ID && (
          <span className="hint">WC: set VITE_WALLETCONNECT_PROJECT_ID</span>
        )}
      </div>
    )
  }

  const wrongChain = chainId !== kubMainnet.id

  return (
    <div className="wallet-bar">
      <span className="addr">
        {address?.slice(0, 6)}…{address?.slice(-4)}
      </span>
      {wrongChain ? (
        <button
          type="button"
          disabled={isSwitching}
          onClick={() => switchChain({ chainId: kubMainnet.id })}
        >
          {isSwitching ? 'Switching…' : 'Switch to KUB'}
        </button>
      ) : (
        <span className="ok">KUB · 96</span>
      )}
      <button type="button" onClick={() => disconnect()}>
        Disconnect
      </button>
    </div>
  )
}
