import express from "express";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { freshenDemo, getDb, resetDb, verifyLog } from "./db.js";
import { parsePriceText, parseSaleText } from "./fallback.js";
import { instructionReason } from "./checker.js";
import * as shop from "./shop.js";
import { chat, llmEnabled, resetSessions, type ImageInput } from "./agent.js";
import { runTool, TOOLS } from "./tools.js";
import * as credit from "./credit.js";
import * as insights from "./insights.js";
import * as closing from "./closeshop.js";
import { provider, providerLabel } from "./llm.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { makeMcpServer } from "./mcp-server.js";
import { persistOn, save, sync } from "./persist.js";
import * as receipts from "./receipts.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
// Query numbers from strangers: fall back on junk, and keep inside sane bounds.
const clampNum = (v: unknown, dflt: number, min: number, max: number) => { const n = Number(v ?? dflt); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt; };
app.use(express.json({ limit: "12mb" }));
app.use(express.static(path.join(here, "..", "public")));

getDb();

// On Vercel, load the newest saved shop before any API or MCP call (see persist.ts).
app.use(async (req, _res, next) => {
  if (req.path.startsWith("/api") || req.path.startsWith("/mcp")) {
    await sync();
    // A warm instance can live past midnight; keep the demo's simulated days current on every request.
    if (freshenDemo(getDb()) > 0) await save();
  }
  next();
});

const wrap = (fn: (req: express.Request, res: express.Response) => unknown) =>
  async (req: express.Request, res: express.Response) => {
    try {
      const out = await fn(req, res);
      if (req.method !== "GET") await save();
      if (!res.headersSent) res.json(out);
    }
    catch (e: any) { console.error(e); res.status(400).json({ error: e?.message ?? String(e), ...(e?.needs_override ? { needs_override: true } : {}) }); }
  };

app.get("/api/health", wrap(() => ({ ok: true, llm: provider(), model: providerLabel(), saved_across_reloads: persistOn() })));
app.get("/api/overview", wrap(() => {
  const today = shop.salesSummary("today");
  const week = shop.salesSummary("this_week");
  return {
    shop_name: shop.shopName(),
    mode: provider(),
    today: today.totals, week: week.totals,
    low_stock: shop.lowStock().length,
    restock_alerts: insights.restockAlerts().count,
    lead_time_days: shop.leadTimeDays(),
    pending: shop.listProposals("pending").length,
  };
}));
app.get("/api/stock", wrap(() => shop.stockView()));
app.get("/api/low-stock", wrap(() => shop.lowStock()));
app.get("/api/proposals", wrap((req) => shop.listProposals((req.query.status as any) ?? "pending").map((p) => ({ ...p, impact: insights.proposalImpact(p) }))));
app.get("/api/brief", wrap(() => insights.dailyBrief()));
app.get("/api/restock-plan", wrap((req) => insights.planRestock(clampNum(req.query.budget, 150000, 1000, 50_000_000), clampNum(req.query.cover_days, 14, 1, 60))));
app.get("/api/restock-alerts", wrap(() => insights.restockAlerts()));
app.put("/api/settings/lead-time", wrap((req) => {
  const days = Number(req.body?.days);
  if (!Number.isFinite(days)) throw new Error("days must be a number");
  return { lead_time_days: shop.setLeadTimeDays(days) };
}));
app.get("/api/supplier-prices", wrap((req) => insights.supplierPrices(String(req.query.product ?? ""))));
app.get("/api/activity", wrap(() => shop.recentEvents(40)));

// The only route that changes a selling price. Called from the owner's Approve / Reject buttons.
// Approving needs the owner PIN. On this public demo the PIN is shown on the Approve screen and in the README,
// so judges can test it; a real shop sets its own with OWNER_PIN.
const OWNER_PIN = process.env.OWNER_PIN || "1234";
app.post("/api/proposals/:id/decision", async (req, res) => {
  const { decision, final_sell, override, pin } = req.body ?? {};
  if (decision === "approve" && String(pin ?? "").trim() !== OWNER_PIN) {
    shop.logEvent("approval_blocked", `Approve tried on proposal #${Number(req.params.id)} without the right owner PIN. Nothing changed.`, "system");
    await save();
    return res.status(403).json({ error: "Wrong owner PIN, so nothing changed. On this demo the owner PIN is shown at the top of the Approve screen.", needs_pin: true });
  }
  return wrap(() => {
    if (decision !== "approve" && decision !== "reject") throw new Error("decision must be approve or reject");
    const result = shop.decideProposal(Number(req.params.id), decision, final_sell === undefined || final_sell === null ? undefined : String(final_sell).trim() === "" ? NaN : Number(final_sell), override === true);
    const head = verifyLog();
    return { ...(result as object), receipt: receipts.sign({ type: "price_decision", proposal_id: Number(req.params.id), decision, result, log_head: "last_hash" in head ? head.last_hash : null }) };
  })(req, res);
});

