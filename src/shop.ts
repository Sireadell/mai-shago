import { getDb } from "./db.js";
import { CATEGORY_MARGINS, type Category } from "./catalog.js";
import { marginOf, suggestSellPrice, naira } from "./pricing.js";
import { checkLine, checkFinalPrice, type Reason } from "./checker.js";
import { appendEvent } from "./db.js";

export type Product = {
  id: number; sku: string; name: string; brand: string; category: string; unit: string;
  pack_label: string; units_per_pack: number; cost_price: number; sell_price: number;
  stock_qty: number; reorder_level: number; aliases: string; updated_at: string;
};

const LAGOS_OFFSET_MS = 60 * 60 * 1000; // Africa/Lagos is UTC+1 all year

export function shopName(): string {
  const row = getDb().prepare("SELECT value FROM settings WHERE key='shop_name'").get() as { value: string } | undefined;
  return row?.value ?? "My shop";
}

export function targetMargin(category: string): number {
  const row = getDb().prepare("SELECT value FROM settings WHERE key='category_margins'").get() as { value: string } | undefined;
  const m: Record<string, number> = row ? JSON.parse(row.value) : CATEGORY_MARGINS;
  return m[category] ?? 0.15;
}

/** Days between ordering from the supplier and the stock being on the shelf. Owner can change it. */
export function leadTimeDays(): number {
  const row = getDb().prepare("SELECT value FROM settings WHERE key='lead_time_days'").get() as { value: string } | undefined;
  const n = row ? Number(row.value) : 2;
  return Number.isFinite(n) && n >= 0 ? n : 2;
}

export function setLeadTimeDays(days: number) {
  const d = Math.max(0, Math.min(30, Math.round(days)));
  getDb().prepare("INSERT OR REPLACE INTO settings(key, value) VALUES ('lead_time_days', ?)").run(String(d));
  logEvent("setting", `Supplier lead time set to ${d} day${d === 1 ? "" : "s"}`, "owner");
  return d;
}

export type Actor = "owner" | "agent" | "mcp";
export function logEvent(kind: string, detail: string, actor: Actor | "system") {
  appendEvent(getDb(), kind, detail, actor);
}

// ---------- periods ----------
export type Period = "today" | "yesterday" | "this_week" | "last_7_days" | "this_month" | "last_30_days";
export const PERIODS: Period[] = ["today", "yesterday", "this_week", "last_7_days", "this_month", "last_30_days"];

export function resolvePeriod(p: Period, now = new Date()): { from: Date; to: Date; label: string } {
  // Work in Lagos local time, then convert back to UTC instants.
  const local = new Date(now.getTime() + LAGOS_OFFSET_MS);
  const startOfLocalDay = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const toUtc = (localMs: number) => new Date(localMs - LAGOS_OFFSET_MS);
  const today0 = startOfLocalDay(local);
  switch (p) {
    case "today": return { from: toUtc(today0), to: now, label: "today" };
    case "yesterday": return { from: toUtc(today0 - 86_400_000), to: toUtc(today0), label: "yesterday" };
    case "this_week": {
      const dow = (local.getUTCDay() + 6) % 7; // Monday = 0
      return { from: toUtc(today0 - dow * 86_400_000), to: now, label: "this week (since Monday)" };
    }
    case "last_7_days": return { from: new Date(now.getTime() - 7 * 86_400_000), to: now, label: "the last 7 days" };
    case "this_month": return { from: toUtc(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1)), to: now, label: "this month" };
    case "last_30_days": return { from: new Date(now.getTime() - 30 * 86_400_000), to: now, label: "the last 30 days" };
  }
}

// ---------- matching ----------
const SIZE_RE = /^\d+(\.\d+)?(g|kg|ml|cl|l|ltr|litre|liter)$/;

export function normalize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/(\d)\s+(g|kg|ml|cl|l|ltr)\b/g, "$1$2")
    .replace(/[^a-z0-9.]+/g, " ")
    .split(" ")
    .map((t) => t.replace(/^\.+|\.+$/g, "").replace(/(ltr|litre|liter)$/, "l"))
    .filter((t) => t.length > 0 && !["x", "of", "the", "and", "per", "pcs", "pc", "ctn", "carton", "bag", "pack", "pkt", "bale", "dozen", "doz", "n", "ngn", "kwali", "katan", "buhu", "mai", "na"].includes(t));
}

