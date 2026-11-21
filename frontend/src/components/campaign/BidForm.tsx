"use client";

import { useState } from "react";
import { useAccount, useConfig } from "wagmi";
import { BOND_BPS, MAX_BIDS, MAX_KICKOFF_BPS, MAX_MILESTONES, MIN_MILESTONES } from "@/lib/campaign";
import { campaignAbi } from "@/lib/contracts";
import { saveDocument } from "@/lib/documents";
import { DURATION_UNITS, formatUsdc, parseUsdc, type DurationUnit } from "@/lib/format";
import type { CampaignData } from "@/hooks/useCampaign";
import { useChainTime } from "@/hooks/useChainTime";
import { withApproval } from "@/hooks/useTransaction";
import { TxButton } from "@/components/common";
import { UsdcBalance } from "@/components/Faucet";
import { Button, Card, CardTitle, Field, Input, Notice, Select, Textarea, cx } from "@/components/ui";

type Row = { title: string; criteria: string; share: string; due: string };

const starter: Row[] = [
  { title: "Vertical slice", criteria: "", share: "30", due: "30" },
  { title: "Alpha", criteria: "", share: "30", due: "60" },
  { title: "Release", criteria: "", share: "40", due: "90" },
];

/** Form for a studio to bid with a proposal, a price, a kickoff and the milestone plan. */
export function BidForm({ c }: { c: CampaignData }) {
  const config = useConfig();
  const { address } = useAccount();
  const now = useChainTime();
  const [open, setOpen] = useState(false);
  const [proposal, setProposal] = useState({ studio: "", team: "", summary: "", portfolio: "" });
  const [price, setPrice] = useState("");
  const [kickoff, setKickoff] = useState("0");
  const [unit, setUnit] = useState<DurationUnit>("days");
  const [rows, setRows] = useState<Row[]>(starter);

  if (now >= c.fundingDeadline || c.bids.length >= MAX_BIDS) return null;

  const priceUnits = parseUsdc(price);
  const kickoffBps = Math.round(Number(kickoff || 0) * 100);
  const shares = rows.map((r) => Math.round(Number(r.share || 0) * 100));
  const dues = rows.map((r) => Math.round(Number(r.due || 0) * DURATION_UNITS[unit]));
  const total = kickoffBps + shares.reduce((a, b) => a + b, 0);
  const increasing = dues.every((d, i) => d > 0 && (i === 0 || d > dues[i - 1]));
  const bond = priceUnits ? (priceUnits * BigInt(BOND_BPS)) / BigInt(10_000) : undefined;

  const problems: string[] = [];
  if (!proposal.studio.trim()) problems.push("Enter the studio name.");
  if (!priceUnits) problems.push("Enter a price.");
  if (kickoffBps > MAX_KICKOFF_BPS) problems.push("The kickoff can be 15% at most.");
  if (total !== 10_000) problems.push(`Kickoff and milestone shares add up to ${total / 100}%, not 100%.`);
  if (shares.some((s) => s <= 0)) problems.push("Every milestone needs a share above zero.");
  if (!increasing) problems.push("Due dates must be positive and increasing.");
  if (rows.some((r) => !r.title.trim())) problems.push("Every milestone needs a title.");

  const update = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  if (!open) {
    return (
      <Card className="flex flex-wrap items-center justify-between gap-3 border-dashed">
        <div>
          <h3 className="font-display text-lg font-bold">Are you a studio?</h3>
          <p className="text-sm text-ink-2">Bid with your price and milestone plan. You lock 10% of the price as a bond.</p>
        </div>
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Place a bid
        </Button>
      </Card>
    );
  }

  return (
    <Card>
      <CardTitle aside={<Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Close</Button>}>Place a bid</CardTitle>
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Studio name">
            <Input value={proposal.studio} onChange={(e) => setProposal({ ...proposal, studio: e.target.value })} />
          </Field>
          <Field label="Team">
            <Input value={proposal.team} onChange={(e) => setProposal({ ...proposal, team: e.target.value })} placeholder="4 people, Florianópolis" />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Why your studio">
              <Textarea rows={3} value={proposal.summary} onChange={(e) => setProposal({ ...proposal, summary: e.target.value })} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Portfolio link">
              <Input value={proposal.portfolio} onChange={(e) => setProposal({ ...proposal, portfolio: e.target.value })} placeholder="https://" />
            </Field>
          </div>
          <Field label="Price (USDC)" hint={`Raised so far ${formatUsdc(c.totalContributed, { decimals: 0 })}. Investors can only vote for bids up to that.`}>
            <Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
          <Field label="Kickoff advance (%)" hint="Paid when you are selected, without platform fee. 15% at most.">
            <Input inputMode="decimal" value={kickoff} onChange={(e) => setKickoff(e.target.value)} />
          </Field>
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-semibold">
              Milestones <span className="text-sm font-normal text-muted">({MIN_MILESTONES} to {MAX_MILESTONES})</span>
            </h4>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted">Due dates in</span>
              <Select className="w-28 py-1" value={unit} onChange={(e) => setUnit(e.target.value as DurationUnit)}>
                <option value="minutes">minutes</option>
                <option value="hours">hours</option>
                <option value="days">days</option>
              </Select>
              <span className="text-muted">after selection</span>
            </div>
          </div>
          <div className="space-y-3">
            {rows.map((r, i) => (
              <div key={i} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-[1fr_90px_90px_auto]">
                <Input value={r.title} onChange={(e) => update(i, { title: e.target.value })} placeholder={`Milestone ${i + 1}`} />
                <Input inputMode="decimal" value={r.share} onChange={(e) => update(i, { share: e.target.value })} placeholder="%" title="Share of the price (%)" />
                <Input inputMode="decimal" value={r.due} onChange={(e) => update(i, { due: e.target.value })} placeholder={unit} title={`Due ${unit} after selection`} />
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={rows.length <= MIN_MILESTONES}
                  onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
                >
                  Remove
                </Button>
                <Textarea
                  className="min-h-0 sm:col-span-4"
                  rows={2}
                  value={r.criteria}
                  onChange={(e) => update(i, { criteria: e.target.value })}
                  placeholder="Acceptance criteria. Investors and the arbitrator judge the delivery against this."
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between text-sm">
            <Button
              variant="secondary"
              size="sm"
              disabled={rows.length >= MAX_MILESTONES}
              onClick={() => setRows((rs) => [...rs, { title: "", criteria: "", share: "", due: "" }])}
            >
              Add milestone
            </Button>
            <span className={cx("font-semibold", total === 10_000 ? "text-green" : "text-pink")}>
              Total {total / 100}% (kickoff {kickoffBps / 100}%)
            </span>
          </div>
        </div>

        {problems.length > 0 && (
          <Notice tone="yellow">
            <ul className="list-inside list-disc">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </Notice>
        )}

        <UsdcBalance />
        <TxButton
          disabled={!address || problems.length > 0}
          steps={() => {
            const proposalHash = saveDocument({ kind: "proposal", ...proposal });
            const plan = rows.map((r, i) => ({
              specHash: saveDocument({ kind: "milestone", title: r.title, criteria: r.criteria }),
              payoutBps: shares[i],
              deadlineOffset: dues[i],
            }));
            return withApproval(
              config,
              { token: c.usdc, owner: address!, spender: c.address, amount: bond! },
              {
                label: "Submitting bid",
                request: {
                  address: c.address,
                  abi: campaignAbi,
                  functionName: "submitBid",
                  args: [priceUnits!, kickoffBps, plan, proposalHash],
                },
              },
            );
          }}
          onSuccess={() => setOpen(false)}
        >
          Submit bid and lock {bond ? formatUsdc(bond) : "the"} bond
        </TxButton>
      </div>
    </Card>
  );
}
