// Checks the Gemini tool loop against a local fake generateContent API (no key, no network).
// The fake asks for a tool, then checks the result came back with the call's id and the
// thought signature, then answers in text. A photo goes in as inlineData.
process.env.DB_PATH = ":memory:";
import assert from "node:assert/strict";
import http from "node:http";

const calls: any[] = [];
const server = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const body = JSON.parse(raw);
    calls.push({ url: req.url, headers: req.headers, body });
    const last = body.contents.at(-1);
    const isResult = last.parts.some((p: any) => p.functionResponse);
    // first call of the test: answer 429 once, to check the retry
    if (calls.length === 1) { res.writeHead(429, { "content-type": "application/json" }); res.end(JSON.stringify({ error: { message: "slow down" } })); return; }
    const parts = isResult
      ? [{ text: "Order Indomie today." }]
      : [{ functionCall: { id: "call_1", name: "restock_alerts", args: { lead_time_days: null } }, thoughtSignature: "c2lnLTE=" }];
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }] }));
  });
});
await new Promise<void>((r) => server.listen(0, r));
process.env.GEMINI_BASE_URL = `http://127.0.0.1:${(server.address() as any).port}`;
process.env.GEMINI_API_KEY = "test-key";
process.env.LLM_PROVIDER = "gemini";

const { chat } = await import("../src/agent.js");
const r = await chat("g1", "what should I restock?", { media_type: "image/png", data: "aGVsbG8=" });
server.close();

assert.equal(calls.length, 3, "one retry after 429, then tool call, then answer");
const first = calls[1];
assert.match(first.url, /\/v1beta\/models\/gemini-4-hydrogen:generateContent$/);
assert.equal(first.headers["x-goog-api-key"], "test-key");
assert.match(first.body.systemInstruction.parts[0].text, /Mai Shago/);
const decls = first.body.tools[0].functionDeclarations;
assert.ok(decls.some((d: any) => d.name === "restock_alerts" && d.parametersJsonSchema));
assert.ok(!decls.some((d: any) => /approve|set_price/.test(d.name)));
assert.deepEqual(first.body.contents[0].parts[0], { inlineData: { mimeType: "image/png", data: "aGVsbG8=" } });
const sent = calls[2].body.contents;
assert.equal(sent.at(-2).role, "model");
assert.equal(sent.at(-2).parts[0].thoughtSignature, "c2lnLTE=", "thought signature passed back unchanged");
const fr = sent.at(-1).parts[0].functionResponse;
assert.equal(fr.id, "call_1"); assert.equal(fr.name, "restock_alerts");
assert.ok(fr.response.result.count > 0);
assert.equal(r.mode, "gemini");
assert.equal(r.text, "Order Indomie today.");
assert.equal(r.trace[0].tool, "restock_alerts");
console.log("ok - gemini loop: request shape, retry, tool call with id and signature, final answer");
