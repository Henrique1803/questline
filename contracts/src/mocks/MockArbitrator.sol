// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IArbitrator} from "../interfaces/IArbitrator.sol";
import {IArbitrable} from "../interfaces/IArbitrable.sol";

/// @notice Test-network arbitrator with the ERC-792 interface. The owner plays the jurors' role.
///         In production this is replaced by Kleros 2.0 (or UMA) through an adapter.
contract MockArbitrator is IArbitrator, Ownable {
    using SafeERC20 for IERC20;

    error InsufficientFee();
    error UnknownDispute();
    error AlreadyRuled();
    error InvalidRuling();

    struct Dispute {
        IArbitrable arbitrable;
        uint256 choices;
        bool ruled;
        uint256 ruling;
    }

    uint256 public cost;
    Dispute[] public disputes;

    event RulingGiven(uint256 indexed disputeID, uint256 ruling);

    constructor(address initialOwner) Ownable(initialOwner) {}

    function setCost(uint256 cost_) external onlyOwner {
        cost = cost_;
    }

    function arbitrationCost(bytes calldata) external view returns (uint256) {
        return cost;
    }

    function createDispute(uint256 choices, bytes calldata) external payable returns (uint256 disputeID) {
        if (msg.value < cost) revert InsufficientFee();
        disputeID = disputes.length;
        disputes.push(Dispute({arbitrable: IArbitrable(msg.sender), choices: choices, ruled: false, ruling: 0}));
        emit DisputeCreation(disputeID, IArbitrable(msg.sender));
    }

    /// @notice The owner, acting as the jurors, decides a dispute.
    function giveRuling(uint256 disputeID, uint256 ruling) external onlyOwner {
        if (disputeID >= disputes.length) revert UnknownDispute();
        Dispute storage d = disputes[disputeID];
        if (d.ruled) revert AlreadyRuled();
        if (ruling > d.choices) revert InvalidRuling();
        d.ruled = true;
        d.ruling = ruling;
        emit RulingGiven(disputeID, ruling);
        d.arbitrable.rule(disputeID, ruling);
    }

    function disputeCount() external view returns (uint256) {
        return disputes.length;
    }

    /// @notice Collects the dispute fees paid in tokens (USDC) and in the native currency.
    function withdraw(IERC20 token, address to) external onlyOwner {
        uint256 balance = token.balanceOf(address(this));
        if (balance > 0) token.safeTransfer(to, balance);
        if (address(this).balance > 0) payable(to).transfer(address(this).balance);
    }
}
