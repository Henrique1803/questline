import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import { injectedWallet, metaMaskWallet } from "@rainbow-me/rainbowkit/wallets";
import { createConfig, createConnector, http } from "wagmi";
import { mock } from "wagmi/connectors";
import { arbitrumSepolia } from "viem/chains";
import { chains, localChain } from "./chains";
import { devAccounts } from "./devAccounts";

// WalletConnect (mobile wallets) needs a project id from WalletConnect Cloud. Without one, only browser
// wallets are offered; MetaMask and others still show up through EIP-6963 discovery.
const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;

const walletConnectors = connectorsForWallets(
  [{ groupName: "Browser wallets", wallets: projectId ? [metaMaskWallet, injectedWallet] : [injectedWallet] }],
  { appName: "Questline", projectId: projectId ?? "questline" },
);

const DEV_ACCOUNT_KEY = "questline:dev-account";

/**
 * One connector per demo account on the local chain. Anvil keeps these accounts unlocked, so the
 * connector forwards transactions to the node and no private key ever reaches the browser.
 */
const devConnectors = devAccounts.map((account) =>
  createConnector((config) => {
    const base = mock({ accounts: [account.address], features: { reconnect: true } })(config);
    const id = `dev-${account.name.toLowerCase().replace(/\s+/g, "-")}`;
    return {
      ...base,
      id,
      name: account.name,
      // The mock connector forgets its session on reload, so the chosen demo account is remembered here.
      async connect(params) {
        const result = await base.connect(params);
        try {
          localStorage.setItem(DEV_ACCOUNT_KEY, id);
        } catch {}
        return result;
      },
      async disconnect() {
        try {
          localStorage.removeItem(DEV_ACCOUNT_KEY);
        } catch {}
        return base.disconnect();
      },
      async isAuthorized() {
        try {
          return localStorage.getItem(DEV_ACCOUNT_KEY) === id;
        } catch {
          return false;
        }
      },
    };
  }),
);

export const wagmiConfig = createConfig({
  chains,
  connectors: [...walletConnectors, ...devConnectors],
  transports: {
    [localChain.id]: http(localChain.rpcUrls.default.http[0], { batch: true }),
    [arbitrumSepolia.id]: http(process.env.NEXT_PUBLIC_ARBITRUM_SEPOLIA_RPC_URL, { batch: true }),
  },
  pollingInterval: 1_000,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
