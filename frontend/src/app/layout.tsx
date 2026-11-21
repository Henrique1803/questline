import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { Bricolage_Grotesque, IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { App } from "@/components/App";
import "./globals.css";

const display = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"], weight: ["600", "700", "800"] });
const sans = IBM_Plex_Sans({ variable: "--font-plex-sans", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const mono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin"], weight: ["400", "500", "600"] });

// The dapp renders in the browser only (see components/App.tsx), so there is no server-rendered UI for Next.js
// to validate as instant. This turns that validation off for the whole app.
export const instant = false;

export const metadata: Metadata = {
  title: "Questline",
  description:
    "Players pool money for the game they want. Studios compete to build it. A smart contract pays them milestone by milestone.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <Suspense fallback={<Loading />}>
          <App>{children}</App>
        </Suspense>
      </body>
    </html>
  );
}

function Loading() {
  return <div className="flex flex-1 items-center justify-center text-sm text-muted">Loading Questline…</div>;
}
