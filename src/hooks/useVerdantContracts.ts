'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { parseEther, parseUnits, type Address, type Hash } from 'viem'
import { useConnection, usePublicClient, useWalletClient } from 'wagmi'
import type { SerializedOnChainListing } from '@/app/api/market/listings/route'
import type { SerializedMarketTx } from '@/app/api/market/txs/route'
import { ACTIVE_KUB_CHAIN, IS_KUB_MAINNET, getKubScanTxUrl } from '@/config/chains'
import {
  BOSS_SEAL_USDT_RAW,
  GAME_CONTRACTS,
  INDEX_TO_RARITY,
  RARITY_TO_INDEX,
  RECIPE_TEMPLATE_IDS,
  USDT_DECIMALS,
  VERDANT_MARKETPLACE_ABI,
  VERDANT_RELIC_NFT_ABI,
} from '@/config/contracts'
import type { ForgeRecipe, ItemInstance, Rarity } from '@/game/types'
import type { LastTxRecord } from '@/hooks/useKubWallet'
import { ensureUsdtAllowance, formatWeb3Error, writeKubLegacyContract } from '@/lib/kubTx'

export interface OwnedOnChainRelic {
  tokenId: string
  templateId: number
  rarity: Rarity
  plusLevel: number
  atk: number
  def: number
  critBps: number
  multishot: number
  isFine: boolean
  solanaBlessed: boolean
  name: string
}

