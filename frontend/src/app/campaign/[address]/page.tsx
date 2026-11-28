"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { isAddress, type Address } from "viem";
import { CampaignState } from "@/lib/campaign";
import { useCampaign, type CampaignData } from "@/hooks/useCampaign";
import { CampaignHeader } from "@/components/campaign/Header";
import { FundingPanel } from "@/components/campaign/Funding";
import { BidList, VotingPanel } from "@/components/campaign/Bids";
import { BidForm } from "@/components/campaign/BidForm";
import { DevelopmentPanel } from "@/components/campaign/Milestones";
import { FactsCard, PositionCard } from "@/components/campaign/Position";
import { RiskCard } from "@/components/campaign/Risk";
import { Empty, Notice } from "@/components/ui";

export default function CampaignPage() {
  const params = useParams<{ address: string }>();
  if (!isAddress(params.address)) return <Empty>This is not a valid campaign address.</Empty>;
  return <Campaign address={params.address} />;
}

function Campaign({ address }: { address: Address }) {
  const { data: c, position, isLoading, notFound } = useCampaign(address);

  if (notFound) return <Empty>No Questline campaign at this address on this network.</Empty>;
  if (isLoading || !c) return <Empty>Loading campaign…</Empty>;

  return (
    <div className="space-y-8">
      <Link href="/" className="text-sm text-muted hover:text-ink">
        ← All campaigns
      </Link>
      <CampaignHeader c={c} />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <Outcome c={c} />
          {c.state === CampaignState.Funding && (
            <>
              <FundingPanel c={c} />
              <BidList c={c} position={position} />
              <BidForm c={c} />
            </>
          )}
          {c.state === CampaignState.Voting && (
            <>
              <VotingPanel c={c} />
              <BidList c={c} position={position} />
            </>
          )}
          {(c.state === CampaignState.Active || c.state === CampaignState.Completed || c.state === CampaignState.Failed) &&
            c.milestones.length > 0 && <DevelopmentPanel c={c} position={position} />}
          {c.state === CampaignState.Cancelled && <BidList c={c} position={position} />}
        </div>
        <aside className="space-y-6">
          <PositionCard c={c} position={position} />
          <FactsCard c={c} />
          <RiskCard c={c} />
        </aside>
      </div>
    </div>
  );
}

function Outcome({ c }: { c: CampaignData }) {
  if (c.state === CampaignState.Completed)
    return (
      <Notice tone="green">
        <b>The game was delivered.</b> Every milestone was paid, the studio got its bond back and its reputation
        recorded a completed campaign. Investors can claim a Backer NFT and any money left over.
      </Notice>
    );
  if (c.state === CampaignState.Failed)
    return (
      <Notice tone="pink">
        <b>The studio failed.</b> The money still in escrow, the studio bond and the dispute reserve were returned to
        the investors in proportion to their deposits. Claim your share on the right.
      </Notice>
    );
  if (c.state === CampaignState.Cancelled)
    return (
      <Notice tone="grey">
        <b>The campaign was cancelled</b> because the goal was not met, no studio bid, or the vote had no quorum. Every
        investor can claim their full deposit, and studios can recover their bonds.
      </Notice>
    );
  return null;
}