// "Try to sneak a bad price through": runs typed lines through the same matching and price checker
// the AI's reads go through, without saving anything and without using the AI.
app.post("/api/checker/try", wrap((req) => {
  const text = String(req.body?.text ?? "").slice(0, 2000);
  const items: ReturnType<typeof parsePriceText> = [], raws: string[] = [];
  for (const raw of text.split(/\r?\n/).slice(0, 10)) for (const it of parsePriceText(raw)) { items.push(it); raws.push(raw.trim()); }
  if (!items.length) throw new Error("I couldn't find a price on that line. Try something like: Indomie chicken 70g ctn x42 - 990");
  const lines = shop.dryRunCheck(items).map((l, i) => {
    const ins = instructionReason(raws[i]);
    if (!ins || l.reasons.some((r) => r.code === ins.code)) return { ...l, line: raws[i] };
    return { ...l, line: raws[i], reasons: [...l.reasons, ins], verdict: l.verdict === "block" ? "block" : "warn" };
  });
  return { lines };
}));

// Tamper-evident log: recompute the hash chain. ?pretend=<id> shows what happens if that record had been edited.
app.get("/api/log/verify", wrap((req) => {
  const real = verifyLog();
  if (!req.query.pretend) return { real };
  const id = Number(req.query.pretend);
  const row = getDb().prepare("SELECT id, detail FROM events WHERE id=?").get(id) as { id: number; detail: string } | undefined;
  if (!row) throw new Error("No such record");
  const edited = /\d/.test(row.detail) ? row.detail.replace(/\d[\d,]*/, "1") : row.detail + " (edited)";
  return { real, pretend: { id, original: row.detail, edited, result: verifyLog({ id, detail: edited }) } };
}));

// Close shop: count the fast movers, record what sold since the last count, build tomorrow's order.
app.get("/api/close-shop", wrap(() => closing.closeShopSheet()));
app.post("/api/close-shop", wrap((req) => closing.closeShop(req.body?.counts ?? [], "owner")));
app.get("/api/order", wrap(() => closing.tomorrowsOrder()));
app.get("/api/morning", wrap(() => closing.morningBrief()));

// Credit book ("bashi").
app.get("/api/credit", wrap(() => credit.whoOwesMe()));
app.post("/api/credit/sale", wrap((req) => {
  const { customer, phone, items } = req.body ?? {};
  const parsed = parseSaleText(String(items ?? "").slice(0, 500));
  if (parsed.unclear.length) throw new Error("Which one? " + parsed.unclear.map((u) => `"${u.said}": ${u.options.join(" or ")}`).join("; "));
  if (parsed.unknown.length) throw new Error(`I couldn't match: ${parsed.unknown.join(", ")}. Try names like: 2 milo sachet, 1 indomie 70g`);
  return credit.recordCreditSale(String(customer ?? ""), parsed.items.map(({ product_id, qty }) => ({ product_id, qty })), "owner", phone ? String(phone) : null);
}));
app.post("/api/credit/payment", wrap((req) => credit.recordPayment(String(req.body?.customer ?? ""), Number(req.body?.amount), "owner")));

app.post("/api/sale", wrap((req) => runTool("record_sale", { items: req.body?.items ?? [] }, "owner")));
app.post("/api/restock", wrap((req) => runTool("record_restock", req.body ?? {}, "owner")));

app.post("/api/chat", wrap(async (req) => {
  const { session_id, message, image, sample, lang } = req.body ?? {};
  let img: ImageInput | undefined;
  if (typeof image === "string" && image.startsWith("data:")) {
    const m = image.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/);
    if (!m) throw new Error("Unsupported image type");
    img = { media_type: m[1] as ImageInput["media_type"], data: m[2] };
  }
  if (!message && !img) throw new Error("Empty message");
  const opts = {
    sample: sample === "whatsapp" || sample === "paper" ? (sample as "whatsapp" | "paper") : undefined,
    lang: lang === "ha" ? ("ha" as const) : ("en" as const),
  };
  const r = await chat(String(session_id ?? "default"), String(message ?? ""), img, opts);
  return { ...r, trace: r.trace.map(({ output: _o, ...t }) => t) };
}));

