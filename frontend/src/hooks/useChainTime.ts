"use client";

import { useState } from "react";
import { useBlock } from "wagmi";

/**
 * Current time as the contracts see it (timestamp of the latest block). Deadlines are compared with this
 * instead of the computer clock, so countdowns stay right when the local chain jumps forward in time.
 */
export function useChainTime() {
  const { data } = useBlock({ watch: true });
  const [fallback] = useState(() => Math.floor(Date.now() / 1000));
  return data ? Number(data.timestamp) : fallback;
}
