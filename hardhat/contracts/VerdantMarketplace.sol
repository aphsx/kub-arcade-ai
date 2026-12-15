// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title VerdantMarketplace — Dual-Currency (KUB + Bridged USDT) P2P NFT Escrow Marketplace
/// @notice Uses SafeERC20 for classic Tether USDT (0x21Cd...350B, 6 decimals, no return bool)
///         and .call + pull fallback for KUB payouts (compatible with KUB Wallet smart accounts).
contract VerdantMarketplace is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Currency {
        KUB,
        USDT
    }

    struct Listing {
        uint256 listingId;
        address seller;
        uint256 tokenId;
        uint256 price;
        Currency currency;
        bool active;
    }

    uint256 public constant FEE_BPS = 200; // 2% escrow fee (matches in-game UI)
    uint256 public constant BOSS_SEAL_USDT_PRICE = 50_000; // 0.05 USDT (6 decimals)

    IERC721 public immutable relicNft;
    IERC20 public immutable usdt;
    address public treasury;

    uint256 public nextListingId;
    mapping(uint256 => Listing) public listings;
    mapping(address => uint256) public pendingKub;
    mapping(address => uint256) public bossSealsPurchased;

    event ItemListed(
        uint256 indexed listingId,
        address indexed seller,
        uint256 indexed tokenId,
        uint256 price,
        Currency currency
    );
    event ItemSold(
        uint256 indexed listingId,
        address indexed buyer,
        address indexed seller,
        uint256 tokenId,
        uint256 price,
        Currency currency,
        uint256 fee
    );
    event ListingCancelled(uint256 indexed listingId, address indexed seller, uint256 tokenId);
    event BossSealPurchased(address indexed player, uint256 priceUsdt, uint256 totalPurchased);
    event PendingKubWithdrawn(address indexed seller, uint256 amount);

    constructor(address relicNft_, address usdt_) Ownable(msg.sender) {
        require(relicNft_ != address(0), "zero nft");
        relicNft = IERC721(relicNft_);
        usdt = IERC20(usdt_);
        treasury = msg.sender;
    }

    function setTreasury(address treasury_) external onlyOwner {
        require(treasury_ != address(0), "zero treasury");
        treasury = treasury_;
    }

    /// @notice Escrow a VerdantRelicNFT and list it for KUB or Bridged USDT.
    function listItem(
        uint256 tokenId,
        uint256 price,
        Currency currency
    ) external nonReentrant returns (uint256 listingId) {
        require(price > 0, "price = 0");
        if (currency == Currency.USDT) {
            require(address(usdt) != address(0), "usdt disabled");
        }

        relicNft.transferFrom(msg.sender, address(this), tokenId);

        listingId = ++nextListingId;
        listings[listingId] = Listing({
            listingId: listingId,
            seller: msg.sender,
            tokenId: tokenId,
            price: price,
            currency: currency,
            active: true
        });

        emit ItemListed(listingId, msg.sender, tokenId, price, currency);
    }

    /// @notice Buy an escrowed NFT listing with native KUB or Bridged USDT.
    function buyItem(uint256 listingId) external payable nonReentrant {
        Listing storage l = listings[listingId];
        require(l.active, "not active");
        require(msg.sender != l.seller, "own listing");

        l.active = false;
        uint256 fee = (l.price * FEE_BPS) / 10_000;
        uint256 sellerAmt = l.price - fee;

        if (l.currency == Currency.KUB) {
            require(msg.value == l.price, "exact KUB required");
            // .call (not .transfer) supports KUB Wallet smart accounts; pull fallback if rejected
            (bool okSeller, ) = l.seller.call{value: sellerAmt}("");
            if (!okSeller) {
                pendingKub[l.seller] += sellerAmt;
            }
            if (fee > 0) {
                (bool okFee, ) = treasury.call{value: fee}("");
                if (!okFee) {
                    pendingKub[treasury] += fee;
                }
            }
        } else {
            require(msg.value == 0, "do not send KUB");
            require(address(usdt) != address(0), "usdt disabled");
            usdt.safeTransferFrom(msg.sender, l.seller, sellerAmt);
            if (fee > 0) {
                usdt.safeTransferFrom(msg.sender, treasury, fee);
            }
        }

        relicNft.transferFrom(address(this), msg.sender, l.tokenId);
        emit ItemSold(listingId, msg.sender, l.seller, l.tokenId, l.price, l.currency, fee);
    }

    /// @notice Cancel an active listing and return the NFT from escrow to the seller.
    function cancelListing(uint256 listingId) external nonReentrant {
        Listing storage l = listings[listingId];
        require(l.active, "not active");
        require(l.seller == msg.sender, "not seller");

        l.active = false;
        relicNft.transferFrom(address(this), msg.sender, l.tokenId);
        emit ListingCancelled(listingId, msg.sender, l.tokenId);
    }

    /// @notice 1-click USDT in-game utility: buy a Boss Summoning Seal for 0.05 USDT.
    function buyBossSealWithUsdt() external nonReentrant {
        require(address(usdt) != address(0), "usdt disabled");
        usdt.safeTransferFrom(msg.sender, treasury, BOSS_SEAL_USDT_PRICE);
        bossSealsPurchased[msg.sender] += 1;
        emit BossSealPurchased(msg.sender, BOSS_SEAL_USDT_PRICE, bossSealsPurchased[msg.sender]);
    }

    /// @notice Pull-withdrawal fallback if a seller smart account rejected direct KUB transfer.
    function withdrawPendingKub() external nonReentrant {
        uint256 amt = pendingKub[msg.sender];
        require(amt > 0, "nothing to withdraw");
        pendingKub[msg.sender] = 0;
        (bool ok, ) = msg.sender.call{value: amt}("");
        require(ok, "withdraw failed");
        emit PendingKubWithdrawn(msg.sender, amt);
    }

    /// @notice Single-call view returning all active listings (saves RPC calls).
    function getActiveListings() external view returns (Listing[] memory activeList) {
        uint256 total = nextListingId;
        uint256 count = 0;
        for (uint256 i = 1; i <= total; i++) {
            if (listings[i].active) count++;
        }

        activeList = new Listing[](count);
        uint256 idx = 0;
        for (uint256 i = 1; i <= total && idx < count; i++) {
            if (listings[i].active) {
                activeList[idx++] = listings[i];
            }
        }
    }
}
