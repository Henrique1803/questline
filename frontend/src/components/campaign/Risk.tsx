"use client";

import type { Address } from "viem";
import { CampaignState, type Bid } from "@/lib/campaign";
import { formatDuration, formatUsdc, percent } from "@/lib/format";
import type { CampaignData } from "@/hooks/useCampaign";
import { useInvestors } from "@/hooks/useInvestors";
import { useStudio } from "@/hooks/useStudio";
import { AddressLabel } from "@/components/common";
import { Badge, Card, CardTitle, Notice } from "@/components/ui";
import { BPS_TOTAL, feeOf, payoutOf } from "./math";

/**
 * Warns when one investor holds enough weight to decide alone, since voting power follows the money deposited.
 * Half of the weight elects a studio and one third blocks a milestone payment.
 */
export function VotingPower({ c }: { c: CampaignData }) {
  const { data: investors } = useInvestors(c.address, c.totalContributed);
  const top = investors?.[0];
  if (!top || c.totalContributed === BigInt(0)) return null;
  const share = percent(top.contribution, c.totalContributed);
  const selecting = c.state === CampaignState.Funding || c.state === CampaignState.Voting;
  const canElect = selecting && share >= 50;
  const canBlock = c.state <= CampaignState.Active && share >= 100 / 3;
  if (!canElect && !canBlock) return null;

  return (
    <Notice tone="yellow">
      <b>Voting power.</b> <AddressLabel address={top.address} /> holds {share.toFixed(1)}% of the weight and can{" "}
      {canElect ? "choose the studio" : ""}
      {canElect && canBlock ? " and " : ""}
      {canBlock ? "block a milestone payment" : ""} alone. Weight follows the money deposited, so the largest investors
      also carry the largest share of the risk. {investors.length} investors in total.
    </Notice>
  );
}

