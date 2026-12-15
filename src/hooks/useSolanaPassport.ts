'use client'

import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js'
import { useCallback, useEffect, useState } from 'react'

export type SolanaCluster = 'devnet' | 'mainnet-beta'

const SOLANA_RPC: Record<SolanaCluster, string> = {
  devnet: 'https://api.devnet.solana.com',
  'mainnet-beta': 'https://api.mainnet-beta.solana.com',
}

/** Official Solana SPL Memo Program (live on both Mainnet-Beta and Devnet). */
const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')

interface InjectedSolanaProvider {
  isPhantom?: boolean
  isSolflare?: boolean
  publicKey?: { toBase58(): string; toString(): string } | null
  connect(opts?: { onlyIfTrusted?: boolean }): Promise<{ publicKey: { toBase58(): string } }>
  disconnect(): Promise<void>
  signAndSendTransaction(
    tx: Transaction,
  ): Promise<{ signature: string } | string>
}

function getInjectedSolanaProvider(): { provider: InjectedSolanaProvider; name: string } | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    phantom?: { solana?: InjectedSolanaProvider }
    solflare?: InjectedSolanaProvider
    solana?: InjectedSolanaProvider
  }
  if (w.phantom?.solana) return { provider: w.phantom.solana, name: 'Phantom' }
  if (w.solflare) return { provider: w.solflare, name: 'Solflare' }
  if (w.solana) return { provider: w.solana, name: w.solana.isPhantom ? 'Phantom' : 'Solana Wallet' }
  return null
}

export interface SolanaTxRecord {
  signature: string
  label: string
  solscanUrl: string
  cluster: SolanaCluster
}

export function getSolscanTxUrl(signature: string, cluster: SolanaCluster): string {
  return cluster === 'devnet'
    ? `https://solscan.io/tx/${signature}?cluster=devnet`
    : `https://solscan.io/tx/${signature}`
}

export function useSolanaPassport() {
  const [cluster, setCluster] = useState<SolanaCluster>('devnet')
  const [address, setAddress] = useState<string | null>(null)
  const [walletName, setWalletName] = useState<string | null>(null)
  const [solBalance, setSolBalance] = useState<number | null>(null)
  const [busyLabel, setBusyLabel] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [lastSolTx, setLastSolTx] = useState<SolanaTxRecord | null>(null)

  const fetchBalance = useCallback(
    async (pubkeyStr: string, targetCluster: SolanaCluster) => {
      try {
        const conn = new Connection(SOLANA_RPC[targetCluster], 'confirmed')
        const lamports = await conn.getBalance(new PublicKey(pubkeyStr))
        setSolBalance(Number(lamports) / LAMPORTS_PER_SOL)
      } catch {
        setSolBalance(null)
      }
    },
    [],
  )

  useEffect(() => {
    if (!address) return
    let cancelled = false
    const conn = new Connection(SOLANA_RPC[cluster], 'confirmed')
    void conn
      .getBalance(new PublicKey(address))
      .then((lamports) => {
        if (!cancelled) setSolBalance(Number(lamports) / LAMPORTS_PER_SOL)
      })
      .catch(() => {
        if (!cancelled) setSolBalance(null)
      })
    return () => {
      cancelled = true
    }
  }, [address, cluster])

  const connect = useCallback(async () => {
    setErrorMessage(null)
    const found = getInjectedSolanaProvider()
    if (!found) {
      setErrorMessage('No Solana wallet detected. Install Phantom (phantom.app) or Solflare.')
      return false
    }
    try {
      const resp = await found.provider.connect()
      const pubkey = resp?.publicKey?.toBase58() || found.provider.publicKey?.toBase58() || null
      if (!pubkey) throw new Error('Wallet returned no public key.')
      setAddress(pubkey)
      setWalletName(found.name)
      void fetchBalance(pubkey, cluster)
      return true
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Solana wallet connection rejected.'
      setErrorMessage(msg)
      return false
    }
  }, [cluster, fetchBalance])

  const disconnect = useCallback(async () => {
    const found = getInjectedSolanaProvider()
    try {
      await found?.provider.disconnect()
    } catch {
      // Ignore disconnect errors
    }
    setAddress(null)
    setWalletName(null)
    setSolBalance(null)
    setErrorMessage(null)
  }, [])

  /**
   * Sends a real Solana SPL Memo transaction linking the player's KUB address / tx hash
   * to their Solana Frontier Passport — produces a verifiable Solscan proof URL.
   */
  const notarizeCrossChainProof = useCallback(
    async (params: { kubAddress?: string; kubTxHash?: string; event?: string }) => {
      const found = getInjectedSolanaProvider()
      if (!found || !address) {
        setErrorMessage('Connect Phantom or Solflare first.')
        return null
      }

      setErrorMessage(null)
      setBusyLabel('Signing Solana Proof…')
      try {
        const conn = new Connection(SOLANA_RPC[cluster], 'confirmed')
        const payer = new PublicKey(address)
        const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed')

        const payload = JSON.stringify({
          app: 'VerdantRealms:Frontier',
          event: params.event || 'CROSS_CHAIN_PASSPORT',
          kub: params.kubAddress || 'guest',
          kubTx: params.kubTxHash || undefined,
          ts: Math.floor(Date.now() / 1000),
        })

        const memoData = new TextEncoder().encode(payload)
        const ix = new TransactionInstruction({
          keys: [{ pubkey: payer, isSigner: true, isWritable: true }],
          programId: MEMO_PROGRAM_ID,
          data: memoData as unknown as Buffer,
        })

        const tx = new Transaction({
          feePayer: payer,
          recentBlockhash: blockhash,
        }).add(ix)

        const sent = await found.provider.signAndSendTransaction(tx)
        const signature = typeof sent === 'string' ? sent : sent.signature

        await conn.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed')

        const rec: SolanaTxRecord = {
          signature,
          label: params.event || 'Solana Frontier Passport',
          solscanUrl: getSolscanTxUrl(signature, cluster),
          cluster,
        }
        setLastSolTx(rec)
        void fetchBalance(address, cluster)
        return rec
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Solana transaction failed.'
        setErrorMessage(msg.length > 140 ? `${msg.slice(0, 137)}…` : msg)
        return null
      } finally {
        setBusyLabel(null)
      }
    },
    [address, cluster, fetchBalance],
  )

  return {
    cluster,
    setCluster,
    address,
    shortAddress: address ? `${address.slice(0, 4)}…${address.slice(-4)}` : null,
    walletName,
    solBalance,
    isConnected: Boolean(address),
    busyLabel,
    errorMessage,
    lastSolTx,
    clearError: () => setErrorMessage(null),
    connect,
    disconnect,
    notarizeCrossChainProof,
  }
}
