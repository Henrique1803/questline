"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAccount } from "wagmi";
import { isAddress, type Address } from "viem";
import { useCampaigns, type CampaignSummary } from "@/hooks/useCampaigns";
import { useChainTime } from "@/hooks/useChainTime";
import { useStudio, type StudioInfo } from "@/hooks/useStudio";
import { CampaignState, campaignStateLabel, campaignStateTone } from "@/lib/campaign";
import { studioReputationAbi } from "@/lib/contracts";
import { useDeployment } from "@/lib/deployments";
import { saveDocument, useDocument, type PitchDoc, type VerificationDoc } from "@/lib/documents";
import { formatDate, formatUsdc } from "@/lib/format";
import { AddressLabel, DecidedBy, DocumentStatus, TxButton } from "@/components/common";
import { VerifiedBadge } from "@/components/campaign/Risk";
import { Badge, Card, CardTitle, Empty, Field, Input, Stat, Textarea } from "@/components/ui";

export default function StudioPage() {
  const params = useParams<{ address: string }>();
  if (!isAddress(params.address)) return <Empty>This is not a valid address.</Empty>;
  return <Studio address={params.address} />;
}

function Studio({ address }: { address: Address }) {
  const { campaigns } = useCampaigns();
  const info = useStudio(address);
  const mine = campaigns.filter((c) => c.studio.toLowerCase() === address.toLowerCase());

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <div className="text-xs font-semibold tracking-wide text-muted uppercase">Studio</div>
        <h1 className="flex flex-wrap items-center gap-3 font-display text-3xl font-extrabold tracking-tight">
          <AddressLabel address={address} /> <VerifiedBadge studio={address} />
        </h1>
      </div>
      <Card>
        <CardTitle>On-chain reputation</CardTitle>
        <div className="grid grid-cols-3 gap-4">
          <Stat label="Completed" value={info?.completed ?? "…"} />
          <Stat label="Failed" value={info?.failed ?? "…"} />
          <Stat label="In progress" value={mine.filter((c) => c.state === CampaignState.Active).length} />
        </div>
        <p className="mt-4 text-xs text-muted">
          Written only by Questline campaigns when a game is delivered or a studio fails. Nobody, including the studio,
          can move or delete it.
        </p>
      </Card>
      {info && <Verification studio={address} info={info} />}
      <section className="space-y-3">
        <h2 className="font-display text-xl font-bold">Campaigns</h2>
        {mine.length === 0 ? (
          <Empty>This studio has not been selected for any campaign yet.</Empty>
        ) : (
          mine.map((c) => <Row key={c.address} c={c} />)
        )}
      </section>
    </div>
  );
}

/**
 * The paid "Verified Studio" badge. The platform checks the studio off chain and records the result with the hash
 * of its report, so the badge can be audited but never affects any campaign's money.
 */
function Verification({ studio, info }: { studio: Address; info: StudioInfo }) {
  const { address } = useAccount();
  const now = useChainTime();
  const report = useDocument<VerificationDoc>(info.reportHash);
  const isPlatform = address?.toLowerCase() === info.platform.toLowerCase();
  const expired = info.validUntil > 0 && !info.verified;

  return (
    <Card>
      <CardTitle
        aside={
          info.verified ? (
            <Badge tone="green">valid until {formatDate(info.validUntil)}</Badge>
          ) : (
            <Badge>{expired ? "expired" : "not verified"}</Badge>
          )
        }
      >
        Verified Studio
      </CardTitle>
      <div className="space-y-3 text-sm">
        <p className="text-ink-2">
          A yearly subscription. Before granting it, the Questline team checks the company registration (CNPJ), the
          identity of the partners and the games the studio has published. The badge only changes what investors see;
          it gives the platform no power over any campaign.
        </p>
        <DecidedBy by="platform">
          This is the only decision the platform takes, and its report is public through the hash stored on chain.
        </DecidedBy>
        {info.validUntil > 0 && (
          <div className="rounded-xl bg-field p-3">
            <div className="text-xs font-semibold text-muted uppercase">Verification report</div>
            {report.doc ? (
              <>
                <p className="text-ink-2">{report.doc.checks}</p>
                <p className="text-xs text-muted">Checked by {report.doc.checkedBy}</p>
              </>
            ) : null}
            <DocumentStatus result={report} />
          </div>
        )}
        {isPlatform && <VerifyForm studio={studio} verified={info.verified} now={now} />}
      </div>
    </Card>
  );
}

function VerifyForm({ studio, verified, now }: { studio: Address; verified: boolean; now: number }) {
  const { deployment } = useDeployment();
  const [name, setName] = useState("");
  const [checks, setChecks] = useState("");
  if (!deployment) return null;

  return (
    <div className="space-y-3 border-t border-line pt-3">
      <div className="font-semibold">Platform tools</div>
      <Field label="Studio name">
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="What was checked">
        <Textarea rows={3} value={checks} onChange={(e) => setChecks(e.target.value)} placeholder="Company registration, partners, published games" />
      </Field>
      <div className="flex flex-wrap gap-3">
        <TxButton
          size="sm"
          disabled={!name.trim() || !checks.trim()}
          steps={() => {
            const reportHash = saveDocument({ kind: "verification", studio: name, checks, checkedBy: "Questline team" });
            return [
              {
                label: "Verifying",
                request: {
                  address: deployment.reputation,
                  abi: studioReputationAbi,
                  functionName: "setVerification",
                  args: [studio, BigInt(now + 365 * 86_400), reportHash],
                },
              },
            ];
          }}
        >
          {verified ? "Renew for one year" : "Verify for one year"}
        </TxButton>
        {verified && (
          <TxButton
            size="sm"
            variant="danger"
            steps={() => [
              {
                label: "Revoking",
                request: { address: deployment.reputation, abi: studioReputationAbi, functionName: "revokeVerification", args: [studio] },
              },
            ]}
          >
            Revoke badge
          </TxButton>
        )}
      </div>
    </div>
  );
}

function Row({ c }: { c: CampaignSummary }) {
  const pitch = useDocument<PitchDoc>(c.pitchHash);
  return (
    <Link
      href={`/campaign/${c.address}`}
      className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card p-4 hover:border-lilac"
    >
      <div>
        <div className="font-semibold">{pitch.doc?.title ?? "Untitled game"}</div>
        <div className="text-xs text-muted">{formatUsdc(c.price, { decimals: 0 })}</div>
      </div>
      <Badge tone={campaignStateTone[c.state]}>{campaignStateLabel[c.state]}</Badge>
    </Link>
  );
}
