// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {QuestlineBase} from "./QuestlineBase.t.sol";
import {Campaign} from "../src/Campaign.sol";
import {MockArbitrator} from "../src/mocks/MockArbitrator.sol";

contract DisputesTest is QuestlineBase {
    /// @dev Submits milestone 0, Alice (60% of the weight) rejects it and the studio escalates.
    function _rejectAndEscalate(Campaign c) internal returns (uint256 disputeId) {
        _submit(c, 0);
        vm.prank(alice);
        c.rejectMilestone(0);
        vm.startPrank(studioA);
        usdc.approve(address(c), DISPUTE_FEE);
        c.escalate(0);
        vm.stopPrank();
        disputeId = c.activeDisputeId();
        assertEq(uint256(c.getMilestone(0).state), uint256(Campaign.MilestoneState.Disputed));
    }

    function _giveRuling(uint256 disputeId, uint256 ruling) internal {
        vm.prank(owner);
        arbitrator.giveRuling(disputeId, ruling);
    }

    function test_StudioWins_PaidAndFeeComesFromReserve() public {
        Campaign c = _activeCampaign();
        uint256 studioBefore = usdc.balanceOf(studioA);
        uint256 disputeId = _rejectAndEscalate(c);
        _assertSolvent(c);

        _giveRuling(disputeId, 1);

        assertEq(uint256(c.getMilestone(0).state), uint256(Campaign.MilestoneState.Released));
        assertEq(c.currentMilestone(), 1);
        // The studio paid 20 USDC to escalate and got it back from the reserve (it only receives the payout).
        assertEq(usdc.balanceOf(studioA) - studioBefore, 263_250_000);
        assertEq(usdc.balanceOf(address(arbitrator)), DISPUTE_FEE); // the jurors are paid
        assertEq(c.disputeReserve(), 0); // the investors who rejected good work paid for it
        assertFalse(c.disputeActive());
        _assertSolvent(c);
    }

    function test_InvestorsWin_RejectionStandsAndStudioLosesFee() public {
        Campaign c = _activeCampaign();
        uint256 studioBefore = usdc.balanceOf(studioA);
        uint256 disputeId = _rejectAndEscalate(c);

        _giveRuling(disputeId, 2);

        assertEq(uint256(c.getMilestone(0).state), uint256(Campaign.MilestoneState.Rejected));
        assertEq(studioBefore - usdc.balanceOf(studioA), DISPUTE_FEE);
        assertEq(usdc.balanceOf(address(arbitrator)), DISPUTE_FEE);
        assertEq(c.disputeReserve(), 20 * USDC); // untouched
        _assertSolvent(c);

        _submit(c, 0); // the studio can still fix the build before the deadline
        assertEq(uint256(c.getMilestone(0).state), uint256(Campaign.MilestoneState.Submitted));
    }

    function test_RefusedRulingKeepsRejection() public {
        Campaign c = _activeCampaign();
        uint256 disputeId = _rejectAndEscalate(c);
        _giveRuling(disputeId, 0);
        assertEq(uint256(c.getMilestone(0).state), uint256(Campaign.MilestoneState.Rejected));
    }

    function test_StudioWins_ReserveSmallerThanFee() public {
        Campaign c = _createCampaign(alice, 600 * USDC);
        _contribute(c, bob, 310 * USDC); // total 910 and price 900 leave only 10 USDC of surplus
        _bid(c, studioA, 900 * USDC, 0, _plan3());
        vm.warp(block.timestamp + FUNDING);
        c.startVoting();
        _vote(c, alice, 0);
        vm.warp(block.timestamp + VOTING);
        c.finalizeSelection();
        assertEq(c.disputeReserve(), 10 * USDC);

        uint256 studioBefore = usdc.balanceOf(studioA);
        uint256 disputeId = _rejectAndEscalate(c);
        _giveRuling(disputeId, 1);

        // Paid 20, reimbursed only the 10 available in the reserve.
        assertEq(usdc.balanceOf(studioA) - studioBefore, 263_250_000 - 10 * USDC);
        assertEq(c.disputeReserve(), 0);
        _assertSolvent(c);
    }

    function test_InvestorsWinAfterDeadline_CampaignFails() public {
        Campaign c = _activeCampaign();
        uint64 deadline = c.getMilestone(0).deadline;
        vm.warp(deadline - 1 days);
        uint256 disputeId = _rejectAndEscalate(c);

        vm.warp(deadline + 20 days); // the dispute took long; the grace period is over
        _giveRuling(disputeId, 2);

        assertEq(uint256(c.state()), uint256(Campaign.State.Failed));
        // pool = 80 surplus + 900 escrow + 90 bond + 20 reserve
        assertEq(_claim(c, alice), 654 * USDC);
        assertEq(_claim(c, bob), 436 * USDC);
        _assertSolvent(c);
    }

    function test_Revert_CheckDeadlineDuringDispute() public {
        Campaign c = _activeCampaign();
        uint64 deadline = c.getMilestone(0).deadline;
        vm.warp(deadline - 1 days);
        _rejectAndEscalate(c);
        vm.warp(deadline + 30 days);
        vm.expectRevert(Campaign.DeadlineNotMissed.selector);
        c.checkDeadline();
    }

    function test_AbandonDuringDispute_DepositPaysJurors() public {
        Campaign c = _activeCampaign();
        uint256 disputeId = _rejectAndEscalate(c);
        vm.prank(studioA);
        c.abandon();
        _assertSolvent(c);

        _giveRuling(disputeId, 1);
        assertEq(uint256(c.state()), uint256(Campaign.State.Failed));
        assertEq(usdc.balanceOf(address(arbitrator)), DISPUTE_FEE);
        assertEq(c.disputeDeposit(), 0);
        _assertSolvent(c);
    }

    function test_NativeArbitrationCostIsForwarded() public {
        vm.prank(owner);
        arbitrator.setCost(0.01 ether);
        vm.deal(studioA, 1 ether);

        Campaign c = _activeCampaign();
        _submit(c, 0);
        vm.prank(alice);
        c.rejectMilestone(0);

        vm.startPrank(studioA);
        usdc.approve(address(c), DISPUTE_FEE);
        vm.expectRevert(MockArbitrator.InsufficientFee.selector);
        c.escalate(0);
        c.escalate{value: 0.01 ether}(0);
        vm.stopPrank();
        assertEq(address(arbitrator).balance, 0.01 ether);
    }

    function test_Revert_EscalateWithoutRejection() public {
        Campaign c = _activeCampaign();
        _submit(c, 0);
        vm.prank(studioA);
        vm.expectRevert(Campaign.WrongMilestoneState.selector);
        c.escalate(0);
    }

    function test_Revert_OnlyStudioEscalates() public {
        Campaign c = _activeCampaign();
        _submit(c, 0);
        vm.prank(alice);
        c.rejectMilestone(0);
        vm.prank(bob);
        vm.expectRevert(Campaign.NotStudio.selector);
        c.escalate(0);
    }

    function test_Revert_OnlyArbitratorRules() public {
        Campaign c = _activeCampaign();
        uint256 disputeId = _rejectAndEscalate(c);
        vm.prank(alice);
        vm.expectRevert(Campaign.NotArbitrator.selector);
        c.rule(disputeId, 1);
    }

    function test_Revert_RulingOnUnknownDispute() public {
        Campaign c = _activeCampaign();
        vm.prank(address(arbitrator));
        vm.expectRevert(Campaign.UnknownDispute.selector);
        c.rule(0, 1);
    }
}
