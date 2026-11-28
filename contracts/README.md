# Questline — smart contracts (MVP)

Milestone escrow for community-funded games, as specified in the Technical White Paper (PD2).
Solidity 0.8.24, OpenZeppelin 5.6, Foundry. Target network: Arbitrum Sepolia (testnet) → Arbitrum One.

## Contracts

| Contract | What it does |
|---|---|
| `CampaignFactory` | Deploys one `Campaign` per game as an EIP-1167 clone. Stores the settings for **new** campaigns: fee (capped at 5%), treasury, arbitrator, dispute fee. Has no function that touches escrowed funds. |
| `Campaign` | Escrow + state machine for one game: funding, bids, voting, milestones, disputes, refunds. |
| `BackerNFT` | ERC-721 minted to investors of completed campaigns. No profit share. |
| `StudioReputation` | Soulbound record of each studio's completed and failed campaigns, plus the paid "Verified Studio" badge the platform grants after its off-chain checks (with the hash of the report and an expiry date). The badge never touches campaign funds. |
| `interfaces/IArbitrator`, `IArbitrable` | ERC-792 interfaces (subset). Kleros 2.0 or UMA plug in through an adapter. |
| `mocks/MockUSDC`, `mocks/MockArbitrator` | Testnet only: USDC with a free faucet, and an arbitrator whose owner plays the jurors. |

### Campaign rules (defaults from the white paper)

| Rule | Value |
|---|---|
| Studio bond | 10% of the bid price, slashed to investors on failure, returned on completion |
| Kickoff advance | up to 15% of the price, paid at selection (no platform fee) |
| Milestones per bid | 2 to 8; kickoff + milestone shares = 100% |
| Studio selection | vote weighted by deposit, 50% quorum, extended once, then cancelled |
| Review window | set per campaign (7 days by default; can be minutes on testnet for the demo) |
| Rejection threshold | 1/3 of the total weight; silence = approval |
| Platform fee | 2.5% of each released milestone, never on deposits or refunds |
| Bids per campaign | at most 16 (bounds the loop in `finalizeSelection`) |

### Lifecycle

```
Funding ──startVoting()──> Voting ──finalizeSelection()──> Active ──last releaseMilestone()──> Completed
   │ goal not met / no bids     │ no quorum twice            │ deadline missed / abandon() / dispute lost late
   └──────────> Cancelled <─────┘                            └──────────> Failed
```

Per milestone: `Pending → Submitted → (Released | Rejected → Submitted again | Disputed → Released | Rejected)`.

Functions that move time forward (`startVoting`, `finalizeSelection`, `releaseMilestone`, `checkDeadline`) can be
called by anyone. Investor payouts are pull-based (`claimRefund`, `claimSurplus`), so gas never grows with the
number of investors.

### Two design details not spelled out in the white paper

1. **Dispute reserve.** "If the studio wins, the fee is paid back from the escrow" cannot come from the price itself
   (that would leave the last milestone short). At selection, up to one `disputeFee` of the surplus stays in the
   campaign as a reserve. A studio that wins a dispute is reimbursed from it; whatever is left goes back to
   investors at the end. Each investor's **total** refund is the same as without the reserve
   (see `test_WorkedExample_DisputeReserveKeepsTotals`).
2. **Grace window after a rejection.** If a delivery made on time is rejected after its deadline, the studio still
   gets one more review window to fix it or escalate, so a late rejection cannot fail an honest studio.

## Running

Install Foundry once (https://getfoundry.sh):

```bash
curl -L https://foundry.paradigm.xyz | bash
```

```bash
foundryup
```

Then, inside `contracts/`:

```bash
forge test
```

```bash
forge test --gas-report
```

The libraries (OpenZeppelin Contracts v5.6.1 and forge-std v1.17.0) are git submodules in `lib/`. After cloning,
fetch them with

```bash
git submodule update --init --recursive
```

### Tests (60)

- `test/Campaign.t.sol` — lifecycle, the white paper's worked example (exact numbers), voting, rejection, deadlines,
  extensions, Backer NFT, and a fuzz test that refunds stay pro rata and the contract stays solvent.
- `test/Disputes.t.sol` — escalation, both rulings, reserve accounting, native arbitration cost, permissions.
- `test/Factory.t.sol` — clone deployment, settings only affect new campaigns, fee cap, locked initializers,
  Verified Studio badge (grant, expiry, renewal, revocation, owner only).

### Local chain and demo data

`script/Seed.s.sol` funds six demo accounts on a local Anvil node and opens two campaigns with two studio bids,
based on the white paper's worked example (Alice 600 USDC, Bob 400 USDC). The winning studio, Pixel Forge, asks for
a 10% kickoff that pays back its 90 USDC bond and delivers its first milestone in 15 days, and the platform has
granted it the Verified Studio badge. `scripts/dev.sh` at the repository root runs Anvil, `Deploy.s.sol` and
`Seed.s.sol` in one go. Both scripts write their output (addresses and demo texts) to
`frontend/public/deployments/`, which is where the web app reads them.

### Deploying to Arbitrum Sepolia

```bash
export ARBITRUM_SEPOLIA_RPC_URL=https://sepolia-rollup.arbitrum.io/rpc
```

```bash
forge script script/Deploy.s.sol --rpc-url arbitrum_sepolia --account <your-keystore> --broadcast
```

The script writes `frontend/public/deployments/421614.json`, which the web app picks up. Add `--verify` with
`ARBISCAN_API_KEY` set to publish the source on the block explorer. Create the keystore with
`cast wallet import`; never put a private key in a file.

## Gas reference (local, from `forge test --gas-report`)

| Action | Gas |
|---|---|
| `createCampaign` (clone + initialize + first deposit) | ~448,000 |
| `contribute` | ~78,000 |
| `escalate` | ~175,000 |
| `claimRefund` | ~57,000 |
