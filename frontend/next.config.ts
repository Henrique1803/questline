import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Stops `next dev` from writing an AGENTS.md with instructions for AI coding assistants.
  agentRules: false,
  // The dapp renders in the browser only, so only segments that ask for it (none today) are checked for instant
  // navigation. Without this, every page logs a validation error in development.
  experimental: {
    instantInsights: { validationLevel: "manual-warning" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
