// Gemini agent loop over the plain REST generateContent API (no SDK needed).
// Same tools, same system prompt and same rules as the Claude loop in agent.ts.
import { TOOLS, runTool } from "./tools.js";
import { GEMINI_MODEL } from "./llm.js";
import type { AgentReply, ImageInput, TraceStep } from "./agent.js";

type Part = { text?: string; thought?: boolean; thoughtSignature?: string; inlineData?: { mimeType: string; data: string };
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> } };
type Content = { role: "user" | "model"; parts: Part[] };

const MAX_STEPS = 8;
const MAX_HISTORY = 40;
const sessions = new Map<string, Content[]>();

const baseUrl = () => (process.env.GEMINI_BASE_URL ?? "https://generativelanguage.googleapis.com").replace(/\/$/, "");

async function generate(body: unknown): Promise<{ content?: Content; finishReason?: string; blocked?: string }> {
  const url = `${baseUrl()}/v1beta/models/${encodeURIComponent(GEMINI_MODEL())}:generateContent`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
      body: JSON.stringify(body),
    });
    if ((res.status === 429 || res.status >= 500) && attempt < 2) { // free tier is rate limited: back off and retry
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      continue;
    }
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Gemini API ${res.status}: ${j?.error?.message ?? "request failed"}`);
    if (j.promptFeedback?.blockReason) return { blocked: j.promptFeedback.blockReason };
    const c = j.candidates?.[0];
    return { content: c?.content, finishReason: c?.finishReason };
  }
}

function summarize(result: unknown): string {
  const s = JSON.stringify(result);
  return s.length > 140 ? s.slice(0, 137) + "…" : s;
}

export async function chatGemini(sessionId: string, system: string, text: string, image?: ImageInput): Promise<AgentReply> {
  const history = sessions.get(sessionId) ?? [];
  const parts: Part[] = [];
  if (image) parts.push({ inlineData: { mimeType: image.media_type, data: image.data } });
  parts.push({ text: text || "Here is a new price list from my supplier." });
  const contents: Content[] = [...history, { role: "user", parts }];

  const tools = [{ functionDeclarations: TOOLS.map(({ name, description, input_schema }) => ({ name, description, parametersJsonSchema: input_schema })) }];
  const trace: TraceStep[] = [];
  let proposals = 0;
  let finalText = "";

  let t0 = Date.now();
  for (let step = 0; step < MAX_STEPS; step++) {
    const r = await generate({ systemInstruction: { parts: [{ text: system }] }, contents, tools });
    if (r.blocked || !r.content) { finalText = "Sorry, I can't help with that one."; break; }
    // keep the model's parts exactly as returned, so thought signatures go back with them
    const modelParts = r.content.parts ?? [];
    contents.push({ role: "model", parts: modelParts });
    finalText = modelParts.filter((p) => p.text && !p.thought).map((p) => p.text).join("\n").trim();
    const calls = modelParts.filter((p) => p.functionCall).map((p) => p.functionCall!);
    if (calls.length === 0) break;

    const responses: Part[] = [];
    for (const call of calls) {
      const input = call.args ?? {};
      try {
        const out = runTool(call.name, input, "agent");
        if (call.name === "propose_price_updates") proposals += (out as any)?.proposals?.length ?? 0;
        trace.push({ tool: call.name, input, ok: true, summary: summarize(out), output: out, ms: Date.now() - t0 });
        responses.push({ functionResponse: { ...(call.id ? { id: call.id } : {}), name: call.name, response: { result: out } } });
      } catch (e: any) {
        const msg = String(e?.message ?? e);
        trace.push({ tool: call.name, input, ok: false, summary: msg, ms: Date.now() - t0 });
        responses.push({ functionResponse: { ...(call.id ? { id: call.id } : {}), name: call.name, response: { error: msg } } });
      }
    }
    contents.push({ role: "user", parts: responses });
    t0 = Date.now();
  }

  // Trim long chats at a fresh owner message, and swap photos already read for a note.
  if (contents.length <= MAX_HISTORY) sessions.set(sessionId, contents);
  else {
    let cut = contents.findIndex((c, i) => i >= contents.length - 20 && c.role === "user" && c.parts.some((p) => p.text));
    if (cut < 0) cut = contents.length - 1;
    sessions.set(sessionId, contents.slice(cut).map((c) => ({ ...c, parts: c.parts.map((p) => (p.inlineData ? { text: "[photo of a price list, already read]" } : p)) })));
  }
  return { text: finalText || "Done.", trace, mode: "gemini", proposals_created: proposals };
}

export function resetGeminiSessions() { sessions.clear(); }
