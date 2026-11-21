export const BPS_TOTAL = BigInt(10_000);

/**
 * Amount milestone `index` pays before the platform fee. Mirrors Campaign._release, where every milestone pays
 * its share of the price and the last one takes what is left, so rounding never strands money.
 */
export function payoutOf(price: bigint, kickoffBps: number, payoutBps: number[], index: number) {
  const kickoff = (price * BigInt(kickoffBps)) / BPS_TOTAL;
  if (index < payoutBps.length - 1) return (price * BigInt(payoutBps[index])) / BPS_TOTAL;
  const before = payoutBps.slice(0, -1).reduce((sum, bps) => sum + (price * BigInt(bps)) / BPS_TOTAL, BigInt(0));
  return price - kickoff - before;
}

export function feeOf(amount: bigint, feeBps: number) {
  return (amount * BigInt(feeBps)) / BPS_TOTAL;
}
