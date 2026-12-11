// Checks the Claude tool loop against a local fake API (no key, no network): npm run test:agent
// The fake returns a tool call, then checks the tool result came back, then answers in text.
process.env.DB_PATH = ":memory:";
import assert from "node:assert/strict";
import http from "node:http";

const bodies: any[] = [];
const server = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const body = JSON.parse(raw);
    bodies.push({ url: req.url, headers: req.headers, body });
    const last = body.messages.at(-1);
    const isToolResult = Array.isArray(last.content) && last.content.some((b: any) => b.type === "tool_result");
    const msg = isToolResult
      ? { content: [{ type: "text", text: "Indomie profit this week is in the tool result." }], stop_reason: "end_turn" }
      : { content: [{ type: "thinking", thinking: "", signature: "sig" }, { type: "tool_use", id: "toolu_1", name: "sales_summary", input: { period: "this_week", product: "indomie" } }], stop_reason: "tool_use" };
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ id: "msg_x", type: "message", role: "assistant", model: body.model, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, ...msg }));
  });
});
await new Promise<void>((r) => server.listen(0, r));
const port = (server.address() as any).port;
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${port}`;
process.env.ANTHROPIC_API_KEY = "test-key";
delete process.env.ANTHROPIC_AUTH_TOKEN;
process.env.LLM_PROVIDER = "claude";

const { chat } = await import("../src/agent.js");
const r = await chat("s1", "profit on indomie this week?");
server.close();

assert.equal(bodies.length, 2);
const first = bodies[0];
assert.match(first.url, /\/v1\/messages/);
assert.equal(first.body.model, process.env.MODEL ?? "claude-opus-5-5");
assert.equal(first.body.fallbacks, "default");
assert.ok(String(first.headers["anthropic-beta"]).includes("server-side-fallback-2026-07-01"));
assert.ok(!("thinking" in first.body) && !("temperature" in first.body) && !("tool_choice" in first.body));
assert.ok(first.body.tools.some((t: any) => t.name === "plan_restock"));
const second = bodies[1].body.messages;
assert.equal(second.at(-2).content[0].type, "thinking", "thinking block passed back unchanged");
const tr = second.at(-1).content[0];
assert.equal(tr.type, "tool_result"); assert.equal(tr.tool_use_id, "toolu_1");
assert.ok(JSON.parse(tr.content).totals.profit > 0);
assert.equal(r.mode, "claude");
assert.equal(r.trace[0].tool, "sales_summary");
console.log("ok - agent loop: request shape, tool call, tool result, final answer");
