// Fast checks with no network: npm test
process.env.DB_PATH = ":memory:";
import assert from "node:assert/strict";
const { getDb, verifyLog, freshenDemo, resetDb } = await import("../src/db.js");
const shop = await import("../src/shop.js");
const insights = await import("../src/insights.js");
const { TOOLS, runTool } = await import("../src/tools.js");
const { parsePriceText, offlineReply, quickSaleReply, quickCreditReply } = await import("../src/fallback.js");
const credit = await import("../src/credit.js");
const { whileReadingList } = await import("../src/tools.js");
const closing = await import("../src/closeshop.js");
const { suggestSellPrice, roundPrice } = await import("../src/pricing.js");
const receipts = await import("../src/receipts.js");

getDb();
let n = 0;
const t = (name: string, fn: () => void) => { fn(); n++; console.log("ok -", name); };
const ta = async (name: string, fn: () => Promise<void>) => { await fn(); n++; console.log("ok -", name); };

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
  const r = shop.createPriceBatch(parsePriceText("Indomie 70g ctn x42 - 9,450\nTitus sardine ctn x50 - 58,500"), { source: "text", extracted_by: "test", actor: "agent" });
  assert.equal(shop.getProduct(indo.id)!.sell_price, before);
  const p = r.proposals.find((x) => x.product_id === indo.id)!;
  assert.equal(p.new_unit_cost, 225);
  assert.ok(r.proposals.some((x) => x.status === "unmatched" && /titus/i.test(x.supplier_item)));
  shop.decideProposal(p.id, "approve");
  assert.equal(shop.getProduct(indo.id)!.sell_price, p.suggested_sell);
  assert.equal(shop.getProduct(indo.id)!.cost_price, 225);
});

t("restock plan stays within budget and covers urgent items first", () => {
  const plan = insights.planRestock(150_000);
  assert.ok(plan.total_cost <= 150_000);
  assert.ok(plan.lines.length > 0);
  assert.equal(plan.lines[0].why, "restock alert");
});

t("restock alerts catch fast sellers before they run out", () => {
  const r = insights.restockAlerts();
  const milo = r.alerts.find((a) => /Milo/.test(a.name))!;
  assert.ok(milo, "Milo is selling about twice as fast as usual and should be flagged");
  assert.equal(milo.urgency, "selling_fast");
  assert.ok(!shop.stockView().find((s) => /Milo/.test(s.name))!.low, "the old low-stock rule misses it");
  const indo = r.alerts.find((a) => /Indomie Chicken/.test(a.name))!;
  assert.equal(indo.urgency, "order_today");
  assert.ok(indo.days_left + indo.suggested_order_units / indo.sold_per_day_last_7 >= 14 - 1, "order covers about two weeks");
  // a longer supplier lead time flags more items, a shorter one fewer
  assert.ok(insights.restockAlerts({ leadTimeDays: 7 }).count > r.count);
  assert.ok(insights.restockAlerts({ leadTimeDays: 0 }).count < r.count);
  // once the delivery is recorded, the alert goes away
  const m = shop.findProducts("milo")[0];
  shop.recordRestock(m.id, milo.suggested_order_units, undefined, "owner");
  assert.ok(!insights.restockAlerts().alerts.some((a) => a.id === m.id));
  // saved setting is used
  shop.setLeadTimeDays(4);
  assert.equal(insights.restockAlerts().lead_time_days, 4);
  shop.setLeadTimeDays(2);
});

t("supplier comparison finds the cheaper supplier", () => {
  const c = insights.supplierPrices("couscous") as any;
  assert.equal(c.cheapest_now.supplier, "Naheem Central");
  assert.equal(c.by_supplier.length, 2);
  const r = insights.supplierPrices("peak tin") as any;
  assert.equal(r.cheapest_now.supplier, "Naheem Central");
  assert.ok(r.cost_change_since_first_quote.change > 0);
});

t("offline answers: profit, brief, budget", () => {
  assert.match(offlineReply("profit on indomie this week").text, /Indomie.*Profit/s);
  assert.match(offlineReply("daily brief").text, /Today:/);
  assert.match(offlineReply("I get 150k, wetin I go buy?").text, /With ₦150,000/);
  assert.match(offlineReply("what should I restock?").text, /Order today: .*Indomie/s);
  assert.ok(insights.dailyBrief().restock_alerts.length > 0);
});

