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
  budget = Number.isFinite(budget) ? Math.min(50_000_000, Math.max(0, budget)) : 150000;
  coverDays = Number.isFinite(coverDays) ? Math.min(60, Math.max(1, coverDays)) : 14;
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

  // 1) urgent: anything with a restock alert (running out within lead time + buffer, or selling faster),
  // plus anything under its reorder level; soonest to run out first
  const alertDays = new Map(restockAlerts({ coverDays }).alerts.map((a) => [a.id, a.days_left]));
  const urgent = items
    .filter((s) => s.low || alertDays.has(s.id))
    .sort((a, b) => (alertDays.get(a.id) ?? a.days_of_cover ?? 0) - (alertDays.get(b.id) ?? b.days_of_cover ?? 0));
  // spread cash: first get every urgent item to a week of stock, then top them up to the full target
  for (const target of [Math.min(7, coverDays), coverDays]) {
    for (const s of urgent) {
      while (coverAfter(s, unitsBought(s.id)) < target && addPack(s, alertDays.has(s.id) ? "restock alert" : "running low")) { /* keep adding */ }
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

/**
 * Restock alerts: which items to reorder now, before they run out.
 * For each item: units sold per day over the last 7 days vs the 3 weeks before (the trend), stock left,
 * and the supplier lead time. An item gets an alert when the stock left won't last the lead time plus a
 * safety buffer. Items selling clearly faster than last week get a bigger buffer, so fast sellers are
 * flagged early, before they finish, not after.
 */
export function restockAlerts(opts: { leadTimeDays?: number; coverDays?: number } = {}) {
  const lead = opts.leadTimeDays ?? shop.leadTimeDays();
  const coverDays = opts.coverDays ?? 14;
  const now = Date.now();
  const day = 86_400_000;
  const sumSince = (fromMs: number, toMs: number) => new Map(
    (getDb().prepare("SELECT product_id, SUM(qty) AS units FROM sales WHERE sold_at >= ? AND sold_at < ? GROUP BY product_id")
      .all(new Date(fromMs).toISOString(), new Date(toMs).toISOString()) as Array<{ product_id: number; units: number }>)
      .map((r) => [r.product_id, r.units]));
  const recent = sumSince(now - 7 * day, now + 1);
  const prior = sumSince(now - 28 * day, now - 7 * day); // 3-week baseline, steadier than one week

  type Urgency = "order_today" | "order_soon" | "selling_fast";
  const alerts = shop.listProducts().flatMap((p) => {
    const r7 = (recent.get(p.id) ?? 0) / 7;
    const p7 = (prior.get(p.id) ?? 0) / 21;
    if (r7 === 0 && p7 === 0) return [];
    const trend = p7 > 0 ? r7 / p7 : r7 > 0 ? 2 : 1; // 1.5 = selling 50% faster than the 3 weeks before
    const speeding = trend >= 1.3 && r7 >= 0.5;
    // plan on the faster of the two weeks when demand is rising, the 14-day average otherwise
    const rate = speeding ? r7 : (r7 + p7 * 3) / 4; // speeding: plan on this week's pace; else the 4-week average
    if (rate <= 0) return [];
    const daysLeft = p.stock_qty / rate;
    const buffer = speeding ? 5 : 3; // safety days on top of lead time
    const window = lead + buffer;
    if (daysLeft > window) return [];
    const urgency: Urgency = daysLeft <= lead + 1 ? "order_today" : speeding ? "selling_fast" : "order_soon";
    const needUnits = Math.max(0, Math.ceil(rate * coverDays) - p.stock_qty);
    const packs = Math.max(1, Math.ceil(needUnits / p.units_per_pack));
    const runsOut = new Date(now + daysLeft * day);
    const orderBy = new Date(Math.max(now, runsOut.getTime() - (lead + 1) * day));
    const fmt = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" });
    const dLeft = Math.max(0, Math.round(daysLeft * 10) / 10);
    const leftText = dLeft < 1.5 ? "about a day" : `about ${Math.round(dLeft)} days`;
    const fasterText = trend >= 1.9 ? `, about ${Math.round(trend * 10) / 10} times as fast as usual` : `, ${Math.round((trend - 1) * 100)}% faster than usual`;
    const perDay = Math.round(rate * 10) / 10;
    const why = [
      `Selling about ${perDay} ${p.unit}${perDay === 1 ? "" : "s"} a day`,
      speeding ? fasterText : "",
      `. ${p.stock_qty} left, so it runs out in ${leftText}`,
      `, and the supplier takes ${lead} day${lead === 1 ? "" : "s"}.`,
    ].join("");
    return [{
      id: p.id, name: p.name, urgency,
      sold_per_day_last_7: Math.round(r7 * 10) / 10,
      sold_per_day_usual: Math.round(p7 * 10) / 10, // average over the 3 weeks before last week
      trend: Math.round(trend * 100) / 100,
      stock_qty: p.stock_qty,
      days_left: Math.round(daysLeft * 10) / 10,
      runs_out_around: fmt(runsOut),
      order_by: orderBy.getTime() - now < day / 2 ? "today" : fmt(orderBy),
      suggested_order: `${packs} × ${p.pack_label}`,
      suggested_order_units: packs * p.units_per_pack,
      estimated_cost: round(packs * p.units_per_pack * p.cost_price),
      profit_at_risk_per_day: round(rate * (p.sell_price - p.cost_price)),
      why,
    }];
  });
  const rank: Record<Urgency, number> = { order_today: 0, selling_fast: 1, order_soon: 2 };
  alerts.sort((a, b) => rank[a.urgency] - rank[b.urgency] || a.days_left - b.days_left);
  return {
    lead_time_days: lead,
    cover_days: coverDays,
    count: alerts.length,
    total_cost: alerts.reduce((a, x) => a + x.estimated_cost, 0),
    alerts,
  };
}

/** One-message end-of-day summary. */
export function dailyBrief() {
  const today = shop.salesSummary("today") as any;
  const yesterday = shop.salesSummary("yesterday") as any;
  const week = shop.salesSummary("this_week") as any;
  const alerts = restockAlerts();
  const pending = shop.listProposals("pending");
  const slow = shop.slowMovers(21, 3);
  const top = getDb().prepare(`
    SELECT p.name, SUM(s.qty*(s.unit_price-s.unit_cost)) AS profit FROM sales s JOIN products p ON p.id=s.product_id
    WHERE s.sold_at >= ? GROUP BY p.id ORDER BY profit DESC LIMIT 3`).all(shop.resolvePeriod("this_week").from.toISOString()) as Array<{ name: string; profit: number }>;
  return {
    shop: shop.shopName(),
    today: today.totals, yesterday: yesterday.totals, this_week: week.totals,
    top_earners_this_week: top.map((t) => ({ name: t.name, profit: round(t.profit) })),
    restock_alerts: alerts.alerts.slice(0, 6).map((a) => ({ name: a.name, urgency: a.urgency, days_left: a.days_left, order_by: a.order_by, suggested_order: a.suggested_order, why: a.why })),
    restock_alerts_total: alerts.count,
    price_changes_waiting: pending.length,
    slowest: slow.map((s) => ({ name: s.name, days_of_cover: s.days_of_cover, cash_tied_up: s.cash_tied_up })),
  };
}
