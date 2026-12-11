// Offline mode: used when no Anthropic credential is set, so the demo and tests still work.
// It handles plain-text price lists and the common questions with simple rules.
import * as shop from "./shop.js";
import { naira, pct } from "./pricing.js";
import type { AgentReply, ImageInput, TraceStep } from "./agent.js";

const PACK_WORDS = /\b(ctn|carton|bag|bale|pack|pkt|dozen|doz|crate|case)\b/i;

export function parsePriceText(text: string): shop.ExtractedItem[] {
  const out: shop.ExtractedItem[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    // price = last number in the line, allowing 11,200 / 11200 / 11.2k / N11,200
    const nums = [...line.matchAll(/(?:₦|n|ngn)?\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s?(k)?\b/gi)];
    const last = nums.at(-1);
    if (!last) continue;
    let price = parseFloat(last[1].replace(/,/g, ""));
    if (last[2]) price *= 1000;
    if (price < 50) continue;
    const before = line.slice(0, last.index).trim();
    const unitsM = before.match(/(?:x\s?|\(|of\s|\/)(\d{1,3})\)?(?!\s?(?:g|kg|ml|cl|l)\b)/i) ?? before.match(/\b(\d{1,3})\s?(?:pcs|pieces|pc)\b/i);
    const units = unitsM ? parseInt(unitsM[1], 10) : null;
    const name = before.replace(/(?:x\s?|\(|of\s|\/)\d{1,3}\)?/gi, " ").replace(/[-=:@#*•]+/g, " ").replace(/\s+/g, " ").trim();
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

const PERIOD_WORDS: Array<[RegExp, shop.Period]> = [
  [/\btoday\b/i, "today"], [/\byesterday\b/i, "yesterday"], [/this week/i, "this_week"],
  [/last (7|seven) days|past week|last week/i, "last_7_days"], [/this month/i, "this_month"], [/30 days|last month/i, "last_30_days"],
];

export function offlineReply(text: string, image?: ImageInput): AgentReply {
  const trace: TraceStep[] = [];
  const reply = (t: string, proposals = 0): AgentReply => ({ text: t, trace, mode: "offline", proposals_created: proposals });
  const q = text.toLowerCase();

  if (image) return reply("Reading photos needs the Claude connection, which isn't set up on this server. Paste the price list as text and I'll read it.");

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

  if (/slow|not moving|not selling|dead stock/.test(q)) {
    const s = shop.slowMovers();
    trace.push({ tool: "slow_movers", input: {}, ok: true, summary: `${s.length} items` });
    return reply("Slowest items (last 3 weeks):\n" + s.slice(0, 5).map((x) => `- ${x.name}: ${x.units_sold} sold, ${x.stock_qty} on shelf, ${naira(x.cash_tied_up)} tied up`).join("\n"));
  }

  if (/low|finish|run(ning)? out|reorder|restock|what (should|to) (i )?(buy|order)/.test(q)) {
    const s = shop.lowStock();
    trace.push({ tool: "stock_levels", input: { only_low: true }, ok: true, summary: `${s.length} low items` });
    if (s.length === 0) return reply("Nothing is running low right now.");
    const total = s.reduce((a, x) => a + x.estimated_cost, 0);
    return reply(`${s.length} items are running low. Suggested order (about ${naira(total)}):\n` + s.slice(0, 8).map((x) => `- ${x.name}: ${x.stock_qty} left (~${x.days_of_cover ?? "?"} days). Order ${x.suggested_order}`).join("\n"));
  }

  if (/profit|sales|sold|revenue|made|gain|how (did|was)/.test(q)) {
    const period = PERIOD_WORDS.find(([re]) => re.test(q))?.[1] ?? "this_week";
    const productWords = q
      .replace(/what('s| is)|my|profit|sales|sold|revenue|made|gain|how|did|was|we|do|on|for|of|from|the|this|last|week|month|today|yesterday|days?|7|30|\?/g, " ")
      .replace(/\s+/g, " ").trim();
    const r = shop.salesSummary(period, productWords || undefined) as any;
    trace.push({ tool: "sales_summary", input: { period, product: productWords || null }, ok: !r.error, summary: r.error ?? naira(r.totals.profit) });
    if (r.error) return reply(`I couldn't find "${productWords}" in your products.`);
    const what = r.products_matched ? r.products_matched.join(" + ") : "the whole shop";
    return reply(`${what}, ${r.period}: sold ${r.totals.units} units for ${naira(r.totals.revenue)}. Profit ${naira(r.totals.profit)} (${pct(r.totals.margin)} margin).`);
  }

  return reply("I can read a supplier price list (one item per line), tell you your profit (\"profit on Indomie this week\"), what's running low, or what's selling slowly.");
}