t("MCP and agent share the same tools", () => {
  const out = runTool("find_products", { query: "semo" }) as any[];
  assert.ok(out.some((p) => /Semovita/.test(p.name)));
});

t("price checker holds an AI misread, and approval refuses it without the owner's override", () => {
  const indo = shop.findProducts("indomie 70g")[0];
  const before = shop.getProduct(indo.id)!.sell_price;
  const r = shop.createPriceBatch(parsePriceText("Indomie 70g ctn x42 - 990"), { source: "text", extracted_by: "test", actor: "agent" });
  const p = r.proposals[0];
  assert.equal(p.check_verdict, "block");
  assert.ok(p.check_reasons.some((x) => x.code === "cost_way_off" && /missing zero/.test(x.text)));
  assert.throws(() => shop.decideProposal(p.id, "approve"), /price checker held this/);
  assert.equal(shop.getProduct(indo.id)!.sell_price, before);
  // a price below cost typed by the owner is refused too
  const ok = shop.createPriceBatch(parsePriceText("Indomie 70g ctn x42 - 10,080"), { source: "text", extracted_by: "test", actor: "agent" }).proposals[0];
  assert.notEqual(ok.check_verdict, "block", JSON.stringify(ok.check_reasons));
  assert.throws(() => shop.decideProposal(ok.id, "approve", 200), /not above the cost/);
  // an override can't push a price below cost either (e.g. ₦1)
  assert.throws(() => shop.decideProposal(ok.id, "approve", 1, true), /Even an override/);
  assert.throws(() => shop.decideProposal(p.id, "approve", 1, true), /Even an override/);
  shop.decideProposal(ok.id, "approve");
  shop.decideProposal(p.id, "reject");
});

t("activity log is hash-chained and catches an edited record", () => {
  const v = verifyLog();
  assert.ok(v.ok && v.records > 3);
  const first = getDb().prepare("SELECT id, detail FROM events ORDER BY id LIMIT 1 OFFSET 2").get() as { id: number; detail: string };
  const bad = verifyLog({ id: first.id, detail: first.detail + "!" });
  assert.equal(bad.ok, false);
  assert.equal((bad as any).broken_at, first.id);
  // a real edit straight in the database is caught too, and putting it back restores the chain
  getDb().prepare("UPDATE events SET detail = detail || '!' WHERE id=?").run(first.id);
  assert.equal(verifyLog().ok, false);
  getDb().prepare("UPDATE events SET detail = ? WHERE id=?").run(first.detail, first.id);
  assert.equal(verifyLog().ok, true);
});

t("close shop: a count records what sold, fixes stock, and builds a WhatsApp order", () => {
  const sheet = closing.closeShopSheet();
  assert.ok(sheet.items.length >= 8);
  const [a, b] = sheet.items;
  const before = { revenue: (shop.salesSummary("today") as any).totals.revenue };
  const r = closing.closeShop([
    { product_id: a.id, counted: a.on_shelf_by_books - 5 },   // 5 sold
    { product_id: b.id, counted: b.on_shelf_by_books + 3 },   // more than the books: a correction, not a sale
  ]);
  assert.equal(r.from_count.units, 5);
  assert.equal(r.from_count.revenue, 5 * a.sell_price);
  assert.equal(shop.getProduct(a.id)!.stock_qty, a.on_shelf_by_books - 5);
  assert.equal(shop.getProduct(b.id)!.stock_qty, b.on_shelf_by_books + 3);
  assert.equal(r.corrected.length, 1);
  assert.equal((shop.salesSummary("today") as any).totals.revenue, before.revenue + 5 * a.sell_price);
  assert.throws(() => closing.closeShop([{ product_id: a.id, counted: -1 }]), /Bad count/);
  for (const s of r.order.suppliers) {
    assert.ok(s.whatsapp_url.startsWith("https://wa.me/?text="));
    assert.ok(decodeURIComponent(s.whatsapp_url.slice(20)).includes(s.lines[0].name));
  }
  assert.ok(closing.morningBrief().last_close);
});

