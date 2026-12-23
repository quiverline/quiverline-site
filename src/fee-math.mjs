// Exact Clanker v5 fee math. Traders pay the creator tax (1-10%).
// Clanker share = min(1%, max(10% of tax, 0.5%)); the rest goes to the creator.
export function feeBreakdown(volumeUsd, creatorTaxBps) {
  if (!(volumeUsd >= 0)) throw new Error('volumeUsd must be >= 0');
  if (!(creatorTaxBps >= 100 && creatorTaxBps <= 1000)) throw new Error('creatorTaxBps must be 100-1000 (1-10%)');
  const taxRate = creatorTaxBps / 10000;
  const clankerRate = Math.min(0.01, Math.max(taxRate * 0.1, 0.005));
  const clanker = volumeUsd * clankerRate;
  const creator = volumeUsd * taxRate - clanker;
  return { creator, clanker, traderTotal: volumeUsd * taxRate, creatorRate: taxRate - clankerRate };
}
