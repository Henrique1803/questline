"use client";

import { useAccount, useReadContract } from "wagmi";
import { parseUnits } from "viem";
import { useDeployment } from "@/lib/deployments";
import { mockUsdcAbi } from "@/lib/contracts";
import { formatUsdc } from "@/lib/format";
import { TxButton } from "./common";

/** Wallet balance of test USDC with a button that mints more. MockUSDC only exists on test networks. */
export function UsdcBalance({ compact = false }: { compact?: boolean }) {
  const { address } = useAccount();
  const { deployment } = useDeployment();
  const balance = useReadContract({
    address: deployment?.usdc,
    abi: mockUsdcAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: !!address && !!deployment, refetchInterval: 4_000 },
  });
  if (!address || !deployment) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="text-sm">
        <span className="text-muted">Wallet </span>
        <span className="font-semibold">{formatUsdc(balance.data)}</span>
      </div>
      <TxButton
        size="sm"
        variant="secondary"
        steps={() => [
          {
            label: "Minting",
            request: {
              address: deployment.usdc,
              abi: mockUsdcAbi,
              functionName: "mint",
              args: [address, parseUnits("1000", 6)],
            },
          },
        ]}
      >
        {compact ? "+1,000" : "Get 1,000 test USDC"}
      </TxButton>
    </div>
  );
}
