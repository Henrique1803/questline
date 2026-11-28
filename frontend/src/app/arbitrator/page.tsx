"use client";

import Link from "next/link";
import { useAccount, useReadContract, useReadContracts } from "wagmi";
import type { Address } from "viem";
import { campaignAbi, mockArbitratorAbi } from "@/lib/contracts";
import { useDeployment } from "@/lib/deployments";
import { useDocument, type DeliveryDoc, type MilestoneDoc, type PitchDoc } from "@/lib/documents";
import { formatUsdc } from "@/lib/format";
import { AddressLabel, DecidedBy, DocumentStatus, TxButton } from "@/components/common";
import { Badge, Card, CardTitle, Empty, Notice } from "@/components/ui";

const RULING = { 0: "Refused (rejection stands)", 1: "Studio wins", 2: "Rejection stands" } as Record<number, string>;

/**
 * Test-network arbitration. The owner of MockArbitrator plays the jurors. In production this role is Kleros,
 * whose jurors are drawn at random and paid by the dispute fee.
 */
export default function ArbitratorPage() {
  const { deployment } = useDeployment();
  const { address } = useAccount();
  const arbitrator = deployment?.arbitrator;

  const meta = useReadContracts({
    contracts: [
      { address: arbitrator, abi: mockArbitratorAbi, functionName: "owner" },
      { address: arbitrator, abi: mockArbitratorAbi, functionName: "disputeCount" },
    ],
    query: { enabled: !!arbitrator, refetchInterval: 3_000 },
  });
  const owner = meta.data?.[0]?.result as Address | undefined;
  const count = Number((meta.data?.[1]?.result as bigint | undefined) ?? 0);
  const isOwner = !!owner && address?.toLowerCase() === owner.toLowerCase();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Arbitration</h1>
        <p className="mt-2 text-ink-2">
          When investors reject a delivery, the studio can escalate. The contract follows the arbitrator&apos;s ruling
          through the ERC-792 interface. On this test network the arbitrator&apos;s owner plays the jurors; in production
          this is Kleros.
        </p>
      </div>
      <Card>
        <CardTitle>Who decides what</CardTitle>
        <div className="space-y-2.5">
          <DecidedBy by="investors">Whether a delivery is accepted, during its review window.</DecidedBy>
          <DecidedBy by="arbitrator">
            Whether a rejection was fair, only when the studio escalates. This is the one trusted party outside the
            chain. Here it is the MockArbitrator owner; in production, Kleros jurors.
          </DecidedBy>
          <DecidedBy by="contract">Deadlines, payments, fees and refunds. These follow fixed rules and the block time.</DecidedBy>
        </div>
      </Card>
      <Notice tone={isOwner ? "lilac" : "grey"}>
        Arbitrator owner <AddressLabel address={owner} />.{" "}
        {isOwner ? "You can rule on open disputes." : "Connect as the owner to rule."}
      </Notice>
      {count === 0 ? (
        <Empty>No disputes yet.</Empty>
      ) : (
        Array.from({ length: count }, (_, i) => count - 1 - i).map((id) => (
          <DisputeCard key={id} id={id} arbitrator={arbitrator!} canRule={isOwner} />
        ))
      )}
    </div>
  );
}

function DisputeCard({ id, arbitrator, canRule }: { id: number; arbitrator: Address; canRule: boolean }) {
  const dispute = useReadContract({
    address: arbitrator,
    abi: mockArbitratorAbi,
    functionName: "disputes",
    args: [BigInt(id)],
    query: { refetchInterval: 3_000 },
  });
  const [campaign, , ruled, ruling] = (dispute.data ?? []) as unknown as [Address, bigint, boolean, bigint];

  const info = useReadContracts({
    contracts: [
      { address: campaign, abi: campaignAbi, functionName: "pitchHash" },
      { address: campaign, abi: campaignAbi, functionName: "currentMilestone" },
      { address: campaign, abi: campaignAbi, functionName: "disputeFee" },
      { address: campaign, abi: campaignAbi, functionName: "studio" },
    ],
    query: { enabled: !!campaign },
  });
  const pitchHash = info.data?.[0]?.result as `0x${string}` | undefined;
  const index = info.data?.[1]?.result as bigint | undefined;
  const milestone = useReadContract({
    address: campaign,
    abi: campaignAbi,
    functionName: "getMilestone",
    args: index !== undefined ? [index] : undefined,
    query: { enabled: !!campaign && index !== undefined },
  });
  const pitch = useDocument<PitchDoc>(pitchHash);
  const spec = useDocument<MilestoneDoc>(milestone.data?.specHash);
  const delivery = useDocument<DeliveryDoc>(milestone.data?.deliveryHash);

  if (!campaign) return null;

  return (
    <Card>
      <CardTitle aside={ruled ? <Badge tone="green">{RULING[Number(ruling)]}</Badge> : <Badge tone="lilac">open</Badge>}>
        Dispute #{id}
      </CardTitle>
      <div className="space-y-3 text-sm">
        <div>
          <Link href={`/campaign/${campaign}`} className="font-semibold hover:underline">
            {pitch.doc?.title ?? "Campaign"}
          </Link>{" "}
          · studio <AddressLabel address={info.data?.[3]?.result as Address | undefined} />
        </div>
        {!ruled && milestone.data && (
          <>
            <div className="rounded-xl bg-field p-3">
              <div className="text-xs font-semibold text-muted uppercase">Acceptance criteria</div>
              <div className="font-semibold">{spec.doc?.title}</div>
              <p className="text-ink-2">{spec.doc?.criteria ?? "Not available on this device."}</p>
            </div>
            <div className="rounded-xl bg-field p-3">
              <div className="text-xs font-semibold text-muted uppercase">Delivery under dispute</div>
              {delivery.doc?.link && (
                <a href={delivery.doc.link} target="_blank" rel="noreferrer" className="break-all text-blue hover:underline">
                  {delivery.doc.link}
                </a>
              )}
              {delivery.doc?.notes && <p className="text-ink-2">{delivery.doc.notes}</p>}
              <DocumentStatus result={delivery} />
            </div>
            <p className="text-xs text-muted">
              Dispute fee deposited by the studio {formatUsdc(info.data?.[2]?.result as bigint | undefined)}. The losing side
              pays it.
            </p>
          </>
        )}
        {!ruled && canRule && (
          <div className="flex flex-wrap gap-3 border-t border-line pt-3">
            <TxButton
              steps={() => [
                { label: "Ruling", request: { address: arbitrator, abi: mockArbitratorAbi, functionName: "giveRuling", args: [BigInt(id), BigInt(1)] } },
              ]}
            >
              Studio wins, pay the milestone
            </TxButton>
            <TxButton
              variant="danger"
              steps={() => [
                { label: "Ruling", request: { address: arbitrator, abi: mockArbitratorAbi, functionName: "giveRuling", args: [BigInt(id), BigInt(2)] } },
              ]}
            >
              Rejection stands
            </TxButton>
          </div>
        )}
      </div>
    </Card>
  );
}
