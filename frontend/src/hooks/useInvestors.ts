"use client";

import { useQuery } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import { getAbiItem, type Address } from "viem";
import { campaignAbi } from "@/lib/contracts";

export type Investor = { address: Address; contribution: bigint };

/**
 * Every investor of a campaign with their current deposit, rebuilt from the Contributed and
 * ContributionWithdrawn events. The contract keeps no list of investors, so the events are the only source.
 */
export function useInvestors(campaign: Address, totalContributed: bigint) {
  const client = usePublicClient();
  return useQuery({
    // The total is part of the key, so the list reloads whenever a deposit or withdrawal changes it.
    queryKey: ["investors", campaign, totalContributed.toString()],
    enabled: !!client,
    queryFn: async (): Promise<Investor[]> => {
      const [added, removed] = await Promise.all([
        client!.getLogs({
          address: campaign,
          event: getAbiItem({ abi: campaignAbi, name: "Contributed" }),
          fromBlock: "earliest",
        }),
        client!.getLogs({
          address: campaign,
          event: getAbiItem({ abi: campaignAbi, name: "ContributionWithdrawn" }),
          fromBlock: "earliest",
        }),
      ]);
      const balances = new Map<Address, bigint>();
      for (const log of added) {
        const { investor, amount } = log.args;
        if (investor && amount !== undefined) balances.set(investor, (balances.get(investor) ?? BigInt(0)) + amount);
      }
      for (const log of removed) {
        const { investor, amount } = log.args;
        if (investor && amount !== undefined) balances.set(investor, (balances.get(investor) ?? BigInt(0)) - amount);
      }
      return [...balances.entries()]
        .filter(([, contribution]) => contribution > BigInt(0))
        .map(([address, contribution]) => ({ address, contribution }))
        .sort((a, b) => (b.contribution > a.contribution ? 1 : -1));
    },
  });
}
