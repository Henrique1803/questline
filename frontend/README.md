# Questline · front end (MVP)

Web app for the Questline contracts. Next.js 16 (App Router), TypeScript, Tailwind CSS 4, wagmi 2, viem and
RainbowKit. The interface is in English.

## Running locally

The easiest way is the script at the repository root. It starts an Anvil node, deploys the contracts, creates the
demo campaigns and runs this app on http://localhost:3000.

```bash
scripts/dev.sh
```

To run the pieces separately, start the chain with `scripts/dev.sh --no-web` and then, in this folder:

```bash
npm install
```

```bash
npm run dev
```

On the local chain a yellow bar under the header lets you act as any demo account (Platform, Alice, Bob, Carol,
Pixel Forge, Lagoa Games) and move the chain clock forward by hours or days, so a whole campaign fits in a few
minutes. MetaMask also works: add the network `http://127.0.0.1:8545` with chain id 31337.

## Pages

| Route | Content |
|---|---|
| `/` | Campaign list with phase, money raised and progress |
| `/new` | Create a campaign (pitch, goal, first deposit, durations) |
| `/campaign/[address]` | Everything about one campaign. The panels change with the phase (funding, bids, vote, milestones, disputes, refunds) and with the connected account (investor, studio, anyone) |
| `/studio/[address]` | On-chain reputation of a studio, its "Verified Studio" badge with the verification report, and its campaigns. The platform account grants or revokes the badge here |
| `/arbitrator` | Open disputes. On the testnet the MockArbitrator owner rules here |

## Answers to the PD1 and PD2 feedback inside the app

- **Who decides.** Every step shows who takes the decision. Investors judge deliveries during the review window, the
  arbitrator judges disputes (MockArbitrator owner here, Kleros jurors in production), the platform only grants the
  Verified Studio badge, and deadlines, payments and refunds are rules the contract applies by itself.
- **Studio cash flow.** Each bid shows the kickoff against the bond, the first payment after fee and when it is due.
- **Voting power.** The campaign page warns when one investor can pick the studio or block a payment alone.
- **Who carries the risk.** A card on every campaign lists who loses what if the studio fails, investors stay silent,
  a rejection is disputed, one investor dominates, or the platform misbehaves.
- **Why fund first.** The home page explains why a community funds a game before choosing its studio.

## How it is built

- **Browser only.** Wallets, the chain and localStorage only exist in the browser, so `components/App.tsx` renders
  the whole app on the client with React's `use(browser())`.
- **Typed ABIs.** `src/generated.ts` comes from the Foundry build through `@wagmi/cli`. Run `npm run abi` after
  changing a contract.
- **Addresses per network.** `contracts/script/Deploy.s.sol` writes `public/deployments/<chainId>.json`. The app reads
  the file for the connected network, so going to Arbitrum Sepolia only needs that file.
- **Chain time.** Deadlines and countdowns use the timestamp of the latest block, not the computer clock.
- **Transactions.** `hooks/useTransaction.ts` runs the USDC approval and the action in sequence, waits for each
  receipt, refreshes every read and turns custom errors into readable messages (`lib/errors.ts`).
- **Off-chain texts.** The contracts store only hashes of the pitch, proposals, acceptance criteria and deliveries.
  `lib/documents.ts` keeps the texts in this browser's localStorage (plus the demo texts from the seed script) and
  shows whether each text matches its on-chain hash. Texts written in one browser are not visible in another; in
  production this module moves to IPFS without changing the rest.

## Environment variables (optional)

| Variable | Use |
|---|---|
| `NEXT_PUBLIC_ARBITRUM_SEPOLIA_RPC_URL` | RPC for Arbitrum Sepolia (the public endpoint is used otherwise) |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | Enables mobile wallets through WalletConnect |
