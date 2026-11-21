"use client";

import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useConfig } from "wagmi";
import { readContract, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import type { Abi, Address, TransactionReceipt } from "viem";
import { mockUsdcAbi } from "@/lib/contracts";
import { errorMessage } from "@/lib/errors";

export type TxRequest = {
  address: Address;
  abi: Abi | readonly unknown[];
  functionName: string;
  args?: readonly unknown[];
  value?: bigint;
};

export type TxStep = {
  /** Shown while the step runs, for example "Approving USDC". */
  label: string;
  request: TxRequest;
};

/**
 * Runs one or more transactions in order (for example an approval and then a deposit), waits for each
 * receipt and refreshes every on-chain read afterwards.
 */
export function useTransaction() {
  const config = useConfig();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<"idle" | "pending" | "success" | "error">("idle");
  const [stepLabel, setStepLabel] = useState<string>();
  const [error, setError] = useState<string>();

  const run = useCallback(
    async (buildSteps: () => Promise<TxStep[]> | TxStep[]): Promise<TransactionReceipt[] | undefined> => {
      setStatus("pending");
      setError(undefined);
      const receipts: TransactionReceipt[] = [];
      try {
        const steps = await buildSteps();
        for (const [i, step] of steps.entries()) {
          setStepLabel(steps.length > 1 ? `${step.label} (${i + 1}/${steps.length})` : step.label);
          // Steps come from many contracts and functions, so the per-function typing of wagmi cannot follow them here.
          const hash = await writeContract(config, step.request as never);
          const receipt = await waitForTransactionReceipt(config, { hash });
          if (receipt.status !== "success") throw new Error("The transaction was reverted.");
          receipts.push(receipt);
        }
        setStatus("success");
        return receipts;
      } catch (e) {
        setError(errorMessage(e));
        setStatus("error");
        return undefined;
      } finally {
        setStepLabel(undefined);
        await queryClient.invalidateQueries();
      }
    },
    [config, queryClient],
  );

  return { run, status, stepLabel, error, isPending: status === "pending" };
}

/** Adds an approval step when the spender cannot yet move `amount` of the token. */
export async function withApproval(
  config: ReturnType<typeof useConfig>,
  args: { token: Address; owner: Address; spender: Address; amount: bigint },
  step: TxStep,
): Promise<TxStep[]> {
  if (args.amount === BigInt(0)) return [step];
  const allowance = await readContract(config, {
    address: args.token,
    abi: mockUsdcAbi,
    functionName: "allowance",
    args: [args.owner, args.spender],
  });
  if (allowance >= args.amount) return [step];
  return [
    {
      label: "Approving USDC",
      request: { address: args.token, abi: mockUsdcAbi, functionName: "approve", args: [args.spender, args.amount] },
    },
    step,
  ];
}

