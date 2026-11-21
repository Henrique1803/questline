// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {Campaign} from "./Campaign.sol";
import {BackerNFT} from "./BackerNFT.sol";
import {StudioReputation} from "./StudioReputation.sol";
import {IArbitrator} from "./interfaces/IArbitrator.sol";
import {ICampaignRegistry} from "./interfaces/ICampaignRegistry.sol";

/// @title CampaignFactory
/// @notice Deploys one Campaign per game as an EIP-1167 minimal-proxy clone and stores the settings
///         (fee, arbitrator, dispute fee) applied to new campaigns. Changing a setting never affects
///         campaigns that already exist, and the owner has no function that touches escrowed funds.
contract CampaignFactory is Ownable, ICampaignRegistry {
    using SafeERC20 for IERC20;

    uint16 public constant MAX_FEE_BPS = 500; // the platform fee can never exceed 5%

    error FeeTooHigh();
    error ZeroAddress();
    error InvalidParams();

    struct CampaignParams {
        bytes32 pitchHash; // IPFS hash of the game pitch
        uint256 minGoal; // minimum USDC needed to open the vote
        uint256 initialDeposit; // the initiator's first deposit
        uint64 fundingDuration;
        uint64 votingDuration;
        uint64 reviewWindow; // 7 days by default; can be minutes on the test network for demos
    }

    IERC20 public immutable usdc;
    address public immutable implementation;
    BackerNFT public immutable backerNFT;
    StudioReputation public immutable reputation;

    address public treasury;
    IArbitrator public arbitrator;
    uint16 public feeBps;
    uint256 public disputeFee;

    address[] public campaigns;
    mapping(address => bool) public isCampaign;

    event CampaignCreated(address indexed campaign, address indexed initiator, bytes32 pitchHash, uint256 initialDeposit);
    event FeeChanged(uint16 feeBps);
    event TreasuryChanged(address treasury);
    event ArbitratorChanged(address arbitrator);
    event DisputeFeeChanged(uint256 disputeFee);

    constructor(
        IERC20 usdc_,
        address implementation_,
        BackerNFT backerNFT_,
        StudioReputation reputation_,
        IArbitrator arbitrator_,
        address treasury_,
        uint16 feeBps_,
        uint256 disputeFee_,
        address initialOwner
    ) Ownable(initialOwner) {
        if (
            address(usdc_) == address(0) || implementation_ == address(0) || address(backerNFT_) == address(0)
                || address(reputation_) == address(0) || address(arbitrator_) == address(0) || treasury_ == address(0)
        ) revert ZeroAddress();
        if (feeBps_ > MAX_FEE_BPS) revert FeeTooHigh();
        usdc = usdc_;
        implementation = implementation_;
        backerNFT = backerNFT_;
        reputation = reputation_;
        arbitrator = arbitrator_;
        treasury = treasury_;
        feeBps = feeBps_;
        disputeFee = disputeFee_;
    }

    /// @notice Opens a campaign. The caller (the Initiator) must have approved `initialDeposit` USDC to the factory.
    function createCampaign(CampaignParams calldata p) external returns (address campaign) {
        if (p.initialDeposit == 0 || p.fundingDuration == 0 || p.votingDuration == 0 || p.reviewWindow == 0) {
            revert InvalidParams();
        }

        campaign = Clones.clone(implementation);
        isCampaign[campaign] = true;
        campaigns.push(campaign);

        usdc.safeTransferFrom(msg.sender, campaign, p.initialDeposit);
        Campaign(campaign).initialize(
            Campaign.Config({
                usdc: usdc,
                arbitrator: arbitrator,
                backerNFT: backerNFT,
                reputation: reputation,
                treasury: treasury,
                feeBps: feeBps,
                disputeFee: disputeFee,
                pitchHash: p.pitchHash,
                minGoal: p.minGoal,
                fundingDuration: p.fundingDuration,
                votingDuration: p.votingDuration,
                reviewWindow: p.reviewWindow
            }),
            msg.sender,
            p.initialDeposit
        );

        emit CampaignCreated(campaign, msg.sender, p.pitchHash, p.initialDeposit);
    }

    function campaignCount() external view returns (uint256) {
        return campaigns.length;
    }

    // ------------------------------------------------------------------ settings for new campaigns only

    function setFee(uint16 feeBps_) external onlyOwner {
        if (feeBps_ > MAX_FEE_BPS) revert FeeTooHigh();
        feeBps = feeBps_;
        emit FeeChanged(feeBps_);
    }

    function setTreasury(address treasury_) external onlyOwner {
        if (treasury_ == address(0)) revert ZeroAddress();
        treasury = treasury_;
        emit TreasuryChanged(treasury_);
    }

    function setArbitrator(IArbitrator arbitrator_) external onlyOwner {
        if (address(arbitrator_) == address(0)) revert ZeroAddress();
        arbitrator = arbitrator_;
        emit ArbitratorChanged(address(arbitrator_));
    }

    function setDisputeFee(uint256 disputeFee_) external onlyOwner {
        disputeFee = disputeFee_;
        emit DisputeFeeChanged(disputeFee_);
    }
}
