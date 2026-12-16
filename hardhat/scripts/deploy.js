const hre = require('hardhat')

const KUB_MAINNET_USDT = '0x21CdC3706B8C7B1836Df0E533Dd884069521350B'
const BASE_METADATA_URI = 'https://kub-arcade-ai.vercel.app/api/nft/'

async function main() {
  const [deployer] = await hre.ethers.getSigners()
  if (!deployer) {
    throw new Error('No deployer key configured. Set DEPLOYER_PRIVATE_KEY in .env.local')
  }

  const net = await hre.ethers.provider.getNetwork()
  const chainId = Number(net.chainId)
  const bal = await hre.ethers.provider.getBalance(deployer.address)
  const { gasPrice } = await hre.ethers.provider.getFeeData()

  console.log(`Deploying from ${deployer.address} on chainId ${chainId}`)
  console.log(`Balance: ${hre.ethers.formatEther(bal)} KUB | gasPrice: ${Number(gasPrice) / 1e9} gwei`)

  if (bal === 0n) {
    throw new Error('Deployer wallet has 0 balance. Fund it with tKUB/KUB first!')
  }

  const txOpts = { gasPrice, type: 0 }

  // 1. Deploy VerdantRelicNFT
  const nft = await hre.ethers.deployContract('VerdantRelicNFT', [BASE_METADATA_URI], txOpts)
  await nft.waitForDeployment()
  const nftAddress = await nft.getAddress()
  console.log('VerdantRelicNFT deployed:', nftAddress)

  // 2. Deploy VerdantMarketplace (Bridged USDT on Mainnet 96, ZeroAddress on Testnet)
  const usdtAddr = chainId === 96 ? KUB_MAINNET_USDT : hre.ethers.ZeroAddress
  const market = await hre.ethers.deployContract('VerdantMarketplace', [nftAddress, usdtAddr], txOpts)
  await market.waitForDeployment()
  const marketAddress = await market.getAddress()
  console.log('VerdantMarketplace deployed:', marketAddress)

  console.log('\n=== COPY THESE 2 LINES ===')
  console.log(`NEXT_PUBLIC_RELIC_NFT_ADDRESS=${nftAddress}`)
  console.log(`NEXT_PUBLIC_MARKETPLACE_ADDRESS=${marketAddress}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
