import { formatUnits, parseUnits } from "viem";

export const USDC_DECIMALS = 6;

export function formatUsdc(value: bigint | undefined, opts: { symbol?: boolean; decimals?: number } = {}) {
  if (value === undefined) return "…";
  const { symbol = true, decimals = 2 } = opts;
  const n = Number(formatUnits(value, USDC_DECIMALS));
  const text = n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return symbol ? `${text} USDC` : text;
}

/** Parses a user-typed USDC amount. Returns undefined for empty or invalid input. */
export function parseUsdc(input: string): bigint | undefined {
  const clean = input.replace(/,/g, "").trim();
  if (!clean || !/^\d*\.?\d*$/.test(clean)) return undefined;
  try {
    return parseUnits(clean, USDC_DECIMALS);
  } catch {
    return undefined;
  }
}

export function formatBps(bps: number | bigint) {
  const n = Number(bps) / 100;
  return `${Number.isInteger(n) ? n : n.toFixed(2)}%`;
}

export function percent(part: bigint, whole: bigint) {
  if (whole === BigInt(0)) return 0;
  return Number((part * BigInt(10_000)) / whole) / 100;
}

export function shortAddress(address: string | undefined) {
  if (!address) return "";
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function shortHash(hash: string | undefined) {
  if (!hash) return "";
  return `${hash.slice(0, 10)}…${hash.slice(-6)}`;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Human duration such as "6d 4h" or "12m 5s". */
export function formatDuration(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  if (s >= DAY) {
    const d = Math.floor(s / DAY);
    const h = Math.floor((s % DAY) / HOUR);
    return h ? `${d}d ${h}h` : `${d}d`;
  }
  if (s >= HOUR) {
    const h = Math.floor(s / HOUR);
    const m = Math.floor((s % HOUR) / MINUTE);
    return m ? `${h}h ${m}m` : `${h}h`;
  }
  if (s >= MINUTE) {
    const m = Math.floor(s / MINUTE);
    const r = s % MINUTE;
    return r ? `${m}m ${r}s` : `${m}m`;
  }
  return `${s}s`;
}

export function formatDate(timestamp: number | bigint) {
  return new Date(Number(timestamp) * 1000).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "in 3d 2h" or "2h ago", relative to the chain clock. */
export function relativeTime(timestamp: number | bigint, now: number) {
  const diff = Number(timestamp) - now;
  return diff >= 0 ? `in ${formatDuration(diff)}` : `${formatDuration(-diff)} ago`;
}

export const DURATION_UNITS = { minutes: MINUTE, hours: HOUR, days: DAY } as const;
export type DurationUnit = keyof typeof DURATION_UNITS;
