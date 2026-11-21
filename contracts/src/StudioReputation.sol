// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ICampaignRegistry} from "./interfaces/ICampaignRegistry.sol";

/// @title StudioReputation
/// @notice Soulbound (non-transferable) public record of each studio's completed and failed campaigns.
///         Only campaigns created by the factory can write to it; nobody, including the studio, can
///         sell, move or delete a record.
contract StudioReputation is Ownable {
    error FactoryAlreadySet();
    error NotCampaign();

    struct Record {
        uint32 completed;
        uint32 failed;
    }

    ICampaignRegistry public factory;
    mapping(address studio => Record) internal _records;

    event CampaignCompleted(address indexed studio, address indexed campaign);
    event CampaignFailed(address indexed studio, address indexed campaign);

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
}
