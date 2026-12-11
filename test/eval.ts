// Runs the price-list test set through the same path the app uses (chat -> propose_price_updates),
// then grades each expected line: right product and unit cost within 1.5%, or correctly left
// unmatched. Usage: npm run eval   (uses Claude if a key is set, otherwise the offline parser)
// Writes docs/EVAL.md.
process.env.DB_PATH = ":memory:";
import fs from "node:fs";
import path from "node:path";
const { resetDb, getDb } = await import("../src/db.js");
const { chat, llmEnabled, resetSessions } = await import("../src/agent.js");
const shop = await import("../src/shop.js");
const { CASES } = await import("./eval-cases.js");

getDb();
const mode = llmEnabled() ? `Claude (${process.env.MODEL ?? "claude-opus-5-5"})` : "offline parser";
const only = process.argv[2];
type Row = { id: string; kind: string; correct: number; total: number; wrong_matches: number; notes: string[] };
const rows: Row[] = [];

for (const c of CASES.filter((x) => (!only || x.id === only) && (llmEnabled() || !x.image))) {
  resetDb(); resetSessions();
  let image: any;
  if (c.image) image = { media_type: c.image.endsWith(".png") ? "image/png" : "image/jpeg", data: fs.readFileSync(path.join("test", "fixtures", c.image)).toString("base64") };
  const msg = c.image ? "New price list from my supplier" : c.text!;
  try { await chat(`eval-${c.id}`, msg, image); } catch (e: any) { rows.push({ id: c.id, kind: c.kind, correct: 0, total: c.expected.length, wrong_matches: 0, notes: [`error: ${e.message}`] }); continue; }
  const props = shop.listProposals("pending");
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
the shop doesn't stock, when it is left unmatched. Cases are in \`test/eval-cases.ts\`.${llmEnabled() ? "" : " The two image cases need Claude and are skipped here."}

| Case | Kind | Right | Notes |
|---|---|---|---|
${rows.map((r) => `| ${r.id} | ${r.kind} | ${r.correct}/${r.total} | ${r.notes.join("; ") || ""} |`).join("\n")}
`;
  fs.mkdirSync("docs", { recursive: true });
  const file = llmEnabled() ? "docs/EVAL.md" : "docs/EVAL-offline.md";
  fs.writeFileSync(file, md);
  console.log(`wrote ${file}`);
}
