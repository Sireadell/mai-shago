// Runs the price-list test set through the same path the app uses (chat -> propose_price_updates),
// then grades each expected line: right product and unit cost within 1.5%, or correctly left
// unmatched. Usage: npm run eval   (uses Gemini or Claude if a key is set, otherwise the offline parser)
// Against a running server instead (the key stays on the server): EVAL_URL=https://your-app npm run eval
// Writes docs/EVAL.md (with a model) or docs/EVAL-offline.md.
process.env.DB_PATH = ":memory:";
import fs from "node:fs";
import path from "node:path";
const { resetDb, getDb } = await import("../src/db.js");
const { chat, llmEnabled, resetSessions } = await import("../src/agent.js");
const { providerLabel } = await import("../src/llm.js");
const shop = await import("../src/shop.js");
const { CASES } = await import("./eval-cases.js");

getDb(); // local copy of the seeded catalogue, to map product ids to SKUs (same ids as a freshly reset server)
const REMOTE = process.env.EVAL_URL?.replace(/\/$/, "");
const getJson = async (p: string, body?: unknown) => {
  const r = await fetch(REMOTE + p, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  const j: any = await r.json();
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j;
};
let usesModel = llmEnabled();
let mode = providerLabel();
if (REMOTE) {
  const h = await getJson("/api/health");
  usesModel = h.llm !== "offline";
  mode = `${h.model ?? h.llm} via ${new URL(REMOTE).host}`;
}
type Prop = { product_id: number | null; product_name: string | null; supplier_item: string; new_unit_cost: number };
async function runCase(id: string, msg: string, image?: { media_type: string; data: string }): Promise<Prop[]> {
  if (REMOTE) {
    await getJson("/api/reset", {});
    await getJson("/api/chat", { session_id: `eval-${id}-${Date.now()}`, message: msg, image: image ? `data:${image.media_type};base64,${image.data}` : undefined });
    return getJson("/api/proposals?status=pending");
  }
  resetDb(); resetSessions();
  await chat(`eval-${id}`, msg, image as any);
  return shop.listProposals("pending");
}
const only = process.argv[2];
type Row = { id: string; kind: string; correct: number; total: number; wrong_matches: number; notes: string[] };
const rows: Row[] = [];

for (const c of CASES.filter((x) => (!only || x.id === only) && (usesModel || !x.image))) {
  let image: any;
  if (c.image) image = { media_type: c.image.endsWith(".png") ? "image/png" : "image/jpeg", data: fs.readFileSync(path.join("test", "fixtures", c.image)).toString("base64") };
  const msg = c.image ? "New price list from my supplier" : c.text!;
  let props: Prop[];
  try { props = await runCase(c.id, msg, image); } catch (e: any) { rows.push({ id: c.id, kind: c.kind, correct: 0, total: c.expected.length, wrong_matches: 0, notes: [`error: ${e.message}`] }); console.log(`${c.id.padEnd(16)} error: ${e.message}`); continue; }
  const skuOf = (pid: number | null) => (pid ? (shop.getProduct(pid) as any)?.sku : null);
  const expectedSkus = new Set(c.expected.map((e) => e.sku).filter(Boolean));
  let correct = 0; const notes: string[] = [];
  for (const e of c.expected) {
    if (e.sku === null) { correct++; continue; } // checked below via wrong_matches
    const p = props.find((x) => skuOf(x.product_id) === e.sku);
    if (!p) { notes.push(`missed ${e.line}`); continue; }
    const ok = Math.abs(p.new_unit_cost - e.unit_cost!) / e.unit_cost! <= 0.015;
    if (ok) correct++; else notes.push(`${e.line}: cost ${p.new_unit_cost} want ${e.unit_cost}`);
  }
  const wrong = props.filter((x) => x.product_id && !expectedSkus.has(skuOf(x.product_id)));
  for (const w of wrong) notes.push(`wrongly matched "${w.supplier_item}" to ${w.product_name}`);
  // a wrong match on an unknown line cancels that line's credit
  const unknownLines = c.expected.filter((e) => e.sku === null).length;
  correct -= Math.min(unknownLines, wrong.length);
  rows.push({ id: c.id, kind: c.kind, correct, total: c.expected.length, wrong_matches: wrong.length, notes });
  console.log(`${c.id.padEnd(16)} ${correct}/${c.expected.length}${notes.length ? "  " + notes.join("; ") : ""}`);
}

const tot = rows.reduce((a, r) => ({ c: a.c + r.correct, t: a.t + r.total, w: a.w + r.wrong_matches }), { c: 0, t: 0, w: 0 });
const pctStr = ((tot.c / tot.t) * 100).toFixed(1);
console.log(`\n${mode}: ${tot.c}/${tot.t} lines right (${pctStr}%), ${tot.w} wrong matches`);
if (!only) {
  const md = `# Price-list reading eval

Mode: **${mode}** · run ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC

**${tot.c}/${tot.t} lines right (${pctStr}%)**, ${tot.w} wrong product matches.

A line is right when it is matched to the correct product and its unit cost is within 1.5%, or, for an item
the shop doesn't stock, when it is left unmatched. Cases are in \`test/eval-cases.ts\`.${usesModel ? "" : " The two image cases need a vision model and are skipped here."}

| Case | Kind | Right | Notes |
|---|---|---|---|
${rows.map((r) => `| ${r.id} | ${r.kind} | ${r.correct}/${r.total} | ${r.notes.join("; ") || ""} |`).join("\n")}
`;
  fs.mkdirSync("docs", { recursive: true });
  const file = usesModel ? "docs/EVAL.md" : "docs/EVAL-offline.md";
  fs.writeFileSync(file, md);
  console.log(`wrote ${file}`);
}
