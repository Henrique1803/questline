"use client";

import { useAccount } from "wagmi";
import { BPS_TOTAL, payoutOf } from "./math";
import { CampaignState, type Bid } from "@/lib/campaign";
import { campaignAbi } from "@/lib/contracts";
import { useDocument, type MilestoneDoc, type ProposalDoc } from "@/lib/documents";
import { formatBps, formatDuration, formatUsdc, percent, relativeTime } from "@/lib/format";
import type { CampaignData, Position } from "@/hooks/useCampaign";
import { useChainTime } from "@/hooks/useChainTime";
import { AddressLabel, DecidedBy, DocumentStatus, TxButton } from "@/components/common";
import { BidRisks, StudioCashFlow, VerifiedBadge, VotingPower } from "./Risk";
import { Badge, Card, CardTitle, Empty, Notice, Progress, cx } from "@/components/ui";

export function VotingPanel({ c }: { c: CampaignData }) {
  const now = useChainTime();
  const open = now < c.votingDeadline;
  const turnout = percent(c.totalVoted, c.totalContributed);
  const quorum = c.totalVoted * BigInt(2) >= c.totalContributed;

  return (
    <Card>
      <CardTitle aside={<span className="text-sm text-muted">{open ? `ends ${relativeTime(c.votingDeadline, now)}` : "ended"}</span>}>
        Studio vote {c.votingExtended && <Badge tone="yellow">extended</Badge>}
      </CardTitle>
      <div className="space-y-2">
        <div className="flex justify-between text-sm">
          <span>
            Turnout <b>{turnout.toFixed(1)}%</b> of {formatUsdc(c.totalContributed, { decimals: 0 })}
          </span>
          <span className="text-muted">quorum 50%</span>
        </div>
        <Progress value={turnout} marker={50} tone={quorum ? "green" : "lilac"} />
        <DecidedBy by="investors" className="pt-1">
          Each investor votes with the weight of their deposit and can change the vote until the deadline. Deposits are
          frozen during the vote.
        </DecidedBy>
      </div>
      <div className="mt-4">
        <VotingPower c={c} />
      </div>
      {!open && (
        <div className="mt-5 space-y-3">
          <DecidedBy by="contract">
            Counting follows the votes already cast. Anyone can trigger it, and the contract applies the quorum rule.
          </DecidedBy>
          <Notice tone={quorum ? "lilac" : "yellow"}>
            {quorum
              ? "The vote is over. Counting selects the bid with most votes, pays its kickoff and starts development."
              : c.votingExtended
                ? "Quorum was not reached after the extension. Counting cancels the campaign and refunds everyone."
                : `Quorum was not reached. Counting extends the vote once by ${formatDuration(c.votingDuration)}.`}
          </Notice>
          <TxButton
            variant={quorum || !c.votingExtended ? "primary" : "danger"}
            steps={() => [
              { label: "Counting votes", request: { address: c.address, abi: campaignAbi, functionName: "finalizeSelection" } },
            ]}
          >
            {quorum ? "Count votes and select studio" : c.votingExtended ? "Cancel and refund" : "Extend the vote"}
          </TxButton>
        </div>
      )}
    </Card>
  );
}

export function BidList({ c, position }: { c: CampaignData; position?: Position }) {
  const bids = [...c.bids].sort((a, b) => Number(a.withdrawn) - Number(b.withdrawn));
  return (
    <section className="space-y-3">
      <h2 className="font-display text-xl font-bold tracking-tight">
        Studio bids <span className="text-muted">({c.activeBidCount})</span>
      </h2>
      {bids.length === 0 ? (
        <Empty>No studio has bid yet.</Empty>
      ) : (
        bids.map((bid) => <BidCard key={bid.id} c={c} bid={bid} position={position} />)
      )}
    </section>
  );
}

