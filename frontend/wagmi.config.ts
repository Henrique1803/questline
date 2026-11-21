import { defineConfig } from "@wagmi/cli";
import { existsSync } from "node:fs";
import { foundry } from "@wagmi/cli/plugins";

// foundryup installs forge in ~/.foundry/bin, which is not always on the PATH.
const localForge = `${process.env.HOME}/.foundry/bin/forge`;

// Generates typed ABIs in src/generated.ts from the Foundry build in ../contracts.
// Run `npm run abi` after changing a contract.
export default defineConfig({
  out: "src/generated.ts",
  plugins: [
    foundry({
      project: "../contracts",
      forge: { path: existsSync(localForge) ? localForge : "forge" },
      include: [
        "Campaign.sol/**",
        "CampaignFactory.sol/**",
        "BackerNFT.sol/**",
        "StudioReputation.sol/**",
        "MockUSDC.sol/**",
        "MockArbitrator.sol/**",
      ],
    }),
  ],
});