t("typed sales are recorded without the AI, and unclear names are asked about", () => {
  const milo = shop.findProducts("milo sachet", 1)[0];
  const r = quickSaleReply("sold 2 milo sachet");
  assert.ok(r && /2 × Milo/.test(r.text));
  assert.equal(quickSaleReply("sold 3 indomie"), null); // two Indomie sizes: not guessed
  assert.match(offlineReply("sold 3 indomie").text, /Which one/);
  assert.equal(quickSaleReply("sold 3 bananas"), null);
  assert.ok(milo);
});

t("approval guards: no override below the real cost, no typo prices, no blank price, no rolling back a newer price", () => {
  const semo = shop.findProducts("semovita", 1)[0];
  const cost = shop.getProduct(semo.id)!.cost_price;
  // a cheaper cost that the checker only warns about: an override still can't go below what stock already cost
  const line = (unit: number): any => ({ supplier_item: semo.name, unit_price: unit, matched_product_id: semo.id, match_confidence: "high" });
  const batch = (unit: number) => shop.createPriceBatch([line(unit)], { source: "text", extracted_by: "test", actor: "agent" }).proposals[0];
  const p = batch(Math.round(cost * 0.8));
  assert.notEqual(p.check_verdict, "block", JSON.stringify(p.check_reasons));
  assert.throws(() => shop.decideProposal(p.id, "approve", Math.round(cost * 0.9), true), /not above the cost/);
  assert.throws(() => shop.decideProposal(p.id, "approve", 99_999_999, true), /ten times/);
  assert.throws(() => shop.decideProposal(p.id, "approve", Infinity, true), /real price/);
  assert.throws(() => shop.decideProposal(p.id, "approve", 0), /real price/);
  assert.throws(() => shop.decideProposal(p.id, "approve", NaN), /real price/);
  // two lists for the same item: approving the newer one makes the older one stale
  const a = batch(Math.round(cost * 1.05)), b = batch(Math.round(cost * 1.1));
  shop.decideProposal(b.id, "approve");
  assert.throws(() => shop.decideProposal(a.id, "approve"), /changed since this list was read/);
  shop.decideProposal(a.id, "reject");
  shop.decideProposal(p.id, "reject");
  // seeded supplier history never shows up as "decided" on the Approvals screen
  assert.ok(shop.listProposals("decided").every((x: any) => x.extracted_by !== "price_keeper" && x.extracted_by !== "seed"));
});

t("sale and restock sizes are capped, and MCP writes are logged as another agent", () => {
  const milo = shop.findProducts("milo sachet", 1)[0];
  assert.throws(() => shop.recordSale([{ product_id: milo.id, qty: 1_000_000 }], "agent"), /looks like a typo/);
  assert.throws(() => shop.recordRestock(milo.id, 1_000_000, undefined, "agent"), /looks like a typo/);
  runTool("record_sale", { items: [{ product_id: milo.id, qty: 1 }] }, "mcp");
  const last = getDb().prepare("SELECT actor FROM events ORDER BY id DESC LIMIT 1").get() as { actor: string };
  assert.equal(last.actor, "mcp");
  const plan = insights.planRestock(150000, 1e9);
  assert.ok(plan);
});

t("credit book: a credit sale is a sale plus a debt, payments come off, and the reminder is ready", () => {
  const book = credit.whoOwesMe();
  assert.ok(book.debtor_count >= 3 && book.total_owed > 0, "demo book has regulars");
  assert.ok(!book.debtors.some((d) => d.name === "Uncle Sunday"), "a cleared customer is not listed");
  const milo = shop.findProducts("milo sachet", 1)[0];
  const stock = shop.getProduct(milo.id)!.stock_qty;
  const r = quickCreditReply("sold 2 milo sachet to Bala on credit");
  assert.ok(r && /Bala now owes/.test(r.text), r?.text);
  assert.equal(shop.getProduct(milo.id)!.stock_qty, stock - 2);
  const bala = credit.whoOwesMe().debtors.find((d) => d.name === "Bala")!;
  assert.equal(bala.owes, 2 * milo.sell_price);
  assert.ok(bala.whatsapp_url.startsWith("https://wa.me/?text=") && decodeURIComponent(bala.whatsapp_url).includes("Bala"));
  assert.match(quickCreditReply("Bala took 1 milo sachet on bashi")!.text, /owes/);
  assert.match(quickCreditReply(`Bala paid ${bala.owes + 999999}`)!.text, /only owes/);
  const paid = quickCreditReply(`bala paid ${milo.sell_price}`)!;
  assert.match(paid.text, /Still owes/);
  assert.throws(() => credit.recordPayment("Nobody Here", 100, "owner"), /No one called/);
  assert.throws(() => credit.recordPayment("Bala", -5, "owner"), /real amount/);
  assert.match(quickCreditReply("who owes me?")!.text, /Bala/);
  assert.equal(credit.normalisePhone("0803 123 4567"), "2348031234567");
  assert.ok(closing.morningBrief().credit.total_owed > 0);
});

