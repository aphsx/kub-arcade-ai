import { isAddress, type Address } from 'viem'

function parseEnvAddress(value: string | undefined): Address | null {
  if (!value) return null
  const trimmed = value.trim()
  return isAddress(trimmed) ? trimmed : null
}

/**
 * Verified canonical KUB Mainnet (chain ID 96) contract addresses
 * sourced from the AI Arcade Builder Hub kits (checked Dec 2026).
 * Note: KKUB, USDT, KUBLERX, and Durian Entropy addresses below are Mainnet-only.
 */
export const KUB_MAINNET_CONTRACTS = {
  KKUB: '0x67eBD850304c70d983B2d1b93ea79c7CD6c3F6b5' as Address, // 18 decimals
  USDT: '0x21CdC3706B8C7B1836Df0E533Dd884069521350B' as Address, // 6 decimals (Bridged Tether USD)
  KKUB_UNWRAPPER: '0xff76DD8086428EBC4Ed1b14B0e56E95eDc46a315' as Address,
  KUBLERX_FACTORY: '0xD679d310008A2595B8d3DeB83bb93EB23F9b0942' as Address,
  KUBLERX_ROUTER: '0x6A37687F06780ee8B1b8634b7f7c053cCc58672a' as Address, // V3 SwapRouter v1 (includes deadline)
  KUBLERX_QUOTER_V2: '0x63661462C66f13eD121f394Dc57726c1c33672de' as Address,
  KUBLERX_POSITION_MANAGER: '0xA8fa5d2774f850Fba2bC572e38b1dB340233e837' as Address,
  KUBLERX_KKUB_USDT_POOL: '0x7b7c3eF4dD11B2C994E5d93468F1E9586713bF0B' as Address,
  DURIAN_ENTROPY: '0xa32236611eC11980B1F15760eB3432f7e25EFdC8' as Address,
  MULTICALL3: '0xcA11bde05977b3631167028862bE2a173976CA11' as Address,
} as const

export const USDT_DECIMALS = 6 as const
export const KUBLERX_KKUB_USDT_FEE = 500 as const // 0.05% liquid pool
export const BOSS_SEAL_USDT_RAW = 50_000n // 0.05 USDT (6 decimals)

/** Phase 2 game contracts (populated via env vars once deployed). */
export const GAME_CONTRACTS = {
  RELIC_NFT: parseEnvAddress(process.env.NEXT_PUBLIC_RELIC_NFT_ADDRESS),
  MARKETPLACE: parseEnvAddress(process.env.NEXT_PUBLIC_MARKETPLACE_ADDRESS),
} as const

/** Maps Forge recipe IDs to numeric on-chain templateId stored in VerdantRelicNFT. */
export const RECIPE_TEMPLATE_IDS: Record<string, number> = {
  craft_elven_bow: 101,
  craft_mythril_bow: 102,
  craft_dragon_bow: 103,
  craft_knight_sword: 104,
  craft_runeblade: 105,
  craft_sunforged_blade: 106,
  craft_berserker_axe: 107,
  craft_titan_cleaver: 108,
  craft_inferno_cleaver: 109,
  craft_arcane_staff: 110,
  craft_astral_staff: 111,
  craft_celestial_staff: 112,
  craft_shadow_fang: 113,
  craft_phantom_dagger: 114,
  craft_void_fang: 115,
}

/** Maps equipment templateIds across all archetypes to deterministic V1 on-chain templateId. */
export const ITEM_TEMPLATE_IDS: Record<string, number> = {
  wpn_elven_bow: 101,
  wpn_mythril_bow: 102,
  wpn_dragon_bow: 103,
  wpn_knight_sword: 104,
  wpn_runeblade: 105,
  wpn_sunforged_blade: 106,
  wpn_berserker_axe: 107,
  wpn_titan_cleaver: 108,
  wpn_inferno_cleaver: 109,
  wpn_arcane_staff: 110,
  wpn_astral_staff: 111,
  wpn_celestial_staff: 112,
  wpn_shadow_fang: 113,
  wpn_phantom_dagger: 114,
  wpn_void_fang: 115,
  body_emerald_mail: 120,
  body_mythril_plate: 121,
  body_dragonscale: 122,
  head_iron_helm: 123,
  head_mythril_crown: 124,
  head_wyvern_crest: 125,
  cloak_traveler: 126,
  cloak_crimson_royal: 127,
  cloak_astral_mantle: 128,
  cloak_wyvern_wings: 129,
  off_iron_kite: 130,
  off_aegis_shield: 131,
  off_wind_quiver: 132,
  off_star_grimoire: 133,
  acc_lucky_charm: 134,
  acc_ruby_ring: 135,
  acc_kub_signet: 136,
  acc_dragon_amulet: 137,
}

export const RARITY_TO_INDEX: Record<string, number> = {
  common: 0,
  uncommon: 1,
  rare: 2,
  epic: 3,
  mythic: 4,
}

export const INDEX_TO_RARITY = ['common', 'uncommon', 'rare', 'epic', 'mythic'] as const

/**
 * Classic Tether USDT ABI on KUB Mainnet:
 * - approve / transfer do NOT return a bool (omitted intentionally so viem decode never fails).
 * - approve reverts if existing allowance > 0 and new allowance > 0 (must reset to 0 first).
 */
