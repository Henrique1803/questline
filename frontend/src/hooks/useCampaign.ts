"use client";

import { useMemo } from "react";
import { useAccount, useReadContracts } from "wagmi";
import { zeroAddress, type Address, type Hex } from "viem";
import { campaignAbi, mockUsdcAbi } from "@/lib/contracts";
import { CampaignState, type Bid, type Milestone, type MilestonePlan, type MilestoneState } from "@/lib/campaign";

const REFRESH = 3_000;

const scalarFields = [
  "state",
  "usdc",
  "arbitrator",
  "initiator",
  "treasury",
  "feeBps",
  "disputeFee",
  "pitchHash",
  "minGoal",
  "fundingDeadline",
  "votingDuration",
  "votingDeadline",
  "votingExtended",
  "reviewWindow",
  "totalContributed",
  "activeBidCount",
  "totalVoted",
  "selectedBid",
  "studio",
  "price",
  "bond",
  "escrow",
  "disputeReserve",
  "currentMilestone",
  "disputeActive",
  "activeDisputeId",
  "pendingDeadline",
  "pendingExtensionMilestone",
  "extensionApprovals",
  "investorPool",
  "bidCount",
  "milestoneCount",
] as const;

type ScalarField = (typeof scalarFields)[number];

export type CampaignData = {
  address: Address;
  state: CampaignState;
  usdc: Address;
  arbitrator: Address;
  initiator: Address;
  treasury: Address;
  feeBps: number;
  disputeFee: bigint;
  pitchHash: Hex;
  minGoal: bigint;
  fundingDeadline: number;
  votingDuration: number;
  votingDeadline: number;
  votingExtended: boolean;
  reviewWindow: number;
  totalContributed: bigint;
  activeBidCount: number;
  totalVoted: bigint;
  selectedBid: number;
  studio: Address;
  price: bigint;
  bond: bigint;
  escrow: bigint;
  disputeReserve: bigint;
  currentMilestone: number;
  disputeActive: boolean;
  activeDisputeId: bigint;
  pendingDeadline: number;
  pendingExtensionMilestone: number;
  extensionApprovals: bigint;
  investorPool: bigint;
  bids: Bid[];
  milestones: Milestone[];
};

export type Position = {
  account: Address;
  usdcBalance: bigint;
  contribution: bigint;
  voted: boolean;
  votedBid: number;
  claimable: bigint;
  claimed: bigint;
  nftClaimed: boolean;
  hasRejectedCurrent: boolean;
  hasApprovedExtension: boolean;
};