t("while reading a price list the agent can't record sales or payments, whatever the list says", () => {
  const milo = shop.findProducts("milo sachet", 1)[0];
  assert.throws(() => whileReadingList(true, () => runTool("record_sale", { items: [{ product_id: milo.id, qty: 1 }] }, "agent")), /only drafts price proposals/);
  assert.throws(() => whileReadingList(true, () => runTool("record_payment", { customer: "Halima", amount: 100 }, "agent")), /only drafts price proposals/);
  whileReadingList(true, () => runTool("find_products", { query: "milo" }, "agent"));
  whileReadingList(false, () => runTool("record_sale", { items: [{ product_id: milo.id, qty: 1 }] }, "agent"));
});

t("demo sales move forward to today, and a reset is written on the new log", () => {
  const d = getDb();
  const before = (d.prepare("SELECT MAX(sold_at) AS m FROM sales").get() as { m: string }).m;
  const later = new Date(Date.now() + 3 * 86_400_000);
  assert.equal(freshenDemo(d, later), 3);
  const after = (d.prepare("SELECT MAX(sold_at) AS m FROM sales").get() as { m: string }).m;
  assert.ok(after > before);
  assert.ok(after <= later.toISOString());
  assert.equal(freshenDemo(d, later), 0); // only once per day
  const n = (d.prepare("SELECT COUNT(*) AS n FROM events").get() as { n: number }).n;
  resetDb();
  const ev = getDb().prepare("SELECT kind, detail FROM events ORDER BY id DESC LIMIT 1").get() as { kind: string; detail: string };
  assert.equal(ev.kind, "reset");
  assert.match(ev.detail, new RegExp(`had ${n} records`));
  assert.ok(verifyLog().ok);
  assert.ok(credit.whoOwesMe().debtor_count >= 3, "reset brings the demo credit book back");
});

await ta("a sample photo falls back to the AI's saved reading, re-checked live, when the AI can't be used", async () => {
  const { chat, LIVE_SAMPLE_READS_PER_DAY, quotaDay } = await import("../src/agent.js");
  const img = { media_type: "image/png" as const, data: "AAAA" };
  const before = shop.listProposals("pending").length;
  const off = await chat("t-saved", "", img, { sample: "whatsapp" });
  assert.equal(off.mode, "saved");
  assert.ok(off.proposals_created >= 5);
  assert.equal(shop.listProposals("pending").length, before + off.proposals_created);
  assert.match(off.text, /saved reading/);
  // Live budget used up for today: the sample replays without calling the AI.
  const day = quotaDay();
  getDb().prepare("INSERT OR REPLACE INTO settings(key, value) VALUES (?, ?)").run(`ai_sample_live_${day}`, String(LIVE_SAMPLE_READS_PER_DAY));
  process.env.LLM_PROVIDER = "gemini";
  try {
    const lim = await chat("t-saved2", "", img, { sample: "paper" });
    assert.equal(lim.mode, "saved");
    assert.match(lim.text, /live AI reads for today/);
  } finally { delete process.env.LLM_PROVIDER; }
  // Without a photo the flag means nothing.
  const plain = await chat("t-saved3", "who owes me?", undefined, { sample: "whatsapp" });
  assert.notEqual(plain.mode, "saved");
});

t("signed receipts verify, and a changed receipt does not", () => {
  const r = receipts.sign({ type: "price_decision", proposal_id: 1, decision: "approve" });
  assert.ok(receipts.verify(r.signed, r.signature));
  assert.ok(!receipts.verify(r.signed.replace("approve", "reject"), r.signature));
  assert.equal(receipts.publicKeyInfo().alg, "Ed25519");
});

console.log(`\n${n} checks passed`);