export const USDT_ABI = [
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'decimals',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint8' }],
  },
  {
    type: 'function',
    name: 'allowance',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'approve',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'value', type: 'uint256' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'transfer',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'to', type: 'address' },
      { name: 'value', type: 'uint256' },
    ],
    outputs: [],
  },
] as const

export const KUBLERX_QUOTER_V2_ABI = [
  {
    type: 'function',
    name: 'quoteExactInputSingle',
    stateMutability: 'nonpayable',
    inputs: [
      {
        name: 'params',
        type: 'tuple',
        components: [
          { name: 'tokenIn', type: 'address' },
          { name: 'tokenOut', type: 'address' },
          { name: 'amountIn', type: 'uint256' },
          { name: 'fee', type: 'uint24' },
          { name: 'sqrtPriceLimitX96', type: 'uint160' },
        ],
      },
    ],
    outputs: [
      { name: 'amountOut', type: 'uint256' },
      { name: 'sqrtPriceX96After', type: 'uint160' },
      { name: 'initializedTicksCrossed', type: 'uint32' },
      { name: 'gasEstimate', type: 'uint256' },
    ],
  },
] as const

/** KUBLERX uses Uniswap V3 SwapRouter v1 where `deadline` is INSIDE the params tuple. */
export const KUBLERX_ROUTER_ABI = [
  {
    type: 'function',
    name: 'exactInputSingle',
    stateMutability: 'payable',
    inputs: [
      {
        name: 'params',
        type: 'tuple',
        components: [
          { name: 'tokenIn', type: 'address' },
          { name: 'tokenOut', type: 'address' },
          { name: 'fee', type: 'uint24' },
          { name: 'recipient', type: 'address' },
          { name: 'deadline', type: 'uint256' },
          { name: 'amountIn', type: 'uint256' },
          { name: 'amountOutMinimum', type: 'uint256' },
          { name: 'sqrtPriceLimitX96', type: 'uint160' },
        ],
      },
    ],
    outputs: [{ name: 'amountOut', type: 'uint256' }],
  },
] as const

const RELIC_DATA_COMPONENTS = [
  { name: 'templateId', type: 'uint16' },
  { name: 'rarity', type: 'uint8' },
  { name: 'plusLevel', type: 'uint8' },
  { name: 'atk', type: 'uint16' },
  { name: 'def', type: 'uint16' },
  { name: 'critBps', type: 'uint16' },
  { name: 'multishot', type: 'uint8' },
  { name: 'isFine', type: 'bool' },
  { name: 'solanaBlessed', type: 'bool' },
  { name: 'name', type: 'string' },
] as const

export const VERDANT_RELIC_NFT_ABI = [
  {
    type: 'function',
    name: 'forgeMint',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'templateId', type: 'uint16' },
      { name: 'rarity', type: 'uint8' },
      { name: 'atk', type: 'uint16' },
      { name: 'def', type: 'uint16' },
      { name: 'critBps', type: 'uint16' },
      { name: 'multishot', type: 'uint8' },
      { name: 'isFine', type: 'bool' },
      { name: 'solanaBlessed', type: 'bool' },
      { name: 'itemName', type: 'string' },
    ],
    outputs: [{ name: 'tokenId', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'enhanceRelic',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'tokenId', type: 'uint256' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'getRelic',
    stateMutability: 'view',
    inputs: [{ name: 'tokenId', type: 'uint256' }],
    outputs: [{ name: '', type: 'tuple', components: RELIC_DATA_COMPONENTS }],
  },
  {
    type: 'function',
    name: 'tokensOfOwner',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [
      { name: 'tokenIds', type: 'uint256[]' },
      { name: 'items', type: 'tuple[]', components: RELIC_DATA_COMPONENTS },
    ],
  },
  {
    type: 'function',
    name: 'isApprovedForAll',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'operator', type: 'address' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'setApprovalForAll',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'operator', type: 'address' },
      { name: 'approved', type: 'bool' },
    ],
    outputs: [],
  },
] as const

const LISTING_COMPONENTS = [
  { name: 'listingId', type: 'uint256' },
  { name: 'seller', type: 'address' },
  { name: 'tokenId', type: 'uint256' },
  { name: 'price', type: 'uint256' },
  { name: 'currency', type: 'uint8' },
  { name: 'active', type: 'bool' },
] as const

export const VERDANT_MARKETPLACE_ABI = [
  {
    type: 'function',
    name: 'listItem',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'tokenId', type: 'uint256' },
      { name: 'price', type: 'uint256' },
      { name: 'currency', type: 'uint8' },
    ],
    outputs: [{ name: 'listingId', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'buyItem',
    stateMutability: 'payable',
    inputs: [{ name: 'listingId', type: 'uint256' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'cancelListing',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'listingId', type: 'uint256' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'buyBossSealWithUsdt',
    stateMutability: 'nonpayable',
    inputs: [],
    outputs: [],
  },
  {
    type: 'function',
    name: 'getActiveListings',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: 'activeList', type: 'tuple[]', components: LISTING_COMPONENTS }],
  },
  {
    type: 'function',
    name: 'bossSealsPurchased',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
] as const
