'use client'

import {
  ArrowRightLeft,
  Check,
  Copy,
  ExternalLink,
  Link2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Wallet,
  Zap,
} from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { ModalFrame } from '@/components/game/modals/ModalFrame'
import { KUB_MAINNET_CONTRACTS } from '@/config/contracts'
import { WALLETCONNECT_PROJECT_ID } from '@/config/wagmi'
import { useKubWallet } from '@/hooks/useKubWallet'

const emptySubscribe = () => () => {}

const QUICK_SWAP_AMOUNTS = ['0.1', '0.5', '1'] as const

export function ConnectWallet() {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  )

  const wallet = useKubWallet()
  const [modalOpen, setModalOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [swapInput, setSwapInput] = useState('0.1')

  useEffect(() => {
    const open = () => {
      wallet.clearError()
      setModalOpen(true)
    }
    window.addEventListener('vr:open-wallet', open)
    return () => window.removeEventListener('vr:open-wallet', open)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bind once; clearError is stable enough
  }, [])

  const handleCopyAddress = async () => {
    if (!wallet.address) return
    try {
      await navigator.clipboard.writeText(wallet.address)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Ignore clipboard permission errors
    }
  }

  const parsedSwapKub = Number.parseFloat(swapInput)
  const estimatedUsdt =
    wallet.kubUsdtRate && Number.isFinite(parsedSwapKub) && parsedSwapKub > 0
      ? (parsedSwapKub * wallet.kubUsdtRate).toFixed(4)
      : null

  if (!mounted || wallet.isReconnecting) {
    return (
      <div className="wallet-bar">
        <span className="ok">{wallet.chain.name}</span>
      </div>
    )
  }

  return (
    <>
      {/* Compact Top-Center RPG Wallet Dock */}
      <div className="wallet-bar">
        {!wallet.isConnected ? (
          <>
            <span className="ok">{wallet.isMainnet ? 'KUB Mainnet' : 'KUB Testnet'}</span>
            <button
              type="button"
              onClick={() => {
                wallet.clearError()
                setModalOpen(true)
              }}
              className="wallet-connect-btn flex items-center gap-1.5"
            >
              <Wallet className="h-3 w-3" />
              <span>Connect KUB Wallet</span>
            </button>
          </>
        ) : wallet.isWrongChain ? (
          <>
            <span className="addr">{wallet.shortAddress}</span>
            <button
              type="button"
              disabled={wallet.isSwitching}
              onClick={() => void wallet.switchToActiveChain()}
              className="wallet-warn-btn"
            >
              {wallet.isSwitching
                ? 'Switching…'
                : `Switch to ${wallet.chain.name} (${wallet.chain.id})`}
            </button>
            <button
              type="button"
              onClick={() => wallet.disconnect()}
              title="Disconnect wallet"
              aria-label="Disconnect wallet"
            >
              <LogOut className="h-3 w-3" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                wallet.clearError()
                setModalOpen(true)
              }}
              className="wallet-pill-trigger"
              title="Open KUB Chain Hub (Balances, Check-In, KUBLERX Swap)"
            >
              <span className="inline-flex items-center gap-1.5 ok">
                <span className="h-1.5 w-1.5 rounded-full bg-[#4ade80] animate-pulse" />
                <span>{wallet.isMainnet ? 'KUB Mainnet' : 'KUB Testnet'}</span>
              </span>
              <span className="text-[#b89862]/40">|</span>
              <span className="addr">{wallet.shortAddress}</span>
              <span className="text-[#b89862]/40 hidden sm:inline">|</span>
              <span className="ok hidden sm:inline">
                {wallet.kubBalanceFormatted} {wallet.chain.nativeCurrency.symbol}
              </span>
              {wallet.isMainnet && (
                <span className="font-mono-code text-[0.68rem] text-[#7dd3fc] hidden md:inline">
                  {wallet.usdtBalanceFormatted} USDT
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => wallet.disconnect()}
              title="Logout / เปลี่ยนกระเป๋า"
              aria-label="Logout wallet"
              className="text-[#fca5a5] hover:text-white px-1.5 py-0.5 inline-flex items-center gap-1 text-[10px] font-semibold"
            >
              <LogOut className="h-3 w-3" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </>
        )}
      </div>

      {/* RPG Wallet Picker & KUB Chain Hub Modal */}
      <ModalFrame
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={wallet.isConnected ? 'KUB Chain Hub' : 'Connect to KUB Chain'}
        subtitle={
          wallet.isConnected
            ? `${wallet.chain.name} (Chain ID ${wallet.chain.id}) · Legacy Tx (Type 0) · Live Gas`
            : `Select an EIP-6963 browser wallet or KUB Wallet (WalletConnect v2) on ${wallet.chain.name}`
        }
        icon={<Link2 className="h-3.5 w-3.5 text-[#7ee2b4]" />}
        maxWidthClass="max-w-lg"
        heightClass="h-[min(78vh,calc(100dvh-1.5rem))]"
      >
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {wallet.errorMessage && (
            <div className="rounded-sm border border-[#b92b27]/60 bg-[#291414] px-3 py-2 text-xs text-[#fca5a5]">
              {wallet.errorMessage}
            </div>
          )}

          {!wallet.isConnected ? (
            <>
              <div className="space-y-2">
                <div className="text-[10px] font-display uppercase tracking-[0.16em] text-[#cfa969] font-bold">
                  Available Wallets
                </div>
                {wallet.availableConnectors.length > 0 ? (
                  <div className="space-y-1.5">
                    {wallet.availableConnectors.map(({ connector, label, badge }) => (
                      <button
                        key={connector.uid}
                        type="button"
                        disabled={wallet.isConnecting}
                        onClick={async () => {
                          const ok = await wallet.connectWallet(connector)
                          if (ok) setModalOpen(false)
                        }}
                        className="rpg-slot w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer disabled:opacity-50"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Wallet className="h-4 w-4 text-[#e4c68b] shrink-0" />
                          <span className="text-xs font-bold text-[#f3ead8] truncate">{label}</span>
                        </span>
                        <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded-sm border border-[#b89862]/35 bg-[#1b1611] text-[#cfa969] shrink-0">
                          {badge}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="rpg-slot p-4 text-xs text-[#a89b86] space-y-2 leading-relaxed">
                    <div className="font-bold text-[#fca5a5]">
                      ไม่พบ Browser Wallet Extension ในเบราว์เซอร์นี้
                    </div>
                    <div>
                      เปิดเว็บนี้ในเบราว์เซอร์ที่ติดตั้ง{' '}
                      <a
                        href="https://metamask.io/download/"
                        target="_blank"
                        rel="noreferrer"
                        className="underline text-[#7dd3fc]"
                      >
                        MetaMask
                      </a>{' '}
                      / Rabby / OKX Wallet (ถ้าเปิดใน Cursor Preview หรือ Incognito จะไม่มี extension)
                      หรือเพิ่ม WalletConnect Project ID ด้านล่างเพื่อสแกน QR ด้วย{' '}
                      <b className="text-[#7ee2b4]">KUB Wallet</b> บนมือถือ
                    </div>
                  </div>
                )}

                {!WALLETCONNECT_PROJECT_ID && (
                  <div className="rounded-sm border border-[#b89862]/30 bg-[#17130f] px-3 py-2 text-[11px] text-[#b8ab96] leading-relaxed">
                    <b className="text-[#e7c986]">KUB Wallet Mobile / QR:</b> Add{' '}
                    <code className="font-mono-code text-[#7ee2b4]">
                      NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID
                    </code>{' '}
                    in <code className="font-mono-code">.env.local</code> (from{' '}
                    <a
                      href="https://cloud.reown.com"
                      target="_blank"
                      rel="noreferrer"
                      className="underline text-[#7dd3fc]"
                    >
                      cloud.reown.com
                    </a>
                    ) to enable WalletConnect QR &amp; mobile deep links.
                  </div>
                )}
              </div>

              <div className="rpg-slot p-3 space-y-1.5 text-[11px] text-[#a89b86]">
                <div className="flex items-center justify-between font-mono-code">
                  <span>Network</span>
                  <span className="text-[#7ee2b4] font-semibold">
                    {wallet.chain.name} (ID {wallet.chain.id})
                  </span>
                </div>
                <div className="flex items-center justify-between font-mono-code">
                  <span>RPC</span>
                  <span className="text-[#e6dccb] truncate max-w-[260px]">
                    {wallet.chain.rpcUrls.default.http[0]}
                  </span>
                </div>
                <div className="flex items-center justify-between font-mono-code">
                  <span>Tx Mode</span>
                  <span className="text-[#e6dccb]">Legacy (type 0) · Live eth_gasPrice</span>
                </div>
                <div className="pt-1 text-[10.5px] text-[#9e9384]">
                  You can play Verdant Realms immediately as a guest and connect your wallet anytime
                  to sync live KUB/USDT balances and sign on-chain actions.
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Connected Account & Balances */}
              <div className="rpg-slot p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-display uppercase tracking-[0.14em] text-[#a89b86]">
                      Connected via {wallet.activeConnectorName || 'Wallet'}
                    </div>
                    <div className="font-mono-code text-xs font-bold text-[#f2d69b] truncate mt-0.5">
                      {wallet.address}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyAddress()}
                      className="rpg-btn-iron p-1.5"
                      title="Copy address"
                      aria-label="Copy wallet address"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-[#7ee2b4]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    {wallet.explorerAddressUrl && (
                      <a
                        href={wallet.explorerAddressUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="rpg-btn-iron p-1.5 inline-flex items-center"
                        title="View on KubScan"
                        aria-label="View address on KubScan"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={wallet.isBalancesLoading}
                      onClick={() => void wallet.refreshBalances()}
                      className="rpg-btn-iron p-1.5"
                      title="Refresh on-chain balances"
                      aria-label="Refresh on-chain balances"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${wallet.isBalancesLoading ? 'animate-spin' : ''}`}
                      />
                    </button>
                  </div>
                </div>

                {wallet.isWrongChain ? (
                  <button
                    type="button"
                    disabled={wallet.isSwitching}
                    onClick={() => void wallet.switchToActiveChain()}
                    className="rpg-btn-brass w-full py-2 text-xs font-bold"
                  >
                    {wallet.isSwitching
                      ? 'Switching Network…'
                      : `Switch Wallet to ${wallet.chain.name} (Chain ID ${wallet.chain.id})`}
                  </button>
                ) : (
                  <div className="grid grid-cols-2 gap-2 font-mono-code">
                    <div className="rounded-sm border border-[#2ea875]/35 bg-[#101c16] px-3 py-2">
                      <div className="text-[10px] text-[#8ab8a3]">
                        Native {wallet.chain.nativeCurrency.symbol}
                      </div>
                      <div className="text-sm font-bold text-[#7ee2b4] mt-0.5">
                        {wallet.kubBalanceFormatted} {wallet.chain.nativeCurrency.symbol}
                      </div>
                    </div>
                    <div className="rounded-sm border border-[#38bdf8]/35 bg-[#101822] px-3 py-2">
                      <div className="text-[10px] text-[#8db2c9]">
                        Bridged USDT {wallet.isMainnet ? '(6 dec)' : '(Mainnet only)'}
                      </div>
                      <div className="text-sm font-bold text-[#7dd3fc] mt-0.5">
                        {wallet.isMainnet ? `${wallet.usdtBalanceFormatted} USDT` : '—'}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Phase 1 On-Chain Proof: Legacy Check-In */}
              {wallet.isOnActiveChain && (
                <div className="rpg-slot p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-display uppercase tracking-[0.14em] text-[#cfa969] font-bold">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#7ee2b4]" />
                      <span>Phase 1 · Verify On-Chain Connection</span>
                    </div>
                    <span className="font-mono-code text-[10px] text-[#9e9384]">0 KUB + gas</span>
                  </div>
                  <p className="text-[11px] text-[#b8ab96] leading-relaxed">
                    Send a 0-KUB legacy transaction (
                    <code className="font-mono-code text-[#e7c986]">type: 0</code> + live gas price)
                    to verify end-to-end KUB Chain signing and get a live KubScan transaction hash.
                  </p>
                  <button
                    type="button"
                    disabled={Boolean(wallet.txBusyLabel)}
                    onClick={() => void wallet.sendChainCheckIn()}
                    className="rpg-btn-brass w-full py-2 text-xs font-extrabold flex items-center justify-center gap-1.5"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span>{wallet.txBusyLabel || 'Send KUB Frontier Check-In Tx'}</span>
                  </button>
                </div>
              )}

              {/* Built-In 1-Tx KUB -> USDT Swap via KUBLERX (Mainnet 96) */}
              {wallet.isMainnet && wallet.isOnActiveChain && (
                <div className="rpg-slot p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-display uppercase tracking-[0.14em] text-[#7dd3fc] font-bold">
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                      <span>KUBLERX Swap · KUB → USDT (1 Tx)</span>
                    </div>
                    {wallet.kubUsdtRate !== null && (
                      <span className="font-mono-code text-[10px] text-[#a89b86]">
                        1 KUB ≈ {wallet.kubUsdtRate.toFixed(3)} USDT
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="0.01"
                      step="0.05"
                      value={swapInput}
                      onChange={(e) => setSwapInput(e.target.value)}
                      aria-label="Amount of KUB to swap to USDT"
                      className="flex-1 bg-[#0d0b09] border border-[#b89862]/40 px-2.5 py-1.5 font-mono-code text-xs text-[#7ee2b4] rounded-sm focus:border-[#e4c68b] focus:outline-none"
                    />
                    {QUICK_SWAP_AMOUNTS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setSwapInput(amt)}
                        className="rpg-btn-iron px-2 py-1.5 font-mono-code text-[10.5px]"
                      >
                        {amt}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between text-[10.5px] font-mono-code text-[#a89b86]">
                    <span>Pool 0.05% · Slippage 0.5%</span>
                    <span className="text-[#7dd3fc]">
                      Est. {estimatedUsdt ? `~${estimatedUsdt} USDT` : '—'}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(wallet.txBusyLabel)}
                    onClick={() => void wallet.executeSwapKubToUsdt(swapInput)}
                    className="rpg-btn-iron w-full py-2 text-xs font-bold text-[#7dd3fc] border-[#38bdf8]/45 hover:border-[#38bdf8]"
                  >
                    {wallet.txBusyLabel ? wallet.txBusyLabel : `Swap ${swapInput || '0'} KUB → USDT`}
                  </button>
                  <div className="text-[9.5px] font-mono-code text-[#7e7568] truncate">
                    USDT: {KUB_MAINNET_CONTRACTS.USDT}
                  </div>
                </div>
              )}

              {/* Confirmed Tx Receipt Banner */}
              {wallet.lastTx && (
                <div className="rounded-sm border border-[#2ea875]/55 bg-[#12261e] px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#7ee2b4] truncate">
                      ✓ {wallet.lastTx.label}
                    </div>
                    <div className="font-mono-code text-[10px] text-[#a7d7c2] truncate mt-0.5">
                      {wallet.lastTx.hash}
                    </div>
                  </div>
                  <a
                    href={wallet.lastTx.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rpg-btn-iron px-2.5 py-1 text-[10.5px] font-mono-code text-[#7ee2b4] shrink-0 inline-flex items-center gap-1"
                  >
                    <span>KubScan</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}

              {/* Disconnect */}
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => {
                    wallet.disconnect()
                    setModalOpen(false)
                  }}
                  className="rpg-btn-iron px-3 py-1.5 text-xs text-[#e5989b] inline-flex items-center gap-1.5"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Disconnect Wallet</span>
                </button>
              </div>
            </>
          )}
        </div>
      </ModalFrame>
    </>
  )
}
