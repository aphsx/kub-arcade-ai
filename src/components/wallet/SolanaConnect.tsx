'use client'

import { ExternalLink, LogOut, Sparkles } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import { useConnection } from 'wagmi'
import { ModalFrame } from '@/components/game/modals/ModalFrame'
import { type SolanaCluster, useSolanaPassport } from '@/hooks/useSolanaPassport'

const emptySubscribe = () => () => {}

export function SolanaConnect() {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  )
  const { address: kubAddress } = useConnection()
  const sol = useSolanaPassport()
  const [modalOpen, setModalOpen] = useState(false)

  if (!mounted) return null

  return (
    <>
      <div className="wallet-bar">
        {!sol.isConnected ? (
          <button
            type="button"
            onClick={() => {
              sol.clearError()
              setModalOpen(true)
            }}
            className="flex items-center gap-1.5 !border-[#c084fc]/55 !text-[#d8b4fe]"
            title="Connect Solana Wallet for Cross-Chain Traveler Aura (+5 ATK / +5% CRIT on NFT Forge)"
          >
            <Sparkles className="h-3 w-3 text-[#c084fc]" />
            <span>Solana</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              sol.clearError()
              setModalOpen(true)
            }}
            className="wallet-pill-trigger"
            title="Solana Frontier Passport Active (+5 ATK / +5% CRIT on NFT Forge)"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#c084fc] animate-pulse" />
            <span className="font-mono-code text-[0.68rem] text-[#d8b4fe]">
              SOL · {sol.shortAddress}
            </span>
            {sol.solBalance !== null && (
              <span className="font-mono-code text-[0.68rem] text-[#e9d5ff] hidden sm:inline">
                {sol.solBalance.toFixed(3)} SOL
              </span>
            )}
          </button>
        )}
      </div>

      <ModalFrame
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Solana Frontier Passport"
        subtitle="Cross-Chain Booster · Link Solana wallet for +5 ATK/+5% CRIT Forge Aura & on-chain Solscan proof"
        icon={<Sparkles className="h-3.5 w-3.5 text-[#c084fc]" />}
        maxWidthClass="max-w-md"
        heightClass="h-[min(70vh,calc(100dvh-1.5rem))]"
      >
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {sol.errorMessage && (
            <div className="rounded-sm border border-[#b92b27]/60 bg-[#291414] px-3 py-2 text-xs text-[#fca5a5]">
              {sol.errorMessage}
            </div>
          )}

          {/* Cluster Switch */}
          <div className="flex items-center justify-between rpg-slot px-3 py-2 text-xs">
            <span className="text-[#a89b86] font-mono-code">Solana Network</span>
            <div className="flex gap-1">
              {(['devnet', 'mainnet-beta'] as SolanaCluster[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => sol.setCluster(c)}
                  className={`px-2 py-0.5 text-[10.5px] font-mono-code rounded-sm border ${
                    sol.cluster === c
                      ? 'border-[#c084fc] bg-[#2a1938] text-[#e9d5ff]'
                      : 'border-[#b89862]/25 bg-[#15120e] text-[#9e9384]'
                  }`}
                >
                  {c === 'devnet' ? 'Devnet (Free)' : 'Mainnet'}
                </button>
              ))}
            </div>
          </div>

          {!sol.isConnected ? (
            <div className="rpg-slot p-4 space-y-3">
              <p className="text-xs text-[#d6cbb8] leading-relaxed">
                Solana <b className="text-[#fca5a5]">ไม่ใช่สกุลเงินซื้อขายในตลาด</b> — ใช้{' '}
                <b className="text-[#7ee2b4]">KUB / Bridged USDT</b> บน KUB Wallet แทน · เชื่อม{' '}
                <b className="text-[#d8b4fe]">Phantom / Solflare</b> เฉพาะโบนัส Forge Aura{' '}
                <span className="text-[#d8b4fe] font-mono-code">+5 ATK · +5% CRIT</span> + proof บน
                Solscan
              </p>
              <button
                type="button"
                onClick={() => void sol.connect()}
                className="rpg-btn-brass w-full py-2 text-xs font-extrabold"
              >
                Connect Phantom / Solflare
              </button>
            </div>
          ) : (
            <>
              <div className="rpg-slot p-3.5 space-y-2">
                <div className="flex items-center justify-between text-[10px] font-mono-code text-[#c084fc]">
                  <span>✓ {sol.walletName || 'Solana'} Connected · Aura Active</span>
                  <span>
                    {sol.solBalance !== null ? `${sol.solBalance.toFixed(4)} SOL` : '…'}
                  </span>
                </div>
                <div className="font-mono-code text-[11px] text-[#e9d5ff] break-all">
                  {sol.address}
                </div>
                {kubAddress && (
                  <div className="text-[10px] font-mono-code text-[#7ee2b4] truncate">
                    Linked KUB Wallet: {kubAddress}
                  </div>
                )}
              </div>

              <div className="rpg-slot p-3.5 space-y-2.5">
                <div className="text-[10.5px] font-display uppercase tracking-[0.14em] text-[#d8b4fe] font-bold">
                  On-Chain Cross-Chain Proof (SPL Memo)
                </div>
                <p className="text-[11px] text-[#b8ab96] leading-relaxed">
                  Write a verifiable JSON attestation on Solana linking your Verdant Realms KUB
                  wallet and Hero Passport, producing a live Solscan transaction link.
                </p>
                <button
                  type="button"
                  disabled={Boolean(sol.busyLabel)}
                  onClick={() =>
                    void sol.notarizeCrossChainProof({
                      kubAddress: kubAddress || undefined,
                      event: 'VERDANT_KUB_SOLANA_PASSPORT',
                    })
                  }
                  className="rpg-btn-brass w-full py-2 text-xs font-extrabold"
                >
                  {sol.busyLabel || 'Inscribe Cross-Chain Proof on Solana'}
                </button>
              </div>

              {sol.lastSolTx && (
                <div className="rounded-sm border border-[#c084fc]/55 bg-[#1d1229] px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#e9d5ff] truncate">
                      ✓ {sol.lastSolTx.label}
                    </div>
                    <div className="font-mono-code text-[10px] text-[#c4b5fd] truncate mt-0.5">
                      {sol.lastSolTx.signature}
                    </div>
                  </div>
                  <a
                    href={sol.lastSolTx.solscanUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rpg-btn-iron px-2.5 py-1 text-[10.5px] font-mono-code text-[#d8b4fe] shrink-0 inline-flex items-center gap-1"
                  >
                    <span>Solscan</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    void sol.disconnect()
                    setModalOpen(false)
                  }}
                  className="rpg-btn-iron px-3 py-1.5 text-xs text-[#e5989b] inline-flex items-center gap-1.5"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Disconnect Solana</span>
                </button>
              </div>
            </>
          )}
        </div>
      </ModalFrame>
    </>
  )
}