function productTokens(p: Product): Set<string> {
  return new Set(normalize([p.name, p.brand, p.aliases.replaceAll("|", " ")].join(" ")));
}

export function scoreMatch(query: string, p: Product): number {
  const q = normalize(query).filter((t) => !/^\d+$/.test(t) || t.length <= 3);
  const words = q.filter((t) => !SIZE_RE.test(t) && !/^\d+$/.test(t));
  const sizes = q.filter((t) => SIZE_RE.test(t));
  if (words.length === 0) return 0;
  const pt = productTokens(p);
  const pSizes = [...pt].filter((x) => SIZE_RE.test(x));
  let hit = 0;
  for (const t of words) {
    if (pt.has(t)) hit += 1;
    else if (t.length > 3 && [...pt].some((x) => x.length > 3 && (x.startsWith(t) || t.startsWith(x)))) hit += 0.5;
  }
  const wordScore = hit / words.length;
  if (wordScore <= 0.5) return 0; // most of the name has to match, not just the brand
  let sizeScore = 0;
  for (const s of sizes) {
    if (pt.has(s)) sizeScore += 0.2;
    else if (pSizes.length > 0) sizeScore -= 0.5; // a clashing size is a strong "no"
  }
  return wordScore + sizeScore;
}

export function findProducts(query: string, limit = 5): Array<Product & { score: number }> {
  const all = getDb().prepare("SELECT * FROM products").all() as Product[];
  return all
    .map((p) => ({ ...p, score: scoreMatch(query, p) }))
    .filter((p) => p.score > 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function getProduct(id: number): Product | undefined {
  return getDb().prepare("SELECT * FROM products WHERE id=?").get(id) as Product | undefined;
}

export function listProducts(): Product[] {
  return getDb().prepare("SELECT * FROM products ORDER BY category, name").all() as Product[];
}

// ---------- sales & stock ----------
function velocityMap(days = 14): Map<number, number> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const rows = getDb()
    .prepare("SELECT product_id, SUM(qty) AS units FROM sales WHERE sold_at >= ? GROUP BY product_id")
    .all(since) as Array<{ product_id: number; units: number }>;
  return new Map(rows.map((r) => [r.product_id, r.units / days]));
}

export function stockView() {
  const v = velocityMap(14);
  return listProducts().map((p) => {
    const perDay = v.get(p.id) ?? 0;
    const daysCover = perDay > 0 ? p.stock_qty / perDay : null;
    return {
      id: p.id, name: p.name, category: p.category, unit: p.unit, pack_label: p.pack_label,
      units_per_pack: p.units_per_pack, stock_qty: p.stock_qty, reorder_level: p.reorder_level,
      cost_price: p.cost_price, sell_price: p.sell_price,
      margin: marginOf(p.sell_price, p.cost_price), target_margin: targetMargin(p.category),
      sold_per_day: Math.round(perDay * 10) / 10,
      days_of_cover: daysCover === null ? null : Math.round(daysCover * 10) / 10,
      low: p.stock_qty <= p.reorder_level || (daysCover !== null && daysCover < 4),
    };
  });
}

export function lowStock(coverDays = 14) {
  return stockView()
    .filter((s) => s.low)
    .map((s) => {
      const needUnits = Math.max(0, Math.ceil(s.sold_per_day * coverDays) - s.stock_qty);
      const packs = Math.max(1, Math.ceil(needUnits / s.units_per_pack));
      return {
        id: s.id, name: s.name, stock_qty: s.stock_qty, reorder_level: s.reorder_level,
        sold_per_day: s.sold_per_day, days_of_cover: s.days_of_cover,
        suggested_order: `${packs} × ${s.pack_label}`,
        suggested_order_units: packs * s.units_per_pack,
        estimated_cost: packs * s.units_per_pack * s.cost_price,
      };
    })
    .sort((a, b) => (a.days_of_cover ?? 0) - (b.days_of_cover ?? 0));
}

export function slowMovers(days = 21, limit = 8) {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const rows = getDb().prepare(`
    SELECT p.id, p.name, p.stock_qty, p.cost_price, p.sell_price, COALESCE(SUM(s.qty),0) AS units_sold, MAX(s.sold_at) AS last_sold
    FROM products p LEFT JOIN sales s ON s.product_id = p.id AND s.sold_at >= ?
    GROUP BY p.id`).all(since) as Array<{ id: number; name: string; stock_qty: number; cost_price: number; sell_price: number; units_sold: number; last_sold: string | null }>;
  return rows
    .map((r) => {
      const perDay = r.units_sold / days;
      return {
        id: r.id, name: r.name, units_sold: r.units_sold, period_days: days, stock_qty: r.stock_qty,
        days_of_cover: perDay > 0 ? Math.round(r.stock_qty / perDay) : null,
        cash_tied_up: Math.round(r.stock_qty * r.cost_price),
        last_sold: r.last_sold,
      };
    })
    .filter((r) => r.stock_qty > 0)
    .sort((a, b) => (b.days_of_cover ?? 9999) - (a.days_of_cover ?? 9999))
    .slice(0, limit);
}

export function salesSummary(period: Period, productQuery?: string) {
  const { from, to, label } = resolvePeriod(period);
  let productFilter: Product[] | null = null;
  if (productQuery && productQuery.trim()) {
    const matches = findProducts(productQuery, 10);
    if (matches.length === 0) return { period: label, error: `No product matches "${productQuery}"` };
    const best = matches[0].score;
    productFilter = matches.filter((m) => m.score >= best - 0.15);
  }
  const ids = productFilter?.map((p) => p.id);
  const rows = getDb().prepare(`
    SELECT p.id, p.name, SUM(s.qty) AS units, SUM(s.qty*s.unit_price) AS revenue, SUM(s.qty*s.unit_cost) AS cost
    FROM sales s JOIN products p ON p.id = s.product_id
    WHERE s.sold_at >= ? AND s.sold_at < ? ${ids ? `AND p.id IN (${ids.map(() => "?").join(",")})` : ""}
    GROUP BY p.id ORDER BY (SUM(s.qty*s.unit_price) - SUM(s.qty*s.unit_cost)) DESC`)
    .all(from.toISOString(), to.toISOString(), ...(ids ?? [])) as Array<{ id: number; name: string; units: number; revenue: number; cost: number }>;
  const items = rows.map((r) => ({ ...r, profit: r.revenue - r.cost, margin: marginOf(r.revenue, r.cost) }));
  const total = items.reduce((a, r) => ({ units: a.units + r.units, revenue: a.revenue + r.revenue, cost: a.cost + r.cost }), { units: 0, revenue: 0, cost: 0 });
  return {
    period: label,
    from: from.toISOString(),
    to: to.toISOString(),
    products_matched: productFilter?.map((p) => p.name),
    totals: { ...total, profit: total.revenue - total.cost, margin: marginOf(total.revenue, total.cost) },
    top_items: items.slice(0, productFilter ? 10 : 8),
    item_count: items.length,
  };
}

// Caps so a typo (or a hostile caller) can't record a ₦180bn sale.
export const MAX_SALE_QTY = 500;
export const MAX_RESTOCK_QTY = 5000;

export function recordSale(items: Array<{ product_id: number; qty: number }>, actor: Actor) {
  const d = getDb();
  const out: Array<{ name: string; qty: number; total: number; stock_left: number }> = [];
  d.transaction(() => {
    for (const it of items) {
      const p = getProduct(it.product_id);
      if (!p) throw new Error(`Unknown product id ${it.product_id}`);
      if (!Number.isInteger(it.qty) || it.qty <= 0) throw new Error(`Bad quantity for ${p.name}`);
      if (it.qty > MAX_SALE_QTY) throw new Error(`${it.qty} ${p.unit} of ${p.name} in one sale looks like a typo (most is ${MAX_SALE_QTY}).`);
      d.prepare("INSERT INTO sales(product_id,qty,unit_price,unit_cost,sold_at) VALUES (?,?,?,?,?)")
        .run(p.id, it.qty, p.sell_price, p.cost_price, new Date().toISOString());
      d.prepare("UPDATE products SET stock_qty = MAX(0, stock_qty - ?), updated_at=datetime('now') WHERE id=?").run(it.qty, p.id);
      out.push({ name: p.name, qty: it.qty, total: it.qty * p.sell_price, stock_left: Math.max(0, p.stock_qty - it.qty) });
    }
  })();
  logEvent("sale", out.map((o) => `${o.qty} × ${o.name}`).join(", "), actor);
  return { recorded: out, total: out.reduce((a, o) => a + o.total, 0) };
}

export function recordRestock(productId: number, units: number, unitCost: number | undefined, actor: Actor) {
  const p = getProduct(productId);
  if (!p) throw new Error(`Unknown product id ${productId}`);
  if (!Number.isInteger(units) || units <= 0) throw new Error("Units must be a positive whole number");
  if (units > MAX_RESTOCK_QTY) throw new Error(`${units} ${p.unit} of ${p.name} in one delivery looks like a typo (most is ${MAX_RESTOCK_QTY}).`);
  if (unitCost !== undefined && (!Number.isFinite(unitCost) || unitCost <= 0)) throw new Error("Unit cost must be a real price");
  const cost = unitCost ?? p.cost_price;
  const d = getDb();
  d.transaction(() => {
    d.prepare("INSERT INTO restocks(product_id, qty, unit_cost) VALUES (?,?,?)").run(p.id, units, cost);
    d.prepare("UPDATE products SET stock_qty = stock_qty + ?, updated_at=datetime('now') WHERE id=?").run(units, p.id);
  })();
  logEvent("restock", `+${units} ${p.unit} ${p.name}`, actor);
  // Note: cost changes go through price proposals, so the owner sees them first.
  return { name: p.name, added: units, stock_now: p.stock_qty + units };
}

// ---------- price lists → proposals ----------
export type ExtractedItem = {
  supplier_item: string;
  pack_description?: string | null;
  units_per_pack?: number | null;
  pack_price?: number | null;
  unit_price?: number | null;
  matched_product_id?: number | null;
  match_confidence?: "high" | "medium" | "low" | null;
};

export type Proposal = {
  id: number; batch_id: number; product_id: number | null; product_name: string | null; supplier_item: string;
  pack_label: string | null; units_per_pack: number | null; pack_price: number | null;
  new_unit_cost: number; old_unit_cost: number | null; old_sell: number | null; target_margin: number;
  suggested_sell: number; margin_at_old_price: number | null; flags: string[]; match_note: string | null;
  status: string; final_sell: number | null; decided_at: string | null;
  check_verdict: "pass" | "warn" | "block"; check_reasons: Reason[];
};

function resolveUnitCost(item: ExtractedItem, p: Product | undefined): { cost: number; units: number | null; note?: string } | null {
  if (item.unit_price && item.unit_price > 0) return { cost: item.unit_price, units: item.units_per_pack ?? p?.units_per_pack ?? null };
  const price = item.pack_price;
  if (!price || price <= 0) return null;
  if (item.units_per_pack && item.units_per_pack > 0) return { cost: price / item.units_per_pack, units: item.units_per_pack };
  if (!p) return { cost: price, units: null, note: "No pack size given; treated as a single-unit price" };
  // No pack size on the list: decide whether the price is per unit or per supplier pack,
  // by which reading lands closer to what we paid last time.
  const asUnit = price, asPack = price / p.units_per_pack;
  const dist = (x: number) => Math.abs(Math.log(x / p.cost_price));
  if (p.units_per_pack > 1 && dist(asPack) < dist(asUnit))
    return { cost: asPack, units: p.units_per_pack, note: `Read as the price of a ${p.pack_label}` };
  return { cost: asUnit, units: 1, note: "Read as a per-unit price" };
}

export function createPriceBatch(items: ExtractedItem[], opts: { source: "text" | "image"; raw_text?: string; supplier?: string; extracted_by: string; actor: Actor }) {
  const d = getDb();
  const all = listProducts();
  const proposals: number[] = [];
  const skipped: string[] = [];
  d.transaction(() => {
    const { lastInsertRowid } = d.prepare("INSERT INTO price_batches(supplier, source, raw_text, extracted_by) VALUES (?,?,?,?)")
      .run(opts.supplier ?? null, opts.source, opts.raw_text ?? null, opts.extracted_by);
    const batchId = Number(lastInsertRowid);
    type Line = { item: ExtractedItem; p?: Product; uc: { cost: number; units: number | null; note?: string }; matchNote: string | null };
    const lines: Line[] = [];
    for (const item of items) {
      let p: Product | undefined;
      let matchNote: string | null = null;
      if (item.matched_product_id && all.some((x) => x.id === item.matched_product_id)) {
        p = all.find((x) => x.id === item.matched_product_id);
        if (item.match_confidence && item.match_confidence !== "high") matchNote = `Match confidence: ${item.match_confidence}`;
      } else {
        const m = findProducts(item.supplier_item, 2);
        if (m[0] && m[0].score >= 0.75 && (!m[1] || m[0].score - m[1].score >= 0.2)) p = m[0];
        else if (m[0] && m[0].score >= 0.6) { p = m[0]; matchNote = `Best guess: ${m[0].name}`; }
      }
      const uc = resolveUnitCost(item, p);
      if (!uc) { skipped.push(item.supplier_item); continue; }
      lines.push({ item, p, uc, matchNote });
    }
    for (const { item, p, uc, matchNote: note } of lines) {
      let matchNote = note;
      const flags: string[] = [];
      let target = 0.15, suggested = 0, marginOld: number | null = null;
      if (p) {
        target = targetMargin(p.category);
        suggested = suggestSellPrice(uc.cost, target);
        marginOld = marginOf(p.sell_price, uc.cost);
        const change = (uc.cost - p.cost_price) / p.cost_price;
        if (change > 0.005) flags.push(`cost_up_${Math.round(change * 100)}%`);
        if (change < -0.005) flags.push(`cost_down_${Math.round(-change * 100)}%`);
        if (change > 0.15) flags.push("big_jump");
        if (uc.cost >= p.sell_price) flags.push("loss_at_current_price");
        else if (marginOld < target) flags.push("below_target_margin");
        if (Math.abs(change) > 0.6) flags.push("check_pack_size");
        if (suggested === p.sell_price) flags.push("no_change_needed");
      } else {
        flags.push("not_in_catalogue");
        suggested = suggestSellPrice(uc.cost, target);
      }
      if (uc.note) matchNote = [matchNote, uc.note].filter(Boolean).join(". ");
      const check = checkLine({
        supplier_item: item.supplier_item, pack_price: item.pack_price, unit_price: item.unit_price,
        units_per_pack: item.units_per_pack, new_unit_cost: uc.cost, suggested_sell: suggested,
        product: p ?? null, history: p ? supplierCostHistory(p.id) : [],
        duplicateCosts: p ? lines.filter((l) => l.p?.id === p.id && l.item !== item).map((l) => l.uc.cost) : [],
      });
      const r = d.prepare(`INSERT INTO price_proposals(batch_id, product_id, supplier_item, pack_label, units_per_pack, pack_price, new_unit_cost,
          old_unit_cost, old_sell, target_margin, suggested_sell, margin_at_old_price, flags, match_note, status, check_verdict, check_reasons)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        batchId, p?.id ?? null, item.supplier_item, item.pack_description ?? p?.pack_label ?? null, uc.units,
        item.pack_price ?? null, Math.round(uc.cost * 100) / 100, p?.cost_price ?? null, p?.sell_price ?? null,
        target, suggested, marginOld, flags.join(","), matchNote, p ? "pending" : "unmatched", check.verdict, JSON.stringify(check.reasons));
      proposals.push(Number(r.lastInsertRowid));
    }
  })();
  const made = proposals.map(getProposal).filter(Boolean) as Proposal[];
  const held = made.filter((x) => x.check_verdict === "block").length;
  logEvent("price_list", `Read ${items.length} lines from a ${opts.source} price list via ${opts.extracted_by}; ${proposals.length} proposals waiting for approval${held ? `, ${held} held by the price checker` : ""}`, opts.actor);
  return { proposals: made, skipped };
}

/** Past approved supplier unit costs for one product (the shop's own quote history). */
export function supplierCostHistory(productId: number): number[] {
  return (getDb().prepare("SELECT new_unit_cost FROM price_proposals WHERE product_id=? AND status='approved' ORDER BY id DESC LIMIT 20")
    .all(productId) as Array<{ new_unit_cost: number }>).map((r) => r.new_unit_cost);
}

/** Runs a price list through matching and the checker without saving anything (for the "try to sneak one through" box). */
export function dryRunCheck(items: ExtractedItem[]) {
  const all = listProducts();
  return items.map((item) => {
    let p: Product | undefined = item.matched_product_id ? all.find((x) => x.id === item.matched_product_id) : undefined;
    if (!p) { const m = findProducts(item.supplier_item, 2); if (m[0] && m[0].score >= 0.6) p = m[0]; }
    const uc = resolveUnitCost(item, p);
    if (!uc) return { supplier_item: item.supplier_item, product: p?.name ?? null, verdict: "block" as const, reasons: [{ code: "no_price", level: "block" as const, text: "No price found on this line." }] };
    const suggested = suggestSellPrice(uc.cost, p ? targetMargin(p.category) : 0.15);
    const others = items.filter((o) => o !== item).map((o) => {
      const op = o.matched_product_id ? all.find((x) => x.id === o.matched_product_id) : findProducts(o.supplier_item, 1)[0];
      return op && p && op.id === p.id ? resolveUnitCost(o, op)?.cost : undefined;
    }).filter((c): c is number => c !== undefined);
    const v = checkLine({ supplier_item: item.supplier_item, pack_price: item.pack_price, unit_price: item.unit_price, units_per_pack: item.units_per_pack,
      new_unit_cost: uc.cost, suggested_sell: suggested, product: p ?? null, history: p ? supplierCostHistory(p.id) : [], duplicateCosts: others });
    return { supplier_item: item.supplier_item, product: p?.name ?? null, unit_cost: Math.round(uc.cost * 100) / 100, current_cost: p?.cost_price ?? null,
      current_price: p?.sell_price ?? null, suggested_price: suggested, ...v };
  });
}

function rowToProposal(r: any): Proposal {
  return { ...r, flags: r.flags ? String(r.flags).split(",").filter(Boolean) : [],
    check_verdict: r.check_verdict ?? "pass", check_reasons: r.check_reasons ? JSON.parse(r.check_reasons) : [] };
}

export function getProposal(id: number): Proposal | undefined {
  const r = getDb().prepare(`SELECT pp.*, p.name AS product_name FROM price_proposals pp LEFT JOIN products p ON p.id = pp.product_id WHERE pp.id=?`).get(id);
  return r ? rowToProposal(r) : undefined;
}

export function listProposals(status: "pending" | "decided" | "all" = "pending"): Proposal[] {
  // Seeded supplier history is for price comparison only; keep it out of the approvals screen.
  const where = status === "pending" ? "WHERE pp.status IN ('pending','unmatched')" : status === "decided" ? "WHERE pp.status IN ('approved','rejected','dismissed') AND b.extracted_by NOT IN ('seed','price_keeper')" : "";
  return (getDb().prepare(`SELECT pp.*, p.name AS product_name FROM price_proposals pp LEFT JOIN products p ON p.id = pp.product_id
    JOIN price_batches b ON b.id = pp.batch_id ${where} ORDER BY pp.id DESC LIMIT 200`).all() as any[]).map(rowToProposal);
}

// Only the owner (via the app's Approve button / API) can call this. The agent has no tool for it.
// Holds where the cost itself looks wrong. An override must not write that cost into the books.
export const COST_SUSPECT = ["bad_number", "pack_math", "cost_way_off", "conflicting_duplicate"];

export function decideProposal(id: number, decision: "approve" | "reject", finalSell?: number, override = false) {
  const d = getDb();
  const pp = getProposal(id);
  if (!pp) throw new Error("Proposal not found");
  if (pp.status !== "pending" && pp.status !== "unmatched") throw new Error(`Already ${pp.status}`);
  if (decision === "reject" || !pp.product_id) {
    d.prepare("UPDATE price_proposals SET status=?, decided_at=datetime('now') WHERE id=?").run(pp.product_id ? "rejected" : "dismissed", id);
    logEvent("price_rejected", `${pp.product_name ?? pp.supplier_item}: kept as is`, "owner");
    return getProposal(id)!;
  }
  // No price sent means "use the suggestion". A blank, 0 or junk price is refused, never silently swapped.
  const sell = finalSell === undefined || finalSell === null ? pp.suggested_sell : finalSell;
  if (!Number.isFinite(sell) || sell <= 0) throw new Error("Type a real price above ₦0, or tap Keep.");
  const product = getProduct(pp.product_id)!;
  // A newer price for this item was approved after this list was read: approving this one would roll it back.
  if (pp.old_unit_cost !== null && (product.cost_price !== pp.old_unit_cost || (pp.old_sell !== null && product.sell_price !== pp.old_sell)))
    throw new Error(`${product.name} changed since this list was read (now cost ${naira(product.cost_price)}, price ${naira(product.sell_price)}). Keep this line and read the list again.`);
  // Hard ceiling, override or not: a typo like 99999999 never reaches the shelf.
  if (sell > Math.max(pp.suggested_sell, pp.new_unit_cost) * 10)
    throw new Error(`${naira(sell)} is more than ten times the suggested ${naira(pp.suggested_sell)}. That looks like a typo, so even an override can't approve it.`);
  // The price checker's holds and the price the owner typed are checked here, in code, on every approval.
  if (!override) {
    if (pp.check_verdict === "block")
      throw Object.assign(new Error(`The price checker held this: ${pp.check_reasons.filter((r) => r.level === "block").map((r) => r.text).join(" ")}`), { needs_override: true });
    const bad = checkFinalPrice(sell, pp.new_unit_cost, pp.suggested_sell);
    if (bad?.code === "price_below_cost" || bad?.code === "bad_number") throw new Error(bad.text);
    if (bad) throw Object.assign(new Error(bad.text), { needs_override: true });
  } else {
    // An override can skip the checker's warnings, but never save a cost the checker thinks is misread,
    // and never sell below what the item really costs (the new cost or the cost already on the books).
    const costSuspect = pp.check_reasons.filter((r) => r.level === "block" && COST_SUSPECT.includes(r.code));
    if (costSuspect.length)
      throw new Error(`Even an override can't save a cost the price checker thinks is misread: ${costSuspect.map((r) => r.text).join(" ")} Keep the old price and read the list again.`);
    const floor = Math.max(pp.new_unit_cost, product.cost_price);
    if (sell <= floor) throw new Error(`${naira(sell)} is not above the cost of ${naira(floor)}, so every sale loses money. Even an override can't approve a price below cost.`);
  }
  d.transaction(() => {
    d.prepare("UPDATE products SET cost_price=?, sell_price=?, updated_at=datetime('now') WHERE id=?").run(pp.new_unit_cost, sell, pp.product_id);
    d.prepare("UPDATE price_proposals SET status='approved', final_sell=?, decided_at=datetime('now') WHERE id=?").run(sell, id);
  })();
  logEvent("price_approved", `${pp.product_name}: cost ₦${pp.old_unit_cost} → ₦${pp.new_unit_cost}, price ₦${pp.old_sell} → ₦${sell}${override ? " (approved over a price checker warning)" : ""}`, "owner");
  return getProposal(id)!;
}

export function recentEvents(limit = 30) {
  return getDb().prepare("SELECT * FROM events ORDER BY id DESC LIMIT ?").all(limit);
}

export function catalogForPrompt(): string {
  return listProducts().map((p) => `${p.id} | ${p.name} | sold as ${p.pack_label} | last cost ₦${p.cost_price}/${p.unit}`).join("\n");
}

export type { Category };
