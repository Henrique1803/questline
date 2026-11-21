"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useReadContract } from "wagmi";
import { isAddress, type Address } from "viem";
import { useCampaigns, type CampaignSummary } from "@/hooks/useCampaigns";
import { CampaignState, campaignStateLabel, campaignStateTone } from "@/lib/campaign";
import { studioReputationAbi } from "@/lib/contracts";
import { useDeployment } from "@/lib/deployments";
import { useDocument, type PitchDoc } from "@/lib/documents";
import { formatUsdc } from "@/lib/format";
import { AddressLabel } from "@/components/common";
import { Badge, Card, CardTitle, Empty, Stat } from "@/components/ui";

export default function StudioPage() {
  const params = useParams<{ address: string }>();
  if (!isAddress(params.address)) return <Empty>This is not a valid address.</Empty>;
  return <Studio address={params.address} />;
}

function Studio({ address }: { address: Address }) {
  const { deployment } = useDeployment();
  const { campaigns } = useCampaigns();
  const record = useReadContract({
    address: deployment?.reputation,
    abi: studioReputationAbi,
    functionName: "recordOf",
    args: [address],
    query: { enabled: !!deployment },
  });
  const [completed, failed] = record.data ?? [0, 0];
  const mine = campaigns.filter((c) => c.studio.toLowerCase() === address.toLowerCase());

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <div className="text-xs font-semibold tracking-wide text-muted uppercase">Studio</div>
        <h1 className="font-display text-3xl font-extrabold tracking-tight">
          <AddressLabel address={address} />
        </h1>
      </div>
      <Card>
        <CardTitle>On-chain reputation</CardTitle>
        <div className="grid grid-cols-3 gap-4">
          <Stat label="Completed" value={completed} />
          <Stat label="Failed" value={failed} />
          <Stat label="In progress" value={mine.filter((c) => c.state === CampaignState.Active).length} />
        </div>
        <p className="mt-4 text-xs text-muted">
          Written only by Questline campaigns when a game is delivered or a studio fails. Nobody, including the studio,
          can move or delete it.
        </p>
      </Card>
      <section className="space-y-3">
        <h2 className="font-display text-xl font-bold">Campaigns</h2>
        {mine.length === 0 ? <Empty>This studio has not been selected for any campaign yet.</Empty> : mine.map((c) => <Row key={c.address} c={c} />)}
      </section>
    </div>
  );
}

function Row({ c }: { c: CampaignSummary }) {
  const pitch = useDocument<PitchDoc>(c.pitchHash);
  return (
    <Link href={`/campaign/${c.address}`} className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card p-4 hover:border-lilac">
      <div>
        <div className="font-semibold">{pitch.doc?.title ?? "Untitled game"}</div>
        <div className="text-xs text-muted">{formatUsdc(c.price, { decimals: 0 })}</div>
      </div>
      <Badge tone={campaignStateTone[c.state]}>{campaignStateLabel[c.state]}</Badge>
    </Link>
  );
}
