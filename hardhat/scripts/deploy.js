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

  // 3. Seed 3 starter demo NFTs & list them at micro prices so live demo works immediately
  console.log('Approving Marketplace for starter listings...')
  await (await nft.setApprovalForAll(marketAddress, true, txOpts)).wait()

  const seeds = [
    {
      templateId: 101,
      rarity: 1,
      atk: 38,
      def: 0,
      critBps: 1800,
      multishot: 1,
      isFine: false,
      solanaBlessed: false,
      name: 'Elven Recurve Bow',
      price: hre.ethers.parseEther('0.02'),
      currency: 0, // KUB
    },
    {
      templateId: 102,
      rarity: 3,
      atk: 56,
      def: 0,
      critBps: 2600,
      multishot: 1,
      isFine: true,
      solanaBlessed: false,
      name: 'Mythril Stormbow [Fine]',
      price: hre.ethers.parseEther('0.05'),
      currency: 0, // KUB
    },
    {
      templateId: 103,
      rarity: 4,
      atk: 88,
      def: 0,
      critBps: 3800,
      multishot: 2,
      isFine: true,
      solanaBlessed: true,
      name: 'Sunforged Dragonbow',
      price: chainId === 96 ? 50_000n : hre.ethers.parseEther('0.08'), // 0.05 USDT on Mainnet!
      currency: chainId === 96 ? 1 : 0, // USDT on Mainnet, KUB on Testnet
    },
  ]

  for (let i = 0; i < seeds.length; i++) {
    const s = seeds[i]
    const mintTx = await nft.forgeMint(
      s.templateId,
      s.rarity,
      s.atk,
      s.def,
      s.critBps,
      s.multishot,
      s.isFine,
      s.solanaBlessed,
      s.name,
      txOpts,
    )
    await mintTx.wait()
    const tokenId = BigInt(i + 1)
    const listTx = await market.listItem(tokenId, s.price, s.currency, txOpts)
    await listTx.wait()
    console.log(`Seeded & listed token #${tokenId}: ${s.name}`)
  }

  console.log('\n=== COPY THESE 2 LINES ===')
  console.log(`NEXT_PUBLIC_RELIC_NFT_ADDRESS=${nftAddress}`)
  console.log(`NEXT_PUBLIC_MARKETPLACE_ADDRESS=${marketAddress}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
