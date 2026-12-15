'use client'

import { useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  formatEther,
  formatUnits,
  parseEther,
  stringToHex,
  type Address,
  type Hash,
} from 'viem'
import {
  useBalance,
  useConnect,
  useConnection,
  useConnectors,
  useDisconnect,
  usePublicClient,
  useReadContract,
  useSwitchChain,
  useWalletClient,
  type Connector,
} from 'wagmi'
import {
  ACTIVE_KUB_CHAIN,
  IS_KUB_MAINNET,
  KUB_WALLET_RDNS,
  getKubScanAddressUrl,
  getKubScanTxUrl,
} from '@/config/chains'
import { KUB_MAINNET_CONTRACTS, USDT_ABI, USDT_DECIMALS } from '@/config/contracts'
import {
  DEFAULT_MARKET_RECIPIENT,
  formatKubPrice,
  kubPriceToWei,
  usdtPriceToRaw,
} from '@/config/economy'
import type { MarketCurrency } from '@/game/types'
import {
  formatKub,
  formatUsdt,
  formatWeb3Error,
  quoteKubToUsdt,
  sendKubLegacyTransaction,
  swapKubToUsdt,
  writeKubLegacyContract,
} from '@/lib/kubTx'

export interface LastTxRecord {
  hash: Hash
  label: string
  explorerUrl: string
  timestamp: number
}

export interface CategorizedConnector {
  connector: Connector
  label: string
  badge: string
  priority: number
}

function categorizeConnector(connector: Connector): CategorizedConnector {
  const id = connector.id.toLowerCase()
  const name = connector.name

  if (id === KUB_WALLET_RDNS) {
    return { connector, label: 'KUB Wallet (In-App)', badge: 'Official', priority: 0 }
  }
  if (id === 'walletconnect' || connector.type === 'walletConnect') {
    return { connector, label: 'KUB Wallet / QR (WalletConnect)', badge: 'Mobile & QR', priority: 1 }
  }
  if (id.includes('okex') || id.includes('okx')) {
    return { connector, label: 'OKX Wallet', badge: 'Extension', priority: 2 }
  }
  if (id.includes('rabby')) {
    return { connector, label: 'Rabby Wallet', badge: 'Extension', priority: 3 }
  }
  if (id.includes('metamask')) {
    return { connector, label: 'MetaMask', badge: 'Extension', priority: 4 }
  }
  if (id === 'injected') {
    return { connector, label: 'Browser Wallet', badge: 'Injected', priority: 9 }
  }
  return { connector, label: name || id, badge: 'Detected', priority: 5 }
}

