// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {QuestlineBase} from "./QuestlineBase.t.sol";
import {Campaign} from "../src/Campaign.sol";
import {CampaignFactory} from "../src/CampaignFactory.sol";
import {BackerNFT} from "../src/BackerNFT.sol";
import {StudioReputation} from "../src/StudioReputation.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

contract FactoryTest is QuestlineBase {
    function test_CreateCampaign_RegistersCloneAndDeposit() public {
        Campaign c = _createCampaign(alice, 600 * USDC);

        assertTrue(factory.isCampaign(address(c)));
        assertEq(factory.campaignCount(), 1);
        assertEq(factory.campaigns(0), address(c));
        assertEq(c.initiator(), alice);
        assertEq(c.contributionOf(alice), 600 * USDC);
        assertEq(usdc.balanceOf(address(c)), 600 * USDC);
        assertEq(c.feeBps(), FEE_BPS);
        assertEq(address(c.arbitrator()), address(arbitrator));
        assertEq(uint256(c.state()), uint256(Campaign.State.Funding));

        // An EIP-1167 clone has 45 bytes of runtime code instead of the whole contract.
        assertEq(address(c).code.length, 45);
    }

    function test_Revert_InvalidCampaignParams() public {
        vm.startPrank(alice);
        usdc.approve(address(factory), 100 * USDC);
        vm.expectRevert(CampaignFactory.InvalidParams.selector);
        factory.createCampaign(
            CampaignFactory.CampaignParams({
                pitchHash: bytes32(0),
                minGoal: 0,
                initialDeposit: 0,
                fundingDuration: FUNDING,
                votingDuration: VOTING,
                reviewWindow: REVIEW
            })
        );
        vm.stopPrank();
    }

    function test_FeeChangeOnlyAffectsNewCampaigns() public {
        Campaign before = _createCampaign(alice, 600 * USDC);
        vm.prank(owner);
        factory.setFee(400);
        Campaign afterChange = _createCampaign(bob, 600 * USDC);

        assertEq(before.feeBps(), FEE_BPS);
        assertEq(afterChange.feeBps(), 400);
    }

    function test_Revert_FeeAboveFivePercent() public {
        vm.prank(owner);
        vm.expectRevert(CampaignFactory.FeeTooHigh.selector);
        factory.setFee(501);
    }

    function test_Revert_OnlyOwnerChangesSettings() public {
        vm.startPrank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        factory.setFee(100);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        factory.setTreasury(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        factory.setDisputeFee(0);
        vm.stopPrank();
    }

    function test_Revert_CampaignCannotBeInitializedTwice() public {
        Campaign c = _createCampaign(alice, 600 * USDC);
        Campaign.Config memory cfg;
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        c.initialize(cfg, bob, 1);
    }

    function test_Revert_ImplementationIsLocked() public {
        Campaign implementation = Campaign(factory.implementation());
        Campaign.Config memory cfg;
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        implementation.initialize(cfg, bob, 1);
    }

    function test_Revert_OnlyCampaignsMintNFTs() public {
        vm.prank(alice);
        vm.expectRevert(BackerNFT.NotCampaign.selector);
        nft.mint(alice);
    }

    function test_Revert_OnlyCampaignsWriteReputation() public {
        vm.prank(studioA);
        vm.expectRevert(StudioReputation.NotCampaign.selector);
        reputation.recordCompleted(studioA);
    }

    function test_VerifiedStudio_GrantExpireAndRevoke() public {
        bytes32 report = keccak256("company registration, partners and portfolio checked");
        uint64 until = uint64(block.timestamp + 365 days);
        assertFalse(reputation.isVerified(studioA));

        vm.prank(owner);
        reputation.setVerification(studioA, until, report);
        assertTrue(reputation.isVerified(studioA));
        (uint64 validUntil, bytes32 reportHash) = reputation.verificationOf(studioA);
        assertEq(validUntil, until);
        assertEq(reportHash, report);

        vm.warp(until); // the subscription ended
        assertFalse(reputation.isVerified(studioA));

        vm.startPrank(owner);
        reputation.setVerification(studioA, until + 365 days, report); // renewed
        assertTrue(reputation.isVerified(studioA));
        reputation.revokeVerification(studioA);
        vm.stopPrank();
        assertFalse(reputation.isVerified(studioA));
    }

    function test_Revert_VerificationOnlyByOwnerAndValid() public {
        uint64 until = uint64(block.timestamp + 30 days);
        vm.prank(studioA);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, studioA));
        reputation.setVerification(studioA, until, keccak256("report"));

        vm.startPrank(owner);
        vm.expectRevert(StudioReputation.InvalidVerification.selector);
        reputation.setVerification(studioA, uint64(block.timestamp), keccak256("report"));
        vm.expectRevert(StudioReputation.InvalidVerification.selector);
        reputation.setVerification(studioA, until, bytes32(0));
        vm.stopPrank();
    }

    function test_Revert_FactoryWiredOnlyOnce() public {
        vm.prank(owner);
        vm.expectRevert(BackerNFT.FactoryAlreadySet.selector);
        nft.setFactory(factory);
    }

    /// @notice Reference numbers for the white paper's cost section (run with -vv to see them).
    function test_GasOfCreateCampaign() public {
        vm.startPrank(alice);
        usdc.approve(address(factory), 600 * USDC);
        uint256 gasBefore = gasleft();
        factory.createCampaign(
            CampaignFactory.CampaignParams({
                pitchHash: keccak256("pitch"),
                minGoal: 500 * USDC,
                initialDeposit: 600 * USDC,
                fundingDuration: FUNDING,
                votingDuration: VOTING,
                reviewWindow: REVIEW
            })
        );
        emit log_named_uint("gas used by createCampaign (clone + initialize + deposit)", gasBefore - gasleft());
        vm.stopPrank();
    }
}
