"use client";

import { CampaignState, campaignStateLabel, campaignStateTone } from "@/lib/campaign";
import { useDocument, type PitchDoc } from "@/lib/documents";
import type { CampaignData } from "@/hooks/useCampaign";
import { AddressLabel, DocumentStatus } from "@/components/common";
import { Badge, cx } from "@/components/ui";

export function CampaignHeader({ c }: { c: CampaignData }) {
  const pitch = useDocument<PitchDoc>(c.pitchHash);
  return (
    <header className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge tone={campaignStateTone[c.state]}>{campaignStateLabel[c.state]}</Badge>
            {pitch.doc && (
              <span className="text-sm text-muted">
                {pitch.doc.genre} · {pitch.doc.platforms}
              </span>
            )}
          </div>
          <h1 className="font-display text-4xl font-extrabold tracking-tight">{pitch.doc?.title ?? "Untitled game"}</h1>
          {pitch.doc?.summary && <p className="mt-2 text-lg text-ink-2">{pitch.doc.summary}</p>}
        </div>
        <div className="text-sm sm:text-right">
          <div className="text-muted">Pitched by</div>
          <AddressLabel address={c.initiator} />
        </div>
      </div>
      {pitch.doc?.description && <p className="max-w-3xl whitespace-pre-line text-ink-2">{pitch.doc.description}</p>}
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="font-mono">pitch {c.pitchHash.slice(0, 18)}…</span>
        <DocumentStatus result={pitch} />
      </div>
      <PhaseStepper state={c.state} />
    </header>
  );
}

const phases = [
  { state: CampaignState.Funding, label: "Funding" },
  { state: CampaignState.Voting, label: "Studio vote" },
  { state: CampaignState.Active, label: "Development" },
  { state: CampaignState.Completed, label: "Delivered" },
];

function PhaseStepper({ state }: { state: CampaignState }) {
  const ended = state === CampaignState.Failed || state === CampaignState.Cancelled;
  return (
    <ol className="flex flex-wrap items-center gap-2 text-sm">
      {phases.map((p, i) => {
        const done = !ended && state > p.state;
        const current = state === p.state;
        return (
          <li key={p.label} className="flex items-center gap-2">
            {i > 0 && <span className="h-px w-6 bg-line" />}
            <span
              className={cx(
                "rounded-full px-3 py-1 font-medium",
                current && "bg-lilac text-card",
                done && "bg-lilac-bg text-lilac",
                !current && !done && "bg-grey-bg text-muted",
              )}
            >
              {done ? "✓ " : ""}
              {p.label}
            </span>
          </li>
        );
      })}
      {ended && (
        <li className="flex items-center gap-2">
          <span className="h-px w-6 bg-line" />
          <Badge tone={campaignStateTone[state]} className="px-3 py-1 text-sm">
            {campaignStateLabel[state]}
          </Badge>
        </li>
      )}
    </ol>
  );
}
