"use client";

import { useState } from "react";
import Link from "next/link";
import { useAccount, useConfig, useReadContract } from "wagmi";
import { CampaignState, MilestoneState, milestoneStateLabel, milestoneStateTone, studioDeadline, type Milestone } from "@/lib/campaign";
import { campaignAbi, mockArbitratorAbi } from "@/lib/contracts";
import { saveDocument, useDocument, type DeliveryDoc, type MilestoneDoc, type ProposalDoc } from "@/lib/documents";
import { DURATION_UNITS, formatBps, formatDate, formatUsdc, percent, relativeTime, shortHash, type DurationUnit } from "@/lib/format";
import type { CampaignData, Position } from "@/hooks/useCampaign";
import { useChainTime } from "@/hooks/useChainTime";
import { withApproval } from "@/hooks/useTransaction";
import { AddressLabel, DecidedBy, DocumentStatus, TxButton } from "@/components/common";
import { StudioIsInvestor, VerifiedBadge, VotingPower } from "./Risk";
import { Badge, Button, Card, Input, Notice, Progress, Select, Stat, Textarea, cx } from "@/components/ui";
import { feeOf, payoutOf } from "./math";

const ZERO = BigInt(0);

export function DevelopmentPanel({ c, position }: { c: CampaignData; position?: Position }) {
  const bid = c.bids.find((b) => b.id === c.selectedBid);
  const proposal = useDocument<ProposalDoc>(bid?.proposalHash);
  if (!bid) return null;
  const kickoff = (c.price * BigInt(bid.kickoffBps)) / BigInt(10_000);
  const paid = c.price - c.escrow;

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-semibold tracking-wide text-muted uppercase">Selected studio</div>
            <h2 className="flex flex-wrap items-center gap-2 font-display text-2xl font-bold">
              {proposal.doc?.studio ?? "Studio"} <VerifiedBadge studio={c.studio} />
            </h2>
            <AddressLabel address={c.studio} href={`/studio/${c.studio}`} className="text-sm" />
          </div>
          <div className="grid grid-cols-3 gap-6 text-right">
            <Stat label="Price" value={formatUsdc(c.price, { decimals: 0 })} />
            <Stat label="Paid" value={formatUsdc(paid, { decimals: 0 })} sub={kickoff > ZERO ? `incl. kickoff ${formatUsdc(kickoff, { decimals: 0 })}` : undefined} />
            <Stat label="Bond held" value={formatUsdc(c.bond, { decimals: 0 })} />
          </div>
        </div>
        <div className="mt-4">
          <Progress value={percent(paid, c.price)} tone="green" />
        </div>
      </Card>

      {c.state === CampaignState.Active && <VotingPower c={c} />}
      {c.state === CampaignState.Active && <StudioIsInvestor c={c} />}

      <div className="space-y-3">
        {c.milestones.map((m) => (
          <MilestoneCard key={m.index} c={c} m={m} position={position} planBps={bid.plan.map((p) => p.payoutBps)} kickoffBps={bid.kickoffBps} />
        ))}
      </div>
    </div>
  );
}

