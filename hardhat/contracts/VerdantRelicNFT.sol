// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title VerdantRelicNFT — On-chain RPG weapons & tradable relics for Verdant Realms: Frontier
/// @notice Compiled with evmVersion "istanbul" and OZ 5.0.2 for KUB Mainnet (chain ID 96).
///         Uses _mint (not _safeMint) so KUB Wallet smart accounts never revert on receive.
contract VerdantRelicNFT is ERC721, Ownable {
    struct RelicData {
        uint16 templateId; // Maps to kaykit-catalog.js template index
        uint8 rarity; // 0=Common, 1=Masterwork, 2=Rare, 3=Epic, 4=Mythic
        uint8 plusLevel; // 0..5 enhancement level
        uint16 atk;
        uint16 def;
        uint16 critBps; // e.g. 1800 = 18%
        uint8 multishot;
        bool isFine;
        bool solanaBlessed;
        string name;
    }

    uint256 public nextTokenId;
    string private _baseTokenURI;
    mapping(uint256 => RelicData) private _relics;

    event RelicForged(
        address indexed player,
        uint256 indexed tokenId,
        uint16 templateId,
        uint8 rarity,
        string name,
        bool isFine,
        bool solanaBlessed
    );

    event RelicEnhanced(
        address indexed player,
        uint256 indexed tokenId,
        uint8 newPlusLevel,
        uint16 newAtk,
        uint16 newDef
    );

    constructor(string memory baseURI_) ERC721("Verdant Realms Relics", "VRELIC") Ownable(msg.sender) {
        _baseTokenURI = baseURI_;
    }

    function setBaseURI(string calldata baseURI_) external onlyOwner {
        _baseTokenURI = baseURI_;
    }

    /// @notice Forge/mint a tradable RPG item as an ERC-721 NFT directly to msg.sender.
    function forgeMint(
        uint16 templateId,
        uint8 rarity,
        uint16 atk,
        uint16 def,
        uint16 critBps,
        uint8 multishot,
        bool isFine,
        bool solanaBlessed,
        string calldata itemName
    ) external returns (uint256 tokenId) {
        require(rarity <= 4, "bad rarity");
        require(bytes(itemName).length > 0 && bytes(itemName).length <= 64, "bad name");

        tokenId = ++nextTokenId;
        _relics[tokenId] = RelicData({
            templateId: templateId,
            rarity: rarity,
            plusLevel: 0,
            atk: atk,
            def: def,
            critBps: critBps,
            multishot: multishot == 0 ? 1 : multishot,
            isFine: isFine,
            solanaBlessed: solanaBlessed,
            name: itemName
        });

        // _mint instead of _safeMint: KUB Wallet accounts are ERC-1271 smart accounts
        _mint(msg.sender, tokenId);

        emit RelicForged(msg.sender, tokenId, templateId, rarity, itemName, isFine, solanaBlessed);
    }

    /// @notice Upgrade an owned NFT item (+1..+5) on-chain at the Sunhaven Forge.
    function enhanceRelic(uint256 tokenId) external {
        require(ownerOf(tokenId) == msg.sender, "not owner");
        RelicData storage r = _relics[tokenId];
        require(r.plusLevel < 5, "max +5");

        r.plusLevel += 1;
        if (r.atk > 0) {
            r.atk += 6;
        } else {
            r.def += 2;
        }

        emit RelicEnhanced(msg.sender, tokenId, r.plusLevel, r.atk, r.def);
    }

    function getRelic(uint256 tokenId) external view returns (RelicData memory) {
        _requireOwned(tokenId);
        return _relics[tokenId];
    }

    /// @notice Single-call inventory sync for the player's Tetris Bag (saves RPC calls).
    function tokensOfOwner(
        address account
    ) external view returns (uint256[] memory tokenIds, RelicData[] memory items) {
        uint256 total = nextTokenId;
        uint256 count = balanceOf(account);
        tokenIds = new uint256[](count);
        items = new RelicData[](count);

        uint256 idx = 0;
        for (uint256 id = 1; id <= total && idx < count; id++) {
            if (_ownerOf(id) == account) {
                tokenIds[idx] = id;
                items[idx] = _relics[id];
                idx++;
            }
        }
    }

    function _baseURI() internal view override returns (string memory) {
        return _baseTokenURI;
    }
}