function BidCard({ c, bid, position }: { c: CampaignData; bid: Bid; position?: Position }) {
  const { address } = useAccount();
  const now = useChainTime();
  const proposal = useDocument<ProposalDoc>(bid.proposalHash);
  const voting = c.state === CampaignState.Voting;
  const tooExpensive = bid.price > c.totalContributed;
  const myVote = position?.voted && position.votedBid === bid.id;
  const votesPct = percent(bid.votes, c.totalContributed);
  const isMine = address?.toLowerCase() === bid.studio.toLowerCase();
  const canWithdraw =
    isMine && !bid.withdrawn && c.state === CampaignState.Funding && now < c.fundingDeadline;

  return (
    <Card className={cx(bid.withdrawn && "opacity-60", myVote && "border-lilac")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-lg font-bold">{proposal.doc?.studio ?? `Bid #${bid.id + 1}`}</h3>
            <VerifiedBadge studio={bid.studio} />
            {bid.withdrawn && <Badge>withdrawn</Badge>}
            {tooExpensive && !bid.withdrawn && <Badge tone="pink">above the amount raised</Badge>}
            {myVote && <Badge tone="lilac">your vote</Badge>}
          </div>
          <AddressLabel address={bid.studio} href={`/studio/${bid.studio}`} className="text-sm" />
          {proposal.doc && <p className="mt-1 text-sm text-ink-2">{proposal.doc.summary}</p>}
          {proposal.doc?.team && <p className="text-xs text-muted">{proposal.doc.team}</p>}
        </div>
        <div className="text-right">
          <div className="font-display text-2xl font-extrabold">{formatUsdc(bid.price, { decimals: 0 })}</div>
          <div className="text-xs text-muted">
            bond {formatUsdc(bid.bond, { decimals: 0 })} · kickoff {formatBps(bid.kickoffBps)}
          </div>
        </div>
      </div>

      <PlanTable bid={bid} />
      <StudioCashFlow bid={bid} feeBps={c.feeBps} />
      {!bid.withdrawn && <BidRisks c={c} bid={bid} />}

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
        {proposal.doc?.portfolio && (
          <a href={proposal.doc.portfolio} target="_blank" rel="noreferrer" className="text-blue hover:underline">
            Portfolio
          </a>
        )}
        <DocumentStatus result={proposal} />
      </div>

      {(voting || c.state === CampaignState.Funding) && !bid.withdrawn && (
        <div className="mt-4 flex flex-wrap items-end gap-4 border-t border-line pt-4">
          {voting && (
            <div className="min-w-48 flex-1">
              <div className="mb-1 flex justify-between text-xs">
                <span className="font-semibold">{formatUsdc(bid.votes, { decimals: 0 })} voted</span>
                <span className="text-muted">{votesPct.toFixed(1)}%</span>
              </div>
              <Progress value={votesPct} tone="lilac" />
            </div>
          )}
          {voting && position && position.contribution > BigInt(0) && !myVote && now < c.votingDeadline && (
            <TxButton
              size="sm"
              disabled={tooExpensive}
              steps={() => [
                {
                  label: "Voting",
                  request: { address: c.address, abi: campaignAbi, functionName: "vote", args: [BigInt(bid.id)] },
                },
              ]}
            >
              {position.voted ? "Move my vote here" : "Vote for this studio"}
            </TxButton>
          )}
          {canWithdraw && (
            <TxButton
              size="sm"
              variant="secondary"
              steps={() => [
                {
                  label: "Withdrawing bid",
                  request: { address: c.address, abi: campaignAbi, functionName: "withdrawBid", args: [BigInt(bid.id)] },
                },
              ]}
            >
              Withdraw bid and bond
            </TxButton>
          )}
        </div>
      )}
    </Card>
  );
}

function PlanTable({ bid }: { bid: Bid }) {
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted uppercase">
            <th className="pb-1 font-semibold">Milestone</th>
            <th className="pb-1 text-right font-semibold">Share</th>
            <th className="pb-1 text-right font-semibold">Amount</th>
            <th className="pb-1 text-right font-semibold">Due</th>
          </tr>
        </thead>
        <tbody>
          {bid.kickoffBps > 0 && (
            <tr className="border-t border-line">
              <td className="py-1.5 text-ink-2">Kickoff, paid at selection</td>
              <td className="py-1.5 text-right">{formatBps(bid.kickoffBps)}</td>
              <td className="py-1.5 text-right">{formatUsdc((bid.price * BigInt(bid.kickoffBps)) / BPS_TOTAL, { decimals: 0 })}</td>
              <td className="py-1.5 text-right text-muted">at selection</td>
            </tr>
          )}
          {bid.plan.map((m, i) => (
            <PlanRow key={i} index={i} bid={bid} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PlanRow({ index, bid }: { index: number; bid: Bid }) {
  const m = bid.plan[index];
  const spec = useDocument<MilestoneDoc>(m.specHash);
  return (
    <tr className="border-t border-line align-top">
      <td className="py-1.5">
        <div className="font-medium">
          {index + 1}. {spec.doc?.title ?? "Milestone"}
        </div>
        {spec.doc?.criteria && <div className="text-xs text-muted">{spec.doc.criteria}</div>}
      </td>
      <td className="py-1.5 text-right">{formatBps(m.payoutBps)}</td>
      <td className="py-1.5 text-right">{formatUsdc(payoutOf(bid.price, bid.kickoffBps, bid.plan.map((p) => p.payoutBps), index), { decimals: 0 })}</td>
      <td className="py-1.5 text-right whitespace-nowrap text-muted">{formatDuration(m.deadlineOffset)} after</td>
    </tr>
  );
}
