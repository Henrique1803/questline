"use client";

import { useMemo } from "react";
import { useReadContract, useReadContracts } from "wagmi";
import type { Address, Hex } from "viem";
import { campaignAbi, campaignFactoryAbi } from "@/lib/contracts";
import { CampaignState } from "@/lib/campaign";
import { useDeployment } from "@/lib/deployments";

export type CampaignSummary = {
  address: Address;
  state: CampaignState;
  pitchHash: Hex;
  initiator: Address;
  minGoal: bigint;
  totalContributed: bigint;
  fundingDeadline: number;
  votingDeadline: number;
  studio: Address;
  price: bigint;
  currentMilestone: number;
  milestoneCount: number;
  bidCount: number;
};

const summaryFields = [
  "state",
  "pitchHash",
  "initiator",
  "minGoal",
  "totalContributed",
  "fundingDeadline",
  "votingDeadline",
  "studio",
  "price",
  "currentMilestone",
  "milestoneCount",
  "bidCount",
] as const;

/** Every campaign created by the factory, newest first, with the fields the list needs. */
export function useCampaigns() {
  const { deployment } = useDeployment();
  const factory = deployment?.factory;

  const count = useReadContract({
    address: factory,
    abi: campaignFactoryAbi,
    functionName: "campaignCount",
    query: { enabled: !!factory, refetchInterval: 4_000 },
  });
  const n = Number(count.data ?? 0);

  const addresses = useReadContracts({
    contracts: Array.from({ length: n }, (_, i) => ({
      address: factory,
      abi: campaignFactoryAbi,
      functionName: "campaigns",
      args: [BigInt(i)],
    })),
    query: { enabled: !!factory && n > 0 },
  });
  const list = useMemo(
    () => (addresses.data ?? []).map((r) => r.result as Address | undefined).filter((a): a is Address => !!a),
    [addresses.data],
  );

  const fields = useReadContracts({
    contracts: list.flatMap((address) =>
      summaryFields.map((functionName) => ({ address, abi: campaignAbi, functionName })),
    ),
    query: { enabled: list.length > 0, refetchInterval: 4_000 },
  });

  const campaigns = useMemo(() => {
    if (!fields.data) return [];
    return list
      .map((address, i) => {
        const r = fields.data.slice(i * summaryFields.length, (i + 1) * summaryFields.length).map((x) => x.result);
        const [state, pitchHash, initiator, minGoal, total, fundingDl, votingDl, studio, price, current, mCount, bCount] =
          r as [number, Hex, Address, bigint, bigint, bigint, bigint, Address, bigint, bigint, bigint, bigint];
        if (state === undefined) return undefined;
        return {
          address,
          state: state as CampaignState,
          pitchHash,
          initiator,
          minGoal,
          totalContributed: total,
          fundingDeadline: Number(fundingDl),
          votingDeadline: Number(votingDl),
          studio,
          price,
          currentMilestone: Number(current),
          milestoneCount: Number(mCount),
          bidCount: Number(bCount),
        } satisfies CampaignSummary;
      })
      .filter((c): c is CampaignSummary => !!c)
      .reverse();
  }, [fields.data, list]);

  return {
    campaigns,
    isLoading: count.isLoading || addresses.isLoading || fields.isLoading,
    hasDeployment: !!deployment,
  };
}
