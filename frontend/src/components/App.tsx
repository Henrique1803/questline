"use client";

import "@rainbow-me/rainbowkit/styles.css";
import { use, useState, type ReactNode } from "react";
import { browser } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ConnectButton, RainbowKitProvider, darkTheme, lightTheme } from "@rainbow-me/rainbowkit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider, useChainId } from "wagmi";
import { wagmiConfig } from "@/config/wagmi";
import { useDeployment } from "@/lib/deployments";
import { DevToolbar } from "./DevToolbar";
import { Notice, cx } from "./ui";

/**
 * The whole dapp renders in the browser only. Wallet state, the chain and localStorage do not exist on the
 * server, so prerendering them would only produce mismatches.
 */
export function App({ children }: { children: ReactNode }) {
  use(browser("Questline reads the wallet and the chain, which only exist in the browser."));
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 1_000 } } }));
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider
          theme={(dark ? darkTheme : lightTheme)({ accentColor: dark ? "#b49ae8" : "#5f429f", borderRadius: "medium" })}
          appInfo={{ appName: "Questline" }}
          locale="en-US"
        >
          <Header />
          <DevToolbar />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
            <DeploymentGate>{children}</DeploymentGate>
          </main>
          <footer className="border-t border-line py-6 text-center text-xs text-muted">
            Questline MVP · INE5458 Blockchain and Cryptocurrencies Technologies · UFSC 2026.2 · Group 3
          </footer>
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}

const nav = [
  { href: "/", label: "Campaigns" },
  { href: "/new", label: "Start a campaign" },
  { href: "/arbitrator", label: "Arbitration" },
];

function Header() {
  const pathname = usePathname();
  return (
    <header className="border-b border-line bg-card">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2">
          <Logo />
          <span className="font-display text-xl font-extrabold tracking-tight">Questline</span>
        </Link>
        <nav className="flex gap-1 text-sm">
          {nav.map((item) => {
            const active = item.href === "/" ? pathname === "/" || pathname.startsWith("/campaign") : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cx(
                  "rounded-lg px-3 py-1.5 font-medium transition-colors",
                  active ? "bg-lilac-bg text-lilac" : "text-ink-2 hover:bg-grey-bg",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto">
          <ConnectButton showBalance={false} chainStatus="name" accountStatus="address" />
        </div>
      </div>
    </header>
  );
}

/** A path through milestones up to the goal, the idea behind the name. Same drawing as app/icon.svg. */
function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
      <rect width="32" height="32" rx="9" fill="var(--lilac)" />
      <path
        d="M8 24 C8 18 17 21 16 15.5 C15 10 21 11 24 8"
        fill="none"
        stroke="var(--lilac-bg)"
        strokeWidth="2.2"
        strokeOpacity="0.75"
        strokeLinecap="round"
      />
      <circle cx="8" cy="24" r="2.6" fill="var(--lilac-bg)" />
      <circle cx="16" cy="15.5" r="2.6" fill="var(--lilac-bg)" />
      <circle cx="24" cy="8" r="3.6" fill="var(--yellow-bg)" />
    </svg>
  );
}

/** Explains what to do when the connected network has no Questline deployment. */
function DeploymentGate({ children }: { children: ReactNode }) {
  const chainId = useChainId();
  const { deployment, isLoading } = useDeployment();
  if (isLoading) return null;
  if (!deployment) {
    return (
      <Notice tone="yellow">
        Questline is not deployed on this network (chain {chainId}). Switch to the local chain started by{" "}
        <code className="font-mono">scripts/dev.sh</code>, or to Arbitrum Sepolia after the testnet deploy.
      </Notice>
    );
  }
  return <>{children}</>;
}
