// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Lets BackerNFT and StudioReputation check that a caller is a campaign deployed by the factory.
interface ICampaignRegistry {
    function isCampaign(address account) external view returns (bool);
}
