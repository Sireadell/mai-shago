// Which model provider runs the agent. Set LLM_PROVIDER to force one; otherwise the first key found wins.
// gemini: Google's Gemini API (has a free tier). claude: Anthropic's Claude API. offline: rule-based fallback.
export type Provider = "gemini" | "claude" | "offline";

export function provider(): Provider {
  const forced = (process.env.LLM_PROVIDER ?? "").toLowerCase();
  if (forced === "gemini" || forced === "claude" || forced === "offline") return forced;
  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return "claude";
  return "offline";
}

export const GEMINI_MODEL = () => process.env.GEMINI_MODEL ?? "gemini-4-hydrogen";
export const CLAUDE_MODEL = () => process.env.MODEL ?? "claude-opus-5-5";

export function providerLabel(p = provider()): string {
  return p === "gemini" ? `Gemini (${GEMINI_MODEL()})` : p === "claude" ? `Claude (${CLAUDE_MODEL()})` : "offline parser";
}
