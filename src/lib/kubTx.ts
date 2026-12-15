import {
  formatEther,
  formatUnits,
  type Abi,
  type Address,
  type ContractFunctionArgs,
  type ContractFunctionName,
  type Hash,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
  type WalletClient,
} from 'viem'
import { ACTIVE_KUB_CHAIN, IS_KUB_MAINNET } from '@/config/chains'
import {
  KUB_MAINNET_CONTRACTS,
  KUBLERX_KKUB_USDT_FEE,
  KUBLERX_QUOTER_V2_ABI,
  KUBLERX_ROUTER_ABI,
  USDT_ABI,
  USDT_DECIMALS,
} from '@/config/contracts'

const RECEIPT_POLLING_MS = 3_000

export function formatKub(wei: bigint | undefined, maxFractionDigits = 4): string {
  if (wei === undefined) return '0'
  const num = Number(formatEther(wei))
  if (!Number.isFinite(num)) return '0'
  if (num === 0) return '0'
  if (num < 0.0001) return '<0.0001'
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFractionDigits,
  })
}

export function formatUsdt(raw: bigint | undefined, maxFractionDigits = 2): string {
  if (raw === undefined) return '0.00'
  const num = Number(formatUnits(raw, USDT_DECIMALS))
  if (!Number.isFinite(num)) return '0.00'
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: maxFractionDigits,
  })
}

export function formatWeb3Error(err: unknown): string {
  const anyErr = err as {
    code?: number | string
    shortMessage?: string
    message?: string
    cause?: { code?: number | string; shortMessage?: string; message?: string }
  }
  const code = anyErr?.code ?? anyErr?.cause?.code
  const text = `${anyErr?.shortMessage || ''} ${anyErr?.message || ''} ${anyErr?.cause?.message || ''}`

  if (code === 4001 || /user rejected|user denied|rejected the request/i.test(text)) {
    return 'Transaction cancelled in wallet.'
  }
  if (/error code:\s*1006|status:\s*403|429|too many requests|rate limit/i.test(text)) {
    return 'KUB RPC is busy (rate-limited). Wait 15–30s and retry.'
  }
  if (/insufficient funds/i.test(text)) {
    return 'Not enough KUB in your wallet for value + gas.'
  }
  if (/wrong chain|chain mismatch|does not match the target chain/i.test(text)) {
    return `Please switch your wallet to ${ACTIVE_KUB_CHAIN.name} (chain ID ${ACTIVE_KUB_CHAIN.id}).`
  }
  if (/Too little received/i.test(text)) {
    return 'Swap price moved beyond 0.5% slippage. Try quoting again.'
  }

  const clean = (anyErr?.shortMessage || anyErr?.message || 'Transaction failed').trim()
  return clean.length > 140 ? `${clean.slice(0, 137)}…` : clean
}

export async function assertWalletOnActiveKubChain(walletClient: WalletClient): Promise<void> {
  const actualChainId = await walletClient.getChainId()
  if (actualChainId !== ACTIVE_KUB_CHAIN.id) {
    throw new Error(
      `Wrong chain (${actualChainId}). Switch wallet to ${ACTIVE_KUB_CHAIN.name} (${ACTIVE_KUB_CHAIN.id}).`,
    )
  }
}

export async function getLiveGasPrice(publicClient: PublicClient): Promise<bigint> {
  return publicClient.getGasPrice()
}

export async function sendKubLegacyTransaction(params: {
  publicClient: PublicClient
  walletClient: WalletClient
  account: Address
  to: Address
  value?: bigint
  data?: Hex
}): Promise<{ hash: Hash; receipt: TransactionReceipt }> {
  const { publicClient, walletClient, account, to, value = 0n, data } = params
  await assertWalletOnActiveKubChain(walletClient)

  const [gasPrice, estimatedGas] = await Promise.all([
    getLiveGasPrice(publicClient),
    publicClient
      .estimateGas({ account, to, value, data })
      .catch(() => (data && data !== '0x' ? 45_000n : 21_000n)),
  ])

  const gas = (estimatedGas * 12n) / 10n

  const hash = await walletClient.sendTransaction({
    account,
    chain: ACTIVE_KUB_CHAIN,
    to,
    value,
    data,
    gas,
    gasPrice,
    type: 'legacy',
  })

  const receipt = await publicClient.waitForTransactionReceipt({
    hash,
    pollingInterval: RECEIPT_POLLING_MS,
  })
  if (receipt.status !== 'success') {
    throw new Error('Transaction reverted on-chain.')
  }
  return { hash, receipt }
}

export async function writeKubLegacyContract<
  const TAbi extends Abi | readonly unknown[],
  TFunctionName extends ContractFunctionName<TAbi, 'nonpayable' | 'payable'>,
  TArgs extends ContractFunctionArgs<TAbi, 'nonpayable' | 'payable', TFunctionName>,
