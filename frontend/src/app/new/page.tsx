"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAccount, useConfig, useReadContract } from "wagmi";
import { parseEventLogs } from "viem";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { campaignFactoryAbi } from "@/lib/contracts";
import { useDeployment } from "@/lib/deployments";
import { saveDocument, type PitchDoc } from "@/lib/documents";
import { DURATION_UNITS, formatBps, parseUsdc, type DurationUnit } from "@/lib/format";
import { withApproval } from "@/hooks/useTransaction";
import { TxButton } from "@/components/common";
import { UsdcBalance } from "@/components/Faucet";
import { Card, CardTitle, Field, Input, Notice, Select, Textarea } from "@/components/ui";

type Duration = { value: string; unit: DurationUnit };

function toSeconds(d: Duration) {
  const n = Number(d.value);
  return Number.isFinite(n) && n > 0 ? BigInt(Math.round(n * DURATION_UNITS[d.unit])) : BigInt(0);
}

export default function NewCampaignPage() {
  const router = useRouter();
  const config = useConfig();
  const { address } = useAccount();
  const { deployment } = useDeployment();
  const { data: feeBps } = useReadContract({
    address: deployment?.factory,
    abi: campaignFactoryAbi,
    functionName: "feeBps",
    query: { enabled: !!deployment },
  });

  const [pitch, setPitch] = useState<Omit<PitchDoc, "kind">>({
    title: "",
    genre: "",
    platforms: "",
    summary: "",
    description: "",
  });
  const [goal, setGoal] = useState("500");
  const [deposit, setDeposit] = useState("100");
  const [funding, setFunding] = useState<Duration>({ value: "3", unit: "days" });
  const [voting, setVoting] = useState<Duration>({ value: "2", unit: "days" });
  const [review, setReview] = useState<Duration>({ value: "7", unit: "days" });

  const minGoal = parseUsdc(goal);
  const initialDeposit = parseUsdc(deposit);
  const durations = [toSeconds(funding), toSeconds(voting), toSeconds(review)];
  const missing =
    !pitch.title.trim() ||
    !pitch.summary.trim() ||
    !minGoal ||
    !initialDeposit ||
    durations.some((d) => d === BigInt(0));

  const set = (key: keyof typeof pitch) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setPitch((p) => ({ ...p, [key]: e.target.value }));

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Start a campaign</h1>
        <p className="mt-2 text-ink-2">
          Pitch the game you want to see made. You open the campaign with the first deposit; other players join, and
          studios bid to build it.
        </p>
      </div>

      <Card>
        <CardTitle>The game</CardTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Title">
              <Input value={pitch.title} onChange={set("title")} placeholder="Island Roguelike" />
            </Field>
          </div>
          <Field label="Genre">
            <Input value={pitch.genre} onChange={set("genre")} placeholder="Roguelike" />
          </Field>
          <Field label="Platforms">
            <Input value={pitch.platforms} onChange={set("platforms")} placeholder="PC, Steam Deck" />
          </Field>
          <div className="sm:col-span-2">
            <Field label="One-line summary">
              <Input value={pitch.summary} onChange={set("summary")} placeholder="A retro roguelike set on the beaches of Florianópolis." />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field
              label="Description"
              hint="Only its hash goes on chain. Anyone can check that the text shown matches the hash."
            >
              <Textarea value={pitch.description} onChange={set("description")} rows={5} placeholder="What makes this game worth funding?" />
            </Field>
          </div>
        </div>
      </Card>

      <Card>
        <CardTitle>Money and schedule</CardTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Minimum goal (USDC)" hint="Below this, the campaign is cancelled and everyone gets a refund.">
            <Input inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value)} />
          </Field>
          <Field label="Your first deposit (USDC)" hint="Becomes your voting weight. You can withdraw it while funding is open.">
            <Input inputMode="decimal" value={deposit} onChange={(e) => setDeposit(e.target.value)} />
          </Field>
          <DurationField label="Funding period" value={funding} onChange={setFunding} hint="Investors join and studios bid." />
          <DurationField label="Voting period" value={voting} onChange={setVoting} hint="Extended once if quorum is not reached." />
          <DurationField
            label="Review window per delivery"
            value={review}
            onChange={setReview}
            hint="Use minutes for a live demo on the testnet."
          />
        </div>
      </Card>

      <Card>
        {!address ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-2">Connect a wallet to create the campaign.</p>
            <ConnectButton />
          </div>
        ) : (
          <div className="space-y-4">
            <UsdcBalance />
            <Notice tone="blue">
              The platform fee{feeBps !== undefined && <> ({formatBps(feeBps)})</>} is charged only on milestones paid to
              the studio, never on deposits or refunds. The fee and the arbitrator are fixed when the campaign is
              created.
            </Notice>
            <TxButton
              disabled={missing}
              steps={() => {
                const pitchHash = saveDocument({ kind: "pitch", ...pitch });
                return withApproval(
                  config,
                  { token: deployment!.usdc, owner: address, spender: deployment!.factory, amount: initialDeposit! },
                  {
                    label: "Creating campaign",
                    request: {
                      address: deployment!.factory,
                      abi: campaignFactoryAbi,
                      functionName: "createCampaign",
                      args: [
                        {
                          pitchHash,
                          minGoal: minGoal!,
                          initialDeposit: initialDeposit!,
                          fundingDuration: durations[0],
                          votingDuration: durations[1],
                          reviewWindow: durations[2],
                        },
                      ],
                    },
                  },
                );
              }}
              onSuccess={(receipts) => {
                const logs = parseEventLogs({
                  abi: campaignFactoryAbi,
                  eventName: "CampaignCreated",
                  logs: receipts.flatMap((r) => r.logs),
                });
                const created = logs[0]?.args.campaign;
                router.push(created ? `/campaign/${created}` : "/");
              }}
            >
              Create campaign
            </TxButton>
          </div>
        )}
      </Card>
    </div>
  );
}

function DurationField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: Duration;
  onChange: (d: Duration) => void;
}) {
  return (
    <Field label={label} hint={hint}>
      <div className="flex gap-2">
        <Input inputMode="decimal" value={value.value} onChange={(e) => onChange({ ...value, value: e.target.value })} />
        <Select
          className="w-32"
          value={value.unit}
          onChange={(e) => onChange({ ...value, unit: e.target.value as DurationUnit })}
        >
          <option value="minutes">minutes</option>
          <option value="hours">hours</option>
          <option value="days">days</option>
        </Select>
      </div>
    </Field>
  );
}
