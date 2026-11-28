// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ICampaignRegistry} from "./interfaces/ICampaignRegistry.sol";

/// @title StudioReputation
/// @notice Soulbound (non-transferable) public record of each studio's completed and failed campaigns.
///         Only campaigns created by the factory can write to it; nobody, including the studio, can
///         sell, move or delete a record. It also holds the "Verified Studio" badge, which the platform grants
///         after checking a studio off chain.
contract StudioReputation is Ownable {
    error FactoryAlreadySet();
    error NotCampaign();
    error InvalidVerification();

    struct Record {
        uint32 completed;
        uint32 failed;
    }

    /// @notice A "Verified Studio" badge. `reportHash` is the hash of the verification report, so anyone holding
    ///         the report can check what was verified.
    struct Verification {
        uint64 validUntil;
        bytes32 reportHash;
    }

    ICampaignRegistry public factory;
    mapping(address studio => Record) internal _records;
    mapping(address studio => Verification) public verificationOf;

    event CampaignCompleted(address indexed studio, address indexed campaign);
    event CampaignFailed(address indexed studio, address indexed campaign);
    event StudioVerified(address indexed studio, uint64 validUntil, bytes32 reportHash);
    event VerificationRevoked(address indexed studio);

    constructor(address initialOwner) Ownable(initialOwner) {}

    modifier onlyCampaign() {
        if (address(factory) == address(0) || !factory.isCampaign(msg.sender)) revert NotCampaign();
        _;
    }

    /// @notice Wires the factory once, right after deployment.
    function setFactory(ICampaignRegistry factory_) external onlyOwner {
        if (address(factory) != address(0)) revert FactoryAlreadySet();
        factory = factory_;
    }

    function recordCompleted(address studio) external onlyCampaign {
        _records[studio].completed += 1;
        emit CampaignCompleted(studio, msg.sender);
    }

    function recordFailed(address studio) external onlyCampaign {
        _records[studio].failed += 1;
        emit CampaignFailed(studio, msg.sender);
    }

    function recordOf(address studio) external view returns (uint32 completed, uint32 failed) {
        Record memory r = _records[studio];
        return (r.completed, r.failed);
    }

    // ------------------------------------------------------------------ Verified Studio

    /// @notice The platform grants or renews the paid "Verified Studio" badge after checking, off chain, the
    ///         studio's company registration, the identity of its partners and its published portfolio. The
    ///         badge expires at `validUntil`, when the subscription ends. It only changes what the website shows
    ///         and gives the platform no power over any campaign or its funds.
    function setVerification(address studio, uint64 validUntil, bytes32 reportHash) external onlyOwner {
        if (studio == address(0) || validUntil <= block.timestamp || reportHash == bytes32(0)) {
            revert InvalidVerification();
        }
        verificationOf[studio] = Verification({validUntil: validUntil, reportHash: reportHash});
        emit StudioVerified(studio, validUntil, reportHash);
    }

    /// @notice Removes the badge, for example when a check turns out to be wrong.
    function revokeVerification(address studio) external onlyOwner {
        delete verificationOf[studio];
        emit VerificationRevoked(studio);
    }

    function isVerified(address studio) external view returns (bool) {
        return verificationOf[studio].validUntil > block.timestamp;
    }
}