>(params: {
  publicClient: PublicClient
  walletClient: WalletClient
  account: Address
  address: Address
  abi: TAbi
  functionName: TFunctionName
  args: TArgs
  value?: bigint
}): Promise<{ hash: Hash; receipt: TransactionReceipt }> {
  const { publicClient, walletClient, account, address, abi, functionName, args, value } = params
  await assertWalletOnActiveKubChain(walletClient)

  const [gasPrice, sim] = await Promise.all([
    getLiveGasPrice(publicClient),
    publicClient.simulateContract({
      account,
      address,
      abi,
      functionName,
      args,
      value,
      chain: ACTIVE_KUB_CHAIN,
    } as Parameters<PublicClient['simulateContract']>[0]),
  ])

  const hash = await walletClient.writeContract({
    ...sim.request,
    account,
    chain: ACTIVE_KUB_CHAIN,
    gasPrice,
    type: 'legacy',
  } as Parameters<WalletClient['writeContract']>[0])

  const receipt = await publicClient.waitForTransactionReceipt({
    hash,
    pollingInterval: RECEIPT_POLLING_MS,
  })
  if (receipt.status !== 'success') {
    throw new Error('Contract transaction reverted on-chain.')
  }
  return { hash, receipt }
}

/**
 * Classic Tether USDT (0x21Cd...350B) requires resetting non-zero allowance to 0
 * before approving a new non-zero amount, and returns no bool.
 */
export async function ensureUsdtAllowance(params: {
  publicClient: PublicClient
  walletClient: WalletClient
  owner: Address
  spender: Address
  amount: bigint
}): Promise<{ resetHash: Hash | null; approveHash: Hash | null }> {
  const { publicClient, walletClient, owner, spender, amount } = params
  if (!IS_KUB_MAINNET) {
    throw new Error('Bridged USDT is available on KUB Mainnet (96) only.')
  }

  const current = await publicClient.readContract({
    address: KUB_MAINNET_CONTRACTS.USDT,
    abi: USDT_ABI,
    functionName: 'allowance',
    args: [owner, spender],
  })

  if (current >= amount) {
    return { resetHash: null, approveHash: null }
  }

  let resetHash: Hash | null = null
  if (current > 0n) {
    const resetRes = await writeKubLegacyContract({
      publicClient,
      walletClient,
      account: owner,
      address: KUB_MAINNET_CONTRACTS.USDT,
      abi: USDT_ABI,
      functionName: 'approve',
      args: [spender, 0n],
    })
    resetHash = resetRes.hash
  }

  const approveRes = await writeKubLegacyContract({
    publicClient,
    walletClient,
    account: owner,
    address: KUB_MAINNET_CONTRACTS.USDT,
    abi: USDT_ABI,
    functionName: 'approve',
    args: [spender, amount],
  })

  return { resetHash, approveHash: approveRes.hash }
}

/** Quote native KUB -> Bridged USDT via KUBLERX QuoterV2 (fee tier 500 = 0.05%). */
export async function quoteKubToUsdt(
  publicClient: PublicClient,
  kubAmountWei: bigint,
): Promise<bigint> {
  if (!IS_KUB_MAINNET || kubAmountWei <= 0n) return 0n
  const { result } = await publicClient.simulateContract({
    address: KUB_MAINNET_CONTRACTS.KUBLERX_QUOTER_V2,
    abi: KUBLERX_QUOTER_V2_ABI,
    functionName: 'quoteExactInputSingle',
    args: [
      {
        tokenIn: KUB_MAINNET_CONTRACTS.KKUB,
        tokenOut: KUB_MAINNET_CONTRACTS.USDT,
        amountIn: kubAmountWei,
        fee: KUBLERX_KKUB_USDT_FEE,
        sqrtPriceLimitX96: 0n,
      },
    ],
  })
  return result[0]
}

/**
 * Swap native KUB -> Bridged USDT in 1 legacy transaction on KUBLERX SwapRouter.
 * Router wraps msg.value -> KKUB automatically (no approve needed).
 */
export async function swapKubToUsdt(params: {
  publicClient: PublicClient
  walletClient: WalletClient
  account: Address
  kubAmountWei: bigint
  slippageBps?: bigint
}): Promise<{ hash: Hash; receipt: TransactionReceipt; quotedUsdtOut: bigint }> {
  const { publicClient, walletClient, account, kubAmountWei, slippageBps = 50n } = params
  if (!IS_KUB_MAINNET) {
    throw new Error('KUBLERX KUB → USDT pool is available on KUB Mainnet (96) only.')
  }
  if (kubAmountWei <= 0n) {
    throw new Error('Enter a positive KUB amount to swap.')
  }

  const quotedUsdtOut = await quoteKubToUsdt(publicClient, kubAmountWei)
  if (quotedUsdtOut <= 0n) {
    throw new Error('No liquidity quote returned from KUBLERX.')
  }

  const amountOutMinimum = (quotedUsdtOut * (10_000n - slippageBps)) / 10_000n
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 600)

  const { hash, receipt } = await writeKubLegacyContract({
    publicClient,
    walletClient,
    account,
    address: KUB_MAINNET_CONTRACTS.KUBLERX_ROUTER,
    abi: KUBLERX_ROUTER_ABI,
    functionName: 'exactInputSingle',
    args: [
      {
        tokenIn: KUB_MAINNET_CONTRACTS.KKUB,
        tokenOut: KUB_MAINNET_CONTRACTS.USDT,
        fee: KUBLERX_KKUB_USDT_FEE,
        recipient: account,
        deadline,
        amountIn: kubAmountWei,
        amountOutMinimum,
        sqrtPriceLimitX96: 0n,
      },
    ],
    value: kubAmountWei,
  })

  return { hash, receipt, quotedUsdtOut }
}
