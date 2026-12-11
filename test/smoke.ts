// Fast checks with no network: npm test
process.env.DB_PATH = ":memory:";
import assert from "node:assert/strict";
const { getDb } = await import("../src/db.js");
const shop = await import("../src/shop.js");
const insights = await import("../src/insights.js");
const { TOOLS, runTool } = await import("../src/tools.js");
const { parsePriceText, offlineReply } = await import("../src/fallback.js");
const { suggestSellPrice, roundPrice } = await import("../src/pricing.js");

getDb();
let n = 0;
const t = (name: string, fn: () => void) => { fn(); n++; console.log("ok -", name); };

t("pricing rounds up to naira steps", () => {
  assert.equal(roundPrice(312), 320);
  assert.equal(suggestSellPrice(280, 0.12), 320);
  assert.ok(suggestSellPrice(3458.33, 0.10) >= 3458.33 / 0.9);
});

t("agent has no tool that can approve or set a price", () => {
  for (const tool of TOOLS) assert.ok(!/approve|set_price|update_price|decide/.test(tool.name), tool.name);
});

t("a price list only creates proposals; prices stay until the owner approves", () => {
  const indo = shop.findProducts("indomie 70g")[0];
  const before = shop.getProduct(indo.id)!.sell_price;
  const r = shop.createPriceBatch(parsePriceText("Indomie 70g ctn x40 - 11,200\nGolden Morn 500g ctn x12 - 30,000"), { source: "text", extracted_by: "test", actor: "agent" });
  assert.equal(shop.getProduct(indo.id)!.sell_price, before);
  const p = r.proposals.find((x) => x.product_id === indo.id)!;
  assert.equal(p.new_unit_cost, 280);
  assert.ok(r.proposals.some((x) => x.status === "unmatched" && /golden morn/i.test(x.supplier_item)));
  shop.decideProposal(p.id, "approve");
  assert.equal(shop.getProduct(indo.id)!.sell_price, p.suggested_sell);
  assert.equal(shop.getProduct(indo.id)!.cost_price, 280);
});

t("restock plan stays within budget and covers urgent items first", () => {
  const plan = insights.planRestock(150_000);
  assert.ok(plan.total_cost <= 150_000);
  assert.ok(plan.lines.length > 0);
  assert.equal(plan.lines[0].why, "running low");
});

t("supplier comparison finds the cheaper supplier", () => {
  const r = insights.supplierPrices("peak tin") as any;
  assert.equal(r.cheapest_now.supplier, "Alhaji Musa Wholesale");
  assert.ok(r.cost_change_since_first_quote.change > 0);
});

t("offline answers: profit, brief, budget", () => {
  assert.match(offlineReply("profit on indomie this week").text, /Indomie.*Profit/s);
  assert.match(offlineReply("daily brief").text, /Today:/);
  assert.match(offlineReply("I get 150k, wetin I go buy?").text, /With ₦150,000/);
});

t("MCP and agent share the same tools", () => {
  const out = runTool("find_products", { query: "semo" }) as any[];
  assert.ok(out.some((p) => /Semovita/.test(p.name)));
});

console.log(`\n${n} checks passed`);