/** Who carries each risk under the rules of this campaign. */
export function RiskCard({ c }: { c: CampaignData }) {
  const items = [
    {
      title: "Studio fails or abandons",
      text: `The studio loses its 10% bond. Investors get the money left in escrow plus the bond. The most they can lose is the kickoff and the milestones already accepted.`,
    },
    {
      title: "Investors stay silent",
      text: `Silence counts as approval, so a weak delivery nobody rejects gets paid. That risk is on the investors who did not review it within ${formatDuration(c.reviewWindow)}.`,
    },
    {
      title: "Rejection the studio disagrees with",
      text: `The studio deposits ${formatUsdc(c.disputeFee)} and asks the arbitrator. The losing side pays it, so investors who reject good work pay through the dispute reserve. On a small milestone the fee can be too high to be worth it, and each bid shows that ratio.`,
    },
    {
      title: "A studio that also invests",
      text: "Nothing stops a studio from depositing in the campaign it bids on. Its weight can help elect it and counts against rejections, so the page flags it on the bid.",
    },
    {
      title: "A large investor",
      text: "Weight follows the deposit. Half of the weight picks the studio and one third blocks a payment, and the page warns when one wallet reaches that.",
    },
    {
      title: "The platform",
      text: "It cannot move escrowed funds. Its fee is charged only on milestones that are paid, and the fee and arbitrator of a campaign never change after it is created.",
    },
  ];
  return (
    <Card>
      <CardTitle>Who carries the risk</CardTitle>
      <dl className="space-y-3 text-sm">
        {items.map((i) => (
          <div key={i.title}>
            <dt className="font-semibold">{i.title}</dt>
            <dd className="text-ink-2">{i.text}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

export function VerifiedBadge({ studio }: { studio: Address | undefined }) {
  const info = useStudio(studio);
  if (!info?.verified) return null;
  return (
    <Badge tone="green" className="font-semibold">
      ✓ Verified studio
    </Badge>
  );
}

/**
 * The studio's cash position under a bid. It locks a 10% bond, gets the kickoff at selection and is paid after
 * each approved milestone, so this shows how it funds the work before the first payment.
 */
export function StudioCashFlow({ bid, feeBps }: { bid: Bid; feeBps: number }) {
  const kickoff = (bid.price * BigInt(bid.kickoffBps)) / BPS_TOTAL;
  const net = kickoff - bid.bond;
  const first = payoutOf(bid.price, bid.kickoffBps, bid.plan.map((p) => p.payoutBps), 0);
  const firstNet = first - feeOf(first, feeBps);
  return (
    <div className="mt-3 rounded-xl bg-field p-3 text-sm">
      <div className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">Studio cash flow</div>
      <div className="grid gap-x-6 gap-y-1 sm:grid-cols-3">
        <div>
          <span className="text-muted">At selection </span>
          <b className={net < BigInt(0) ? "text-pink" : "text-green"}>
            {net === BigInt(0) ? "no own money locked" : `${net < BigInt(0) ? "−" : "+"}${formatUsdc(net < BigInt(0) ? -net : net)}`}
          </b>
          <div className="text-xs text-muted">
            kickoff {formatUsdc(kickoff, { decimals: 0 })} minus bond {formatUsdc(bid.bond, { decimals: 0 })}
          </div>
        </div>
        <div>
          <span className="text-muted">First payment </span>
          <b>{formatUsdc(firstNet)}</b>
          <div className="text-xs text-muted">after fee, due {formatDuration(bid.plan[0]?.deadlineOffset ?? 0)} after selection</div>
        </div>
        <div>
          <span className="text-muted">At the end </span>
          <b>bond back</b>
          <div className="text-xs text-muted">{formatUsdc(bid.bond, { decimals: 0 })} returned when the last milestone is paid</div>
        </div>
      </div>
    </div>
  );
}

/** Above this share of the smallest milestone, escalating a rejection may cost more than it is worth. */
const DISPUTE_FEE_WARNING_PCT = 25;

/**
 * Risks specific to one bid. A studio that also deposited can vote for its own bid and weigh against rejections,
 * and a dispute fee that is large next to the smallest milestone makes an unfair rejection cheaper to accept than
 * to contest.
 */
export function BidRisks({ c, bid }: { c: CampaignData; bid: Bid }) {
  const { data: investors } = useInvestors(c.address, c.totalContributed);
  const own = investors?.find((i) => i.address.toLowerCase() === bid.studio.toLowerCase());
  const payouts = bid.plan.map((_, i) => payoutOf(bid.price, bid.kickoffBps, bid.plan.map((p) => p.payoutBps), i));
  const smallest = payouts.reduce((min, p) => (p < min ? p : min), payouts[0] ?? BigInt(0));
  const feePct = smallest > BigInt(0) ? percent(c.disputeFee, smallest) : 0;

  return (
    <div className="mt-3 space-y-2">
      {own && (
        <Notice tone="pink">
          <b>The studio is also an investor.</b> It deposited {formatUsdc(own.contribution)} (
          {percent(own.contribution, c.totalContributed).toFixed(1)}% of the weight), so it can vote for its own bid and its
          weight counts against any rejection of its own work.
        </Notice>
      )}
      {c.disputeFee > BigInt(0) &&
        (feePct >= DISPUTE_FEE_WARNING_PCT ? (
          <Notice tone="yellow">
            <b>Arbitration is expensive here.</b> Disputing the smallest milestone ({formatUsdc(smallest)}) costs{" "}
            {formatUsdc(c.disputeFee)}, {feePct.toFixed(0)}% of it. The studio may accept an unfair rejection rather than pay
            to escalate.
          </Notice>
        ) : (
          <p className="text-xs text-muted">
            A dispute costs {formatUsdc(c.disputeFee)}, {feePct.toFixed(0)}% of the smallest milestone.
          </p>
        ))}
    </div>
  );
}

/** Warns when the selected studio also holds part of the voting weight. */
export function StudioIsInvestor({ c }: { c: CampaignData }) {
  const { data: investors } = useInvestors(c.address, c.totalContributed);
  const own = investors?.find((i) => i.address.toLowerCase() === c.studio.toLowerCase());
  if (!own) return null;
  return (
    <Notice tone="pink">
      <b>The selected studio is also an investor.</b> It holds{" "}
      {percent(own.contribution, c.totalContributed).toFixed(1)}% of the weight, which counts against rejections of its own
      deliveries.
    </Notice>
  );
}
