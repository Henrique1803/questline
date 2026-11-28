"use client";

import { useMemo, useSyncExternalStore } from "react";
import { hexToString, keccak256, toBytes, zeroHash, type Hex } from "viem";
import { useSeedDocuments } from "./deployments";

/**
 * Off-chain documents. The contracts only store a hash (keccak256 of the UTF-8 text); the text itself lives
 * off chain. In the MVP the text is kept in this browser's localStorage, plus the demo texts from the seed
 * script. Swapping this module for IPFS changes nothing else, because every reader checks the hash.
 */

export type PitchDoc = {
  kind: "pitch";
  title: string;
  genre: string;
  platforms: string;
  summary: string;
  description: string;
};

export type ProposalDoc = {
  kind: "proposal";
  studio: string;
  team: string;
  summary: string;
  portfolio: string;
};

export type MilestoneDoc = {
  kind: "milestone";
  title: string;
  criteria: string;
};

export type DeliveryDoc = {
  kind: "delivery";
  link: string;
  notes: string;
};

/** Report behind a "Verified Studio" badge, written by the platform after its off-chain checks. */
export type VerificationDoc = {
  kind: "verification";
  studio: string;
  checks: string;
  checkedBy: string;
};

export type AnyDoc = PitchDoc | ProposalDoc | MilestoneDoc | DeliveryDoc | VerificationDoc;

const PREFIX = "questline:doc:";
const listeners = new Set<() => void>();

export function hashText(text: string): Hex {
  return keccak256(toBytes(text));
}

/** Stores a document and returns the hash to put on chain. */
export function saveDocument(doc: AnyDoc): Hex {
  const text = JSON.stringify(doc);
  const hash = hashText(text);
  try {
    localStorage.setItem(PREFIX + hash, text);
  } catch {
    // Storage can be blocked (private mode). The hash still goes on chain; the text just stays unavailable.
  }
  listeners.forEach((notify) => notify());
  return hash;
}

function readLocal(hash: string): string | null {
  try {
    return localStorage.getItem(PREFIX + hash);
  } catch {
    return null;
  }
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  const onStorage = (e: StorageEvent) => e.key?.startsWith(PREFIX) && notify();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", onStorage);
  };
}

export type DocumentResult<T> = {
  doc: T | undefined;
  /** "verified" when the text hashes to the on-chain value, "missing" when no copy is available here. */
  status: "verified" | "missing" | "mismatch" | "empty";
};

export function useDocument<T extends AnyDoc>(hash: Hex | undefined): DocumentResult<T> {
  const seed = useSeedDocuments();
  const local = useSyncExternalStore(
    subscribe,
    () => (hash ? readLocal(hash) : null),
    () => null,
  );

  return useMemo(() => {
    if (!hash || hash === zeroHash) return { doc: undefined, status: "empty" };
    const seeded = seed.data?.[hash.toLowerCase()] ?? seed.data?.[hash];
    const text = local ?? (seeded ? hexToString(seeded) : null);
    if (text === null) return { doc: undefined, status: "missing" };
    if (hashText(text) !== hash.toLowerCase()) return { doc: undefined, status: "mismatch" };
    try {
      return { doc: JSON.parse(text) as T, status: "verified" };
    } catch {
      return { doc: undefined, status: "mismatch" };
    }
  }, [hash, local, seed.data]);
}
