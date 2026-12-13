// Gemini alone vs the price checker, on 24 planted mistakes and 24 honest changes.
// Needs GEMINI_API_KEY (uses the free tier, one request). Not part of `npm test`.
import { writeFileSync } from "node:fs";
import { aiAloneEval } from "../src/eval-alone.js";
const r: any = await aiAloneEval();
if (r.error) { console.error(r.error); process.exit(1); }
writeFileSync("docs/eval-ai-alone.json", JSON.stringify(r, null, 2));
console.log(`Gemini alone held ${r.ai_held}/${r.mistakes} mistakes, wrongly held ${r.ai_wrongly_held}/${r.honest} honest lines.`);
console.log(`Checker held ${r.checker_held}/${r.mistakes}, wrongly held ${r.checker_wrongly_held}/${r.honest}.`);
