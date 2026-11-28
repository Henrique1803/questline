# Questline

Players pool money for the game they want. Studios compete to build it. A smart contract pays them milestone by
milestone.

Questline is a decentralized escrow for community-funded games on Arbitrum. Investors deposit USDC into a campaign,
studios bid with a milestone plan and a bond, investors vote for a studio, and each payment is released only after
investors have had seven days to review the delivery. If the studio fails, the money left and the studio's bond go
back to the investors. Disputes go to an external arbitrator (ERC-792).

INE5458 Blockchain and Cryptocurrencies Technologies, UFSC 2026.2, Group 3.
Rodrigo Schwartz, Henrique Mateus Teodoro, Guilherme da Silva Pierri and Lucas de Oliveira Marisco.

## Repository

| Folder | Content |
|---|---|
| [`contracts/`](contracts/) | Solidity smart contracts, Foundry tests, deploy and demo scripts |
| [`frontend/`](frontend/) | Next.js web app (wagmi, viem, RainbowKit, Tailwind) |
| [`scripts/dev.sh`](scripts/dev.sh) | Local chain with contracts, demo campaigns and the web app in one command |

## Running locally

The MVP runs on Anvil, the local Ethereum node that ships with [Foundry](https://getfoundry.sh). A
local chain lets the demo move the clock forward, so funding periods, votes, review windows and deadlines that take
days or months can be shown in minutes. The same contracts and deploy script work on Arbitrum Sepolia (see
[`contracts/README.md`](contracts/README.md)).

The steps below were written for Linux and macOS.

### 1. Install the tools

You need **Git**, **Foundry** and **Node.js 20 or newer** (which comes with npm).

Install Foundry:

```bash
curl -L https://foundry.paradigm.xyz | bash
```

Open a new terminal so the installer's PATH change takes effect, then download the Foundry binaries:

```bash
foundryup
```

Foundry lives in `~/.foundry/bin`. If the terminal still says `foundryup: command not found`, add that folder to the
PATH and open a new terminal:

```bash
echo 'export PATH="$HOME/.foundry/bin:$PATH"' >> ~/.bashrc
```

Install Node.js from [nodejs.org](https://nodejs.org) or with your package manager. Check that everything is there:

```bash
forge --version && anvil --version && node --version
```

### 2. Clone the repository

The Solidity libraries (OpenZeppelin Contracts and forge-std) are git submodules, so clone with `--recursive`:

```bash
git clone --recursive https://github.com/Henrique1803/questline.git
```

If you already cloned without it, fetch the libraries from inside the `questline` folder:

```bash
git submodule update --init --recursive
```

### 3. Run the tests (optional)

```bash
cd questline/contracts && forge test
```

All 60 tests should pass.

### 4. Start the app

From the `questline` folder:

```bash
scripts/dev.sh
```

The script

1. starts Anvil on `http://127.0.0.1:8545` (chain id 31337, one block per second),
2. deploys the contracts with `contracts/script/Deploy.s.sol`,
3. creates the demo data with `contracts/script/Seed.s.sol`,
4. installs the front end dependencies on the first run and starts the web app.

When the terminal shows `Ready`, open **http://localhost:3000**. Stop everything with Ctrl+C. Each run starts a fresh
chain, so the demo data is back to its initial state every time.

To start only the chain and the contracts (for example to work on the front end separately), run
`scripts/dev.sh --no-web` and then `npm install` and `npm run dev` inside `frontend/`.

### 5. Use the demo

No wallet extension is needed. On the local chain a yellow bar under the header lets you act as any demo account and
move the chain clock forward (+1 hour up to +30 days).

| Account | Role in the demo |
|---|---|
| Platform | Deployer and treasury. Owns the MockArbitrator, so it rules on disputes, and grants the Verified Studio badge |
| Alice | Investor with 600 USDC in *Island Roguelike* (60% of the weight) |
| Bob | Investor with 400 USDC in *Island Roguelike* (40% of the weight) |
| Carol | Investor who opened *Cozy Harbor* with 300 USDC, a campaign that will not reach its goal |
| Pixel Forge | Verified studio. Bids 900 USDC with a 10% kickoff and a first milestone in 15 days |
| Lagoa Games | Unverified studio. Bids 1,000 USDC on *Island Roguelike*, and on *Cozy Harbor* it deposits 200 USDC and bids too, so the app flags a studio that invests in its own campaign and a dispute fee that is large next to its first milestone |

Every account starts with 10,000 test USDC, and "Get 1,000 test USDC" mints more.

A walkthrough that covers a paid milestone, a rejection, a dispute and refunds:

1. Open **Island Roguelike**. Click **+3 days**, then **Open the studio vote**.
2. As **Alice**, vote for Pixel Forge. Switch to **Bob** and vote too. Click **+3 days**, then
   **Count votes and select studio**. Pixel Forge gets the 90 USDC kickoff.
3. As **Pixel Forge**, deliver milestone 1. Click **+7 days**, then **Release payment to the studio**.
4. As **Pixel Forge**, deliver milestone 2. As **Bob**, reject it (40% of the weight is above the one third needed).
5. As **Pixel Forge**, click **Escalate to the arbitrator**. As **Platform**, open **Arbitration** and rule.
   - **Studio wins**: the milestone is paid. Continue delivering to complete the campaign, then claim the Backer NFT.
   - **Rejection stands**: click **+30 days** twice and **Mark the studio as failed**. Alice and Bob claim their refunds
     (the escrow left plus the studio's bond).
6. **Cozy Harbor** shows the two risk warnings on the Lagoa Games bid and another ending. After **+3 days**,
   **Cancel and refund** cancels it because the goal was not met, and as **Carol** you claim the full deposit back.

MetaMask also works if you prefer. Add a network with RPC `http://127.0.0.1:8545` and chain id 31337, and import one of
Anvil's default accounts (running `anvil` on its own prints their private keys). These keys are public, so use them
only on the local chain.

## More documentation

- [`contracts/README.md`](contracts/README.md) covers the contract design, the campaign rules, the tests, the gas
  costs and the deploy to Arbitrum Sepolia.
- [`frontend/README.md`](frontend/README.md) covers the pages, where the app answers the PD1 and PD2 feedback, and how
  the front end is built.