function MilestoneCard({
  c,
  m,
  position,
  planBps,
  kickoffBps,
}: {
  c: CampaignData;
  m: Milestone;
  position?: Position;
  planBps: number[];
  kickoffBps: number;
}) {
  const now = useChainTime();
  const spec = useDocument<MilestoneDoc>(m.specHash);
  const delivery = useDocument<DeliveryDoc>(m.deliveryHash);
  const current = c.state === CampaignState.Active && m.index === c.currentMilestone;
  const payout = payoutOf(c.price, kickoffBps, planBps, m.index);
  const fee = feeOf(payout, c.feeBps);
  const deadline = studioDeadline(m, c.reviewWindow);
  const graceExtended = m.state === MilestoneState.Rejected && deadline > m.deadline;

  return (
    <Card className={cx(current && "border-lilac shadow-[0_0_0_1px_var(--lilac)]", !current && m.state === MilestoneState.Pending && "opacity-70")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex gap-3">
          <span
            className={cx(
              "flex size-8 shrink-0 items-center justify-center rounded-full font-display font-bold",
              m.state === MilestoneState.Released ? "bg-green-bg text-green" : current ? "bg-lilac text-card" : "bg-grey-bg text-muted",
            )}
          >
            {m.state === MilestoneState.Released ? "✓" : m.index + 1}
          </span>
          <div>
            <h3 className="font-display text-lg font-bold">{spec.doc?.title ?? `Milestone ${m.index + 1}`}</h3>
            {spec.doc?.criteria && <p className="text-sm text-ink-2">{spec.doc.criteria}</p>}
          </div>
        </div>
        <div className="text-right">
          <Badge tone={milestoneStateTone[m.state]}>{milestoneStateLabel[m.state]}</Badge>
          <div className="mt-1 font-semibold">{formatUsdc(payout)}</div>
          <div className="text-xs text-muted">
            {formatBps(m.payoutBps)} · fee {formatUsdc(fee)}
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted">
        <span>
          Due {formatDate(m.deadline)}
          {m.state !== MilestoneState.Released && ` (${relativeTime(m.deadline, now)})`}
        </span>
        {graceExtended && <span>Grace period after rejection until {formatDate(deadline)}</span>}
        {m.round > 0 && <span>Delivery round {m.round}</span>}
      </div>

      {m.round > 0 && (
        <div className="mt-3 rounded-xl bg-field p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">Latest delivery</span>
            <span className="font-mono text-xs text-muted">{shortHash(m.deliveryHash)}</span>
          </div>
          {delivery.doc ? (
            <>
              {delivery.doc.link && (
                <a href={delivery.doc.link} target="_blank" rel="noreferrer" className="break-all text-blue hover:underline">
                  {delivery.doc.link}
                </a>
              )}
              {delivery.doc.notes && <p className="mt-1 whitespace-pre-line text-ink-2">{delivery.doc.notes}</p>}
            </>
          ) : null}
          <div className="mt-1">
            <DocumentStatus result={delivery} />
          </div>
        </div>
      )}

      {current && <MilestoneActions c={c} m={m} position={position} deadline={deadline} />}
    </Card>
  );
}

function MilestoneActions({ c, m, position, deadline }: { c: CampaignData; m: Milestone; position?: Position; deadline: number }) {
  const now = useChainTime();
  const { address } = useAccount();
  const isStudio = address?.toLowerCase() === c.studio.toLowerCase();
  const isInvestor = !!position && position.contribution > ZERO;
  const waitingForStudio = m.state === MilestoneState.Pending || m.state === MilestoneState.Rejected;
  const missed = waitingForStudio && now > deadline;
  const reviewOpen = m.state === MilestoneState.Submitted && now < m.reviewEnds;
  const rejectPct = percent(m.rejectWeight, c.totalContributed);
  const extensionPending = c.pendingDeadline !== 0 && c.pendingExtensionMilestone === m.index;
  const index = BigInt(m.index);

  return (
    <div className="mt-4 space-y-4 border-t border-line pt-4">
      {waitingForStudio && !missed && (
        <DecidedBy by="contract">
          The deadline is checked against the block time, with no one judging it. If the studio misses it, anyone can
          close the campaign and the money goes back to the investors.
        </DecidedBy>
      )}

      {m.state === MilestoneState.Submitted && (
        <div className="space-y-2">
          <DecidedBy by="investors">
            {reviewOpen
              ? "They compare the delivery with the acceptance criteria during the review window. Silence counts as approval, and rejections from one third of the weight block the payment."
              : "The review window closed without enough rejections, so the delivery is approved. Anyone can now release the payment."}
          </DecidedBy>
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <span>
              {reviewOpen ? (
                <>
                  Review ends <b>{relativeTime(m.reviewEnds, now)}</b>. No objection means approval.
                </>
              ) : (
                <>The review window is over without enough rejections.</>
              )}
            </span>
            <span className="text-muted">
              rejections {rejectPct.toFixed(1)}% of 33.3% needed
            </span>
          </div>
          <Progress value={rejectPct} marker={100 / 3} tone="pink" />
          <div className="flex flex-wrap gap-3">
            {reviewOpen && isInvestor && !position!.hasRejectedCurrent && (
              <TxButton
                variant="danger"
                steps={() => [
                  { label: "Rejecting", request: { address: c.address, abi: campaignAbi, functionName: "rejectMilestone", args: [index] } },
                ]}
              >
                Reject this delivery
              </TxButton>
            )}
            {reviewOpen && position?.hasRejectedCurrent && <Badge tone="pink">You rejected this delivery</Badge>}
            {!reviewOpen && (
              <TxButton
                steps={() => [
                  { label: "Releasing", request: { address: c.address, abi: campaignAbi, functionName: "releaseMilestone", args: [index] } },
                ]}
              >
                Release payment to the studio
              </TxButton>
            )}
          </div>
        </div>
      )}

      {m.state === MilestoneState.Rejected && !missed && (
        <DecidedBy by="studio">
          It either accepts the rejection and delivers a fixed build, or disagrees and hands the decision to the
          arbitrator.
        </DecidedBy>
      )}
      {m.state === MilestoneState.Rejected && !missed && (
        <Notice tone="pink">
          Investors rejected this delivery. The studio can deliver a fixed build or take the case to the arbitrator
          until {formatDate(deadline)}.
        </Notice>
      )}

      {m.state === MilestoneState.Disputed && (
        <DecidedBy by="arbitrator">
          In this demo the owner of the MockArbitrator (the Platform account) rules. In production Kleros jurors, drawn at
          random and paid by the dispute fee, rule. The contract only enforces the ruling.
        </DecidedBy>
      )}
      {m.state === MilestoneState.Disputed && (
        <Notice tone="lilac">
          Dispute #{c.activeDisputeId.toString()} is with the arbitrator. If the studio wins, the milestone is paid; if
          not, the rejection stands.{" "}
          <Link href="/arbitrator" className="font-semibold underline">
            Open arbitration
          </Link>
        </Notice>
      )}

      {isStudio && waitingForStudio && !missed && <DeliveryForm c={c} index={m.index} />}
      {isStudio && m.state === MilestoneState.Rejected && !missed && <EscalateButton c={c} index={m.index} />}

      {missed && (
        <div className="space-y-2">
          <Notice tone="pink">
            The studio missed the deadline. Anyone can close the campaign, and the money left in escrow and the studio
            bond go back to the investors.
          </Notice>
          <DecidedBy by="contract">The contract compares the deadline with the block time. Nobody has to judge it.</DecidedBy>
          <TxButton variant="danger" steps={() => [{ label: "Closing", request: { address: c.address, abi: campaignAbi, functionName: "checkDeadline" } }]}>
            Mark the studio as failed
          </TxButton>
        </div>
      )}

      {extensionPending && (
        <div className="space-y-2 rounded-xl bg-yellow-bg p-3 text-sm text-yellow">
          <div>
            The studio asks to move this deadline to <b>{formatDate(c.pendingDeadline)}</b>. Later milestones move by the
            same amount. Approved with more than 50% of the weight.
          </div>
          <Progress value={percent(c.extensionApprovals, c.totalContributed)} marker={50} tone="yellow" />
          <DecidedBy by="investors">More than half of the weight has to approve. Silence does not approve an extension.</DecidedBy>
          {isInvestor && !position!.hasApprovedExtension && (
            <TxButton size="sm" steps={() => [{ label: "Approving", request: { address: c.address, abi: campaignAbi, functionName: "approveExtension" } }]}>
              Approve extension
            </TxButton>
          )}
          {position?.hasApprovedExtension && <span className="font-semibold">You approved it.</span>}
        </div>
      )}

      {isStudio && m.state !== MilestoneState.Disputed && !missed && <StudioTools c={c} m={m} />}
    </div>
  );
}

function DeliveryForm({ c, index }: { c: CampaignData; index: number }) {
  const [link, setLink] = useState("");
  const [notes, setNotes] = useState("");
  return (
    <div className="space-y-2 rounded-xl border border-line p-3">
      <div className="text-sm font-semibold">Deliver this milestone</div>
      <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Build link, IPFS hash or git commit" />
      <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What changed and how to test it" />
      <TxButton
        disabled={!link.trim()}
        steps={() => {
          const hash = saveDocument({ kind: "delivery", link, notes });
          return [
            {
              label: "Submitting delivery",
              request: { address: c.address, abi: campaignAbi, functionName: "submitMilestone", args: [BigInt(index), hash] },
            },
          ];
        }}
        onSuccess={() => {
          setLink("");
          setNotes("");
        }}
      >
        Submit for review
      </TxButton>
    </div>
  );
}

function EscalateButton({ c, index }: { c: CampaignData; index: number }) {
  const config = useConfig();
  const { address } = useAccount();
  const bid = c.bids.find((b) => b.id === c.selectedBid);
  const payout = bid ? payoutOf(c.price, bid.kickoffBps, bid.plan.map((p) => p.payoutBps), index) : BigInt(0);
  const { data: cost } = useReadContract({
    address: c.arbitrator,
    abi: mockArbitratorAbi,
    functionName: "arbitrationCost",
    args: ["0x"],
  });
  return (
    <div className="space-y-2 rounded-xl border border-line p-3 text-sm">
      <div className="font-semibold">Disagree with the rejection?</div>
      <p className="text-ink-2">
        Deposit the dispute fee of {formatUsdc(c.disputeFee)}
        {payout > BigInt(0) && <> ({percent(c.disputeFee, payout).toFixed(0)}% of this milestone)</>}. If the arbitrator
        rules for you, the milestone is paid and the fee comes back from the dispute reserve.
      </p>
      <TxButton
        variant="secondary"
        disabled={cost === undefined}
        steps={() =>
          withApproval(
            config,
            { token: c.usdc, owner: address!, spender: c.address, amount: c.disputeFee },
            {
              label: "Opening dispute",
              request: {
                address: c.address,
                abi: campaignAbi,
                functionName: "escalate",
                args: [BigInt(index)],
                value: cost,
              },
            },
          )
        }
      >
        Escalate to the arbitrator
      </TxButton>
    </div>
  );
}

function StudioTools({ c, m }: { c: CampaignData; m: Milestone }) {
  const [amount, setAmount] = useState("7");
  const [unit, setUnit] = useState<DurationUnit>("days");
  const extra = Math.round(Number(amount || 0) * DURATION_UNITS[unit]);
  const canRequest = m.state !== MilestoneState.Released && extra > 0;

  return (
    <details className="rounded-xl border border-line p-3 text-sm">
      <summary className="cursor-pointer font-semibold">Studio options</summary>
      <div className="mt-3 space-y-4">
        <div className="space-y-2">
          <div className="text-ink-2">Ask investors for more time on this milestone.</div>
          <div className="flex flex-wrap items-start gap-2">
            <Input className="w-24" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <Select className="w-28" value={unit} onChange={(e) => setUnit(e.target.value as DurationUnit)}>
              <option value="hours">hours</option>
              <option value="days">days</option>
            </Select>
            <TxButton
              size="sm"
              variant="secondary"
              disabled={!canRequest}
              steps={() => [
                {
                  label: "Requesting",
                  request: {
                    address: c.address,
                    abi: campaignAbi,
                    functionName: "requestExtension",
                    args: [BigInt(m.index), BigInt(m.deadline + extra)],
                  },
                },
              ]}
            >
              Request extension
            </TxButton>
          </div>
        </div>
        <div className="space-y-2 border-t border-line pt-3">
          <div className="text-ink-2">
            Abandoning ends the project. Your bond of {formatUsdc(c.bond)} and the escrow go back to the investors.
          </div>
          <AbandonButton c={c} />
        </div>
      </div>
    </details>
  );
}

function AbandonButton({ c }: { c: CampaignData }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming)
    return (
      <Button variant="danger" size="sm" onClick={() => setConfirming(true)}>
        Abandon the project
      </Button>
    );
  return (
    <div className="flex flex-wrap items-start gap-2">
      <TxButton size="sm" variant="danger" steps={() => [{ label: "Abandoning", request: { address: c.address, abi: campaignAbi, functionName: "abandon" } }]}>
        Yes, abandon and lose the bond
      </TxButton>
      <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
        Keep working
      </Button>
    </div>
  );
}
