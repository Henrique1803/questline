"use client";

import { useQuery } from "@tanstack/react-query";
import { useChainId } from "wagmi";
import type { Address, Hex } from "viem";

export type Deployment = {
  chainId: number;
  deployer: Address;
  usdc: Address;
  arbitrator: Address;
  backerNFT: Address;
  reputation: Address;
  implementation: Address;
  factory: Address;
};

/**
 * Contract addresses written by contracts/script/Deploy.s.sol to public/deployments/<chainId>.json.
 * Returns null when nothing is deployed on the connected network.
 */
export function useDeployment() {
  const chainId = useChainId();
  const query = useQuery({
    queryKey: ["deployment", chainId],
    queryFn: async (): Promise<Deployment | null> => {
      const res = await fetch(`/deployments/${chainId}.json`, { cache: "no-store" });
      if (!res.ok) return null;
      return (await res.json()) as Deployment;
    },
    staleTime: Infinity,
  });
  return { chainId, deployment: query.data ?? null, isLoading: query.isLoading };
}

/** Demo texts written by contracts/script/Seed.s.sol, keyed by hash and stored as hex bytes. */
export function useSeedDocuments() {
  const chainId = useChainId();
  return useQuery({
    queryKey: ["seed-documents", chainId],
    queryFn: async (): Promise<Record<string, Hex>> => {
      const res = await fetch(`/deployments/${chainId}.metadata.json`, { cache: "no-store" });
      if (!res.ok) return {};
      return (await res.json()) as Record<string, Hex>;
    },
    staleTime: Infinity,
  });
}
