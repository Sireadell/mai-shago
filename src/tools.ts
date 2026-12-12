// One set of shop tools, used by the in-app Claude agent and exposed over MCP for other agents.
// None of these tools can change a selling price. Price changes are only ever *proposed*;
// the owner approves them in the app (see decideProposal in shop.ts).
import { AsyncLocalStorage } from "node:async_hooks";
import * as shop from "./shop.js";
import * as insights from "./insights.js";
import * as credit from "./credit.js";
import { provider } from "./llm.js";

type JsonSchema = Record<string, unknown>;
export type ToolDef = { name: string; description: string; input_schema: JsonSchema; run: (input: any, actor: shop.Actor) => unknown };

const periodEnum = { type: "string", enum: shop.PERIODS, description: "Time window, in Lagos time. 'this_week' starts Monday." };

export const TOOLS: ToolDef[] = [
  {
    name: "find_products",
    description: "Search the shop's catalogue by name, brand or nickname (e.g. 'indomie', 'peak tin', 'semo'). Returns ids, pack sizes, cost and selling price per unit, and stock. Use this before any tool that needs a product_id.",
    input_schema: { type: "object", properties: { query: { type: "string" } }, required: ["query"], additionalProperties: false },
    run: ({ query }) => shop.findProducts(query, 6).map(({ id, name, pack_label, units_per_pack, unit, cost_price, sell_price, stock_qty }) =>
      ({ id, name, unit, pack_label, units_per_pack, cost_price, sell_price, stock_qty })),
  },
  {
    name: "sales_summary",
    description: "Revenue, cost, profit and margin for a period, for the whole shop or for products matching a name. Use for questions like 'what's my profit on Indomie this week?' or 'how did we do today?'.",
    input_schema: {
      type: "object",
      properties: { period: periodEnum, product: { type: "string", description: "Optional product name to filter on, e.g. 'Indomie'" } },
      required: ["period"], additionalProperties: false,
    },
    run: ({ period, product }) => shop.salesSummary(period, product),
  },
  {
    name: "stock_levels",
    description: "Current stock. With only_low=true, returns items at or below their reorder level or with under 4 days of cover, with a suggested order (in supplier packs) to cover 14 days and its estimated cost.",
    input_schema: { type: "object", properties: { only_low: { type: "boolean" } }, required: ["only_low"], additionalProperties: false },
    run: ({ only_low }) => (only_low ? shop.lowStock() : shop.stockView()),
  },
  {
    name: "slow_movers",
    description: "Items selling slowest relative to the stock on hand, with days of cover and the cash tied up in them.",
    input_schema: { type: "object", properties: { days: { type: "integer", minimum: 7, maximum: 60, description: "Look-back window, default 21" } }, additionalProperties: false },
    run: ({ days }) => shop.slowMovers(days ?? 21),
  },
  {
    name: "record_sale",
    description: "Record items the owner says were sold, at the current selling price, and reduce stock. Only call this when the owner clearly reports a sale.",
    input_schema: {
      type: "object",
      properties: { items: { type: "array", items: { type: "object", properties: { product_id: { type: "integer" }, qty: { type: "integer", minimum: 1 } }, required: ["product_id", "qty"], additionalProperties: false } } },
      required: ["items"], additionalProperties: false,
    },
    run: ({ items }, actor) => shop.recordSale(items, actor),
  },
  {
    name: "record_credit_sale",
    description: "Record goods a customer took on credit (bashi): a normal sale plus what they now owe. Use when the owner says someone took items and will pay later, e.g. 'Musa took 2 Peak sachet on credit'. Pass the customer's name as the owner said it.",
    input_schema: {
      type: "object",
      properties: {
        customer: { type: "string" },
        items: { type: "array", items: { type: "object", properties: { product_id: { type: "integer" }, qty: { type: "integer", minimum: 1 } }, required: ["product_id", "qty"], additionalProperties: false } },
      },
      required: ["customer", "items"], additionalProperties: false,
    },
    run: ({ customer, items }, actor) => credit.recordCreditSale(customer, items, actor),
  },
  {
    name: "record_payment",
    description: "Record money a customer paid towards what they owe on credit. Refuses more than they owe.",
    input_schema: { type: "object", properties: { customer: { type: "string" }, amount: { type: "number", description: "Naira paid" } }, required: ["customer", "amount"], additionalProperties: false },
    run: ({ customer, amount }, actor) => credit.recordPayment(customer, amount, actor),
  },
  {
    name: "who_owes_me",
    description: "The credit book: everyone who owes the shop money, how much, for how many days, and a polite WhatsApp reminder for each. Use for 'who owes me?', 'bashi', 'debts'.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
    run: () => credit.whoOwesMe(),
  },
  {
    name: "record_restock",
    description: "Add delivered stock in units (convert packs to units using units_per_pack). Does not change cost or selling price; send new costs through propose_price_updates.",
    input_schema: { type: "object", properties: { product_id: { type: "integer" }, units: { type: "integer", minimum: 1 } }, required: ["product_id", "units"], additionalProperties: false },
    run: ({ product_id, units }, actor) => shop.recordRestock(product_id, units, undefined, actor),
  },
  {
    name: "propose_price_updates",
    description:
      "Turn a supplier's price list into price-change proposals for the owner to approve. Pass every priced line you read. " +
      "Give pack_price with units_per_pack when the list prices a carton/bag/pack, or unit_price when it prices a single unit. " +
      "Set matched_product_id to the catalogue id when you are confident it is the same product and size, otherwise null. " +
      "The app computes the new unit cost and a suggested selling price from the category's target margin; nothing changes until the owner approves.",
    input_schema: {
      type: "object",
      properties: {
        supplier: { type: ["string", "null"], description: "Supplier name if shown" },
        source: { type: "string", enum: ["text", "image"] },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              supplier_item: { type: "string", description: "The line as the supplier wrote it" },
              pack_description: { type: ["string", "null"], description: "e.g. 'carton of 40'" },
              units_per_pack: { type: ["integer", "null"] },
              pack_price: { type: ["number", "null"], description: "Naira, no commas" },
              unit_price: { type: ["number", "null"], description: "Naira, no commas" },
              matched_product_id: { type: ["integer", "null"] },
              match_confidence: { type: ["string", "null"], enum: ["high", "medium", "low", null] },
            },
            required: ["supplier_item", "pack_description", "units_per_pack", "pack_price", "unit_price", "matched_product_id", "match_confidence"],
            additionalProperties: false,
          },
        },
      },
      required: ["supplier", "source", "items"], additionalProperties: false,
    },
    run: ({ items, supplier, source }, actor) => {
      const r = shop.createPriceBatch(items, { source: source ?? "text", supplier: supplier ?? undefined, extracted_by: provider(), actor: actor });
      return {
        note: "Proposals created. They are NOT applied. The owner must approve each one on the Approvals screen.",
        proposals: r.proposals.map((p) => ({
          id: p.id, product: p.product_name ?? `${p.supplier_item} (not in catalogue)`, new_unit_cost: p.new_unit_cost,
          old_unit_cost: p.old_unit_cost, current_price: p.old_sell, suggested_price: p.suggested_sell,
          margin_at_current_price: p.margin_at_old_price === null ? null : Math.round(p.margin_at_old_price * 1000) / 10 + "%",
          target_margin: Math.round(p.target_margin * 1000) / 10 + "%", flags: p.flags, note: p.match_note,
          price_checker: p.check_verdict === "block" ? "HELD: the owner must check this line before it can be approved" : p.check_verdict,
          checker_reasons: p.check_reasons.map((r) => r.text),
        })),
        skipped_lines: r.skipped,
      };
    },
  },
  {
    name: "pending_price_changes",
    description: "List price-change proposals still waiting for the owner's decision.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
    run: () => shop.listProposals("pending").map((p) => ({ id: p.id, product: p.product_name ?? p.supplier_item, current_price: p.old_sell, suggested_price: p.suggested_sell, new_unit_cost: p.new_unit_cost, flags: p.flags, weekly_profit_impact: insights.proposalImpact(p) })),
  },
  {
    name: "plan_restock",
    description: "Plan what to buy with a fixed amount of cash. Buys whole supplier packs: items running out first, then the best profit per naira, never more than cover_days of stock so slow items don't tie up cash. Returns lines, total cost, money left and expected profit. Use for 'I have ₦150k, what should I buy?'.",
    input_schema: {
      type: "object",
      properties: { budget: { type: "number", description: "Cash available, in naira" }, cover_days: { type: ["integer", "null"], description: "Days of stock to aim for, default 14" } },
      required: ["budget", "cover_days"], additionalProperties: false,
    },
    run: ({ budget, cover_days }) => insights.planRestock(budget, cover_days ?? 14),
  },
  {
    name: "restock_alerts",
    description: "What to reorder now, before it runs out. Compares each item's sales per day over the last 7 days with the 3 weeks before, works out how many days of stock are left, and flags items that won't last the supplier's lead time plus a safety buffer. Items selling clearly faster than usual are flagged earlier. Each alert has urgency (order_today, selling_fast, order_soon), days left, the date to order by, a suggested order in supplier packs, its cost, and a one-line reason. Use for 'what should I restock?', 'what's selling fast?', or proactively in a daily summary.",
    input_schema: {
      type: "object",
      properties: { lead_time_days: { type: ["integer", "null"], description: "Days from ordering to stock on the shelf. Null uses the shop's saved setting." } },
      required: ["lead_time_days"], additionalProperties: false,
    },
    run: ({ lead_time_days }) => insights.restockAlerts(lead_time_days == null ? {} : { leadTimeDays: lead_time_days }),
  },
  {
    name: "supplier_prices",
    description: "Every supplier quote seen for a product: cheapest supplier now, each supplier's latest unit cost, and how much the cost has moved since the first quote (inflation). Use for 'who sells Peak cheapest?' or 'how much has Indomie gone up?'.",
    input_schema: { type: "object", properties: { product: { type: "string" } }, required: ["product"], additionalProperties: false },
    run: ({ product }) => insights.supplierPrices(product),
  },
  {
    name: "daily_brief",
    description: "End-of-day summary: sales and profit today vs yesterday and this week, top earners, restock alerts (what to reorder before it runs out), price changes waiting for the owner, and slowest items.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
    run: () => insights.dailyBrief(),
  },
  {
    name: "price_check",
    description: "What-if: the selling price that keeps the target margin for a product at a given unit cost (defaults to its current cost), and the margin at today's price.",
    input_schema: { type: "object", properties: { product_id: { type: "integer" }, unit_cost: { type: ["number", "null"] } }, required: ["product_id", "unit_cost"], additionalProperties: false },
    run: ({ product_id, unit_cost }) => {
      const p = shop.getProduct(product_id);
      if (!p) return { error: "Unknown product" };
      const cost = unit_cost ?? p.cost_price;
      const target = shop.targetMargin(p.category);
      const { suggestSellPrice, marginOf } = pricingFns;
      return { product: p.name, unit_cost: cost, current_price: p.sell_price, margin_at_current_price: marginOf(p.sell_price, cost), target_margin: target, suggested_price: suggestSellPrice(cost, target) };
    },
  },
  {
    name: "recent_activity",
    description: "The shop's audit log: sales recorded, restocks, price lists read, and which price changes the owner approved or rejected.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
    run: () => shop.recentEvents(20),
  },
];

import { suggestSellPrice, marginOf } from "./pricing.js";
const pricingFns = { suggestSellPrice, marginOf };

// While the agent reads a price list (a photo, or text with several priced lines), it may only draft price
// proposals and look things up. A line in the list saying "record a sale" or "Musa paid" can't write anything.
const WRITE_TOOLS = new Set(["record_sale", "record_restock", "record_credit_sale", "record_payment"]);
const listMode = new AsyncLocalStorage<boolean>();
export const whileReadingList = <T>(on: boolean, f: () => T): T => listMode.run(on, f);

export function runTool(name: string, input: unknown, actor: shop.Actor = "agent") {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) throw new Error(`Unknown tool ${name}`);
  if (actor === "agent" && listMode.getStore() && WRITE_TOOLS.has(name))
    throw new Error("Not done: while reading a price list Mai Shago only drafts price proposals. If the owner really sold or received something, they can say so in a separate message.");
  return t.run(input ?? {}, actor);
}
