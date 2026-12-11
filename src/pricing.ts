// Deterministic, explainable pricing. The LLM never invents a price: it reads the price list,
// and this code works out the suggested selling price from the new cost and the target margin.

export function roundPrice(n: number): number {
  // Shops price in tidy amounts: ₦10 steps under ₦1,000, ₦50 steps up to ₦10,000, ₦100 above.
  const step = n < 1_000 ? 10 : n < 10_000 ? 50 : 100;
  return Math.ceil(n / step) * step;
}

export function suggestSellPrice(unitCost: number, targetMargin: number): number {
  // margin here is profit as a share of the selling price
  return roundPrice(unitCost / (1 - targetMargin));
}

export function marginOf(sell: number, cost: number): number {
  if (sell <= 0) return 0;
  return (sell - cost) / sell;
}

export const naira = (n: number) =>
  "₦" + Math.round(n).toLocaleString("en-NG", { maximumFractionDigits: 0 });

export const pct = (n: number) => (n * 100).toFixed(1) + "%";
