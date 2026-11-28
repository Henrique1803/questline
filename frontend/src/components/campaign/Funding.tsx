"use client";

import { campaignAbi } from "@/lib/contracts";
import { formatDate, formatUsdc, percent, relativeTime } from "@/lib/format";
import type { CampaignData } from "@/hooks/useCampaign";
import { useChainTime } from "@/hooks/useChainTime";
import { DecidedBy, TxButton } from "@/components/common";
import { VotingPower } from "./Risk";
import { Card, CardTitle, Notice, Progress, Stat } from "@/components/ui";

export function FundingPanel({ c }: { c: CampaignData }) {
  const now = useChainTime();
  const open = now < c.fundingDeadline;
  const goalMet = c.totalContributed >= c.minGoal;
  const cheapestBid = c.bids.filter((b) => !b.withdrawn).reduce<bigint | undefined>((m, b) => (m === undefined || b.price < m ? b.price : m), undefined);

  return (
    <Card>
      <CardTitle aside={<span className="text-sm text-muted">{open ? `ends ${relativeTime(c.fundingDeadline, now)}` : "ended"}</span>}>
        Funding
      </CardTitle>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Raised" value={formatUsdc(c.totalContributed, { decimals: 0 })} />
        <Stat label="Minimum goal" value={formatUsdc(c.minGoal, { decimals: 0 })} />
        <Stat label="Studio bids" value={c.activeBidCount} sub={cheapestBid !== undefined ? `from ${formatUsdc(cheapestBid, { decimals: 0 })}` : undefined} />
        <Stat label="Closes" value={<span className="text-base">{formatDate(c.fundingDeadline)}</span>} />
      </div>
      <div className="mt-4">
        <Progress value={percent(c.totalContributed, c.minGoal)} tone={goalMet ? "green" : "blue"} />
      </div>
      <div className="mt-4">
        <VotingPower c={c} />
      </div>

      {!open && (
        <div className="mt-5 space-y-3">
          <DecidedBy by="contract">
            The contract compares the amount raised with the goal and counts the bids. Anyone can trigger it.
          </DecidedBy>
          {goalMet && c.activeBidCount > 0 ? (
            <Notice tone="lilac">Funding is over and the goal was met. Anyone can open the studio vote.</Notice>
          ) : (
            <Notice tone="pink">
              Funding is over {goalMet ? "without any studio bid" : "below the minimum goal"}. Closing it cancels the
              campaign and every investor gets a full refund.
            </Notice>
          )}
          <TxButton
            variant={goalMet && c.activeBidCount > 0 ? "primary" : "danger"}
            steps={() => [
              { label: "Closing funding", request: { address: c.address, abi: campaignAbi, functionName: "startVoting" } },
            ]}
          >
            {goalMet && c.activeBidCount > 0 ? "Open the studio vote" : "Cancel and refund"}
          </TxButton>
        </div>
      )}
    </Card>
  );
}
