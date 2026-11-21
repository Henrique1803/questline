// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IArbitrable} from "./interfaces/IArbitrable.sol";
import {IArbitrator} from "./interfaces/IArbitrator.sol";
import {BackerNFT} from "./BackerNFT.sol";
import {StudioReputation} from "./StudioReputation.sol";

/// @title Campaign
/// @notice Milestone escrow for one community-funded game. Investors pool USDC, studios bid with a
///         milestone plan and a bond, investors pick a studio, and the budget is released one milestone
///         at a time. Payment is released automatically after the review window unless at least 1/3 of the
///         voting weight rejects the delivery, in which case the studio can fix it or escalate to an ERC-792 arbitrator.
///         If the studio fails, the money left in escrow plus its bond go back to the investors pro rata.
/// @dev Deployed by CampaignFactory as an EIP-1167 clone. No function lets anyone (including the
///      platform) move escrowed funds outside these rules. All investor payouts are pull-based.
contract Campaign is Initializable, ReentrancyGuard, IArbitrable {
    using SafeERC20 for IERC20;

    // ------------------------------------------------------------------ constants

    uint256 public constant BPS = 10_000;
    uint256 public constant BOND_BPS = 1_000; // studio bond, 10% of the bid price
    uint256 public constant MAX_KICKOFF_BPS = 1_500; // kickoff advance, up to 15% of the price
    uint256 public constant MIN_MILESTONES = 2;
    uint256 public constant MAX_MILESTONES = 8;
    uint256 public constant MAX_BIDS = 16; // bounds the loop in finalizeSelection
    uint256 public constant RULING_STUDIO = 1; // the delivery meets the acceptance criteria
    uint256 public constant RULING_INVESTORS = 2; // the rejection stands

    // ------------------------------------------------------------------ types

    enum State {
        Funding,
        Voting,
        Active,
        Completed,
        Failed,
        Cancelled
    }

    enum MilestoneState {
        Pending,
        Submitted,
        Rejected,
        Disputed,
        Released
    }

    /// @notice Settings fixed when the campaign is created, so everyone knows the rules before joining.
    struct Config {
        IERC20 usdc;
        IArbitrator arbitrator;
        BackerNFT backerNFT;
        StudioReputation reputation;
        address treasury;
        uint16 feeBps;
        uint256 disputeFee; // USDC the studio deposits to escalate; the loser pays it
        bytes32 pitchHash; // IPFS hash of the game pitch
        uint256 minGoal;
        uint64 fundingDuration;
        uint64 votingDuration;
        uint64 reviewWindow;
    }

    /// @notice One milestone of a bid. `deadlineOffset` is counted in seconds from the studio's selection.
    struct MilestonePlan {
        bytes32 specHash; // IPFS hash of the acceptance criteria
        uint16 payoutBps; // share of the price
        uint32 deadlineOffset;
    }

    struct Bid {
        address studio;
        uint16 kickoffBps;
        uint8 milestoneCount;
        bool withdrawn;
        uint128 price;
        uint128 bond;
        bytes32 proposalHash; // IPFS hash of the proposal (portfolio, plan details)
        uint256 votes;
    }

    struct Milestone {
        bytes32 specHash;
        bytes32 deliveryHash; // IPFS hash of the build or git commit hash
        uint64 deadline;
        uint64 reviewEnds;
        uint16 payoutBps;
        uint32 round; // increases on every (re)submission
        MilestoneState state;
        uint256 rejectWeight;
    }

    // ------------------------------------------------------------------ errors

    error WrongState(State expected, State actual);
    error FundingClosed();
    error FundingStillOpen();
    error ZeroAmount();
    error InsufficientContribution();
    error NotInvestor();
    error NotStudio();
    error NotBidder();
    error NotArbitrator();
    error InvalidBid();
    error TooManyBids();
    error UnknownBid();
    error BidUnavailable();
    error BidTooExpensive();
    error AlreadyVotedForBid();
    error VotingClosed();
    error VotingStillOpen();
    error WrongMilestone();
    error WrongMilestoneState();
    error DeadlinePassed();
    error ReviewWindowClosed();
    error ReviewWindowOpen();
    error AlreadyRejected();
    error UnknownDispute();
    error InvalidRuling();
    error InvalidDeadline();
    error NoPendingExtension();
    error AlreadyApproved();
    error DeadlineNotMissed();
    error NothingToClaim();
    error AlreadyClaimed();

    // ------------------------------------------------------------------ events

    event Contributed(address indexed investor, uint256 amount);
    event ContributionWithdrawn(address indexed investor, uint256 amount);
    event BidSubmitted(uint256 indexed bidId, address indexed studio, uint256 price, uint256 bond, bytes32 proposalHash);
    event BidWithdrawn(uint256 indexed bidId, address indexed studio);
    event VotingStarted(uint64 votingDeadline);
    event Voted(address indexed investor, uint256 indexed bidId, uint256 weight);
    event VotingExtended(uint64 votingDeadline);
    event StudioSelected(uint256 indexed bidId, address indexed studio, uint256 price, uint256 kickoff, uint256 surplus);
    event CampaignCancelled();
    event MilestoneSubmitted(uint256 indexed index, bytes32 deliveryHash, uint64 reviewEnds);
    event MilestoneRejectionVote(uint256 indexed index, address indexed investor, uint256 weight, uint256 totalRejectWeight);
    event MilestoneRejected(uint256 indexed index);
    event MilestoneReleased(uint256 indexed index, uint256 toStudio, uint256 platformFee);
    event DisputeOpened(uint256 indexed index, uint256 indexed disputeId);
    event ExtensionRequested(uint256 indexed index, uint64 newDeadline);
    event ExtensionApproved(uint256 indexed index, uint64 newDeadline);
    event CampaignCompleted();
    event CampaignFailed();
    event Claimed(address indexed investor, uint256 amount);
    event BackerNFTClaimed(address indexed investor, uint256 tokenId);

    // ------------------------------------------------------------------ configuration

    IERC20 public usdc;
    IArbitrator public arbitrator;
    BackerNFT public backerNFT;
    StudioReputation public reputation;
    address public treasury;
    address public initiator;
    uint16 public feeBps;
    State public state;
    bool public votingExtended;
    uint64 public fundingDeadline;
    uint64 public votingDuration;
    uint64 public reviewWindow;
    uint64 public votingDeadline;
    bytes32 public pitchHash;
    uint256 public minGoal;
    uint256 public disputeFee;

    // ------------------------------------------------------------------ funding and voting

    uint256 public totalContributed;
    mapping(address => uint256) public contributionOf;

    Bid[] internal _bids;
    mapping(uint256 bidId => MilestonePlan[]) internal _plans;
    uint256 public activeBidCount;

    mapping(address => uint256) internal _voteOf; // bidId + 1, 0 = has not voted
    uint256 public totalVoted;

    // ------------------------------------------------------------------ execution

    uint256 public selectedBid;
    address public studio;
    uint256 public price;
    uint256 public bond; // bond of the selected studio, held until completion or failure

    Milestone[] internal _milestones;
    uint256 public currentMilestone;

    uint256 public escrow; // part of the price not yet paid to the studio
    uint256 public disputeReserve; // kept from the surplus to pay for a dispute the investors lose

    mapping(address => uint256) internal _rejectKey; // (milestone index + 1) << 32 | round

    bool public disputeActive;
    uint256 public activeDisputeId;
    uint256 public disputeDeposit;

    uint64 public pendingDeadline; // 0 = no pending extension
    uint32 public extensionRound;
    uint256 public pendingExtensionMilestone;
    uint256 public extensionApprovals;
    mapping(address => uint32) internal _extensionApprovedRound;

    // ------------------------------------------------------------------ settlement

    uint256 public investorPool; // total ever made claimable to investors, shared pro rata
    mapping(address => uint256) public claimedOf;
    mapping(address => bool) public nftClaimed;

    // ------------------------------------------------------------------ modifiers

    modifier inState(State expected) {
        if (state != expected) revert WrongState(expected, state);
        _;
    }

    modifier onlyStudio() {
        if (msg.sender != studio) revert NotStudio();
        _;
    }

    // ------------------------------------------------------------------ setup

    constructor() {
        _disableInitializers();
    }

    /// @notice Called once by the factory in the same transaction that creates the clone. The factory has
    ///         already transferred `initialDeposit` from the initiator to this contract.
    function initialize(Config calldata cfg, address initiator_, uint256 initialDeposit) external initializer {
        if (initialDeposit == 0) revert ZeroAmount();
        usdc = cfg.usdc;
        arbitrator = cfg.arbitrator;
        backerNFT = cfg.backerNFT;
        reputation = cfg.reputation;
        treasury = cfg.treasury;
        feeBps = cfg.feeBps;
        disputeFee = cfg.disputeFee;
        pitchHash = cfg.pitchHash;
        minGoal = cfg.minGoal;
        votingDuration = cfg.votingDuration;
        reviewWindow = cfg.reviewWindow;
        fundingDeadline = uint64(block.timestamp) + cfg.fundingDuration;
        initiator = initiator_;

        state = State.Funding;
        contributionOf[initiator_] = initialDeposit;
        totalContributed = initialDeposit;
        emit Contributed(initiator_, initialDeposit);
    }

    // ------------------------------------------------------------------ funding phase

    /// @notice Adds USDC to the campaign. The deposit becomes voting weight.
    function contribute(uint256 amount) external nonReentrant inState(State.Funding) {
        if (block.timestamp >= fundingDeadline) revert FundingClosed();
        if (amount == 0) revert ZeroAmount();
        contributionOf[msg.sender] += amount;
        totalContributed += amount;
        usdc.safeTransferFrom(msg.sender, address(this), amount);
        emit Contributed(msg.sender, amount);
    }

    /// @notice Takes money back while the campaign is still raising funds.
    function withdrawContribution(uint256 amount) external nonReentrant inState(State.Funding) {
        if (block.timestamp >= fundingDeadline) revert FundingClosed();
        if (amount == 0) revert ZeroAmount();
        if (contributionOf[msg.sender] < amount) revert InsufficientContribution();
        contributionOf[msg.sender] -= amount;
        totalContributed -= amount;
        usdc.safeTransfer(msg.sender, amount);
        emit ContributionWithdrawn(msg.sender, amount);
    }

    /// @notice Submits a bid and pulls a bond of 10% of the price from the studio.
    /// @param kickoffBps Advance paid when the studio is selected (at most 15%).
    /// @param plan 2 to 8 milestones with increasing deadlines. Kickoff + milestone shares must add up to 100%.
    function submitBid(uint256 bidPrice, uint16 kickoffBps, MilestonePlan[] calldata plan, bytes32 proposalHash)
        external
        nonReentrant
        inState(State.Funding)
        returns (uint256 bidId)
    {
        if (block.timestamp >= fundingDeadline) revert FundingClosed();
        if (_bids.length >= MAX_BIDS) revert TooManyBids();
        if (bidPrice == 0 || bidPrice > type(uint128).max) revert InvalidBid();
        if (kickoffBps > MAX_KICKOFF_BPS) revert InvalidBid();
        if (plan.length < MIN_MILESTONES || plan.length > MAX_MILESTONES) revert InvalidBid();

        bidId = _bids.length;
        uint256 totalBps = kickoffBps;
        uint32 lastOffset;
        for (uint256 i; i < plan.length; ++i) {
            if (plan[i].payoutBps == 0 || plan[i].deadlineOffset <= lastOffset) revert InvalidBid();
            totalBps += plan[i].payoutBps;
            lastOffset = plan[i].deadlineOffset;
            _plans[bidId].push(plan[i]);
        }
        if (totalBps != BPS) revert InvalidBid();

        uint256 bidBond = bidPrice * BOND_BPS / BPS;
        _bids.push(
            Bid({
                studio: msg.sender,
                kickoffBps: kickoffBps,
                milestoneCount: uint8(plan.length),
                withdrawn: false,
                price: uint128(bidPrice),
                bond: uint128(bidBond),
                proposalHash: proposalHash,
                votes: 0
            })
        );
        activeBidCount += 1;

        usdc.safeTransferFrom(msg.sender, address(this), bidBond);
        emit BidSubmitted(bidId, msg.sender, bidPrice, bidBond, proposalHash);
    }

    /// @notice Withdraws a bid and its bond while funding is open, after a cancellation, or after
    ///         another studio was selected.
    function withdrawBid(uint256 bidId) external nonReentrant {
        if (bidId >= _bids.length) revert UnknownBid();
        Bid storage b = _bids[bidId];
        if (b.studio != msg.sender) revert NotBidder();
        if (b.withdrawn) revert BidUnavailable();

        bool allowed;
        if (state == State.Funding) {
            allowed = block.timestamp < fundingDeadline;
        } else if (state == State.Cancelled) {
            allowed = true;
        } else if (state != State.Voting) {
            allowed = bidId != selectedBid; // Active, Completed or Failed
        }
        if (!allowed) revert BidUnavailable();

        b.withdrawn = true;
        if (state == State.Funding) activeBidCount -= 1;
        usdc.safeTransfer(msg.sender, b.bond);
        emit BidWithdrawn(bidId, msg.sender);
    }

    // ------------------------------------------------------------------ selection phase

    /// @notice Anyone can call it after the funding deadline. Opens the vote, or cancels the campaign if
    ///         the goal was not met or no studio bid.
    function startVoting() external inState(State.Funding) {
        if (block.timestamp < fundingDeadline) revert FundingStillOpen();
        if (totalContributed < minGoal || activeBidCount == 0) {
            _cancel();
            return;
        }
        state = State.Voting;
        votingDeadline = uint64(block.timestamp) + votingDuration;
        emit VotingStarted(votingDeadline);
    }

    /// @notice Votes for a bid with weight equal to the caller's deposit. A vote can be changed until the
    ///         deadline. Deposits are frozen while the vote is open.
    function vote(uint256 bidId) external inState(State.Voting) {
        if (block.timestamp >= votingDeadline) revert VotingClosed();
        uint256 weight = contributionOf[msg.sender];
        if (weight == 0) revert NotInvestor();
        if (bidId >= _bids.length) revert UnknownBid();
        Bid storage b = _bids[bidId];
        if (b.withdrawn) revert BidUnavailable();
        if (b.price > totalContributed) revert BidTooExpensive();

        uint256 previous = _voteOf[msg.sender];
        if (previous == bidId + 1) revert AlreadyVotedForBid();
        if (previous == 0) {
            totalVoted += weight;
        } else {
            _bids[previous - 1].votes -= weight;
        }
        b.votes += weight;
        _voteOf[msg.sender] = bidId + 1;
        emit Voted(msg.sender, bidId, weight);
    }

    /// @notice Anyone can call it after the voting deadline. Needs a quorum of 50% of the total weight;
    ///         without it the vote is extended once and then the campaign is cancelled.
    function finalizeSelection() external nonReentrant inState(State.Voting) {
        if (block.timestamp < votingDeadline) revert VotingStillOpen();

        if (totalVoted * 2 < totalContributed) {
            if (!votingExtended) {
                votingExtended = true;
                votingDeadline = uint64(block.timestamp) + votingDuration;
                emit VotingExtended(votingDeadline);
            } else {
                _cancel();
            }
            return;
        }

        // Most votes wins; a tie goes to the earliest bid.
        uint256 winner;
        uint256 bestVotes;
        for (uint256 i; i < _bids.length; ++i) {
            if (!_bids[i].withdrawn && _bids[i].votes > bestVotes) {
                bestVotes = _bids[i].votes;
                winner = i;
            }
        }

        Bid storage w = _bids[winner];
        selectedBid = winner;
        studio = w.studio;
        price = w.price;
        bond = w.bond;

        MilestonePlan[] storage plan = _plans[winner];
        for (uint256 i; i < plan.length; ++i) {
            _milestones.push(
                Milestone({
                    specHash: plan[i].specHash,
                    deliveryHash: bytes32(0),
                    deadline: uint64(block.timestamp) + plan[i].deadlineOffset,
                    reviewEnds: 0,
                    payoutBps: plan[i].payoutBps,
                    round: 0,
                    state: MilestoneState.Pending,
                    rejectWeight: 0
                })
            );
        }

        uint256 kickoff = price * w.kickoffBps / BPS;
        escrow = price - kickoff;

        // Part of the surplus stays as a dispute reserve; the rest is claimable now. The reserve goes back
        // to investors at the end, so each investor's total refund does not change.
        uint256 surplus = totalContributed - price;
        disputeReserve = surplus < disputeFee ? surplus : disputeFee;
        investorPool += surplus - disputeReserve;

        state = State.Active;
        if (kickoff > 0) usdc.safeTransfer(studio, kickoff);
        emit StudioSelected(winner, studio, price, kickoff, surplus);
    }

    // ------------------------------------------------------------------ execution phase

    /// @notice The selected studio delivers milestone `index` (IPFS hash of the build or git commit hash).
    function submitMilestone(uint256 index, bytes32 deliveryHash) external onlyStudio inState(State.Active) {
        if (index != currentMilestone) revert WrongMilestone();
        Milestone storage m = _milestones[index];
        if (m.state != MilestoneState.Pending && m.state != MilestoneState.Rejected) revert WrongMilestoneState();
        if (block.timestamp > _studioDeadline(m)) revert DeadlinePassed();
        if (deliveryHash == bytes32(0)) revert ZeroAmount();

        m.deliveryHash = deliveryHash;
        m.state = MilestoneState.Submitted;
        m.reviewEnds = uint64(block.timestamp) + reviewWindow;
        m.round += 1;
        m.rejectWeight = 0;
        emit MilestoneSubmitted(index, deliveryHash, m.reviewEnds);
    }

    /// @notice An investor objects to a delivery during the review window. Once rejections reach 1/3 of
    ///         the total weight, the milestone is rejected.
    function rejectMilestone(uint256 index) external inState(State.Active) {
        if (index != currentMilestone) revert WrongMilestone();
        Milestone storage m = _milestones[index];
        if (m.state != MilestoneState.Submitted) revert WrongMilestoneState();
        if (block.timestamp >= m.reviewEnds) revert ReviewWindowClosed();
        uint256 weight = contributionOf[msg.sender];
        if (weight == 0) revert NotInvestor();
        uint256 key = ((index + 1) << 32) | m.round;
        if (_rejectKey[msg.sender] == key) revert AlreadyRejected();

        _rejectKey[msg.sender] = key;
        m.rejectWeight += weight;
        emit MilestoneRejectionVote(index, msg.sender, weight, m.rejectWeight);

        if (m.rejectWeight * 3 >= totalContributed) {
            m.state = MilestoneState.Rejected;
            emit MilestoneRejected(index);
        }
    }

    /// @notice Anyone can call it once the review window ends without enough rejections, since silence means approval.
    function releaseMilestone(uint256 index) external nonReentrant inState(State.Active) {
        if (index != currentMilestone) revert WrongMilestone();
        Milestone storage m = _milestones[index];
        if (m.state != MilestoneState.Submitted) revert WrongMilestoneState();
        if (block.timestamp < m.reviewEnds) revert ReviewWindowOpen();
        _release(index);
    }

    /// @notice The studio contests a rejection before the deadline. It deposits the dispute fee in USDC and
    ///         pays the arbitrator's native-currency cost (msg.value), and the arbitrator's ruling is enforced.
    function escalate(uint256 index) external payable nonReentrant onlyStudio inState(State.Active) {
        if (index != currentMilestone) revert WrongMilestone();
        Milestone storage m = _milestones[index];
        if (m.state != MilestoneState.Rejected) revert WrongMilestoneState();
        if (block.timestamp > _studioDeadline(m)) revert DeadlinePassed();

        m.state = MilestoneState.Disputed;
        disputeActive = true;
        disputeDeposit = disputeFee;
        if (disputeFee > 0) usdc.safeTransferFrom(msg.sender, address(this), disputeFee);

        uint256 disputeId = arbitrator.createDispute{value: msg.value}(2, "");
        activeDisputeId = disputeId;
        emit DisputeOpened(index, disputeId);
    }

    /// @inheritdoc IArbitrable
    /// @dev With ruling 1 the studio wins and the milestone is paid, and the dispute fee comes from the reserve.
    ///      With ruling 0 (refused) or 2 the rejection stands and the studio loses its deposit.
    function rule(uint256 disputeId, uint256 ruling) external nonReentrant {
        if (msg.sender != address(arbitrator)) revert NotArbitrator();
        if (!disputeActive || disputeId != activeDisputeId) revert UnknownDispute();
        if (ruling > RULING_INVESTORS) revert InvalidRuling();

        disputeActive = false;
        uint256 fee = disputeDeposit;
        disputeDeposit = 0;
        emit Ruling(arbitrator, disputeId, ruling);

        if (state != State.Active) {
            // The studio abandoned during the dispute, so its deposit pays the jurors.
            if (fee > 0) usdc.safeTransfer(address(arbitrator), fee);
            return;
        }

        uint256 index = currentMilestone;
        if (ruling == RULING_STUDIO) {
            // Investors rejected good work, so the reserve reimburses the studio's deposit.
            uint256 reimbursed = fee < disputeReserve ? fee : disputeReserve;
            disputeReserve -= reimbursed;
            _release(index);
            if (fee > 0) usdc.safeTransfer(address(arbitrator), fee);
            if (reimbursed > 0) usdc.safeTransfer(studio, reimbursed);
        } else {
            _milestones[index].state = MilestoneState.Rejected;
            emit MilestoneRejected(index);
            if (block.timestamp > _studioDeadline(_milestones[index])) _fail();
            if (fee > 0) usdc.safeTransfer(address(arbitrator), fee);
        }
    }

    /// @notice The studio asks to move the current milestone's deadline. Later deadlines move by the same amount.
    function requestExtension(uint256 index, uint64 newDeadline) external onlyStudio inState(State.Active) {
        if (index != currentMilestone) revert WrongMilestone();
        Milestone storage m = _milestones[index];
        if (m.state == MilestoneState.Released || m.state == MilestoneState.Disputed) revert WrongMilestoneState();
        if (newDeadline <= m.deadline) revert InvalidDeadline();
        pendingDeadline = newDeadline;
        pendingExtensionMilestone = index;
        extensionRound += 1;
        extensionApprovals = 0;
        emit ExtensionRequested(index, newDeadline);
    }

    /// @notice Investors approve a pending extension; it applies once approvals pass 50% of the total weight.
    function approveExtension() external inState(State.Active) {
        if (pendingDeadline == 0 || pendingExtensionMilestone != currentMilestone) revert NoPendingExtension();
        uint256 weight = contributionOf[msg.sender];
        if (weight == 0) revert NotInvestor();
        if (_extensionApprovedRound[msg.sender] == extensionRound) revert AlreadyApproved();

        _extensionApprovedRound[msg.sender] = extensionRound;
        extensionApprovals += weight;

        if (extensionApprovals * 2 > totalContributed) {
            uint64 delta = pendingDeadline - _milestones[currentMilestone].deadline;
            for (uint256 i = currentMilestone; i < _milestones.length; ++i) {
                _milestones[i].deadline += delta;
            }
            emit ExtensionApproved(currentMilestone, pendingDeadline);
            pendingDeadline = 0;
        }
    }

    /// @notice The studio quits. Its bond is slashed and the escrow goes back to the investors.
    function abandon() external nonReentrant onlyStudio inState(State.Active) {
        _fail();
    }

    /// @notice Anyone can call it. If the current milestone was not delivered (or stays rejected) after its
    ///         deadline, the campaign fails. The contract checks the clock itself. After a rejection the
    ///         studio has at least one extra review window to fix the delivery or escalate.
    function checkDeadline() external nonReentrant inState(State.Active) {
        Milestone storage m = _milestones[currentMilestone];
        bool waitingForStudio = m.state == MilestoneState.Pending || m.state == MilestoneState.Rejected;
        if (!waitingForStudio || block.timestamp <= _studioDeadline(m)) revert DeadlineNotMissed();
        _fail();
    }

    // ------------------------------------------------------------------ settlement

    /// @notice Claims the caller's share of the money returned to investors (after failure or cancellation).
    function claimRefund() external nonReentrant {
        _claimShare();
    }

    /// @notice Claims the caller's share of the surplus above the selected price.
    function claimSurplus() external nonReentrant {
        _claimShare();
    }

    /// @notice Investors of a completed campaign claim one Backer NFT each.
    function claimBackerNFT() external nonReentrant inState(State.Completed) returns (uint256 tokenId) {
        if (contributionOf[msg.sender] == 0) revert NotInvestor();
        if (nftClaimed[msg.sender]) revert AlreadyClaimed();
        nftClaimed[msg.sender] = true;
        tokenId = backerNFT.mint(msg.sender);
        emit BackerNFTClaimed(msg.sender, tokenId);
    }

    // ------------------------------------------------------------------ views

    function bidCount() external view returns (uint256) {
        return _bids.length;
    }

    function getBid(uint256 bidId) external view returns (Bid memory) {
        return _bids[bidId];
    }

    function getBidPlan(uint256 bidId) external view returns (MilestonePlan[] memory) {
        return _plans[bidId];
    }

    function milestoneCount() external view returns (uint256) {
        return _milestones.length;
    }

    function getMilestone(uint256 index) external view returns (Milestone memory) {
        return _milestones[index];
    }

    function votedBidOf(address investor) external view returns (bool voted, uint256 bidId) {
        uint256 v = _voteOf[investor];
        return (v != 0, v == 0 ? 0 : v - 1);
    }

    /// @notice Whether the investor already rejected the latest delivery of milestone `index`.
    function hasRejected(address investor, uint256 index) external view returns (bool) {
        if (index >= _milestones.length) return false;
        return _rejectKey[investor] == (((index + 1) << 32) | _milestones[index].round);
    }

    /// @notice Whether the investor already approved the extension that is waiting for approval.
    function hasApprovedExtension(address investor) external view returns (bool) {
        return pendingDeadline != 0 && _extensionApprovedRound[investor] == extensionRound;
    }

    /// @notice Amount the investor can claim right now.
    function claimableOf(address investor) public view returns (uint256) {
        if (state == State.Funding || state == State.Voting || totalContributed == 0) return 0;
        return investorPool * contributionOf[investor] / totalContributed - claimedOf[investor];
    }

    // ------------------------------------------------------------------ internal

    /// @dev Last moment the studio can (re)submit or escalate. After a rejection the studio always gets at
    ///      least one more review window, so a delivery made on time is never lost to a late rejection.
    function _studioDeadline(Milestone storage m) internal view returns (uint256) {
        if (m.state == MilestoneState.Rejected) {
            uint256 grace = uint256(m.reviewEnds) + reviewWindow;
            return grace > m.deadline ? grace : m.deadline;
        }
        return m.deadline;
    }

    function _release(uint256 index) internal {
        Milestone storage m = _milestones[index];
        m.state = MilestoneState.Released;

        bool last = index == _milestones.length - 1;
        // The last milestone takes whatever is left, so rounding never strands money in escrow.
        uint256 payout = last ? escrow : price * m.payoutBps / BPS;
        escrow -= payout;
        uint256 fee = payout * feeBps / BPS;
        currentMilestone = index + 1;
        emit MilestoneReleased(index, payout - fee, fee);

        if (last) _complete();
        if (fee > 0) usdc.safeTransfer(treasury, fee);
        usdc.safeTransfer(studio, payout - fee);
    }

    function _complete() internal {
        state = State.Completed;
        uint256 studioBond = bond;
        bond = 0;
        investorPool += disputeReserve;
        disputeReserve = 0;
        emit CampaignCompleted();
        reputation.recordCompleted(studio);
        if (studioBond > 0) usdc.safeTransfer(studio, studioBond);
    }

    function _fail() internal {
        state = State.Failed;
        investorPool += escrow + bond + disputeReserve;
        escrow = 0;
        bond = 0;
        disputeReserve = 0;
        emit CampaignFailed();
        reputation.recordFailed(studio);
    }

    function _cancel() internal {
        state = State.Cancelled;
        investorPool = totalContributed;
        emit CampaignCancelled();
    }

    function _claimShare() internal {
        uint256 amount = claimableOf(msg.sender);
        if (amount == 0) revert NothingToClaim();
        claimedOf[msg.sender] += amount;
        usdc.safeTransfer(msg.sender, amount);
        emit Claimed(msg.sender, amount);
    }
}
