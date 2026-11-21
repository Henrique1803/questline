// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {QuestlineBase} from "./QuestlineBase.t.sol";
import {Campaign} from "../src/Campaign.sol";

contract CampaignLifecycleTest is QuestlineBase {
    // ------------------------------------------------------------------ white paper, section 4.3

    /// @notice Worked example from the white paper, with surplus 60/40, two milestones paid 263.25 + 6.75 fee, studio misses milestone 3,
    ///         refund pool 360 + 90 bond -> Alice 270, Bob 180.
    function test_WorkedExampleFromWhitePaper() public {
        vm.prank(owner);
        factory.setDisputeFee(0);
        Campaign c = _activeCampaign();

        assertEq(c.studio(), studioA);
        assertEq(c.price(), 900 * USDC);
        assertEq(c.bond(), 90 * USDC);
        assertEq(c.claimableOf(alice), 60 * USDC);
        assertEq(c.claimableOf(bob), 40 * USDC);
        assertEq(_claim(c, alice), 60 * USDC);
        assertEq(_claim(c, bob), 40 * USDC);

        for (uint256 i; i < 2; ++i) {
            uint256 studioBefore = usdc.balanceOf(studioA);
            uint256 treasuryBefore = usdc.balanceOf(treasury);
            _deliverAndRelease(c, i);
            assertEq(usdc.balanceOf(studioA) - studioBefore, 263_250_000); // 263.25 USDC
            assertEq(usdc.balanceOf(treasury) - treasuryBefore, 6_750_000); // 6.75 USDC
        }

        Campaign.Milestone memory m3 = c.getMilestone(2);
        vm.warp(m3.deadline + 1);
        c.checkDeadline();
        assertEq(uint256(c.state()), uint256(Campaign.State.Failed));

        assertEq(_claim(c, alice), 270 * USDC);
        assertEq(_claim(c, bob), 180 * USDC);
        assertEq(usdc.balanceOf(address(c)), 100 * USDC); // only studioB's unclaimed bond is left
    }

    /// @notice Same story with the default 20 USDC dispute fee. 20 USDC of the surplus waits as a dispute
    ///         reserve, so the first claim is smaller, but every investor ends with the same total.
    function test_WorkedExample_DisputeReserveKeepsTotals() public {
        Campaign c = _activeCampaign();
        assertEq(c.disputeReserve(), 20 * USDC);
        assertEq(_claim(c, alice), 48 * USDC);
        assertEq(_claim(c, bob), 32 * USDC);

        _deliverAndRelease(c, 0);
        _deliverAndRelease(c, 1);
        vm.warp(c.getMilestone(2).deadline + 1);
        c.checkDeadline();

        assertEq(_claim(c, alice), 282 * USDC); // 48 + 282 = 330 = 60 + 270
        assertEq(_claim(c, bob), 188 * USDC); // 32 + 188 = 220 = 40 + 180
        _assertSolvent(c);
    }

    function test_HappyPath_CompletesReturnsBondAndRecordsReputation() public {
        Campaign c = _activeCampaign();
        uint256 studioBefore = usdc.balanceOf(studioA);

        for (uint256 i; i < 3; ++i) {
            _deliverAndRelease(c, i);
            _assertSolvent(c);
        }

        assertEq(uint256(c.state()), uint256(Campaign.State.Completed));
        // 900 - 2.5% fee + 90 bond back
        assertEq(usdc.balanceOf(studioA) - studioBefore, 877_500_000 + 90 * USDC);
        assertEq(usdc.balanceOf(treasury), 22_500_000);
        assertEq(c.escrow(), 0);

        // The unused dispute reserve returns and investors get the whole 100 USDC surplus.
        assertEq(_claim(c, alice), 60 * USDC);
        assertEq(_claim(c, bob), 40 * USDC);

        (uint32 completed, uint32 failed) = reputation.recordOf(studioA);
        assertEq(completed, 1);
        assertEq(failed, 0);
        assertEq(usdc.balanceOf(address(c)), 100 * USDC); // only studioB's unclaimed bond is left
    }

    function test_KickoffAdvancePaidAtSelectionWithoutFee() public {
        Campaign c = _createCampaign(alice, 1_000 * USDC);
        Campaign.MilestonePlan[] memory plan = _plan3();
        plan[0].payoutBps = 2_700;
        plan[1].payoutBps = 2_700;
        plan[2].payoutBps = 3_600; // + 10% kickoff = 100%
        _bid(c, studioA, 1_000 * USDC, 1_000, plan);
        vm.warp(block.timestamp + FUNDING);
        c.startVoting();
        _vote(c, alice, 0);
        vm.warp(block.timestamp + VOTING);

        uint256 before = usdc.balanceOf(studioA);
        c.finalizeSelection();
        assertEq(usdc.balanceOf(studioA) - before, 100 * USDC);
        assertEq(usdc.balanceOf(treasury), 0);
        assertEq(c.escrow(), 900 * USDC);
        _assertSolvent(c);
    }

    // ------------------------------------------------------------------ funding and bids

    function test_Revert_InvalidBids() public {
        Campaign c = _createCampaign(alice, 1_000 * USDC);
        vm.startPrank(studioA);
        usdc.approve(address(c), type(uint256).max);

        Campaign.MilestonePlan[] memory plan = _plan3();
        plan[2].payoutBps = 3_000; // adds up to 90%
        vm.expectRevert(Campaign.InvalidBid.selector);
        c.submitBid(900 * USDC, 0, plan, bytes32(0));

        Campaign.MilestonePlan[] memory one = new Campaign.MilestonePlan[](1);
        one[0] = Campaign.MilestonePlan(bytes32(0), 10_000, 30 days);
        vm.expectRevert(Campaign.InvalidBid.selector);
        c.submitBid(900 * USDC, 0, one, bytes32(0));

        plan = _plan3();
        plan[0].payoutBps = 1_000;
        plan[1].payoutBps = 2_000;
        plan[2].payoutBps = 5_000; // + 20% kickoff = 100%, but kickoff is capped at 15%
        vm.expectRevert(Campaign.InvalidBid.selector);
        c.submitBid(900 * USDC, 2_000, plan, bytes32(0));

        plan = _plan3();
        plan[1].deadlineOffset = 30 days; // deadlines must increase
        vm.expectRevert(Campaign.InvalidBid.selector);
        c.submitBid(900 * USDC, 0, plan, bytes32(0));

        vm.expectRevert(Campaign.InvalidBid.selector);
        c.submitBid(0, 0, _plan3(), bytes32(0));
        vm.stopPrank();
    }

    function test_BidPullsTenPercentBond() public {
        Campaign c = _createCampaign(alice, 1_000 * USDC);
        uint256 before = usdc.balanceOf(studioA);
        _bid(c, studioA, 900 * USDC, 0, _plan3());
        assertEq(before - usdc.balanceOf(studioA), 90 * USDC);
        assertEq(c.getBid(0).bond, 90 * USDC);
    }

    function test_WithdrawContributionWhileFunding() public {
        Campaign c = _createCampaign(alice, 600 * USDC);
        _contribute(c, bob, 400 * USDC);
        vm.prank(bob);
        c.withdrawContribution(150 * USDC);
        assertEq(c.contributionOf(bob), 250 * USDC);
        assertEq(c.totalContributed(), 850 * USDC);

        vm.prank(bob);
        vm.expectRevert(Campaign.InsufficientContribution.selector);
        c.withdrawContribution(300 * USDC);
    }

    function test_Cancel_WhenGoalNotMet_FullRefundsAndBonds() public {
        Campaign c = _createCampaign(alice, 100 * USDC); // min goal is 500
        _contribute(c, bob, 50 * USDC);
        _bid(c, studioA, 140 * USDC, 0, _plan3());
        vm.warp(block.timestamp + FUNDING);
        c.startVoting();
        assertEq(uint256(c.state()), uint256(Campaign.State.Cancelled));

        assertEq(_claim(c, alice), 100 * USDC);
        assertEq(_claim(c, bob), 50 * USDC);
        uint256 before = usdc.balanceOf(studioA);
        vm.prank(studioA);
        c.withdrawBid(0);
        assertEq(usdc.balanceOf(studioA) - before, 14 * USDC);
        assertEq(usdc.balanceOf(address(c)), 0);
    }

    function test_Cancel_WhenNoBids() public {
        Campaign c = _createCampaign(alice, 1_000 * USDC);
        vm.warp(block.timestamp + FUNDING);
        c.startVoting();
        assertEq(uint256(c.state()), uint256(Campaign.State.Cancelled));
        assertEq(_claim(c, alice), 1_000 * USDC);
    }

    function test_Revert_StartVotingBeforeDeadline() public {
        Campaign c = _createCampaign(alice, 1_000 * USDC);
        vm.expectRevert(Campaign.FundingStillOpen.selector);
        c.startVoting();
    }

    // ------------------------------------------------------------------ voting

    function test_Revert_DepositsFrozenDuringVoting() public {
        Campaign c = _createCampaign(alice, 1_000 * USDC);
        _bid(c, studioA, 900 * USDC, 0, _plan3());
        vm.warp(block.timestamp + FUNDING);
        c.startVoting();

        vm.startPrank(bob);
        usdc.approve(address(c), 100 * USDC);
        vm.expectRevert(
            abi.encodeWithSelector(Campaign.WrongState.selector, Campaign.State.Funding, Campaign.State.Voting)
        );
        c.contribute(100 * USDC);
        vm.stopPrank();

        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(Campaign.WrongState.selector, Campaign.State.Funding, Campaign.State.Voting)
        );
        c.withdrawContribution(100 * USDC);
    }

    function test_VoteWeightEqualsDepositAndCanChange() public {
        Campaign c = _createCampaign(alice, 600 * USDC);
        _contribute(c, bob, 400 * USDC);
        _bid(c, studioA, 900 * USDC, 0, _plan3());
        _bid(c, studioB, 1_000 * USDC, 0, _plan4());
        vm.warp(block.timestamp + FUNDING);
        c.startVoting();

        _vote(c, alice, 0);
        _vote(c, bob, 1);
        assertEq(c.getBid(0).votes, 600 * USDC);
        assertEq(c.getBid(1).votes, 400 * USDC);

        _vote(c, alice, 1); // Alice changes her mind
        assertEq(c.getBid(0).votes, 0);
        assertEq(c.getBid(1).votes, 1_000 * USDC);
        assertEq(c.totalVoted(), 1_000 * USDC);

        vm.warp(block.timestamp + VOTING);
        c.finalizeSelection();
        assertEq(c.studio(), studioB);
        assertEq(c.claimableOf(alice), 0); // price equals the pool (no surplus)
    }

    function test_Revert_VoteForBidAboveBudget() public {
        Campaign c = _createCampaign(alice, 1_000 * USDC);
        _bid(c, studioA, 1_200 * USDC, 0, _plan3());
        vm.warp(block.timestamp + FUNDING);
        c.startVoting();
        vm.prank(alice);
        vm.expectRevert(Campaign.BidTooExpensive.selector);
        c.vote(0);
    }

    function test_Revert_NonInvestorCannotVote() public {
        Campaign c = _createCampaign(alice, 1_000 * USDC);
        _bid(c, studioA, 900 * USDC, 0, _plan3());
        vm.warp(block.timestamp + FUNDING);
        c.startVoting();
        vm.prank(carol);
        vm.expectRevert(Campaign.NotInvestor.selector);
        c.vote(0);
    }

    function test_NoQuorum_ExtendsOnceThenCancels() public {
        Campaign c = _createCampaign(alice, 600 * USDC);
        _contribute(c, bob, 400 * USDC);
        _bid(c, studioA, 900 * USDC, 0, _plan3());
        vm.warp(block.timestamp + FUNDING);
        c.startVoting();
        _vote(c, bob, 0); // 40% of the weight (below the 50% quorum)

        vm.warp(block.timestamp + VOTING);
        c.finalizeSelection();
        assertEq(uint256(c.state()), uint256(Campaign.State.Voting));
        assertTrue(c.votingExtended());

        vm.warp(block.timestamp + VOTING);
        c.finalizeSelection();
        assertEq(uint256(c.state()), uint256(Campaign.State.Cancelled));
        assertEq(_claim(c, alice), 600 * USDC);
        assertEq(_claim(c, bob), 400 * USDC);
    }

    function test_LosingStudioReclaimsBond_WinnerCannot() public {
        Campaign c = _activeCampaign();
        uint256 before = usdc.balanceOf(studioB);
        vm.prank(studioB);
        c.withdrawBid(1);
        assertEq(usdc.balanceOf(studioB) - before, 100 * USDC);

        vm.prank(studioA);
        vm.expectRevert(Campaign.BidUnavailable.selector);
        c.withdrawBid(0);
        _assertSolvent(c);
    }

    function test_Revert_WithdrawBidDuringVoting() public {
        Campaign c = _createCampaign(alice, 1_000 * USDC);
        _bid(c, studioA, 900 * USDC, 0, _plan3());
        vm.warp(block.timestamp + FUNDING);
        c.startVoting();
        vm.prank(studioA);
        vm.expectRevert(Campaign.BidUnavailable.selector);
        c.withdrawBid(0);
    }

    // ------------------------------------------------------------------ review and rejection

    function test_SmallInvestorCannotBlockPayment() public {
        Campaign c = _createCampaign(alice, 600 * USDC);
        _contribute(c, bob, 400 * USDC);
        _contribute(c, carol, 50 * USDC);
        _bid(c, studioA, 900 * USDC, 0, _plan3());
        vm.warp(block.timestamp + FUNDING);
        c.startVoting();
        _vote(c, alice, 0);
        vm.warp(block.timestamp + VOTING);
        c.finalizeSelection();

        _submit(c, 0);
        vm.prank(carol);
        c.rejectMilestone(0); // 50 of 1050 (under one third)
        assertEq(uint256(c.getMilestone(0).state), uint256(Campaign.MilestoneState.Submitted));

        vm.warp(block.timestamp + REVIEW);
        c.releaseMilestone(0);
        assertEq(uint256(c.getMilestone(0).state), uint256(Campaign.MilestoneState.Released));
    }

    function test_OneThirdRejectsThenStudioResubmits() public {
        Campaign c = _activeCampaign();
        _submit(c, 0);
        vm.prank(bob);
        c.rejectMilestone(0); // 400 of 1000 (at least one third)
        assertEq(uint256(c.getMilestone(0).state), uint256(Campaign.MilestoneState.Rejected));

        vm.warp(block.timestamp + REVIEW);
        vm.expectRevert(Campaign.WrongMilestoneState.selector);
        c.releaseMilestone(0);

        _submit(c, 0); // fixed build
        Campaign.Milestone memory m = c.getMilestone(0);
        assertEq(m.round, 2);
        assertEq(m.rejectWeight, 0);

        vm.warp(block.timestamp + REVIEW);
        c.releaseMilestone(0);
        assertEq(c.currentMilestone(), 1);
    }

    function test_Revert_DoubleRejectionInSameRound() public {
        Campaign c = _createCampaign(alice, 600 * USDC);
        _contribute(c, bob, 400 * USDC);
        _contribute(c, carol, 100 * USDC);
        _bid(c, studioA, 900 * USDC, 0, _plan3());
        vm.warp(block.timestamp + FUNDING);
        c.startVoting();
        _vote(c, alice, 0);
        vm.warp(block.timestamp + VOTING);
        c.finalizeSelection();

        _submit(c, 0);
        assertFalse(c.hasRejected(carol, 0));
        vm.startPrank(carol);
        c.rejectMilestone(0);
        assertTrue(c.hasRejected(carol, 0));
        vm.expectRevert(Campaign.AlreadyRejected.selector);
        c.rejectMilestone(0);
        vm.stopPrank();
    }

    function test_HasRejected_ResetsOnResubmission() public {
        Campaign c = _activeCampaign();
        _submit(c, 0);
        vm.prank(bob);
        c.rejectMilestone(0);
        assertTrue(c.hasRejected(bob, 0));
        assertFalse(c.hasRejected(alice, 0));
        assertFalse(c.hasRejected(bob, 7));

        _submit(c, 0); // a new round starts with no rejections
        assertFalse(c.hasRejected(bob, 0));
    }

    function test_Revert_RejectAfterReviewWindow() public {
        Campaign c = _activeCampaign();
        _submit(c, 0);
        vm.warp(block.timestamp + REVIEW);
        vm.prank(alice);
        vm.expectRevert(Campaign.ReviewWindowClosed.selector);
        c.rejectMilestone(0);
    }

    function test_Revert_ReleaseDuringReviewWindow() public {
        Campaign c = _activeCampaign();
        _submit(c, 0);
        vm.expectRevert(Campaign.ReviewWindowOpen.selector);
        c.releaseMilestone(0);
    }

    function test_Revert_OnlySelectedStudioSubmits() public {
        Campaign c = _activeCampaign();
        vm.prank(studioB);
        vm.expectRevert(Campaign.NotStudio.selector);
        c.submitMilestone(0, keccak256("fake"));
    }

    function test_Revert_MilestonesInOrder() public {
        Campaign c = _activeCampaign();
        vm.prank(studioA);
        vm.expectRevert(Campaign.WrongMilestone.selector);
        c.submitMilestone(1, keccak256("skip"));
    }

    // ------------------------------------------------------------------ deadlines and failure

    function test_CheckDeadline_FailsOnlyAfterDeadline() public {
        Campaign c = _activeCampaign();
        uint64 deadline = c.getMilestone(0).deadline;

        vm.warp(deadline);
        vm.expectRevert(Campaign.DeadlineNotMissed.selector);
        c.checkDeadline();

        vm.warp(deadline + 1);
        vm.prank(carol); // anyone can call it
        c.checkDeadline();
        assertEq(uint256(c.state()), uint256(Campaign.State.Failed));

        // Nothing was paid, so the investors get everything back, including the studio's bond.
        assertEq(_claim(c, alice), 654 * USDC); // 60% of (1000 + 90)
        assertEq(_claim(c, bob), 436 * USDC);
        (, uint32 failed) = reputation.recordOf(studioA);
        assertEq(failed, 1);
    }

    function test_Revert_CheckDeadlineWhileUnderReview() public {
        Campaign c = _activeCampaign();
        uint64 deadline = c.getMilestone(0).deadline;
        vm.warp(deadline - 1 days);
        _submit(c, 0);
        vm.warp(deadline + 1);
        vm.expectRevert(Campaign.DeadlineNotMissed.selector);
        c.checkDeadline();
        vm.warp(deadline - 1 days + REVIEW);
        c.releaseMilestone(0); // delivered on time, approved after the deadline
    }

    function test_LateRejection_StudioStillGetsOneReviewWindow() public {
        Campaign c = _activeCampaign();
        uint64 deadline = c.getMilestone(0).deadline;
        vm.warp(deadline - 1 days);
        _submit(c, 0);
        vm.warp(deadline + 3 days);
        vm.prank(alice);
        c.rejectMilestone(0); // rejected after the deadline

        vm.expectRevert(Campaign.DeadlineNotMissed.selector);
        c.checkDeadline();
        _submit(c, 0); // the studio can still fix it

        assertEq(uint256(c.getMilestone(0).state), uint256(Campaign.MilestoneState.Submitted));
    }

    function test_RejectedAndGraceOver_Fails() public {
        Campaign c = _activeCampaign();
        _submit(c, 0);
        vm.prank(alice);
        c.rejectMilestone(0);
        Campaign.Milestone memory m = c.getMilestone(0);
        vm.warp(m.deadline + 1); // grace (reviewEnds + 7 days) ended long before the 30-day deadline
        c.checkDeadline();
        assertEq(uint256(c.state()), uint256(Campaign.State.Failed));
    }

    function test_Abandon_SlashesBond() public {
        Campaign c = _activeCampaign();
        _deliverAndRelease(c, 0);
        vm.prank(studioA);
        c.abandon();
        assertEq(uint256(c.state()), uint256(Campaign.State.Failed));

        // pool = 80 surplus + 630 escrow + 90 bond + 20 reserve = 820 -> 60% / 40%
        assertEq(_claim(c, alice), 492 * USDC);
        assertEq(_claim(c, bob), 328 * USDC);
        assertEq(usdc.balanceOf(address(c)), 100 * USDC); // only studioB's unclaimed bond is left
    }

    function test_Revert_NothingToClaimTwice() public {
        Campaign c = _activeCampaign();
        _claim(c, alice);
        vm.prank(alice);
        vm.expectRevert(Campaign.NothingToClaim.selector);
        c.claimRefund();
    }

    // ------------------------------------------------------------------ extensions

    function test_Extension_ApprovedByMajorityShiftsLaterDeadlines() public {
        Campaign c = _activeCampaign();
        uint64 d0 = c.getMilestone(0).deadline;
        uint64 d2 = c.getMilestone(2).deadline;

        vm.prank(studioA);
        c.requestExtension(0, d0 + 10 days);
        vm.prank(bob);
        c.approveExtension(); // 40% is not enough
        assertEq(c.getMilestone(0).deadline, d0);

        vm.prank(alice);
        c.approveExtension(); // 100%
        assertEq(c.getMilestone(0).deadline, d0 + 10 days);
        assertEq(c.getMilestone(2).deadline, d2 + 10 days);
        assertEq(c.pendingDeadline(), 0);
    }

    function test_Revert_ApproveExtensionTwice() public {
        Campaign c = _activeCampaign();
        uint64 newDeadline = c.getMilestone(0).deadline + 1 days;
        vm.prank(studioA);
        c.requestExtension(0, newDeadline);
        assertFalse(c.hasApprovedExtension(bob));
        vm.startPrank(bob);
        c.approveExtension();
        assertTrue(c.hasApprovedExtension(bob));
        vm.expectRevert(Campaign.AlreadyApproved.selector);
        c.approveExtension();
        vm.stopPrank();

        vm.prank(alice);
        c.approveExtension(); // applied, so nothing is waiting for approval anymore
        assertFalse(c.hasApprovedExtension(bob));
    }

    // ------------------------------------------------------------------ Backer NFT

    function test_BackerNFT_OncePerInvestorAfterCompletion() public {
        Campaign c = _activeCampaign();
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(Campaign.WrongState.selector, Campaign.State.Completed, Campaign.State.Active)
        );
        c.claimBackerNFT();

        for (uint256 i; i < 3; ++i) {
            _deliverAndRelease(c, i);
        }
        vm.prank(alice);
        uint256 tokenId = c.claimBackerNFT();
        assertEq(nft.ownerOf(tokenId), alice);
        assertEq(nft.campaignOf(tokenId), address(c));

        vm.prank(alice);
        vm.expectRevert(Campaign.AlreadyClaimed.selector);
        c.claimBackerNFT();

        vm.prank(carol);
        vm.expectRevert(Campaign.NotInvestor.selector);
        c.claimBackerNFT();
    }

    // ------------------------------------------------------------------ fuzzing

    /// @notice Whatever the deposits and however far the studio gets, refunds are pro rata, nobody is
    ///         paid twice and the contract never owes more than it holds.
    function testFuzz_RefundsAreProRataAndSolvent(uint96 aliceAmount, uint96 bobAmount, uint8 delivered) public {
        uint256 a = bound(aliceAmount, 1 * USDC, 50_000 * USDC);
        uint256 b = bound(bobAmount, 1 * USDC, 40_000 * USDC);
        uint256 done = bound(delivered, 0, 2);

        Campaign c = _createCampaign(alice, a);
        _contribute(c, bob, b);
        uint256 total = a + b;
        if (total < 500 * USDC) _contribute(c, carol, 500 * USDC); // reach the minimum goal
        total = c.totalContributed();

        uint256 bidPrice = total * 9 / 10;
        _bid(c, studioA, bidPrice, 0, _plan3());
        vm.warp(block.timestamp + FUNDING);
        c.startVoting();
        _vote(c, alice, 0);
        _vote(c, bob, 0);
        if (c.contributionOf(carol) > 0) _vote(c, carol, 0);
        vm.warp(block.timestamp + VOTING);
        c.finalizeSelection();

        for (uint256 i; i < done; ++i) {
            _deliverAndRelease(c, i);
        }
        vm.prank(studioA);
        c.abandon();
        _assertSolvent(c);

        uint256 pool = c.investorPool();
        uint256 aliceGot = _claim(c, alice);
        assertApproxEqAbs(aliceGot, pool * a / total, 1);
        uint256 bobGot = _claim(c, bob);
        assertApproxEqAbs(bobGot, pool * b / total, 1);
        assertLe(usdc.balanceOf(address(c)), 3 + c.claimableOf(carol));
    }
}
