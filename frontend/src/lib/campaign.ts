import type { Address, Hex } from "viem";

/** Mirrors Campaign.State in Campaign.sol. */
export enum CampaignState {
  Funding,
  Voting,
  Active,
  Completed,
  Failed,
  Cancelled,
}

/** Mirrors Campaign.MilestoneState in Campaign.sol. */
export enum MilestoneState {
  Pending,
  Submitted,
  Rejected,
  Disputed,
  Released,
}

export const campaignStateLabel: Record<CampaignState, string> = {
  [CampaignState.Funding]: "Funding",
  [CampaignState.Voting]: "Voting",
  [CampaignState.Active]: "In development",
  [CampaignState.Completed]: "Completed",
  [CampaignState.Failed]: "Failed",
  [CampaignState.Cancelled]: "Cancelled",
};

export const milestoneStateLabel: Record<MilestoneState, string> = {
  [MilestoneState.Pending]: "Waiting for delivery",
  [MilestoneState.Submitted]: "In review",
  [MilestoneState.Rejected]: "Rejected",
  [MilestoneState.Disputed]: "In dispute",
  [MilestoneState.Released]: "Paid",
};

export type Tone = "green" | "blue" | "lilac" | "yellow" | "pink" | "grey";

export const campaignStateTone: Record<CampaignState, Tone> = {
  [CampaignState.Funding]: "blue",
  [CampaignState.Voting]: "lilac",
  [CampaignState.Active]: "yellow",
  [CampaignState.Completed]: "green",
  [CampaignState.Failed]: "pink",
  [CampaignState.Cancelled]: "grey",
};

export const milestoneStateTone: Record<MilestoneState, Tone> = {
  [MilestoneState.Pending]: "grey",
  [MilestoneState.Submitted]: "blue",
  [MilestoneState.Rejected]: "pink",
  [MilestoneState.Disputed]: "lilac",
  [MilestoneState.Released]: "green",
};

export type Bid = {
  id: number;
  studio: Address;
  kickoffBps: number;
  milestoneCount: number;
  withdrawn: boolean;
  price: bigint;
  bond: bigint;
  proposalHash: Hex;
  votes: bigint;
  plan: MilestonePlan[];
};

export type MilestonePlan = {
  specHash: Hex;
  payoutBps: number;
  deadlineOffset: number;
};

export type Milestone = {
  index: number;
  specHash: Hex;
  deliveryHash: Hex;
  deadline: number;
  reviewEnds: number;
  payoutBps: number;
  round: number;
  state: MilestoneState;
  rejectWeight: bigint;
};

export const BOND_BPS = 1_000;
export const MAX_KICKOFF_BPS = 1_500;
export const MIN_MILESTONES = 2;
export const MAX_MILESTONES = 8;
export const MAX_BIDS = 16;

/**
 * Last moment the studio can deliver or escalate. Mirrors Campaign._studioDeadline, where a rejected
 * milestone always leaves the studio one more review window.
 */
export function studioDeadline(m: Milestone, reviewWindow: number) {
  if (m.state === MilestoneState.Rejected) return Math.max(m.deadline, m.reviewEnds + reviewWindow);
  return m.deadline;
}
