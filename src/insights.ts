// Higher-level shop insights built on the same data: restock planning under a cash budget,
// supplier price comparison, profit impact of a price change, and the daily brief.
// Everything here is deterministic; the LLM only decides when to call it and explains the result.
import { getDb } from "./db.js";
import * as shop from "./shop.js";

const round = (n: number) => Math.round(n);

/** Weekly profit at current sales speed, before and after a proposed price. */
export function proposalImpact(p: shop.Proposal) {
  if (!p.product_id || p.old_sell == null) return null;
  const s = shop.stockView().find((x) => x.id === p.product_id);
  const perWeek = (s?.sold_per_day ?? 0) * 7;
  const atOld = perWeek * (p.old_sell - p.new_unit_cost);
  const atNew = perWeek * (p.suggested_sell - p.new_unit_cost);
  return { units_per_week: Math.round(perWeek), weekly_profit_at_old_price: round(atOld), weekly_profit_at_new_price: round(atNew), weekly_difference: round(atNew - atOld) };
}

/**
 * Restock plan under a cash budget. Buys whole supplier packs.
 * 1) Urgent items (under 4 days of cover) first, most urgent first, one pack at a time until each has
 *    `coverDays` of stock. 2) Then other items by profit per naira spent, never above `coverDays` of
 *    stock, so slow items don't soak up cash.
 */
export function planRestock(budget: number, coverDays = 14) {
  const items = shop.stockView().filter((s) => s.sold_per_day > 0);
  type Line = { id: number; name: string; pack_label: string; packs: number; units: number; cost: number; days_of_cover_before: number | null; days_of_cover_after: number; expected_profit: number; why: string };
  const plan = new Map<number, Line>();
  let left = budget;
  const coverAfter = (s: (typeof items)[number], extraUnits: number) => (s.stock_qty + extraUnits) / s.sold_per_day;
  const addPack = (s: (typeof items)[number], why: string) => {
    const packCost = s.units_per_pack * s.cost_price;
    if (packCost > left) return false;
    const l = plan.get(s.id) ?? { id: s.id, name: s.name, pack_label: s.pack_label, packs: 0, units: 0, cost: 0, days_of_cover_before: s.days_of_cover, days_of_cover_after: 0, expected_profit: 0, why };
    l.packs += 1; l.units += s.units_per_pack; l.cost += packCost;
    l.days_of_cover_after = Math.round(coverAfter(s, l.units) * 10) / 10;
    // profit we expect from these units within the cover window
    const sellable = Math.min(l.units, Math.max(0, s.sold_per_day * coverDays - s.stock_qty));
    l.expected_profit = round(sellable * (s.sell_price - s.cost_price));
    plan.set(s.id, l); left -= packCost;
    return true;
  };
  const unitsBought = (id: number) => plan.get(id)?.units ?? 0;

  // 1) urgent
  const urgent = items.filter((s) => s.low).sort((a, b) => (a.days_of_cover ?? 0) - (b.days_of_cover ?? 0));
  // spread cash: first get every urgent item to a week of stock, then top them up to the full target
  for (const target of [Math.min(7, coverDays), coverDays]) {
    for (const s of urgent) {
      while (coverAfter(s, unitsBought(s.id)) < target && addPack(s, "running low")) { /* keep adding */ }
    }
  }
  // 2) best profit per naira among the rest, capped at coverDays
  const rest = items
    .filter((s) => !plan.has(s.id))
    .map((s) => ({ s, ppn: (s.sell_price - s.cost_price) / s.cost_price }))
    .sort((a, b) => b.ppn - a.ppn);
  for (const { s } of rest) {
    while (coverAfter(s, unitsBought(s.id) + s.units_per_pack) <= coverDays && addPack(s, "good profit per naira")) { /* keep adding */ }
  }
  const lines = [...plan.values()];
  const notAffordable = urgent.filter((s) => coverAfter(s, unitsBought(s.id)) < 4).map((s) => s.name);
  return {
    budget, cover_days: coverDays,
    total_cost: round(budget - left), left_over: round(left),
    expected_profit: lines.reduce((a, l) => a + l.expected_profit, 0),
    lines,
    still_short: notAffordable, // urgent items the budget couldn't cover
  };
}

/** Every supplier price we've seen for a product, newest first, with who is cheapest now. */
export function supplierPrices(productQuery: string) {
  const m = shop.findProducts(productQuery, 3);
  if (!m.length) return { error: `No product matches "${productQuery}"` };
  const best = m[0];
  const rows = getDb().prepare(`
    SELECT COALESCE(b.supplier,'Unknown supplier') AS supplier, b.created_at AS quoted_at, pp.pack_price, pp.units_per_pack,
           pp.new_unit_cost AS unit_cost, pp.status
    FROM price_proposals pp JOIN price_batches b ON b.id = pp.batch_id
    WHERE pp.product_id = ? ORDER BY b.created_at DESC`).all(best.id) as Array<{ supplier: string; quoted_at: string; pack_price: number | null; units_per_pack: number | null; unit_cost: number; status: string }>;
  const latestBySupplier = new Map<string, (typeof rows)[number]>();
  for (const r of rows) if (!latestBySupplier.has(r.supplier)) latestBySupplier.set(r.supplier, r);
  const ranked = [...latestBySupplier.values()].sort((a, b) => a.unit_cost - b.unit_cost);
  const oldest = rows[rows.length - 1];
  return {
    product: best.name, current_unit_cost: best.cost_price, current_sell_price: best.sell_price,
    cheapest_now: ranked[0] ? { supplier: ranked[0].supplier, unit_cost: ranked[0].unit_cost, quoted_at: ranked[0].quoted_at } : null,
    by_supplier: ranked,
    cost_change_since_first_quote: oldest ? { since: oldest.quoted_at, from: oldest.unit_cost, to: best.cost_price, change: Math.round(((best.cost_price - oldest.unit_cost) / oldest.unit_cost) * 1000) / 1000 } : null,
    history: rows,
  };
}

/** One-message end-of-day summary. */
export function dailyBrief() {
  const today = shop.salesSummary("today") as any;
  const yesterday = shop.salesSummary("yesterday") as any;
  const week = shop.salesSummary("this_week") as any;
  const low = shop.lowStock();
  const pending = shop.listProposals("pending");
  const slow = shop.slowMovers(21, 3);
  const top = getDb().prepare(`
    SELECT p.name, SUM(s.qty*(s.unit_price-s.unit_cost)) AS profit FROM sales s JOIN products p ON p.id=s.product_id
    WHERE s.sold_at >= ? GROUP BY p.id ORDER BY profit DESC LIMIT 3`).all(shop.resolvePeriod("this_week").from.toISOString()) as Array<{ name: string; profit: number }>;
  return {
    shop: shop.shopName(),
    today: today.totals, yesterday: yesterday.totals, this_week: week.totals,
    top_earners_this_week: top.map((t) => ({ name: t.name, profit: round(t.profit) })),
    running_low: low.slice(0, 5).map((l) => ({ name: l.name, days_of_cover: l.days_of_cover, suggested_order: l.suggested_order })),
    price_changes_waiting: pending.length,
    slowest: slow.map((s) => ({ name: s.name, days_of_cover: s.days_of_cover, cash_tied_up: s.cash_tied_up })),
  };
}