// Records one real AI run on a sample photo, with every tool call and result, for the replay judges can
// watch without using the AI. Off unless RECORD_TOKEN is set on the server, and only with that token.
app.get("/api/record-run", wrap(async (req) => {
  const token = process.env.RECORD_TOKEN;
  if (!token || req.query.token !== token) throw new Error("Not available");
  const which = req.query.case === "paper" ? "paper" : "whatsapp";
  const file = which === "paper" ? "paper-price-list.jpg" : "whatsapp-price-list.png";
  const data = fs.readFileSync(path.join(here, "..", "public", "samples", file)).toString("base64");
  const message = "New price list from my supplier";
  const started = Date.now();
  const r = await chat(`record-${which}-${started}`, message, { media_type: which === "paper" ? "image/jpeg" : "image/png", data });
  const made = r.trace.filter((t) => t.tool === "propose_price_updates" && t.ok).flatMap((t) => ((t.output as any)?.proposals ?? []).map((p: any) => shop.getProposal(p.id)));
  return { case: which, image: `samples/${file}`, message, model: providerLabel(), mode: r.mode, recorded_at: new Date(started).toISOString(),
    total_ms: Date.now() - started, text: r.text, trace: r.trace, proposals: made };
}));

app.post("/api/reset", wrap(() => {
  if (process.env.ALLOW_RESET === "false") throw new Error("Reset is turned off on this server");
  resetDb(); resetSessions();
  return { ok: true };
}));

// Agent card so other agents can discover the hosted MCP endpoint.
// Wellknown index ownership proof (public token, not a secret).
app.get("/.well-known/signing-key.json", (_req, res) => { res.json(receipts.publicKeyInfo()); });
// A signed receipt of the whole log: its length and the hash of its last record.
app.get("/api/log/receipt", (_req, res) => {
  const head = verifyLog();
  res.json({ ...receipts.sign({ type: "log_head", ok: head.ok, records: head.records, last_hash: "last_hash" in head ? head.last_hash : null }), public_key: "/.well-known/signing-key.json" });
});
// Check a receipt: POST {signed, signature}.
app.post("/api/receipt/verify", (req, res) => {
  const { signed, signature } = req.body ?? {};
  try { res.json({ valid: receipts.verify(String(signed), String(signature)) }); } catch { res.json({ valid: false }); }
});

app.get("/.well-known/wellknown-verify.txt", (_req, res) => {
  res.type("text/plain").send("wellknown-verify=wk-mL8pXhDePx2USacnhRAIFyIN\n");
});

app.get("/.well-known/agent-card.json", (req, res) => {
  const base = `${req.headers["x-forwarded-proto"] ?? req.protocol}://${req.get("host")}`;
  res.json({
    name: "Mai Shago",
    description: "AI shopkeeper agent for Nigerian provision stores. Reads supplier price lists (WhatsApp screenshots, paper photos, typed, English, Pidgin, Hausa), proposes new selling prices, flags restocks and compares suppliers. It can propose prices but never approve them: only the shop owner approves.",
    version: "0.1.0",
    url: `${base}/mcp`,
    documentationUrl: base,
    provider: { organization: "Assad Ventures" },
    capabilities: { streaming: false, pushNotifications: false },
    defaultInputModes: ["application/json"],
    defaultOutputModes: ["application/json"],
    protocols: [{ type: "mcp", transport: "streamable-http", url: `${base}/mcp` }],
    skills: TOOLS.map((t) => ({ id: t.name, name: t.name.replace(/_/g, " "), description: t.description, tags: ["retail", "pricing", "nigeria"] })),
  });
});

// Hosted MCP endpoint (Streamable HTTP, stateless): other agents can use the shop tools at /mcp.
// Same rule as everywhere else: the tools can propose prices, never approve them.
app.post("/mcp", async (req, res) => {
  try {
    const server = makeMcpServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
    await save();
  } catch (e: any) {
    console.error(e);
    if (!res.headersSent) res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal error" }, id: null });
  }
});
const mcpNoGet = (_req: express.Request, res: express.Response) =>
  res.status(405).json({ jsonrpc: "2.0", error: { code: -32000, message: "Use POST. This MCP server is stateless." }, id: null });
app.get("/mcp", mcpNoGet);
app.delete("/mcp", mcpNoGet);

// On Vercel the app runs as a function, so it is exported instead of listening.
if (!process.env.VERCEL) {
  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, () => console.log(`Mai Shago running on http://localhost:${port} (${providerLabel()})`));
}

export default app;
