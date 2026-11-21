// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IArbitrator} from "./IArbitrator.sol";

/// @notice ERC-792 Arbitrable interface for a contract whose disputes are decided by an external arbitrator.
interface IArbitrable {
    event Ruling(IArbitrator indexed _arbitrator, uint256 indexed _disputeID, uint256 _ruling);

    /// @notice Called by the arbitrator to enforce its decision.
    /// @param _ruling 0 = refused to arbitrate, 1..n = one of the choices given at createDispute.
    function rule(uint256 _disputeID, uint256 _ruling) external;
}