export function useVerdantContracts() {
  const { address, chainId, status } = useConnection()
  const publicClient = usePublicClient({ chainId: ACTIVE_KUB_CHAIN.id })
  const { data: walletClient } = useWalletClient({ chainId: ACTIVE_KUB_CHAIN.id })
  const queryClient = useQueryClient()

  const [busyLabel, setBusyLabel] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [lastTx, setLastTx] = useState<LastTxRecord | null>(null)

  const contractsReady = Boolean(GAME_CONTRACTS.RELIC_NFT && GAME_CONTRACTS.MARKETPLACE)
  const isConnectedOnChain =
    status === 'connected' && Boolean(address) && chainId === ACTIVE_KUB_CHAIN.id

  // 1. Owned ERC-721 Relics (single RPC view call: tokensOfOwner)
  const myRelicsQuery = useQuery({
    queryKey: ['verdant-my-relics', ACTIVE_KUB_CHAIN.id, GAME_CONTRACTS.RELIC_NFT, address],
    enabled: Boolean(
      contractsReady && isConnectedOnChain && address && publicClient && GAME_CONTRACTS.RELIC_NFT,
    ),
    staleTime: 20_000,
    queryFn: async (): Promise<OwnedOnChainRelic[]> => {
      if (!publicClient || !address || !GAME_CONTRACTS.RELIC_NFT) return []
      const [tokenIds, items] = await publicClient.readContract({
        address: GAME_CONTRACTS.RELIC_NFT,
        abi: VERDANT_RELIC_NFT_ABI,
        functionName: 'tokensOfOwner',
        args: [address],
      })
      return tokenIds.map((id, i) => {
        const it = items[i]
        return {
          tokenId: id.toString(),
          templateId: Number(it.templateId),
          rarity: (INDEX_TO_RARITY[it.rarity] || 'common') as Rarity,
          plusLevel: Number(it.plusLevel),
          atk: Number(it.atk),
          def: Number(it.def),
          critBps: Number(it.critBps),
          multishot: Number(it.multishot),
          isFine: it.isFine,
          solanaBlessed: it.solanaBlessed,
          name: it.name,
        }
      })
    },
  })

  // 2. Active Marketplace Listings (live from KUB Mainnet via cached API, auto-refreshes every 10s)
  const listingsQuery = useQuery({
    queryKey: ['verdant-market-listings', ACTIVE_KUB_CHAIN.id, GAME_CONTRACTS.MARKETPLACE],
    enabled: contractsReady,
    staleTime: 4_000,
    refetchInterval: 10_000,
    queryFn: async (): Promise<SerializedOnChainListing[]> => {
      const res = await fetch('/api/market/listings', { cache: 'no-store' })
      if (!res.ok) return []
      const data = (await res.json()) as { listings?: SerializedOnChainListing[] }
      return data.listings || []
    },
  })

  // 3. All On-Chain Marketplace Transactions (ItemListed, ItemSold, ListingCancelled, BossSealPurchased)
  const txsQuery = useQuery({
    queryKey: ['verdant-market-txs', ACTIVE_KUB_CHAIN.id, GAME_CONTRACTS.MARKETPLACE],
    enabled: contractsReady,
    staleTime: 6_000,
    refetchInterval: 15_000,
    queryFn: async (): Promise<SerializedMarketTx[]> => {
      const res = await fetch('/api/market/txs', { cache: 'no-store' })
      if (!res.ok) return []
      const data = (await res.json()) as { txs?: SerializedMarketTx[] }
      return data.txs || []
    },
  })

  const refreshAll = useCallback(async () => {
    await Promise.allSettled([
      queryClient.invalidateQueries({ queryKey: ['verdant-my-relics'] }),
      queryClient.invalidateQueries({ queryKey: ['verdant-market-listings'] }),
      queryClient.invalidateQueries({ queryKey: ['verdant-market-txs'] }),
    ])
  }, [queryClient])

  const recordTx = useCallback((hash: Hash, label: string): LastTxRecord => {
    const rec: LastTxRecord = {
      hash,
      label,
      explorerUrl: getKubScanTxUrl(hash, ACTIVE_KUB_CHAIN.id),
      timestamp: Date.now(),
    }
    setLastTx(rec)
    return rec
  }, [])

  /** Mint a forged tradable weapon directly as an ERC-721 NFT on KUB Chain. */
  const forgeMintNft = useCallback(
    async (recipe: ForgeRecipe, solanaBlessed = false): Promise<LastTxRecord | null> => {
      if (!GAME_CONTRACTS.RELIC_NFT) {
        setErrorMessage('NFT contract not deployed yet.')
        return null
      }
      if (!address || !publicClient || !walletClient || !isConnectedOnChain) {
        setErrorMessage(`Connect your wallet on ${ACTIVE_KUB_CHAIN.name} first.`)
        return null
      }

      setErrorMessage(null)
      setBusyLabel(`Forging ${recipe.name} NFT…`)
      try {
        const templateId = RECIPE_TEMPLATE_IDS[recipe.id] || 101
        const rarityIdx = RARITY_TO_INDEX[recipe.rarity] ?? 1
        const bonusAtk = solanaBlessed ? 5 : 0
        const atk = (recipe.baseAtk || 38) + bonusAtk
        const critBps = Math.round(((recipe.baseCrit || 0.15) + (solanaBlessed ? 0.05 : 0)) * 10000)
        const multishot = recipe.multishot || 1

        const { hash } = await writeKubLegacyContract({
          publicClient,
          walletClient,
          account: address as Address,
          address: GAME_CONTRACTS.RELIC_NFT,
          abi: VERDANT_RELIC_NFT_ABI,
          functionName: 'forgeMint',
          args: [
            templateId,
            rarityIdx,
            atk,
            0,
            critBps,
            multishot,
            solanaBlessed,
            solanaBlessed,
            solanaBlessed ? `${recipe.name} [Solana]` : recipe.name,
          ],
        })

        const rec = recordTx(hash, `Forged NFT: ${recipe.name}`)
        void refreshAll()
        return rec
      } catch (err) {
        setErrorMessage(formatWeb3Error(err))
        return null
      } finally {
        setBusyLabel(null)
      }
    },
    [address, publicClient, walletClient, isConnectedOnChain, recordTx, refreshAll],
  )

  /** Enhance an owned NFT relic (+1..+5) on-chain. */
  const enhanceNft = useCallback(
    async (tokenId: string, name: string): Promise<LastTxRecord | null> => {
      if (!GAME_CONTRACTS.RELIC_NFT || !address || !publicClient || !walletClient || !isConnectedOnChain) {
        setErrorMessage(`Connect your wallet on ${ACTIVE_KUB_CHAIN.name} first.`)
        return null
      }
      setErrorMessage(null)
      setBusyLabel(`Enhancing #${tokenId}…`)
      try {
        const { hash } = await writeKubLegacyContract({
          publicClient,
          walletClient,
          account: address as Address,
          address: GAME_CONTRACTS.RELIC_NFT,
          abi: VERDANT_RELIC_NFT_ABI,
          functionName: 'enhanceRelic',
          args: [BigInt(tokenId)],
        })
        const rec = recordTx(hash, `Enhanced ${name} (#${tokenId})`)
        void refreshAll()
        return rec
      } catch (err) {
        setErrorMessage(formatWeb3Error(err))
        return null
      } finally {
        setBusyLabel(null)
      }
    },
    [address, publicClient, walletClient, isConnectedOnChain, recordTx, refreshAll],
  )

  /** Approve (once) and escrow an owned NFT on VerdantMarketplace in KUB or Bridged USDT. */
  const listNft = useCallback(
    async (
      tokenId: string,
      priceInput: string,
      currency: 'KUB' | 'USDT',
    ): Promise<LastTxRecord | null> => {
      if (!GAME_CONTRACTS.RELIC_NFT || !GAME_CONTRACTS.MARKETPLACE) {
        setErrorMessage('Marketplace contracts not deployed yet.')
        return null
      }
      if (!address || !publicClient || !walletClient || !isConnectedOnChain) {
        setErrorMessage(`Connect your wallet on ${ACTIVE_KUB_CHAIN.name} first.`)
        return null
      }
      if (currency === 'USDT' && !IS_KUB_MAINNET) {
        setErrorMessage('USDT listings are enabled on KUB Mainnet (96) only.')
        return null
      }

      let rawPrice: bigint
      try {
        rawPrice =
          currency === 'USDT'
            ? parseUnits(priceInput.trim(), USDT_DECIMALS)
            : parseEther(priceInput.trim())
      } catch {
        setErrorMessage('Enter a valid price (e.g. 0.05).')
        return null
      }
      if (rawPrice <= 0n) {
        setErrorMessage('Price must be greater than 0.')
        return null
      }

      setErrorMessage(null)
      try {
        const approved = await publicClient.readContract({
          address: GAME_CONTRACTS.RELIC_NFT,
          abi: VERDANT_RELIC_NFT_ABI,
          functionName: 'isApprovedForAll',
          args: [address, GAME_CONTRACTS.MARKETPLACE],
        })

        if (!approved) {
          setBusyLabel('Approving Marketplace (1-time)…')
          await writeKubLegacyContract({
            publicClient,
            walletClient,
            account: address as Address,
            address: GAME_CONTRACTS.RELIC_NFT,
            abi: VERDANT_RELIC_NFT_ABI,
            functionName: 'setApprovalForAll',
            args: [GAME_CONTRACTS.MARKETPLACE, true],
          })
        }

        setBusyLabel(`Listing #${tokenId} for ${priceInput} ${currency}…`)
        const { hash } = await writeKubLegacyContract({
          publicClient,
          walletClient,
          account: address as Address,
          address: GAME_CONTRACTS.MARKETPLACE,
          abi: VERDANT_MARKETPLACE_ABI,
          functionName: 'listItem',
          args: [BigInt(tokenId), rawPrice, currency === 'USDT' ? 1 : 0],
        })
        const rec = recordTx(hash, `Listed #${tokenId} (${priceInput} ${currency})`)
        void refreshAll()
        return rec
      } catch (err) {
        setErrorMessage(formatWeb3Error(err))
        return null
      } finally {
        setBusyLabel(null)
      }
    },
    [address, publicClient, walletClient, isConnectedOnChain, recordTx, refreshAll],
  )

  /** Buy an escrowed NFT listing using native KUB or Bridged USDT (reset-to-0 safe!). */
  const buyNft = useCallback(
    async (listing: SerializedOnChainListing): Promise<LastTxRecord | null> => {
      if (!GAME_CONTRACTS.MARKETPLACE || !address || !publicClient || !walletClient || !isConnectedOnChain) {
        setErrorMessage(`Connect your wallet on ${ACTIVE_KUB_CHAIN.name} first.`)
        return null
      }

      setErrorMessage(null)
      const priceBig = BigInt(listing.price)
      try {
        if (listing.currency === 'USDT') {
          setBusyLabel('Approving USDT…')
          await ensureUsdtAllowance({
            publicClient,
            walletClient,
            owner: address as Address,
            spender: GAME_CONTRACTS.MARKETPLACE,
            amount: priceBig,
          })
        }

        setBusyLabel(`Buying ${listing.relic.name}…`)
        const { hash } = await writeKubLegacyContract({
          publicClient,
          walletClient,
          account: address as Address,
          address: GAME_CONTRACTS.MARKETPLACE,
          abi: VERDANT_MARKETPLACE_ABI,
          functionName: 'buyItem',
          args: [BigInt(listing.listingId)],
          value: listing.currency === 'KUB' ? priceBig : 0n,
        })
        const rec = recordTx(hash, `Bought ${listing.relic.name} (#${listing.tokenId})`)
        void refreshAll()
        return rec
      } catch (err) {
        setErrorMessage(formatWeb3Error(err))
        return null
      } finally {
        setBusyLabel(null)
      }
    },
    [address, publicClient, walletClient, isConnectedOnChain, recordTx, refreshAll],
  )

  /** Cancel an active listing and reclaim the NFT from escrow. */
  const cancelNftListing = useCallback(
    async (listingId: string): Promise<LastTxRecord | null> => {
      if (!GAME_CONTRACTS.MARKETPLACE || !address || !publicClient || !walletClient || !isConnectedOnChain) {
        setErrorMessage(`Connect your wallet on ${ACTIVE_KUB_CHAIN.name} first.`)
        return null
      }
      setErrorMessage(null)
      setBusyLabel(`Cancelling listing #${listingId}…`)
      try {
        const { hash } = await writeKubLegacyContract({
          publicClient,
          walletClient,
          account: address as Address,
          address: GAME_CONTRACTS.MARKETPLACE,
          abi: VERDANT_MARKETPLACE_ABI,
          functionName: 'cancelListing',
          args: [BigInt(listingId)],
        })
        const rec = recordTx(hash, `Cancelled listing #${listingId}`)
        void refreshAll()
        return rec
      } catch (err) {
        setErrorMessage(formatWeb3Error(err))
        return null
      } finally {
        setBusyLabel(null)
      }
    },
    [address, publicClient, walletClient, isConnectedOnChain, recordTx, refreshAll],
  )

  /** 1-click USDT in-game utility: buy a Boss Summoning Seal for 0.05 Bridged USDT. */
  const buyBossSealWithUsdt = useCallback(async (): Promise<LastTxRecord | null> => {
    if (!GAME_CONTRACTS.MARKETPLACE || !address || !publicClient || !walletClient || !isConnectedOnChain) {
      setErrorMessage(`Connect your wallet on ${ACTIVE_KUB_CHAIN.name} first.`)
      return null
    }
    if (!IS_KUB_MAINNET) {
      setErrorMessage('USDT Boss Seal runs on KUB Mainnet (96) only.')
      return null
    }

    setErrorMessage(null)
    try {
      setBusyLabel('Approving 0.05 USDT…')
      await ensureUsdtAllowance({
        publicClient,
        walletClient,
        owner: address as Address,
        spender: GAME_CONTRACTS.MARKETPLACE,
        amount: BOSS_SEAL_USDT_RAW,
      })

      setBusyLabel('Buying Boss Seal (0.05 USDT)…')
      const { hash } = await writeKubLegacyContract({
        publicClient,
        walletClient,
        account: address as Address,
        address: GAME_CONTRACTS.MARKETPLACE,
        abi: VERDANT_MARKETPLACE_ABI,
        functionName: 'buyBossSealWithUsdt',
        args: [],
      })
      const rec = recordTx(hash, 'Bought Boss Seal (0.05 USDT)')
      void refreshAll()
      return rec
    } catch (err) {
      setErrorMessage(formatWeb3Error(err))
      return null
    } finally {
      setBusyLabel(null)
    }
  }, [address, publicClient, walletClient, isConnectedOnChain, recordTx, refreshAll])

  /**
   * Mint ANY tradable backpack item as a real ERC-721 NFT on KUB Chain and list it
   * immediately on VerdantMarketplace in KUB or Bridged USDT (visible to all players across devices).
   */
  const mintAndListInventoryItem = useCallback(
    async (
      item: ItemInstance,
      priceInput: string,
      currency: 'KUB' | 'USDT',
    ): Promise<LastTxRecord | null> => {
      if (!GAME_CONTRACTS.RELIC_NFT || !GAME_CONTRACTS.MARKETPLACE) {
        setErrorMessage('Marketplace contracts not deployed yet.')
        return null
      }
      if (!address || !publicClient || !walletClient || !isConnectedOnChain) {
        setErrorMessage(`Connect your wallet on ${ACTIVE_KUB_CHAIN.name} first.`)
        return null
      }
      if (currency === 'USDT' && !IS_KUB_MAINNET) {
        setErrorMessage('USDT listings are enabled on KUB Mainnet (96) only.')
        return null
      }

      let rawPrice: bigint
      try {
        rawPrice =
          currency === 'USDT'
            ? parseUnits(priceInput.trim(), USDT_DECIMALS)
            : parseEther(priceInput.trim())
      } catch {
        setErrorMessage('Enter a valid price (e.g. 0.0001).')
        return null
      }
      if (rawPrice <= 0n) {
        setErrorMessage('Price must be greater than 0.')
        return null
      }

      setErrorMessage(null)
      try {
        // 1. Mint item as ERC-721 NFT on VerdantRelicNFT
        const tplHash =
          Array.from(item.templateId).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 60000, 200) ||
          201
        const rarityIdx = RARITY_TO_INDEX[item.rarity] ?? 0
        const atk = Math.max(0, Math.min(65000, Math.round(item.baseAtk || 0)))
        const def = Math.max(0, Math.min(65000, Math.round(item.baseDef || 0)))
        const critBps = Math.max(0, Math.min(10000, Math.round((item.baseCrit || 0) * 10000)))
        const multishot = Math.max(1, Math.min(10, Math.round(item.multishot || 1)))
        const cleanName = `${item.name}${item.plus ? ` +${item.plus}` : ''}${
          item.qty > 1 ? ` x${item.qty}` : ''
        }`.slice(0, 60)

        setBusyLabel(`Step 1/3: Minting ${cleanName} NFT — กด Confirm ใน Wallet`)
        await writeKubLegacyContract({
          publicClient,
          walletClient,
          account: address as Address,
          address: GAME_CONTRACTS.RELIC_NFT,
          abi: VERDANT_RELIC_NFT_ABI,
          functionName: 'forgeMint',
          args: [
            tplHash,
            rarityIdx,
            atk,
            def,
            critBps,
            multishot,
            Boolean(item.plus && item.plus > 0),
            false,
            cleanName,
          ],
        })

        // Fetch newly minted tokenId owned by player (highest tokenId in tokensOfOwner)
        const [ownedIds] = await publicClient.readContract({
          address: GAME_CONTRACTS.RELIC_NFT,
          abi: VERDANT_RELIC_NFT_ABI,
          functionName: 'tokensOfOwner',
          args: [address],
        })
        const tokenId = ownedIds.length > 0 ? ownedIds[ownedIds.length - 1] : null
        if (!tokenId) {
          throw new Error('Minted NFT not found yet — refresh and list from Owned NFTs.')
        }

        // 2. Ensure Marketplace approval (1-time)
        const approved = await publicClient.readContract({
          address: GAME_CONTRACTS.RELIC_NFT,
          abi: VERDANT_RELIC_NFT_ABI,
          functionName: 'isApprovedForAll',
          args: [address, GAME_CONTRACTS.MARKETPLACE],
        })
        if (!approved) {
          setBusyLabel('Step 2/3: Approve Marketplace (ครั้งแรกครั้งเดียว) — กด Confirm ใน Wallet')
          await writeKubLegacyContract({
            publicClient,
            walletClient,
            account: address as Address,
            address: GAME_CONTRACTS.RELIC_NFT,
            abi: VERDANT_RELIC_NFT_ABI,
            functionName: 'setApprovalForAll',
            args: [GAME_CONTRACTS.MARKETPLACE, true],
          })
        }

        // 3. List NFT on VerdantMarketplace
        setBusyLabel(`Step 3/3: ตั้งขาย #${tokenId.toString()} (${priceInput} ${currency}) — กด Confirm ใน Wallet`)
        const { hash } = await writeKubLegacyContract({
          publicClient,
          walletClient,
          account: address as Address,
          address: GAME_CONTRACTS.MARKETPLACE,
          abi: VERDANT_MARKETPLACE_ABI,
          functionName: 'listItem',
          args: [tokenId, rawPrice, currency === 'USDT' ? 1 : 0],
        })
        const rec = recordTx(hash, `Listed ${cleanName} (${priceInput} ${currency})`)
        void refreshAll()
        return rec
      } catch (err) {
        setErrorMessage(formatWeb3Error(err))
        return null
      } finally {
        setBusyLabel(null)
      }
    },
    [address, publicClient, walletClient, isConnectedOnChain, recordTx, refreshAll],
  )

  return {
    contractsReady,
    isConnectedOnChain,
    myRelics: myRelicsQuery.data ?? [],
    isRelicsLoading: myRelicsQuery.isFetching,
    listings: listingsQuery.data ?? [],
    isListingsLoading: listingsQuery.isFetching,
    txs: txsQuery.data ?? [],
    isTxsLoading: txsQuery.isFetching,
    busyLabel,
    errorMessage,
    lastTx,
    clearError: () => setErrorMessage(null),
    refreshAll,
    forgeMintNft,
    enhanceNft,
    listNft,
    mintAndListInventoryItem,
    buyNft,
    cancelNftListing,
    buyBossSealWithUsdt,
  }
}