export function useKubWallet() {
  // wagmi v3: useConnection() reports the wallet's REAL chainId (not config default).
  const { address, chainId, status, connector: activeConnector } = useConnection()
  const rawConnectors = useConnectors()
  const { mutateAsync: connectAsync, isPending: isConnecting } = useConnect()
  const { mutate: disconnect } = useDisconnect()
  const { mutateAsync: switchChainAsync, isPending: isSwitching } = useSwitchChain()

  const publicClient = usePublicClient({ chainId: ACTIVE_KUB_CHAIN.id })
  const { data: walletClient } = useWalletClient({ chainId: ACTIVE_KUB_CHAIN.id })

  const [txBusyLabel, setTxBusyLabel] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [lastTx, setLastTx] = useState<LastTxRecord | null>(null)

  const isConnected = status === 'connected' && Boolean(address)
  const isReconnecting = status === 'reconnecting' || status === 'connecting'
  const isOnActiveChain = isConnected && chainId === ACTIVE_KUB_CHAIN.id
  const isWrongChain = isConnected && chainId !== ACTIVE_KUB_CHAIN.id

  const shortAddress = address ? `${address.slice(0, 6)}…${address.slice(-4)}` : null
  const explorerAddressUrl = address ? getKubScanAddressUrl(address, ACTIVE_KUB_CHAIN.id) : null

  const [hasWindowEthereum, setHasWindowEthereum] = useState(false)

  useEffect(() => {
    const check = () => {
      const w = window as unknown as {
        ethereum?: unknown
        bitkeep?: { ethereum?: unknown }
        okxwallet?: unknown
      }
      setHasWindowEthereum(Boolean(w.ethereum || w.bitkeep?.ethereum || w.okxwallet))
    }
    check()
    window.addEventListener('ethereum#initialized', check, { once: true })
    const t = window.setTimeout(check, 600)
    return () => {
      window.removeEventListener('ethereum#initialized', check)
      window.clearTimeout(t)
    }
  }, [])

  const availableConnectors = useMemo(() => {
    const hasEip6963 = rawConnectors.some(
      (c) => c.id !== 'injected' && c.id !== 'walletConnect' && c.type !== 'walletConnect',
    )

    const filtered = rawConnectors.filter((c) => {
      // Hide generic "Injected" fallback when specific EIP-6963 wallets are discovered,
      // or when no browser wallet provider is injected yet.
      if (c.id === 'injected' && (hasEip6963 || !hasWindowEthereum)) return false
      return true
    })
    return filtered.map(categorizeConnector).sort((a, b) => a.priority - b.priority)
  }, [rawConnectors, hasWindowEthereum])

  const kubBalanceQuery = useBalance({
    address,
    chainId: ACTIVE_KUB_CHAIN.id,
    query: {
      enabled: isOnActiveChain && Boolean(address),
      staleTime: 30_000,
    },
  })

  const usdtBalanceQuery = useReadContract({
    address: KUB_MAINNET_CONTRACTS.USDT,
    abi: USDT_ABI,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: ACTIVE_KUB_CHAIN.id,
    query: {
      enabled: IS_KUB_MAINNET && isOnActiveChain && Boolean(address),
      staleTime: 30_000,
    },
  })

  // Cached 60s KUB -> USDT spot rate from KUBLERX QuoterV2 (fee tier 500)
  const kubUsdtRateQuery = useQuery({
    queryKey: ['kublerx-rate-1kub-usdt', ACTIVE_KUB_CHAIN.id],
    enabled: IS_KUB_MAINNET && Boolean(publicClient),
    staleTime: 60_000,
    queryFn: async () => {
      if (!publicClient) return null
      const out = await quoteKubToUsdt(publicClient, parseEther('1'))
      return Number(formatUnits(out, USDT_DECIMALS))
    },
  })

  const kubBalanceWei = kubBalanceQuery.data?.value
  const kubBalanceNumber = kubBalanceWei !== undefined ? Number(formatEther(kubBalanceWei)) : null
  const kubBalanceFormatted = formatKub(kubBalanceWei, 4)

  const usdtBalanceRaw = usdtBalanceQuery.data as bigint | undefined
  const usdtBalanceNumber =
    usdtBalanceRaw !== undefined ? Number(formatUnits(usdtBalanceRaw, USDT_DECIMALS)) : null
  const usdtBalanceFormatted = formatUsdt(usdtBalanceRaw, 2)

  const refreshBalances = useCallback(async () => {
    await Promise.allSettled([kubBalanceQuery.refetch(), usdtBalanceQuery.refetch()])
  }, [kubBalanceQuery, usdtBalanceQuery])

  const connectWallet = useCallback(
    async (connector: Connector) => {
      setErrorMessage(null)
      try {
        await connectAsync({ connector, chainId: ACTIVE_KUB_CHAIN.id })
        return true
      } catch (err) {
        const msg = formatWeb3Error(err)
        if (/provider not found/i.test(msg)) {
          setErrorMessage(
            'ไม่พบกระเป๋าในเบราว์เซอร์นี้ — เปิดใน Chrome ที่มี MetaMask / Rabby / OKX Wallet หรือใส่ NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ใน .env.local เพื่อสแกน QR ด้วย KUB Wallet',
          )
        } else {
          setErrorMessage(msg)
        }
        return false
      }
    },
    [connectAsync],
  )

  const switchToActiveChain = useCallback(async () => {
    setErrorMessage(null)
    try {
      await switchChainAsync({
        chainId: ACTIVE_KUB_CHAIN.id,
        addEthereumChainParameter: {
          chainName: ACTIVE_KUB_CHAIN.name,
          nativeCurrency: ACTIVE_KUB_CHAIN.nativeCurrency,
          rpcUrls: [...ACTIVE_KUB_CHAIN.rpcUrls.default.http],
          blockExplorerUrls: [ACTIVE_KUB_CHAIN.blockExplorers.default.url],
        },
      })
      return true
    } catch (err) {
      setErrorMessage(formatWeb3Error(err))
      return false
    }
  }, [switchChainAsync])

  /**
   * Settle a P2P Market purchase directly to the seller's wallet address
   * in either native KUB (down to 0.0000001 KUB) or Bridged USDT (down to 0.000001 USDT).
   */
  const payMarketBuy = useCallback(
    async (
      price: number,
      itemLabel: string,
      recipientAddress?: string,
      currency: MarketCurrency = 'KUB',
    ): Promise<(LastTxRecord & { kubPaid: string }) | null> => {
      if (!address || !publicClient || !walletClient) {
        setErrorMessage('Connect a KUB wallet first.')
        return null
      }
      if (currency === 'USDT' && !IS_KUB_MAINNET) {
        setErrorMessage('Bridged USDT settlement runs on KUB Mainnet (96) only.')
        return null
      }
      const paidLabel = formatKubPrice(price, currency)
      const to =
        recipientAddress && /^0x[a-fA-F0-9]{40}$/.test(recipientAddress)
          ? (recipientAddress as Address)
          : DEFAULT_MARKET_RECIPIENT
      setErrorMessage(null)
      setTxBusyLabel(`Buying ${itemLabel} (${paidLabel} ${currency})…`)
      try {
        const safeName = itemLabel.replace(/[^\w\s-]/g, '').slice(0, 28) || 'item'
        let hash: Hash
        if (currency === 'USDT') {
          const amountRaw = usdtPriceToRaw(price)
          const res = await writeKubLegacyContract({
            publicClient,
            walletClient,
            account: address as Address,
            address: KUB_MAINNET_CONTRACTS.USDT,
            abi: USDT_ABI,
            functionName: 'transfer',
            args: [to, amountRaw],
          })
          hash = res.hash
        } else {
          const value = kubPriceToWei(price)
          const memo = `VerdantRealms:P2P:Buy:${safeName}:${paidLabel}KUB`
          const res = await sendKubLegacyTransaction({
            publicClient,
            walletClient,
            account: address as Address,
            to,
            value,
            data: stringToHex(memo),
          })
          hash = res.hash
        }
        const record: LastTxRecord & { kubPaid: string } = {
          hash,
          label: `Buy ${safeName} · ${paidLabel} ${currency}`,
          explorerUrl: getKubScanTxUrl(hash, ACTIVE_KUB_CHAIN.id),
          timestamp: Date.now(),
          kubPaid: paidLabel,
        }
        setLastTx(record)
        void refreshBalances()
        return record
      } catch (err) {
        setErrorMessage(formatWeb3Error(err))
        return null
      } finally {
        setTxBusyLabel(null)
      }
    },
    [address, publicClient, walletClient, refreshBalances],
  )

  /**
   * Phase 1 live KUB Chain verification: sends a 0-value legacy self-tx with game memo data.
   * Confirms chain ID 96 + live eth_gasPrice + type: "legacy" end-to-end.
   */
  const sendChainCheckIn = useCallback(
    async (heroName = 'Adventurer'): Promise<LastTxRecord | null> => {
      if (!address || !publicClient || !walletClient) {
        setErrorMessage('Connect a KUB wallet first.')
        return null
      }
      setErrorMessage(null)
      setTxBusyLabel('Signing KUB Check-In…')
      try {
        const memo = `VerdantRealms:Frontier:CheckIn:${heroName.slice(0, 24)}`
        const { hash } = await sendKubLegacyTransaction({
          publicClient,
          walletClient,
          account: address as Address,
          to: address as Address,
          value: 0n,
          data: stringToHex(memo),
        })
        const record: LastTxRecord = {
          hash,
          label: 'KUB Frontier Check-In',
          explorerUrl: getKubScanTxUrl(hash, ACTIVE_KUB_CHAIN.id),
          timestamp: Date.now(),
        }
        setLastTx(record)
        void refreshBalances()
        return record
      } catch (err) {
        setErrorMessage(formatWeb3Error(err))
        return null
      } finally {
        setTxBusyLabel(null)
      }
    },
    [address, publicClient, walletClient, refreshBalances],
  )

  /**
   * Live 1-tx KUB -> Bridged USDT swap on KUBLERX SwapRouter (KUB Mainnet 96).
   */
  const executeSwapKubToUsdt = useCallback(
    async (kubAmountInput: string): Promise<(LastTxRecord & { usdtEstimated: string }) | null> => {
      if (!address || !publicClient || !walletClient) {
        setErrorMessage('Connect a KUB wallet on Mainnet first.')
        return null
      }
      if (!IS_KUB_MAINNET) {
        setErrorMessage('KUBLERX KUB → USDT swap runs on KUB Mainnet (96) only.')
        return null
      }

      let kubAmountWei: bigint
      try {
        kubAmountWei = parseEther(kubAmountInput.trim())
      } catch {
        setErrorMessage('Enter a valid KUB amount (e.g. 0.1).')
        return null
      }
      if (kubAmountWei <= 0n) {
        setErrorMessage('Amount must be greater than 0 KUB.')
        return null
      }

      setErrorMessage(null)
      setTxBusyLabel(`Swapping ${kubAmountInput} KUB → USDT…`)
      try {
        const { hash, quotedUsdtOut } = await swapKubToUsdt({
          publicClient,
          walletClient,
          account: address as Address,
          kubAmountWei,
        })
        const usdtEstimated = formatUsdt(quotedUsdtOut, 4)
        const record: LastTxRecord & { usdtEstimated: string } = {
          hash,
          label: `Swap ${kubAmountInput} KUB → ~${usdtEstimated} USDT`,
          explorerUrl: getKubScanTxUrl(hash, ACTIVE_KUB_CHAIN.id),
          timestamp: Date.now(),
          usdtEstimated,
        }
        setLastTx(record)
        void refreshBalances()
        return record
      } catch (err) {
        setErrorMessage(formatWeb3Error(err))
        return null
      } finally {
        setTxBusyLabel(null)
      }
    },
    [address, publicClient, walletClient, refreshBalances],
  )

  const clearError = useCallback(() => setErrorMessage(null), [])

  return {
    chain: ACTIVE_KUB_CHAIN,
    isMainnet: IS_KUB_MAINNET,
    address,
    shortAddress,
    explorerAddressUrl,
    chainId,
    status,
    activeConnectorName: activeConnector?.name ?? null,
    isConnected,
    isReconnecting,
    isOnActiveChain,
    isWrongChain,
    isConnecting,
    isSwitching,
    availableConnectors,
    kubBalanceWei,
    kubBalanceNumber,
    kubBalanceFormatted,
    usdtBalanceRaw,
    usdtBalanceNumber,
    usdtBalanceFormatted,
    kubUsdtRate: kubUsdtRateQuery.data ?? null,
    isBalancesLoading: kubBalanceQuery.isFetching || usdtBalanceQuery.isFetching,
    txBusyLabel,
    errorMessage,
    lastTx,
    clearError,
    connectWallet,
    disconnect,
    switchToActiveChain,
    refreshBalances,
    sendChainCheckIn,
    payMarketBuy,
    executeSwapKubToUsdt,
  }
}
