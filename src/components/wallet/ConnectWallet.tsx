'use client'

import { useSyncExternalStore } from 'react'
import { useAccount, useConnect, useDisconnect, useSwitchChain } from 'wagmi'
import { kubMainnet } from '@/config/chains'
import { WALLETCONNECT_PROJECT_ID } from '@/config/wagmi'

const emptySubscribe = () => () => {}

export function ConnectWallet() {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  )
  const { address, isConnected, isConnecting, isReconnecting, chainId } = useAccount()
  const { connectors, connect, isPending } = useConnect()
  const { disconnect } = useDisconnect()
  const { switchChain, isPending: isSwitching } = useSwitchChain()

  if (!mounted || isReconnecting) {
    return <div className="wallet-bar">KUB · 96</div>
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
        {!WALLETCONNECT_PROJECT_ID && (
          <span className="hint">WC: set NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID</span>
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
