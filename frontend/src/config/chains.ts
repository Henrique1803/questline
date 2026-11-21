import { arbitrumSepolia, foundry } from "viem/chains";

/** Local Anvil node started by scripts/dev.sh. */
export const localChain = {
  ...foundry,
  name: "Local (Anvil)",
  rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } },
} as const;

export const chains = [localChain, arbitrumSepolia] as const;

export const LOCAL_CHAIN_ID = localChain.id;

export function isLocalChain(chainId: number | undefined) {
  return chainId === LOCAL_CHAIN_ID;
}

export function explorerAddressUrl(chainId: number, address: string) {
  if (chainId === arbitrumSepolia.id) return `${arbitrumSepolia.blockExplorers.default.url}/address/${address}`;
  return undefined;
}
