// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Campaign} from "../src/Campaign.sol";
import {CampaignFactory} from "../src/CampaignFactory.sol";
import {BackerNFT} from "../src/BackerNFT.sol";
import {StudioReputation} from "../src/StudioReputation.sol";
import {MockUSDC} from "../src/mocks/MockUSDC.sol";
import {MockArbitrator} from "../src/mocks/MockArbitrator.sol";

/// @dev Shared setup. Amounts follow the worked example of the technical white paper (section 4.3).
///      Alice 600 USDC, Bob 400 USDC, Pixel Studio (studioA) bids 900 USDC in milestones of 30/30/40%.
abstract contract QuestlineBase is Test {
    uint256 internal constant USDC = 1e6;
    uint16 internal constant FEE_BPS = 250; // 2.5%
    uint256 internal constant DISPUTE_FEE = 20 * USDC;

    uint64 internal constant FUNDING = 3 days;
    uint64 internal constant VOTING = 2 days;
    uint64 internal constant REVIEW = 7 days;

    MockUSDC internal usdc;
    MockArbitrator internal arbitrator;
    BackerNFT internal nft;
    StudioReputation internal reputation;
    CampaignFactory internal factory;

    address internal owner = makeAddr("owner");
    address internal treasury = makeAddr("treasury");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal carol = makeAddr("carol");
    address internal studioA = makeAddr("studioA");
    address internal studioB = makeAddr("studioB");

    function setUp() public virtual {
        usdc = new MockUSDC();
        arbitrator = new MockArbitrator(owner);
        nft = new BackerNFT(owner);
        reputation = new StudioReputation(owner);
        Campaign implementation = new Campaign();
        factory = new CampaignFactory(
            usdc, address(implementation), nft, reputation, arbitrator, treasury, FEE_BPS, DISPUTE_FEE, owner
        );
        vm.startPrank(owner);
        nft.setFactory(factory);
        reputation.setFactory(factory);
        vm.stopPrank();

        address[5] memory users = [alice, bob, carol, studioA, studioB];
        for (uint256 i; i < users.length; ++i) {
            usdc.mint(users[i], 100_000 * USDC);
        }
    }

    // ------------------------------------------------------------------ helpers

    function _createCampaign(address initiator, uint256 deposit) internal returns (Campaign c) {
        vm.startPrank(initiator);
        usdc.approve(address(factory), deposit);
        c = Campaign(
            factory.createCampaign(
                CampaignFactory.CampaignParams({
                    pitchHash: keccak256("retro roguelike set in Florianopolis"),
                    minGoal: 500 * USDC,
                    initialDeposit: deposit,
                    fundingDuration: FUNDING,
                    votingDuration: VOTING,
                    reviewWindow: REVIEW
                })
            )
        );
        vm.stopPrank();
    }

    function _contribute(Campaign c, address investor, uint256 amount) internal {
        vm.startPrank(investor);
        usdc.approve(address(c), amount);
        c.contribute(amount);
        vm.stopPrank();
    }

    /// @dev 30% / 30% / 40%, due 30, 60 and 90 days after selection.
    function _plan3() internal pure returns (Campaign.MilestonePlan[] memory plan) {
        plan = new Campaign.MilestonePlan[](3);
        plan[0] = Campaign.MilestonePlan(keccak256("vertical slice"), 3_000, 30 days);
        plan[1] = Campaign.MilestonePlan(keccak256("alpha"), 3_000, 60 days);
        plan[2] = Campaign.MilestonePlan(keccak256("release"), 4_000, 90 days);
    }

    function _plan4() internal pure returns (Campaign.MilestonePlan[] memory plan) {
        plan = new Campaign.MilestonePlan[](4);
        plan[0] = Campaign.MilestonePlan(keccak256("m1"), 2_500, 20 days);
        plan[1] = Campaign.MilestonePlan(keccak256("m2"), 2_500, 40 days);
        plan[2] = Campaign.MilestonePlan(keccak256("m3"), 2_500, 60 days);
        plan[3] = Campaign.MilestonePlan(keccak256("m4"), 2_500, 80 days);
    }

    function _bid(Campaign c, address studio, uint256 price, uint16 kickoffBps, Campaign.MilestonePlan[] memory plan)
        internal
        returns (uint256 bidId)
    {
        vm.startPrank(studio);
        usdc.approve(address(c), price / 10);
        bidId = c.submitBid(price, kickoffBps, plan, keccak256(abi.encode(studio, price)));
        vm.stopPrank();
    }

    function _vote(Campaign c, address investor, uint256 bidId) internal {
        vm.prank(investor);
        c.vote(bidId);
    }

    /// @dev Full white-paper setup with Alice 600, Bob 400, studioA bids 900 (no kickoff), studioB bids 1000,
    ///      and both investors vote for studioA, which is selected.
    function _activeCampaign() internal returns (Campaign c) {
        c = _createCampaign(alice, 600 * USDC);
        _contribute(c, bob, 400 * USDC);
        _bid(c, studioA, 900 * USDC, 0, _plan3());
        _bid(c, studioB, 1_000 * USDC, 0, _plan4());

        vm.warp(block.timestamp + FUNDING);
        c.startVoting();
        _vote(c, alice, 0);
        _vote(c, bob, 0);
        vm.warp(block.timestamp + VOTING);
        c.finalizeSelection();
    }

    function _submit(Campaign c, uint256 index) internal {
        vm.prank(studioA);
        c.submitMilestone(index, keccak256(abi.encode("build", index, block.timestamp)));
    }

    /// @dev Delivery with no objection. The review window passes and anyone releases the payment.
    function _deliverAndRelease(Campaign c, uint256 index) internal {
        _submit(c, index);
        vm.warp(block.timestamp + REVIEW);
        c.releaseMilestone(index);
    }

    function _claim(Campaign c, address investor) internal returns (uint256 amount) {
        uint256 before = usdc.balanceOf(investor);
        vm.prank(investor);
        c.claimRefund();
        amount = usdc.balanceOf(investor) - before;
    }

    /// @dev Every token the campaign holds must be accounted for.
    function _assertSolvent(Campaign c) internal view {
        uint256 bonds;
        for (uint256 i; i < c.bidCount(); ++i) {
            Campaign.Bid memory b = c.getBid(i);
            bool selectedAndSettled = i == c.selectedBid()
                && (c.state() == Campaign.State.Active || c.state() == Campaign.State.Completed
                    || c.state() == Campaign.State.Failed);
            if (!b.withdrawn && !selectedAndSettled) bonds += b.bond;
        }
        uint256 unclaimed;
        address[3] memory investors = [alice, bob, carol];
        for (uint256 i; i < investors.length; ++i) {
            unclaimed += c.claimableOf(investors[i]);
        }
        uint256 accounted = c.escrow() + c.bond() + c.disputeReserve() + c.disputeDeposit() + bonds;
        if (c.state() == Campaign.State.Funding || c.state() == Campaign.State.Voting) {
            accounted += c.totalContributed();
        } else {
            accounted += unclaimed;
        }
        // Rounding of pro-rata shares can leave a few units (1e-6 USDC) of dust in the contract.
        assertGe(usdc.balanceOf(address(c)), accounted, "campaign insolvent");
        assertApproxEqAbs(usdc.balanceOf(address(c)), accounted, 3, "campaign balance does not match accounting");
    }
}
