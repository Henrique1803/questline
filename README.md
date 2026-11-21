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
| [`contracts/`](contracts/) | Solidity smart contracts and Foundry tests (MVP) |

## Quick start

```bash
git clone --recursive https://github.com/Henrique1803/questline.git
```

```bash
cd questline/contracts && forge test
```

See [`contracts/README.md`](contracts/README.md) for the contract design, rules and deployment.
