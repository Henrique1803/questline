// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ICampaignRegistry} from "./interfaces/ICampaignRegistry.sol";

/// @title BackerNFT
/// @notice ERC-721 proof of support, minted to investors of completed campaigns and redeemable
///         off-chain for a game key or perks. It carries no profit share (CVM Guidance Opinion 40).
contract BackerNFT is ERC721, Ownable {
    error FactoryAlreadySet();
    error NotCampaign();

    ICampaignRegistry public factory;
    uint256 public totalMinted;

    /// @notice Campaign that minted each token.
    mapping(uint256 tokenId => address campaign) public campaignOf;

    constructor(address initialOwner) ERC721("Questline Backer", "QBACK") Ownable(initialOwner) {}

    /// @notice Wires the factory once, right after deployment.
    function setFactory(ICampaignRegistry factory_) external onlyOwner {
        if (address(factory) != address(0)) revert FactoryAlreadySet();
        factory = factory_;
    }

    /// @notice Mints a token to `to`. Only campaigns created by the factory can call it.
    function mint(address to) external returns (uint256 tokenId) {
        if (address(factory) == address(0) || !factory.isCampaign(msg.sender)) revert NotCampaign();
        tokenId = ++totalMinted;
        campaignOf[tokenId] = msg.sender;
        _mint(to, tokenId);
    }
}