/** Everything the campaign page shows, from its configuration and bids to the milestones and the user's position. */
export function useCampaign(address: Address) {
  const { address: account } = useAccount();

  const scalars = useReadContracts({
    contracts: scalarFields.map((functionName) => ({ address, abi: campaignAbi, functionName })),
    query: { refetchInterval: REFRESH },
  });

  const raw = useMemo(() => {
    if (!scalars.data || scalars.data.some((r) => r.status !== "success")) return undefined;
    return Object.fromEntries(scalarFields.map((f, i) => [f, scalars.data[i].result])) as Record<ScalarField, unknown>;
  }, [scalars.data]);

  const bidCount = Number((raw?.bidCount as bigint | undefined) ?? 0);
  const milestoneCount = Number((raw?.milestoneCount as bigint | undefined) ?? 0);
  const currentMilestone = (raw?.currentMilestone as bigint | undefined) ?? BigInt(0);

  const bidReads = useReadContracts({
    contracts: Array.from({ length: bidCount }, (_, i) => [
      { address, abi: campaignAbi, functionName: "getBid", args: [BigInt(i)] } as const,
      { address, abi: campaignAbi, functionName: "getBidPlan", args: [BigInt(i)] } as const,
    ]).flat(),
    query: { enabled: bidCount > 0, refetchInterval: REFRESH },
  });

  const milestoneReads = useReadContracts({
    contracts: Array.from({ length: milestoneCount }, (_, i) => ({
      address,
      abi: campaignAbi,
      functionName: "getMilestone",
      args: [BigInt(i)],
    })),
    query: { enabled: milestoneCount > 0, refetchInterval: REFRESH },
  });

  const usdc = raw?.usdc as Address | undefined;
  const user = account ?? zeroAddress;
  const positionReads = useReadContracts({
    contracts: [
      { address: usdc, abi: mockUsdcAbi, functionName: "balanceOf", args: [user] },
      { address, abi: campaignAbi, functionName: "contributionOf", args: [user] },
      { address, abi: campaignAbi, functionName: "votedBidOf", args: [user] },
      { address, abi: campaignAbi, functionName: "claimableOf", args: [user] },
      { address, abi: campaignAbi, functionName: "claimedOf", args: [user] },
      { address, abi: campaignAbi, functionName: "nftClaimed", args: [user] },
      { address, abi: campaignAbi, functionName: "hasRejected", args: [user, currentMilestone] },
      { address, abi: campaignAbi, functionName: "hasApprovedExtension", args: [user] },
    ],
    query: { enabled: !!account && !!usdc, refetchInterval: REFRESH },
  });

  // The React Compiler memoizes these derived values, so no manual useMemo is needed.
  const data = ((): CampaignData | undefined => {
    if (!raw) return undefined;
    const bids: Bid[] = [];
    for (let i = 0; i < bidCount; i++) {
      const bid = bidReads.data?.[i * 2]?.result as
        | { studio: Address; kickoffBps: number; milestoneCount: number; withdrawn: boolean; price: bigint; bond: bigint; proposalHash: Hex; votes: bigint }
        | undefined;
      const plan = bidReads.data?.[i * 2 + 1]?.result as readonly MilestonePlan[] | undefined;
      if (!bid || !plan) continue;
      bids.push({ id: i, ...bid, plan: plan.map((p) => ({ ...p, deadlineOffset: Number(p.deadlineOffset) })) });
    }
    const milestones: Milestone[] = [];
    for (let i = 0; i < milestoneCount; i++) {
      const m = milestoneReads.data?.[i]?.result as
        | { specHash: Hex; deliveryHash: Hex; deadline: bigint; reviewEnds: bigint; payoutBps: number; round: number; state: number; rejectWeight: bigint }
        | undefined;
      if (!m) continue;
      milestones.push({
        index: i,
        specHash: m.specHash,
        deliveryHash: m.deliveryHash,
        deadline: Number(m.deadline),
        reviewEnds: Number(m.reviewEnds),
        payoutBps: m.payoutBps,
        round: Number(m.round),
        state: m.state as MilestoneState,
        rejectWeight: m.rejectWeight,
      });
    }
    const num = (k: ScalarField) => Number(raw[k] as bigint | number);
    return {
      address,
      state: raw.state as CampaignState,
      usdc: raw.usdc as Address,
      arbitrator: raw.arbitrator as Address,
      initiator: raw.initiator as Address,
      treasury: raw.treasury as Address,
      feeBps: num("feeBps"),
      disputeFee: raw.disputeFee as bigint,
      pitchHash: raw.pitchHash as Hex,
      minGoal: raw.minGoal as bigint,
      fundingDeadline: num("fundingDeadline"),
      votingDuration: num("votingDuration"),
      votingDeadline: num("votingDeadline"),
      votingExtended: raw.votingExtended as boolean,
      reviewWindow: num("reviewWindow"),
      totalContributed: raw.totalContributed as bigint,
      activeBidCount: num("activeBidCount"),
      totalVoted: raw.totalVoted as bigint,
      selectedBid: num("selectedBid"),
      studio: raw.studio as Address,
      price: raw.price as bigint,
      bond: raw.bond as bigint,
      escrow: raw.escrow as bigint,
      disputeReserve: raw.disputeReserve as bigint,
      currentMilestone: num("currentMilestone"),
      disputeActive: raw.disputeActive as boolean,
      activeDisputeId: raw.activeDisputeId as bigint,
      pendingDeadline: num("pendingDeadline"),
      pendingExtensionMilestone: num("pendingExtensionMilestone"),
      extensionApprovals: raw.extensionApprovals as bigint,
      investorPool: raw.investorPool as bigint,
      bids,
      milestones,
    };
  })();

  const position = ((): Position | undefined => {
    const r = positionReads.data;
    if (!account || !r || r.some((x) => x.status !== "success")) return undefined;
    const [voted, votedBid] = r[2].result as readonly [boolean, bigint];
    return {
      account,
      usdcBalance: r[0].result as bigint,
      contribution: r[1].result as bigint,
      voted,
      votedBid: Number(votedBid),
      claimable: r[3].result as bigint,
      claimed: r[4].result as bigint,
      nftClaimed: r[5].result as boolean,
      hasRejectedCurrent: r[6].result as boolean,
      hasApprovedExtension: r[7].result as boolean,
    };
  })();

  return {
    data,
    position,
    isLoading: scalars.isLoading,
    notFound: !!scalars.data && scalars.data.some((r) => r.status !== "success"),
  };
}
