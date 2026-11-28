"use client";

import { useReadContracts } from "wagmi";
import type { Address, Hex } from "viem";
import { studioReputationAbi } from "@/lib/contracts";
import { useDeployment } from "@/lib/deployments";

export type StudioInfo = {
  completed: number;
  failed: number;
  verified: boolean;
  validUntil: number;
  reportHash: Hex;
  platform: Address;
};

/** On-chain record of a studio, with its "Verified Studio" badge. */
export function useStudio(studio: Address | undefined) {
  const { deployment } = useDeployment();
  const reputation = deployment?.reputation;
  const reads = useReadContracts({
    contracts: [
      { address: reputation, abi: studioReputationAbi, functionName: "recordOf", args: [studio!] },
      { address: reputation, abi: studioReputationAbi, functionName: "isVerified", args: [studio!] },
      { address: reputation, abi: studioReputationAbi, functionName: "verificationOf", args: [studio!] },
      { address: reputation, abi: studioReputationAbi, functionName: "owner" },
    ],
    query: { enabled: !!reputation && !!studio, refetchInterval: 4_000 },
  });
  const r = reads.data;
  if (!r || r.some((x) => x.status !== "success")) return undefined;
  const [completed, failed] = r[0].result as readonly [number, number];
  const [validUntil, reportHash] = r[2].result as readonly [bigint, Hex];
  return {
    completed: Number(completed),
    failed: Number(failed),
    verified: r[1].result as boolean,
    validUntil: Number(validUntil),
    reportHash,
    platform: r[3].result as Address,
  } satisfies StudioInfo;
}
