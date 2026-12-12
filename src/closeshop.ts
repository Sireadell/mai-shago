// Close shop: the owner counts what's left on the shelf for the fast movers at closing time.
// Mai Shago works out what sold since the last count (shelf before − count), records those sales at
// today's price, fixes the stock, and builds tomorrow's order, one WhatsApp message per supplier.
// This turns a 2-minute count into real sales data, instead of 4–5 taps per sale during the day.
import { getDb } from "./db.js";
import * as shop from "./shop.js";
import * as insights from "./insights.js";
import * as credit from "./credit.js";
import { naira } from "./pricing.js";

const SHEET_SIZE = 12;

/** The items to count tonight: the fastest movers, each with what's on the shelf by the books. */
export function closeShopSheet() {
  const items = shop.stockView()
    .filter((s) => s.sold_per_day > 0)
    .sort((a, b) => b.sold_per_day - a.sold_per_day)
    .slice(0, SHEET_SIZE)
    .map((s) => ({
      id: s.id, name: s.name, unit: s.unit, pack_label: s.pack_label, units_per_pack: s.units_per_pack,
      on_shelf_by_books: s.stock_qty,
      usual_per_day: s.sold_per_day,
      sell_price: s.sell_price,
    }));
  return { shop: shop.shopName(), last_close: lastClose(), items };
}

type Count = { product_id: number; counted: number };

export function closeShop(counts: Count[], actor: shop.Actor = "owner") {
  if (!Array.isArray(counts) || counts.length === 0) throw new Error("Send at least one count");
  if (counts.length > 60) throw new Error("Too many items in one count");
  const d = getDb();
  const sold: Array<{ id: number; name: string; qty: number; revenue: number; profit: number }> = [];
  const corrected: Array<{ name: string; from: number; to: number }> = [];
  const now = new Date().toISOString();
  d.transaction(() => {
    for (const c of counts) {
      const p = shop.getProduct(Number(c.product_id));
      if (!p) throw new Error(`Unknown product id ${c.product_id}`);
      const counted = Number(c.counted);
      if (!Number.isInteger(counted) || counted < 0 || counted > 100_000) throw new Error(`Bad count for ${p.name}`);
      const diff = p.stock_qty - counted;
      if (diff > 0) {
        d.prepare("INSERT INTO sales(product_id,qty,unit_price,unit_cost,sold_at) VALUES (?,?,?,?,?)")
          .run(p.id, diff, p.sell_price, p.cost_price, now);
        sold.push({ id: p.id, name: p.name, qty: diff, revenue: diff * p.sell_price, profit: diff * (p.sell_price - p.cost_price) });
      } else if (diff < 0) {
        corrected.push({ name: p.name, from: p.stock_qty, to: counted });
      }
      if (diff !== 0) d.prepare("UPDATE products SET stock_qty=?, updated_at=datetime('now') WHERE id=?").run(counted, p.id);
    }
  })();
  const totals = {
    items_counted: counts.length,
    units: sold.reduce((a, s) => a + s.qty, 0),
    revenue: sold.reduce((a, s) => a + s.revenue, 0),
    profit: sold.reduce((a, s) => a + s.profit, 0),
  };
  const detail = `Close-shop count of ${totals.items_counted} items: ${totals.units} units sold since the last count, ` +
    `${naira(totals.revenue)} sales, ${naira(totals.profit)} profit (from your count)` +
    (corrected.length ? `. More on the shelf than the books for ${corrected.map((c) => c.name).join(", ")}, so stock was set to the count.` : ".");
  shop.logEvent("close_shop", detail, actor);
  d.prepare("INSERT INTO settings(key,value) VALUES ('last_close',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .run(JSON.stringify({ at: now, ...totals }));
  return {
    from_count: totals,
    sold: sold.sort((a, b) => b.profit - a.profit),
    corrected,
    order: tomorrowsOrder(),
  };
}

function lastClose(): null | { at: string; items_counted: number; units: number; revenue: number; profit: number } {
  const row = getDb().prepare("SELECT value FROM settings WHERE key='last_close'").get() as { value: string } | undefined;
  if (!row) return null;
  try { return JSON.parse(row.value); } catch { return null; }
}

/** Cheapest supplier on record for a product, from the price lists the owner approved or received. */
function cheapestSupplier(productId: number): string | null {
  const rows = getDb().prepare(`
    SELECT b.supplier AS supplier, pp.new_unit_cost AS cost, b.created_at AS at
    FROM price_proposals pp JOIN price_batches b ON b.id = pp.batch_id
    WHERE pp.product_id = ? AND b.supplier IS NOT NULL ORDER BY b.created_at DESC`).all(productId) as Array<{ supplier: string; cost: number }>;
  const latest = new Map<string, number>();
  for (const r of rows) if (!latest.has(r.supplier)) latest.set(r.supplier, r.cost);
  let best: string | null = null, bestCost = Infinity;
  for (const [s, c] of latest) if (c < bestCost) { best = s; bestCost = c; }
  return best;
}

/** Tomorrow's order from the restock alerts, grouped by the cheapest supplier, with a WhatsApp message each. */
export function tomorrowsOrder() {
  const r = insights.restockAlerts();
  const groups = new Map<string, Array<(typeof r.alerts)[number]>>();
  for (const a of r.alerts) {
    const s = cheapestSupplier(a.id) ?? "Your usual supplier";
    if (!groups.has(s)) groups.set(s, []);
    groups.get(s)!.push(a);
  }
  const name = shop.shopName();
  const suppliers = [...groups.entries()].map(([supplier, lines]) => {
    const message = [
      `Good evening${supplier === "Your usual supplier" ? "" : " " + supplier}, this is ${name}.`,
      `Please send these tomorrow:`,
      ...lines.map((l) => `- ${l.name}: ${l.suggested_order}`),
      `Please confirm the prices and when you can deliver. Thank you.`,
    ].join("\n");
    return {
      supplier,
      lines: lines.map((l) => ({ id: l.id, name: l.name, order: l.suggested_order, estimated_cost: l.estimated_cost, urgency: l.urgency })),
      estimated_cost: lines.reduce((a, l) => a + l.estimated_cost, 0),
      message,
      // A wa.me link with no number opens WhatsApp with the message ready; the owner picks the supplier's chat.
      whatsapp_url: "https://wa.me/?text=" + encodeURIComponent(message),
    };
  }).sort((a, b) => b.estimated_cost - a.estimated_cost);
  return { lead_time_days: r.lead_time_days, item_count: r.count, total_cost: r.total_cost, suppliers };
}

/** Morning brief: yesterday's numbers, what last night's count showed, and the order to send. */
export function morningBrief() {
  const y = shop.salesSummary("yesterday") as any;
  return {
    shop: shop.shopName(),
    yesterday: y.totals,
    last_close: lastClose(),
    pending_price_changes: shop.listProposals("pending").length,
    credit: (() => { const c = credit.whoOwesMe(); return { total_owed: c.total_owed, debtor_count: c.debtor_count, overdue: c.overdue, biggest: c.debtors[0] ? { name: c.debtors[0].name, owes: c.debtors[0].owes, owing_days: c.debtors[0].owing_days } : null }; })(),
    order: tomorrowsOrder(),
  };
}
