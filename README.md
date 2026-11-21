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

## Quick start

```bash
git clone --recursive https://github.com/Henrique1803/questline.git
```

Run the tests (needs [Foundry](https://getfoundry.sh)):

```bash
cd questline/contracts && forge test
```

Run the whole app locally (needs Foundry and Node.js 20 or newer), then open http://localhost:3000:

```bash
cd questline && scripts/dev.sh
```

See [`contracts/README.md`](contracts/README.md) for the contract design, rules and deployment, and
[`frontend/README.md`](frontend/README.md) for the web app.
