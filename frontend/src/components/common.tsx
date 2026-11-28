"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { Tone } from "@/lib/campaign";
import type { TransactionReceipt } from "viem";
import { useChainId } from "wagmi";
import { explorerAddressUrl, isLocalChain } from "@/config/chains";
import { devAccountName } from "@/config/devAccounts";
import type { DocumentResult } from "@/lib/documents";
import { shortAddress } from "@/lib/format";
import { useTransaction, type TxStep } from "@/hooks/useTransaction";
import { Badge, Button, Spinner, cx } from "./ui";

/** Address with the demo account name on the local chain, linking to the studio page or the block explorer. */
export function AddressLabel({
  address,
  href,
  className,
  link = true,
}: {
  address: string | undefined;
  href?: string;
  className?: string;
  /** Set to false inside another link, since links cannot be nested. */
  link?: boolean;
}) {
  const chainId = useChainId();
  if (!address) return null;
  const name = isLocalChain(chainId) ? devAccountName(address) : undefined;
  const content = (
    <span className={cx("inline-flex items-baseline gap-1.5", className)} title={address}>
      {name && <span className="font-semibold">{name}</span>}
      <span className="font-mono text-xs text-muted">{shortAddress(address)}</span>
    </span>
  );
  const target = href ?? explorerAddressUrl(chainId, address);
  if (!target || !link) return content;
  if (target.startsWith("/")) {
    return (
      <Link href={target} className="hover:underline">
        {content}
      </Link>
    );
  }
  return (
    <a href={target} target="_blank" rel="noreferrer" className="hover:underline">
      {content}
    </a>
  );
}

/** Says whether the off-chain text matches the hash stored on chain. */
export function DocumentStatus({ result }: { result: DocumentResult<never> | DocumentResult<object> }) {
  if (result.status === "verified")
    return (
      <Badge tone="green" className="font-medium">
        ✓ matches on-chain hash
      </Badge>
    );
  if (result.status === "mismatch") return <Badge tone="pink">✗ text does not match the hash</Badge>;
  if (result.status === "missing") return <Badge tone="grey">text not available on this device</Badge>;
  return null;
}

type TxButtonProps = {
  children: ReactNode;
  steps: () => Promise<TxStep[]> | TxStep[];
  onSuccess?: (receipts: TransactionReceipt[]) => void;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md";
  className?: string;
};

/** Button that sends one or more transactions and shows progress and errors under itself. */
export function TxButton({ children, steps, onSuccess, disabled, variant, size, className }: TxButtonProps) {
  const tx = useTransaction();
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <Button
        variant={variant}
        size={size}
        disabled={disabled || tx.isPending}
        onClick={async () => {
          const receipts = await tx.run(steps);
          if (receipts) onSuccess?.(receipts);
        }}
      >
        {tx.isPending && <Spinner />}
        {tx.isPending ? (tx.stepLabel ?? "Confirming") : children}
      </Button>
      {tx.error && <p className="text-xs text-pink">{tx.error}</p>}
    </div>
  );
}

const deciders: Record<Decider, { label: string; tone: Tone }> = {
  investors: { label: "Investors decide", tone: "blue" },
  arbitrator: { label: "The arbitrator decides", tone: "lilac" },
  studio: { label: "The studio decides", tone: "yellow" },
  contract: { label: "No one decides", tone: "green" },
  platform: { label: "The platform decides", tone: "pink" },
};

export type Decider = "investors" | "arbitrator" | "studio" | "contract" | "platform";

/**
 * Names who takes the decision behind a step. Only the investors, the arbitrator and, for the badge, the platform
 * judge anything off chain. Everything marked "No one decides" is a rule the contract applies by itself.
 */
export function DecidedBy({ by, children, className }: { by: Decider; children: ReactNode; className?: string }) {
  const d = deciders[by];
  return (
    <div className={cx("flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs", className)}>
      <Badge tone={d.tone}>{d.label}</Badge>
      <span className="text-ink-2">{children}</span>
    </div>
  );
}
