// Offline mode: used when no Anthropic credential is set, so the demo and tests still work.
// It handles plain-text price lists and the common questions with simple rules.
import * as shop from "./shop.js";
import { naira, pct } from "./pricing.js";
import * as insights from "./insights.js";
import type { AgentReply, ImageInput, TraceStep } from "./agent.js";

// kwali / katan = carton and buhu = bag in Hausa
const PACK_WORDS = /\b(ctn|carton|bag|bale|pack|pkt|dozen|doz|crate|case|kwali|katan|buhu)\b/i;

export function parsePriceText(text: string): shop.ExtractedItem[] {
  const out: shop.ExtractedItem[] = [];
  for (const raw of text.split(/\r?\n/)) {
    // "was 17,280 now 18,000" / "from X to Y": keep only the new price
    const line = raw.trim().replace(/\b(?:was|from|old)\s*(?:₦|n)?\s?[\d,.]+k?\s*(?:now|to|new)\b/gi, " ");
    if (!line.trim()) continue;
    // price = last number in the line, allowing 11,200 / 11200 / 11.2k / N11,200
    const nums = [...line.matchAll(/(?:₦|n|ngn)?\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s?(k)?\b/gi)];
    const last = nums.at(-1);
    if (!last) continue;
    let price = parseFloat(last[1].replace(/,/g, ""));
    if (last[2]) price *= 1000;
    if (price < 50) continue;
    const before = line.slice(0, last.index).trim();
    const unitsM = before.match(/(?:x\s?|\(|of\s|\/)(\d{1,3})\)?(?!\s?(?:g|kg|ml|cl|l)\b)/i) ?? before.match(/\b(\d{1,3})\s?(?:pcs|pieces|pc)\b/i)
      ?? before.match(/\b(?:ctn|carton|kwali|katan|crate|pack)\s+(\d{1,3})(?!\s?(?:g|kg|ml|cl|l)\b)\b/i);
    const units = unitsM ? parseInt(unitsM[1], 10) : null;
    const name = before.replace(/(?:x\s?|\(|of\s|\/)\d{1,3}\)?/gi, " ").replace(/\b(ctn|carton|kwali|katan|crate|pack)\s+\d{1,3}\b(?!\s?(?:g|kg|ml|cl|l)\b)/gi, "$1 ").replace(/[-=:@#*•]+/g, " ").replace(/\s+/g, " ").trim();
    if (!name || !/[a-z]/i.test(name)) continue;
    const isPack = units !== null || PACK_WORDS.test(before);
    out.push({
      supplier_item: name,
      pack_description: units ? `pack of ${units}` : PACK_WORDS.test(before) ? before.match(PACK_WORDS)![0] : null,
      units_per_pack: units,
      pack_price: isPack || units === null ? price : null,
      unit_price: null,
      matched_product_id: null,
      match_confidence: null,
    });
  }
  return out;
}


// "sold 3 indomie, 2 milo" / "I don sell 2 peak" / "na sayar 4 maggi": record sales without the AI.
const SOLD_WORDS = /^\s*(?:i\s+)?(?:just\s+)?(?:sold|sell|don\s+sell|na\s+sayar|sayar)\b/i;
const PACK_SALE = /\b(ctn|carton|cartons|kwali|katan|pack|packs|pkt|crate|crates|dozen|doz)\b/i;
export function parseSaleText(text: string): { items: Array<{ product_id: number; qty: number; name: string }>; unknown: string[]; unclear: Array<{ said: string; options: string[] }> } {
  const body = text.replace(SOLD_WORDS, "");
  const items: Array<{ product_id: number; qty: number; name: string }> = [], unknown: string[] = [];
  const unclear: Array<{ said: string; options: string[] }> = [];
  for (const raw of body.split(/,|\n|;|\band\b|\bda\b/i)) {
    const part = raw.trim();
    if (!part) continue;
    const lead = part.match(/^(\d{1,4})\s*(?:x\s*)?(.+)$/i);   // "3 indomie"
    const tail = part.match(/^(.+?)\s*(?:x\s*)?(\d{1,4})$/i);   // "indomie 3" / "indomie x3"
    if (!lead && !tail) { unknown.push(part); continue; }
    let qty = Number(lead ? lead[1] : tail![2]);
    let name = lead ? lead[2] : tail![1];
    const packs = PACK_SALE.test(name);
    name = name.replace(PACK_SALE, " ").replace(/\b(of|pieces?|pcs?|units?)\b/gi, " ").replace(/\s+/g, " ").trim();
    const hits = name ? shop.findProducts(name, 3) : [];
    const hit = hits[0];
    if (!hit || !qty) { unknown.push(part); continue; }
    // "peak" could be the tin or the sachet: ask rather than guess
    const close = hits.filter((h) => h.score >= hit.score * 0.92);
    if (close.length > 1) { unclear.push({ said: part, options: close.map((h) => h.name) }); continue; }
    items.push({ product_id: hit.id, qty: packs ? qty * hit.units_per_pack : qty, name: hit.name });
  }
  return { items, unknown, unclear };
}

/** A clear "sold ..." message is recorded by plain code, even when the AI is on: it's exact and saves AI quota. */
export function quickSaleReply(text: string): AgentReply | null {
  if (!SOLD_WORDS.test(text)) return null;
  const { items, unknown, unclear } = parseSaleText(text);
  if (!items.length || unknown.length || unclear.length) return null; // anything unclear goes to the AI
  const r = shop.recordSale(items.map(({ product_id, qty }) => ({ product_id, qty })), "owner");
  return {
    text: `Recorded ${r.recorded.map((x) => `${x.qty} × ${x.name}`).join(", ")}, ${naira(r.total)} in all.`,
    trace: [{ tool: "record_sale", input: { items: items.length }, ok: true, summary: naira(r.total) }],
    mode: "offline", proposals_created: 0,
  };
}

const PERIOD_WORDS: Array<[RegExp, shop.Period]> = [
  [/\btoday\b/i, "today"], [/\byesterday\b/i, "yesterday"], [/this week/i, "this_week"],
  [/last (7|seven) days|past week|last week/i, "last_7_days"], [/this month/i, "this_month"], [/30 days|last month/i, "last_30_days"],
];

export function offlineReply(text: string, image?: ImageInput): AgentReply {
  const trace: TraceStep[] = [];
  const reply = (t: string, proposals = 0): AgentReply => ({ text: t, trace, mode: "offline", proposals_created: proposals });
  const q = text.toLowerCase();

  if (image) return reply("Reading photos needs the Claude connection, which isn't set up on this server. Paste the price list as text and I'll read it.");

  if (SOLD_WORDS.test(text)) {
    const { items, unknown, unclear } = parseSaleText(text);
    if (unclear.length) return reply("Nothing recorded yet. Which one did you mean?\n" + unclear.map((u) => `- "${u.said}": ${u.options.join(" or ")}`).join("\n"));
    if (!items.length) return reply("I couldn't match those to your products. Try: sold 3 indomie, 2 milo");
    const r = shop.recordSale(items.map(({ product_id, qty }) => ({ product_id, qty })), "owner");
    trace.push({ tool: "record_sale", input: { items: items.length }, ok: true, summary: naira(r.total) });
    return reply(`Recorded ${r.recorded.map((x) => `${x.qty} × ${x.name}`).join(", ")}, ${naira(r.total)} in all.` +
      (unknown.length ? ` I couldn't match: ${unknown.join(", ")}.` : "") +
      "\nAt closing, \"Close shop\" counts the shelf and catches the sales you didn't type.");
  }

  const priced = text.split(/\r?\n/).filter((l) => /[a-z].*\d{2,}/i.test(l));
  if (priced.length >= 2 || /price ?list/i.test(q)) {
    const items = parsePriceText(text);
    if (items.length === 0) return reply("I couldn't find any prices in that. Send one item per line, like: Indomie 70g ctn 11,200");
    const r = shop.createPriceBatch(items, { source: "text", raw_text: text, extracted_by: "offline-parser", actor: "agent" });
    trace.push({ tool: "propose_price_updates", input: { items: items.length }, ok: true, summary: `${r.proposals.length} proposals` });
    const lines = r.proposals.slice(0, 8).map((p) =>
      p.product_name
        ? `- ${p.product_name}: cost ${naira(p.old_unit_cost ?? 0)} → ${naira(p.new_unit_cost)}, suggest ${naira(p.suggested_sell)} (now ${naira(p.old_sell ?? 0)})${p.flags.includes("loss_at_current_price") ? " ⚠️ selling at a loss now" : ""}`
        : `- ${p.supplier_item}: not in your catalogue`);
    return reply(`I read ${items.length} items and made ${r.proposals.length} price suggestions. Nothing changes until you approve them.\n${lines.join("\n")}`, r.proposals.length);
  }

  const money = q.match(/(?:₦|n|ngn)?\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s?(k|m)?\b/);
  if (money && /buy|restock|order|budget|spend|get|have|wetin/.test(q)) {
    let budget = parseFloat(money[1].replace(/,/g, ""));
    if (money[2] === "k") budget *= 1000;
    if (money[2] === "m") budget *= 1_000_000;
    if (budget >= 1000) {
      const plan = insights.planRestock(budget);
      trace.push({ tool: "plan_restock", input: { budget }, ok: true, summary: `${plan.lines.length} lines, ${naira(plan.total_cost)}` });
      if (!plan.lines.length) return reply(`${naira(budget)} isn't enough for a full pack of anything that's selling. The cheapest useful pack is more than that.`);
      return reply(`With ${naira(budget)}, buy this (${naira(plan.total_cost)}, ${naira(plan.left_over)} left):\n` +
        plan.lines.map((l) => `- ${l.name}: ${l.packs} × ${l.pack_label} (${naira(l.cost)}), ${l.why}`).join("\n") +
        `\nExpected profit over 2 weeks: about ${naira(plan.expected_profit)}.` +
        (plan.still_short.length ? `\nStill short after this: ${plan.still_short.join(", ")}.` : ""));
    }
  }

  if (/cheap|supplier|gone up|increase|inflation|price history/.test(q)) {
    const name = q.replace(/\?/g, " ").replace(/\b(who|which|supplier|suppliers|sells?|is|the|cheapest|cheaper|cheap|for|has|have|gone|up|how|much|did|price|prices|history|increase|inflation|of|on|my)\b/g, " ").replace(/\s+/g, " ").trim();
    if (name) {
      const r = insights.supplierPrices(name) as any;
      trace.push({ tool: "supplier_prices", input: { product: name }, ok: !r.error, summary: r.error ?? r.cheapest_now?.supplier ?? "no quotes" });
      if (r.error) return reply(`I couldn't find "${name}" in your products.`);
      if (!r.by_supplier.length) return reply(`No supplier quotes saved for ${r.product} yet.`);
      const ch = r.cost_change_since_first_quote;
      return reply(`${r.product}: cheapest now is ${r.cheapest_now.supplier} at ${naira(r.cheapest_now.unit_cost)} a unit.\n` +
        r.by_supplier.map((x: any) => `- ${x.supplier}: ${naira(x.unit_cost)} (${x.quoted_at.slice(0, 10)})`).join("\n") +
        (ch ? `\nCost is up ${pct(ch.change)} since ${ch.since.slice(0, 10)}.` : ""));
    }
  }

  if (/brief|summary|how (was|did) (today|the day)|close of day|end of day/.test(q)) {
    const b = insights.dailyBrief();
    trace.push({ tool: "daily_brief", input: {}, ok: true, summary: naira(b.today.profit) });
    return reply(`Today: ${naira(b.today.revenue)} sales, ${naira(b.today.profit)} profit (yesterday ${naira(b.yesterday.profit)}).\n` +
      `This week so far: ${naira(b.this_week.profit)} profit. Top: ${b.top_earners_this_week.map((t) => t.name).join(", ")}.\n` +
      (b.restock_alerts.length ? `Reorder soon: ${b.restock_alerts.map((l) => `${l.name} (${l.days_left} days left)`).join(", ")}.\n` : "") +
      (b.price_changes_waiting ? `${b.price_changes_waiting} price changes wait for you.` : "No price changes waiting."));
  }

  if (/slow|not moving|not selling|dead stock/.test(q)) {
    const s = shop.slowMovers();
    trace.push({ tool: "slow_movers", input: {}, ok: true, summary: `${s.length} items` });
    return reply("Slowest items (last 3 weeks):\n" + s.slice(0, 5).map((x) => `- ${x.name}: ${x.units_sold} sold, ${x.stock_qty} on shelf, ${naira(x.cash_tied_up)} tied up`).join("\n"));
  }

  if (/low|finish|run(ning)? out|reorder|restock|alert|selling (fast|well)|what (should|to) (i )?(buy|order)/.test(q)) {
    const lead = q.match(/(?:supplier|delivery|lead time)[^0-9]{0,20}(\d{1,2})\s*days?/);
    const r = insights.restockAlerts(lead ? { leadTimeDays: Number(lead[1]) } : {});
    trace.push({ tool: "restock_alerts", input: { lead_time_days: lead ? Number(lead[1]) : null }, ok: true, summary: `${r.count} alerts` });
    if (r.count === 0) return reply(`Nothing needs reordering yet. Everything has more than ${r.lead_time_days + 3} days of stock at the current pace.`);
    const label = { order_today: "Order today", selling_fast: "Selling fast", order_soon: "Order soon" } as const;
    return reply(`${r.count} items to reorder (about ${naira(r.total_cost)}), supplier lead time ${r.lead_time_days} days:\n` +
      r.alerts.slice(0, 8).map((a) => `- ${label[a.urgency]}: ${a.name}. ${a.stock_qty} left, ${a.days_left < 1.5 ? "about a day" : `about ${Math.round(a.days_left)} days`}. Order ${a.suggested_order} by ${a.order_by}.`).join("\n"));
  }

  if (/profit|sales|sold|revenue|made|gain|how (did|was)/.test(q)) {
    const period = PERIOD_WORDS.find(([re]) => re.test(q))?.[1] ?? "this_week";
    const productWords = q
      .replace(/\?/g, " ")
      .replace(/\b(what'?s|what|is|my|profit|profits|sales|sold|revenue|made|make|gain|how|much|did|was|we|i|do|on|for|of|from|the|this|last|week|month|today|yesterday|days?|7|30|in|me|wetin|dey)\b/g, " ")
      .replace(/\s+/g, " ").trim();
    const r = shop.salesSummary(period, productWords || undefined) as any;
    trace.push({ tool: "sales_summary", input: { period, product: productWords || null }, ok: !r.error, summary: r.error ?? naira(r.totals.profit) });
    if (r.error) return reply(`I couldn't find "${productWords}" in your products.`);
    const what = r.products_matched ? r.products_matched.join(" + ") : "the whole shop";
    return reply(`${what}, ${r.period}: sold ${r.totals.units} units for ${naira(r.totals.revenue)}. Profit ${naira(r.totals.profit)} (${pct(r.totals.margin)} margin).`);
  }

  return reply("I can read a supplier price list (one item per line), tell you your profit (\"profit on Indomie this week\"), what to reorder before it runs out, or what's selling slowly.");
}
