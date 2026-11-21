import type { Address } from "viem";

/**
 * Default Anvil accounts used by scripts/dev.sh and contracts/script/Seed.s.sol.
 * They are public test accounts and only exist on the local chain.
 */
export const devAccounts = [
  { name: "Platform", role: "Deployer, treasury and arbitrator", address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266" },
  { name: "Alice", role: "Investor", address: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" },
  { name: "Bob", role: "Investor", address: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC" },
  { name: "Carol", role: "Investor", address: "0x90F79bf6EB2c4f870365E785982E1f101E93b906" },
  { name: "Pixel Forge", role: "Studio", address: "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65" },
  { name: "Lagoa Games", role: "Studio", address: "0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc" },
] as const satisfies readonly { name: string; role: string; address: Address }[];

export function devAccountName(address: string | undefined) {
  if (!address) return undefined;
  return devAccounts.find((a) => a.address.toLowerCase() === address.toLowerCase())?.name;
}
