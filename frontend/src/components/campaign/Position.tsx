"use client";

import { useState } from "react";
import { useConfig } from "wagmi";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { CampaignState, type Bid } from "@/lib/campaign";
import { useDocument, type ProposalDoc } from "@/lib/documents";
import { campaignAbi } from "@/lib/contracts";
import { formatBps, formatDuration, formatUsdc, parseUsdc, percent } from "@/lib/format";
import type { CampaignData, Position } from "@/hooks/useCampaign";
import { useChainTime } from "@/hooks/useChainTime";
import { withApproval } from "@/hooks/useTransaction";
import { AddressLabel, DecidedBy, TxButton } from "@/components/common";
import { UsdcBalance } from "@/components/Faucet";
import { Card, CardTitle, Input, Notice, Row } from "@/components/ui";

const ZERO = BigInt(0);

/** The connected user's stake in the campaign and every action that touches their own money. */
export function PositionCard({ c, position }: { c: CampaignData; position?: Position }) {
  const config = useConfig();
  const now = useChainTime();
  const [amount, setAmount] = useState("");
  const value = parseUsdc(amount);

  if (!position) {
    return (
      <Card>
        <CardTitle>Your position</CardTitle>
        <p className="mb-3 text-sm text-ink-2">Connect a wallet to invest, vote or bid.</p>
        <ConnectButton />
      </Card>
    );
  }

  const fundingOpen = c.state === CampaignState.Funding && now < c.fundingDeadline;
  const share = percent(position.contribution, c.totalContributed);
  const ended = c.state === CampaignState.Failed || c.state === CampaignState.Cancelled;
  const myBids = c.bids.filter((b) => b.studio.toLowerCase() === position.account.toLowerCase());
  const withdrawableBids = myBids.filter(
    (b) =>
      !b.withdrawn &&
      (c.state === CampaignState.Cancelled || (c.state >= CampaignState.Active && b.id !== c.selectedBid)),
  );

  return (
    <Card>
      <CardTitle>Your position</CardTitle>
      <div className="space-y-4">
        <UsdcBalance />

        <div className="divide-y divide-line">
          <Row label="Deposited">{formatUsdc(position.contribution)}</Row>
          <Row label="Voting weight">{share.toFixed(2)}%</Row>
          {c.votingDeadline > 0 && position.contribution > ZERO && (
            <Row label="Your vote">
              {position.voted ? <VotedStudio bid={c.bids.find((b) => b.id === position.votedBid)} /> : "not voted"}
            </Row>
          )}
          {position.claimed > ZERO && <Row label="Already claimed">{formatUsdc(position.claimed)}</Row>}
        </div>

        {fundingOpen && (
          <div className="space-y-2">
            <Input inputMode="decimal" placeholder="Amount in USDC" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <div className="grid grid-cols-2 gap-2">
              <TxButton
                disabled={!value}
                steps={() =>
                  withApproval(
                    config,
                    { token: c.usdc, owner: position.account, spender: c.address, amount: value! },
                    {
                      label: "Depositing",
                      request: { address: c.address, abi: campaignAbi, functionName: "contribute", args: [value!] },
                    },
                  )
                }
                onSuccess={() => setAmount("")}
              >
                Invest
              </TxButton>
              <TxButton
                variant="secondary"
                disabled={!value || position.contribution === ZERO}
                steps={() => [
                  {
                    label: "Withdrawing",
                    request: { address: c.address, abi: campaignAbi, functionName: "withdrawContribution", args: [value!] },
                  },
                ]}
                onSuccess={() => setAmount("")}
              >
                Withdraw
              </TxButton>
            </div>
            <p className="text-xs text-muted">You can withdraw freely until funding closes.</p>
          </div>
        )}

        {position.claimable > ZERO && (
          <div className="space-y-2">
            <Notice tone="green">
              {ended
                ? `The campaign ${c.state === CampaignState.Failed ? "failed" : "was cancelled"}. Your share of what is left is ready.`
                : "Part of your deposit was not needed for the selected bid. It is ready to claim."}
            </Notice>
            <DecidedBy by="contract">
              Your share is your deposit divided by the total, applied to the money returned. No one approves it.
            </DecidedBy>
            <TxButton
              steps={() => [
                {
                  label: "Claiming",
                  request: { address: c.address, abi: campaignAbi, functionName: ended ? "claimRefund" : "claimSurplus" },
                },
              ]}
            >
              Claim {formatUsdc(position.claimable)}
            </TxButton>
          </div>
        )}

        {c.state === CampaignState.Completed && position.contribution > ZERO && !position.nftClaimed && (
          <TxButton
            variant="secondary"
            steps={() => [
              { label: "Minting", request: { address: c.address, abi: campaignAbi, functionName: "claimBackerNFT" } },
            ]}
          >
            Claim your Backer NFT
          </TxButton>
        )}
        {position.nftClaimed && <Notice tone="lilac">You hold the Backer NFT of this game.</Notice>}

        {withdrawableBids.map((b) => (
          <TxButton
            key={b.id}
            variant="secondary"
            steps={() => [
              {
                label: "Withdrawing bond",
                request: { address: c.address, abi: campaignAbi, functionName: "withdrawBid", args: [BigInt(b.id)] },
              },
            ]}
          >
            Recover the bond of bid #{b.id + 1} ({formatUsdc(b.bond)})
          </TxButton>
        ))}
      </div>
    </Card>
  );
}

function VotedStudio({ bid }: { bid: Bid | undefined }) {
  const proposal = useDocument<ProposalDoc>(bid?.proposalHash);
  if (!bid) return null;
  return <>{proposal.doc?.studio ?? `Bid #${bid.id + 1}`}</>;
}

export function FactsCard({ c }: { c: CampaignData }) {
  return (
    <Card>
      <CardTitle>Contract</CardTitle>
      <div className="divide-y divide-line">
        <Row label="Address">
          <AddressLabel address={c.address} />
        </Row>
        <Row label="Platform fee">{formatBps(c.feeBps)} of each milestone</Row>
        <Row label="Review window">{formatDuration(c.reviewWindow)}</Row>
        <Row label="Voting period">{formatDuration(c.votingDuration)}</Row>
        <Row label="Dispute fee">{formatUsdc(c.disputeFee)}</Row>
        <Row label="Arbitrator">
          <AddressLabel address={c.arbitrator} />
        </Row>
        {c.state >= CampaignState.Active && (
          <>
            <Row label="In escrow">{formatUsdc(c.escrow)}</Row>
            <Row label="Studio bond">{formatUsdc(c.bond)}</Row>
            <Row label="Dispute reserve">{formatUsdc(c.disputeReserve)}</Row>
            <Row label="Returned to investors">{formatUsdc(c.investorPool)}</Row>
          </>
        )}
      </div>
    </Card>
  );
}
