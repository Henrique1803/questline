// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {Campaign} from "../src/Campaign.sol";
import {CampaignFactory} from "../src/CampaignFactory.sol";
import {BackerNFT} from "../src/BackerNFT.sol";
import {StudioReputation} from "../src/StudioReputation.sol";
import {MockUSDC} from "../src/mocks/MockUSDC.sol";
import {MockArbitrator} from "../src/mocks/MockArbitrator.sol";

/// @notice Deploys the MVP on a test network (Arbitrum Sepolia). It deploys MockUSDC, MockArbitrator, BackerNFT,
///         StudioReputation, the Campaign implementation and the CampaignFactory, and wires them together.
/// @dev forge script script/Deploy.s.sol --rpc-url arbitrum_sepolia --account <keystore> --broadcast --verify
contract Deploy is Script {
    uint16 internal constant FEE_BPS = 250; // 2.5%
    uint256 internal constant DISPUTE_FEE = 20e6; // 20 USDC

    function run() external {
        vm.startBroadcast();
        address deployer = msg.sender;

        MockUSDC usdc = new MockUSDC();
        MockArbitrator arbitrator = new MockArbitrator(deployer);
        BackerNFT nft = new BackerNFT(deployer);
        StudioReputation reputation = new StudioReputation(deployer);
        Campaign implementation = new Campaign();
        CampaignFactory factory = new CampaignFactory(
            usdc, address(implementation), nft, reputation, arbitrator, deployer, FEE_BPS, DISPUTE_FEE, deployer
        );
        nft.setFactory(factory);
        reputation.setFactory(factory);

        vm.stopBroadcast();

        console2.log("MockUSDC        ", address(usdc));
        console2.log("MockArbitrator  ", address(arbitrator));
        console2.log("BackerNFT       ", address(nft));
        console2.log("StudioReputation", address(reputation));
        console2.log("Campaign (impl) ", address(implementation));
        console2.log("CampaignFactory ", address(factory));
    }
}
