import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError } from "viem";

/** Custom errors of the contracts, in words a user understands. */
const messages: Record<string, string> = {
  WrongState: "The campaign is not in the right phase for this action.",
  FundingClosed: "The funding period is over.",
  FundingStillOpen: "The funding period is still open.",
  ZeroAmount: "Enter an amount greater than zero.",
  InsufficientContribution: "You cannot withdraw more than you deposited.",
  NotInvestor: "Only investors of this campaign can do this.",
  NotStudio: "Only the selected studio can do this.",
  NotBidder: "Only the studio that made this bid can withdraw it.",
  NotArbitrator: "Only the arbitrator can rule.",
  InvalidBid: "The bid is invalid. Check the price, the kickoff (15% at most) and that the shares add up to 100%.",
  TooManyBids: "This campaign already has the maximum number of bids.",
  UnknownBid: "This bid does not exist.",
  BidUnavailable: "This bid cannot be used right now.",
  BidTooExpensive: "This bid costs more than the campaign raised.",
  AlreadyVotedForBid: "You already voted for this bid.",
  VotingClosed: "The vote is over.",
  VotingStillOpen: "The vote is still open.",
  WrongMilestone: "This is not the current milestone.",
  WrongMilestoneState: "The milestone is not in the right state for this action.",
  DeadlinePassed: "The deadline for this milestone has passed.",
  ReviewWindowClosed: "The review window is over.",
  ReviewWindowOpen: "The review window is still open.",
  AlreadyRejected: "You already rejected this delivery.",
  UnknownDispute: "This dispute does not exist.",
  InvalidRuling: "Invalid ruling.",
  InvalidDeadline: "The new deadline must be later than the current one.",
  NoPendingExtension: "There is no extension waiting for approval.",
  AlreadyApproved: "You already approved this extension.",
  DeadlineNotMissed: "The deadline has not been missed.",
  NothingToClaim: "There is nothing to claim.",
  AlreadyClaimed: "You already claimed it.",
  InvalidParams: "Check the campaign settings. Deposit and durations must be greater than zero.",
  ERC20InsufficientBalance: "Not enough USDC in your wallet.",
  ERC20InsufficientAllowance: "USDC allowance is too low.",
  OwnableUnauthorizedAccount: "Only the owner can do this.",
  AlreadyRuled: "This dispute was already decided.",
  InsufficientFee: "The arbitration fee is too low.",
};

export function errorMessage(error: unknown): string {
  if (error instanceof BaseError) {
    if (error.walk((e) => e instanceof UserRejectedRequestError)) return "You rejected the request in your wallet.";
    const reverted = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (reverted instanceof ContractFunctionRevertedError) {
      const name = reverted.data?.errorName;
      if (name && messages[name]) return messages[name];
      if (name) return `The contract rejected the transaction (${name}).`;
      if (reverted.reason) return reverted.reason;
    }
    return error.shortMessage;
  }
  if (error instanceof Error) return error.message;
  return "Something went wrong.";
}
