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
import { WALLETCONNECT_PROJECT_ID } from '@/config/wagmi'
import { useKubWallet } from '@/hooks/useKubWallet'

const emptySubscribe = () => () => {}

const QUICK_SWAP_AMOUNTS = ['0.1', '0.5', '1'] as const

export function ConnectWallet({ hideBar = false }: { hideBar?: boolean } = {}) {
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
    if (hideBar) return null
    return (
      <div className="wallet-bar">
        <span className="ok">{wallet.chain.name}</span>
      </div>
    )
  }

  return (
    <>
      {/* Compact Top-Center Stud Wallet Dock */}
      {!hideBar && <div className="wallet-bar">
        {!wallet.isConnected ? (
          <>
            <span className="inline-flex items-center gap-1.5 ok">
              <img
                src="/stud-ui/icons_ink/kub_coin.svg"
                alt="KUB"
                draggable={false}
                className="h-3.5 w-3.5 object-contain shrink-0 pointer-events-none"
              />
              <span>{wallet.isMainnet ? 'KUB Mainnet' : 'KUB Testnet'}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                window.dispatchEvent(new Event('vr:open-wallet'))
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
              className="wallet-logout-btn inline-flex items-center"
            >
              <LogOut className="h-3 w-3" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                window.dispatchEvent(new Event('vr:open-wallet'))
              }}
              className="wallet-pill-trigger"
              title="Open KUB Chain Hub (Balances, Check-In, KUBLERX Swap)"
            >
              <span className="inline-flex items-center gap-1.5 ok">
                <span className="h-2 w-2 rounded-full border border-[#161820] bg-[#3be826] shadow-[0_0_6px_#3be826]" />
                <span>{wallet.isMainnet ? 'KUB Mainnet' : 'KUB Testnet'}</span>
              </span>
              <span className="h-3.5 w-[2px] bg-[#161820]" />
              <span className="addr">{wallet.shortAddress}</span>
              <span className="h-3.5 w-[2px] bg-[#161820] hidden sm:inline-block" />
              <span className="ok hidden sm:inline-flex items-center gap-1">
                <img
                  src="/stud-ui/icons_ink/kub_coin.svg"
                  alt="KUB"
                  draggable={false}
                  className="h-3.5 w-3.5 object-contain shrink-0 pointer-events-none"
                />
                <span>
                  {wallet.kubBalanceFormatted} {wallet.chain.nativeCurrency.symbol}
                </span>
              </span>
              {wallet.isMainnet && (
                <>
                  <span className="h-3.5 w-[2px] bg-[#161820] hidden md:inline-block" />
                  <span className="font-mono-code text-[0.68rem] font-extrabold text-[#60a5fa] stud-text-stroke-sm hidden md:inline-flex items-center gap-1">
                    <img
                      src="/stud-ui/icons_ink/usdt_coin.svg"
                      alt="USDT"
                      draggable={false}
                      className="h-3.5 w-3.5 object-contain shrink-0 pointer-events-none"
                    />
                    <span>{wallet.usdtBalanceFormatted} USDT</span>
                  </span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => wallet.disconnect()}
              title="Logout / เปลี่ยนกระเป๋า"
              aria-label="Logout wallet"
              className="wallet-logout-btn inline-flex items-center gap-1"
            >
              <LogOut className="h-3 w-3" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </>
        )}
      </div>}

      {/* RPG Wallet Picker & KUB Chain Hub Modal */}
      <ModalFrame
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={wallet.isConnected ? 'KUB Chain Hub' : 'Connect Wallet'}
        subtitle={
          wallet.isConnected
            ? `${wallet.chain.name} · Chain ID ${wallet.chain.id}`
            : `เลือกวิธีเชื่อมต่อกระเป๋า (${wallet.chain.name})`
        }
        headerGradient={
          wallet.isConnected
            ? 'linear-gradient(180deg, #27c93f 0%, #109624 100%)'
            : 'linear-gradient(180deg, #2ca4ff 0%, #006be6 100%)'
        }
        icon={<Link2 className="h-4 w-4 text-[#ffd624]" />}
        maxWidthClass="max-w-md"
        heightClass="h-auto max-h-[min(86vh,calc(100dvh-1.5rem))]"
      >
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-[#2a2f3d]/95">
          {wallet.errorMessage && (
            <div className="rounded-[8px] border-2 border-[#161820] bg-[#3a1620] px-3 py-2 text-xs font-semibold text-[#ff8aa1]">
              {wallet.errorMessage}
            </div>
          )}

          {!wallet.isConnected ? (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-display uppercase tracking-[0.14em] text-[#ffd624] font-extrabold stud-text-stroke-sm">
                    Choose Wallet
                  </span>
                  <span className="font-mono-code text-[10px] font-bold px-2 py-0.5 rounded-[5px] bg-[#1e222d] border border-[#161820] text-[#4ade80]">
                    {wallet.chain.name} · ID {wallet.chain.id}
                  </span>
                </div>

                {wallet.availableConnectors.length > 0 ? (
                  <div className="space-y-2">
                    {wallet.availableConnectors.map(({ connector, label, badge }) => {
                      const isPrimaryKub =
                        connector.id.toLowerCase().includes('kub') ||
                        connector.type === 'walletConnect' ||
                        connector.id.toLowerCase().includes('walletconnect')
                      return (
                        <button
                          key={connector.uid}
                          type="button"
                          disabled={wallet.isConnecting}
                          onClick={async () => {
                            const isWalletConnect =
                              connector.type === 'walletConnect' ||
                              connector.id.toLowerCase().includes('walletconnect')
                            if (isWalletConnect) {
                              // Close <dialog> before opening WalletConnect QR modal so Top Layer does not block it
                              setModalOpen(false)
                            }
                            const ok = await wallet.connectWallet(connector)
                            if (ok) {
                              setModalOpen(false)
                            } else if (isWalletConnect) {
                              setModalOpen(true)
                            }
                          }}
                          className={`stud-btn ${
                            isPrimaryKub ? 'stud-btn-green' : 'stud-btn-slate'
                          } w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#ffe600]`}
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border-2 border-[#161820] bg-[#1e222d]/85">
                              <Wallet className="h-4 w-4 text-[#ffd624]" />
                            </span>
                            <span className="min-w-0">
                              <span className="block font-display text-sm font-extrabold stud-text-stroke-sm truncate">
                                {label}
                              </span>
                              <span className="block text-[10.5px] font-semibold text-white/85 truncate">
                                {isPrimaryKub
                                  ? 'สแกน QR Code หรือเปิดแอป KUB Wallet'
                                  : 'เชื่อมต่อผ่าน Browser Extension'}
                              </span>
                            </span>
                          </span>
                          <span className="font-mono-code text-[10px] font-extrabold px-2 py-0.5 rounded-[5px] border-2 border-[#161820] bg-[#1e222d] text-[#ffd624] shrink-0">
                            {badge}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <div className="rpg-slot p-3.5 text-xs text-[#cfd7e8] space-y-2 leading-relaxed">
                    <div className="font-bold text-[#ff8aa1]">
                      ไม่พบ Browser Wallet Extension ในเบราว์เซอร์นี้
                    </div>
                    <div className="text-[11px] text-[#aeb8cc]">
                      เปิดในเบราว์เซอร์ที่ติดตั้ง{' '}
                      <a
                        href="https://metamask.io/download/"
                        target="_blank"
                        rel="noreferrer"
                        className="underline text-[#7dd3fc]"
                      >
                        MetaMask
                      </a>{' '}
                      / Rabby / OKX หรือตั้งค่า WalletConnect เพื่อสแกน QR ด้วย{' '}
                      <b className="text-[#4ade80]">KUB Wallet</b> บนมือถือ
                    </div>
                  </div>
                )}

                {!WALLETCONNECT_PROJECT_ID && (
                  <div className="rounded-[8px] border-2 border-[#161820] bg-[#1e222d] px-3 py-2 text-[11px] text-[#aeb8cc] leading-relaxed">
                    <b className="text-[#ffd624]">KUB Wallet Mobile / QR:</b> เพิ่ม{' '}
                    <code className="font-mono-code text-[#4ade80]">
                      NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID
                    </code>{' '}
                    ใน <code className="font-mono-code">.env.local</code> (จาก{' '}
                    <a
                      href="https://cloud.reown.com"
                      target="_blank"
                      rel="noreferrer"
                      className="underline text-[#7dd3fc]"
                    >
                      cloud.reown.com
                    </a>
                    ) เพื่อเปิดใช้งาน QR Code
                  </div>
                )}
              </div>

              <div className="rounded-[8px] border-2 border-[#161820] bg-[#1f2430] px-3.5 py-2.5 text-[11px] text-[#cfd7e8] leading-relaxed">
                เล่นฟรีได้ทันทีแบบ Guest และเชื่อมต่อกระเป๋าได้ทุกเมื่อเพื่อเซฟตัวละครและซื้อขาย P2P บน KUB Chain
              </div>
            </>
          ) : (
            <>
              {/* Connected Account & Balances */}
              <div className="rpg-slot p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-display font-extrabold uppercase tracking-[0.14em] text-[#9aa5bd]">
                      Connected · {wallet.activeConnectorName || 'Wallet'}
                    </div>
                    <div className="font-mono-code text-xs font-extrabold text-[#ffd624] truncate mt-0.5">
                      {wallet.address}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyAddress()}
                      className="stud-btn stud-btn-slate p-1.5"
                      title="Copy address"
                      aria-label="Copy wallet address"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-[#4ade80]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    {wallet.explorerAddressUrl && (
                      <a
                        href={wallet.explorerAddressUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="stud-btn stud-btn-slate p-1.5 inline-flex items-center"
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
                      className="stud-btn stud-btn-slate p-1.5"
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
                    className="stud-btn stud-btn-gold w-full py-2 text-xs font-extrabold stud-text-stroke-sm"
                  >
                    {wallet.isSwitching
                      ? 'Switching Network…'
                      : `Switch to ${wallet.chain.name} (${wallet.chain.id})`}
                  </button>
                ) : (
                  <div className="grid grid-cols-2 gap-2 font-mono-code">
                    <div className="rounded-[8px] border-2 border-[#161820] bg-[#162b20] px-2.5 py-2 flex items-center gap-2.5">
                      <img
                        src="/stud-ui/icons_ink/kub_coin.svg"
                        alt="KUB"
                        draggable={false}
                        className="w-7 h-7 object-contain shrink-0 pointer-events-none"
                      />
                      <div className="min-w-0">
                        <div className="text-[9.5px] font-bold text-[#9aa5bd]">
                          Native {wallet.chain.nativeCurrency.symbol}
                        </div>
                        <div className="text-xs font-extrabold text-[#4ade80] stud-text-stroke-sm truncate">
                          {wallet.kubBalanceFormatted} {wallet.chain.nativeCurrency.symbol}
                        </div>
                      </div>
                    </div>
                    <div className="rounded-[8px] border-2 border-[#161820] bg-[#162538] px-2.5 py-2 flex items-center gap-2.5">
                      <img
                        src="/stud-ui/icons_ink/usdt_coin.svg"
                        alt="USDT"
                        draggable={false}
                        className="w-7 h-7 object-contain shrink-0 pointer-events-none"
                      />
                      <div className="min-w-0">
                        <div className="text-[9.5px] font-bold text-[#9aa5bd]">
                          Bridged USDT
                        </div>
                        <div className="text-xs font-extrabold text-[#60a5fa] stud-text-stroke-sm truncate">
                          {wallet.isMainnet ? `${wallet.usdtBalanceFormatted} USDT` : 'Mainnet only'}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* On-Chain Check-In */}
              {wallet.isOnActiveChain && (
                <div className="rpg-slot p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[10.5px] font-display uppercase tracking-wider text-[#ffd624] font-extrabold stud-text-stroke-sm">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#4ade80]" />
                      <span>On-Chain Check-In</span>
                    </span>
                    <span className="font-mono-code text-[9.5px] font-bold px-1.5 py-0.5 rounded-[4px] bg-[#161820] text-[#aeb8cc]">
                      0 KUB + gas
                    </span>
                  </div>
                  <p className="text-[11px] text-[#cfd7e8] leading-snug">
                    ส่งธุรกรรมยืนยันตัวตนบน KUB Chain (Legacy Tx) เพื่อรับ KubScan Tx Hash
                  </p>
                  <button
                    type="button"
                    disabled={Boolean(wallet.txBusyLabel)}
                    onClick={() => void wallet.sendChainCheckIn()}
                    className="stud-btn stud-btn-gold w-full py-2 text-xs font-extrabold stud-text-stroke-sm flex items-center justify-center gap-1.5"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span>{wallet.txBusyLabel || 'Send KUB Check-In Tx'}</span>
                  </button>
                </div>
              )}

              {/* Built-In 1-Tx KUB -> USDT Swap via KUBLERX (Mainnet 96) */}
              {wallet.isMainnet && wallet.isOnActiveChain && (
                <div className="rpg-slot p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[10.5px] font-display uppercase tracking-wider text-[#60a5fa] font-extrabold stud-text-stroke-sm">
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                      <span>KUBLERX Swap · KUB → USDT</span>
                    </span>
                    {wallet.kubUsdtRate !== null && (
                      <span className="font-mono-code text-[10px] font-bold text-[#aeb8cc]">
                        1 KUB ≈ {wallet.kubUsdtRate.toFixed(3)} USDT
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min="0.01"
                      step="0.05"
                      value={swapInput}
                      onChange={(e) => setSwapInput(e.target.value)}
                      aria-label="Amount of KUB to swap to USDT"
                      className="flex-1 bg-[#161922] border-2 border-[#161820] px-2.5 py-1.5 font-mono-code text-xs font-bold text-[#4ade80] rounded-[7px] shadow-[inset_0_2px_4px_rgba(0,0,0,0.45)] focus:border-[#2ca4ff] focus:outline-none"
                    />
                    {QUICK_SWAP_AMOUNTS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setSwapInput(amt)}
                        className={`stud-btn px-2.5 py-1.5 font-mono-code text-[10.5px] font-extrabold stud-text-stroke-sm ${
                          swapInput === amt ? 'stud-btn-blue' : 'stud-btn-slate'
                        }`}
                      >
                        {amt}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between text-[10.5px] font-mono-code text-[#aeb8cc]">
                    <span>Pool 0.05% · Slippage 0.5%</span>
                    <span className="font-bold text-[#60a5fa]">
                      Est. {estimatedUsdt ? `~${estimatedUsdt} USDT` : '—'}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(wallet.txBusyLabel)}
                    onClick={() => void wallet.executeSwapKubToUsdt(swapInput)}
                    className="stud-btn stud-btn-blue w-full py-2 text-xs font-extrabold stud-text-stroke-sm"
                  >
                    {wallet.txBusyLabel ? wallet.txBusyLabel : `Swap ${swapInput || '0'} KUB → USDT`}
                  </button>
                </div>
              )}

              {/* Confirmed Tx Receipt Banner */}
              {wallet.lastTx && (
                <div className="rounded-[8px] border-2 border-[#161820] bg-[#143321] px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-[#4ade80] truncate">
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
                    className="stud-btn stud-btn-green px-2.5 py-1 text-[10.5px] font-mono-code font-extrabold stud-text-stroke-sm shrink-0 inline-flex items-center gap-1"
                  >
                    <span>KubScan</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}

              {/* Disconnect */}
              <button
                type="button"
                onClick={() => {
                  wallet.disconnect()
                  setModalOpen(false)
                }}
                className="stud-btn stud-btn-pink w-full py-2 text-xs font-extrabold stud-text-stroke-sm inline-flex items-center justify-center gap-1.5"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Disconnect Wallet</span>
              </button>
            </>
          )}
        </div>
      </ModalFrame>
    </>
  )
}
