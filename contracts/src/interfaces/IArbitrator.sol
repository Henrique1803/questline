// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IArbitrable} from "./IArbitrable.sol";

/// @notice Subset of the ERC-792 Arbitrator interface used by Questline.
/// @dev https://eips.ethereum.org/EIPS/eip-792. Kleros 2.0 (IArbitratorV2) or UMA can be plugged in
///      through a small adapter that exposes these functions.
interface IArbitrator {
    event DisputeCreation(uint256 indexed _disputeID, IArbitrable indexed _arbitrable);

    /// @notice Opens a dispute. The arbitration cost must be paid in the native currency.
    function createDispute(uint256 _choices, bytes calldata _extraData) external payable returns (uint256 disputeID);

    /// @notice Native-currency cost of opening a dispute.
    function arbitrationCost(bytes calldata _extraData) external view returns (uint256 cost);
}
