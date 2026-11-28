"use client";

import Link from "next/link";
import { useCampaigns, type CampaignSummary } from "@/hooks/useCampaigns";
import { useChainTime } from "@/hooks/useChainTime";
import { CampaignState, campaignStateLabel, campaignStateTone } from "@/lib/campaign";
import { useDocument, type PitchDoc } from "@/lib/documents";
import { formatUsdc, percent, relativeTime } from "@/lib/format";
import { AddressLabel } from "@/components/common";
import { Badge, Button, Empty, Progress } from "@/components/ui";

export default function HomePage() {
  const { campaigns, isLoading } = useCampaigns();

  return (
    <div className="space-y-10">
      <section className="grid gap-6 md:grid-cols-[1.4fr_1fr] md:items-end">
        <div>
          <h1 className="font-display text-4xl leading-tight font-extrabold tracking-tight sm:text-5xl">
            Fund the game you want.
            <br />
            <span className="text-lilac">Pay only for what gets built.</span>
          </h1>
          <p className="mt-4 max-w-xl text-ink-2">
            Investors pool USDC for a game idea, studios compete with a milestone plan and a 10% bond, and the
            contract releases the budget one milestone at a time. If the studio fails, the money left goes back to
            the investors.
          </p>
        </div>
        <div className="flex gap-3 md:justify-end">
          <Link href="/new">
            <Button>Start a campaign</Button>
          </Link>
        </div>
      </section>

      <HowItWorks />
      <WhyFundFirst />

      <section>
        <h2 className="mb-4 font-display text-2xl font-bold tracking-tight">Campaigns</h2>
        {isLoading ? (
          <Empty>Loading campaigns…</Empty>
        ) : campaigns.length === 0 ? (
          <Empty>No campaigns yet. Be the first to pitch a game.</Empty>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {campaigns.map((c) => (
              <CampaignCard key={c.address} campaign={c} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

const steps = [
  { title: "Fund", text: "Investors deposit USDC. Each deposit is voting weight.", tone: "blue" },
  { title: "Bid", text: "Studios propose a price, a milestone plan and lock a 10% bond.", tone: "lilac" },
  { title: "Vote", text: "Investors pick a studio. Quorum is half of the money raised.", tone: "yellow" },
  { title: "Build", text: "Each delivery has a review window. Silence means approval.", tone: "green" },
] as const;

function HowItWorks() {
  return (
    <ol className="grid gap-3 sm:grid-cols-4">
      {steps.map((s, i) => (
        <li key={s.title} className="rounded-2xl border border-line bg-card p-4">
          <Badge tone={s.tone}>
            {i + 1}. {s.title}
          </Badge>
          <p className="mt-2 text-sm text-ink-2">{s.text}</p>
        </li>
      ))}
    </ol>
  );
}

const reasons = [
  {
    title: "The community defines the game",
    text: "Players describe the game they want, such as a sequel nobody is making, and studios bid for that job instead of pitching their own idea.",
  },
  {
    title: "Money first proves demand",
    text: "A studio sees the budget before it bids, so it never spends months on a campaign that may not fund. It only bids when the job is real.",
  },
  {
    title: "Competition sets the price",
    text: "Like a public tender, studios compete on price, plan and track record. The surplus over the winning bid goes back to investors.",
  },
];

/** Answers why a community would put money in before knowing who will build the game. */
function WhyFundFirst() {
  return (
    <section className="rounded-2xl border border-line bg-card p-6">
      <h2 className="font-display text-2xl font-bold tracking-tight">Why fund a game before choosing its studio?</h2>
      <div className="mt-4 grid gap-5 sm:grid-cols-3">
        {reasons.map((r) => (
          <div key={r.title}>
            <h3 className="font-semibold">{r.title}</h3>
            <p className="mt-1 text-sm text-ink-2">{r.text}</p>
          </div>
        ))}
      </div>
      <p className="mt-4 text-sm text-muted">
        And the money is never at risk of being lost before work starts. If the goal is missed, no studio bids or the
        vote has no quorum, every investor gets the full deposit back.
      </p>
    </section>
  );
}

function CampaignCard({ campaign: c }: { campaign: CampaignSummary }) {
  const pitch = useDocument<PitchDoc>(c.pitchHash);
  const now = useChainTime();
  const raised = percent(c.totalContributed, c.minGoal);

  let phase: string;
  switch (c.state) {
    case CampaignState.Funding:
      phase = now < c.fundingDeadline ? `Funding ends ${relativeTime(c.fundingDeadline, now)}` : "Funding ended, vote can start";
      break;
    case CampaignState.Voting:
      phase = now < c.votingDeadline ? `Vote ends ${relativeTime(c.votingDeadline, now)}` : "Vote ended, waiting for result";
      break;
    case CampaignState.Active:
      phase = `Milestone ${Math.min(c.currentMilestone + 1, c.milestoneCount)} of ${c.milestoneCount}`;
      break;
    case CampaignState.Completed:
      phase = "Game delivered";
      break;
    case CampaignState.Failed:
      phase = "Studio failed, refunds open";
      break;
    default:
      phase = "Refunds open";
  }

  return (
    <Link
      href={`/campaign/${c.address}`}
      className="group flex flex-col rounded-2xl border border-line bg-card p-5 transition-shadow hover:shadow-[0_6px_24px_-12px_rgba(0,0,0,0.25)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-lg leading-snug font-bold tracking-tight group-hover:text-lilac">
            {pitch.doc?.title ?? "Untitled game"}
          </h3>
          {pitch.doc && <p className="text-xs text-muted">{pitch.doc.genre} · {pitch.doc.platforms}</p>}
        </div>
        <Badge tone={campaignStateTone[c.state]}>{campaignStateLabel[c.state]}</Badge>
      </div>
      <p className="mt-3 line-clamp-2 flex-1 text-sm text-ink-2">{pitch.doc?.summary ?? "Pitch text not available on this device."}</p>

      <div className="mt-4 space-y-2">
        {c.state === CampaignState.Active || c.state === CampaignState.Completed ? (
          <Progress value={(c.currentMilestone / Math.max(1, c.milestoneCount)) * 100} tone="green" />
        ) : (
          <Progress value={raised} tone={raised >= 100 ? "green" : "blue"} />
        )}
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-semibold">{formatUsdc(c.totalContributed, { decimals: 0 })}</span>
          <span className="text-xs text-muted">goal {formatUsdc(c.minGoal, { decimals: 0 })}</span>
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-line pt-2 text-xs text-muted">
          <span>{phase}</span>
          {c.state >= CampaignState.Active && c.state !== CampaignState.Cancelled ? (
            <AddressLabel address={c.studio} className="text-xs" link={false} />
          ) : (
            <span>{c.bidCount} {c.bidCount === 1 ? "bid" : "bids"}</span>
          )}
        </div>
      </div>
    </Link>
  );
}
