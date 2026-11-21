"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAccount, useChainId, useConnect, useConnectors, useDisconnect } from "wagmi";
import { createTestClient, http } from "viem";
import { isLocalChain, localChain } from "@/config/chains";
import { devAccounts } from "@/config/devAccounts";
import { useChainTime } from "@/hooks/useChainTime";
import { formatDate } from "@/lib/format";
import { cx } from "./ui";

const testClient = createTestClient({ chain: localChain, mode: "anvil", transport: http() });

const jumps = [
  { label: "+1 hour", seconds: 3_600 },
  { label: "+1 day", seconds: 86_400 },
  { label: "+3 days", seconds: 3 * 86_400 },
  { label: "+7 days", seconds: 7 * 86_400 },
  { label: "+30 days", seconds: 30 * 86_400 },
];

/**
 * Only on the local chain. Switches between the demo accounts and moves the chain clock forward, so a whole
 * campaign (funding, vote, milestones, disputes) can be shown in a few minutes.
 */
export function DevToolbar() {
  const chainId = useChainId();
  const { address, connector } = useAccount();
  const connectors = useConnectors();
  const { connect } = useConnect();
  const { disconnectAsync } = useDisconnect();
  const queryClient = useQueryClient();
  const now = useChainTime();
  const [busy, setBusy] = useState(false);

  if (!isLocalChain(chainId)) return null;

  async function switchTo(name: string) {
    const target = connectors.find((c) => c.name === name && c.id.startsWith("dev-"));
    if (!target || connector?.id === target.id) return;
    if (address) await disconnectAsync();
    connect({ connector: target, chainId: localChain.id });
  }

  async function jump(seconds: number) {
    setBusy(true);
    try {
      await testClient.increaseTime({ seconds });
      await testClient.mine({ blocks: 1 });
      await queryClient.invalidateQueries();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border-b border-line bg-yellow-bg/60 text-yellow">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2 text-xs">
        <span className="font-mono font-semibold tracking-wide uppercase">Local demo</span>
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 opacity-80">Act as</span>
          {devAccounts.map((a) => {
            const active = connector?.name === a.name;
            return (
              <button
                key={a.name}
                title={`${a.role} · ${a.address}`}
                onClick={() => switchTo(a.name)}
                className={cx(
                  "rounded-full px-2.5 py-1 font-semibold transition-colors",
                  active ? "bg-yellow text-yellow-bg" : "hover:bg-yellow/15",
                )}
              >
                {a.name}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-1 sm:ml-auto">
          <span className="mr-1 opacity-80" title="Time of the latest block">
            Chain time {formatDate(now)}
          </span>
          {jumps.map((j) => (
            <button
              key={j.label}
              disabled={busy}
              onClick={() => jump(j.seconds)}
              className="rounded-full px-2.5 py-1 font-semibold hover:bg-yellow/15 disabled:opacity-50"
            >
              {j.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
