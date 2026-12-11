# Mai Shago: an AI shopkeeper for Nigerian provision stores

**Agent Stack 48 · Human+Tech Week track**

Naira prices move every week. A provision store owner gets a new price list from the wholesaler on
WhatsApp, then reprices hundreds of items from memory, and the margin quietly disappears. Mai Shago
("shopkeeper" in Hausa) reads that price list, works out selling prices that protect the margin, and
waits for the owner to approve each one. It also tracks stock and sales and answers questions in
English, Pidgin or Hausa.

The owner stays in charge. The agent can read, count and suggest. It cannot change a price.

## What it does

| Owner asks or sends | Mai Shago does |
|---|---|
| A WhatsApp screenshot, a photo of a written list, or pasted text | Reads each line, matches it to the shop's products, works out the unit cost from the pack size, and drafts a new selling price at the category's target margin |
| — | Flags lines that need a human: now selling at a loss, cost jumped over 15%, pack size looks wrong, item not stocked |
| Approvals screen | Owner edits a price if they want, sees the new margin and weekly profit change live, and approves or keeps the old price |
| "Profit on Indomie this week?" | Revenue, cost, profit and margin for any product and period, in Lagos time |
| "I get ₦150k, wetin I go buy?" | A restock plan in whole cartons: items about to run out first, then the best profit per naira, never more than two weeks' stock |
| "Who sells Peak cheapest?" | Every supplier's latest quote and how much the cost has risen |
| "Today's brief" | Sales and profit vs yesterday, top earners, what's low, what waits for approval |
| Claude Desktop or any MCP client | The same 13 tools, over MCP |

## How it's built

```
 Owner's phone (web app)                  Other agents (Claude Desktop, Claude Code)
     │ chat · photo · approve                     │ MCP (stdio)
     ▼                                            ▼
 Express API ─── POST /api/proposals/:id/decision   ← the only way a price changes
     │
 Claude agent loop (Opus 5.5 · tool use · vision · refusal fallback)
     │
 13 shop tools ── pricing engine (plain code) ── SQLite: products, sales, restocks,
                                                  supplier quotes, proposals, audit log
 Offline mode (rules only) when no API key is set
```

Design choices:

1. **Claude reads, code counts.** Claude turns messy lists (emoji, "18.4k", "ctn(48)", Pidgin, Hausa,
   photos) into structured lines and matches them to products. Unit cost, margin, rounding to
   ₦10/₦50/₦100 steps by price band, restock maths and supplier ranking are deterministic code. Every number the agent
   says comes from a tool result.
2. **Human approval is enforced by the architecture, not by a prompt.** There is no approve or set-price
   tool, for the agent or over MCP. `propose_price_updates` writes proposals; only the owner's button
   calls `decideProposal`. A test checks this (`test/smoke.ts`).
3. **Everything is logged.** Each sale, delivery, price list read and decision goes in an audit log with
   who did it: owner, agent or system.
4. **One tool set, two doors.** The in-app agent and the MCP server share `src/tools.ts`, so other agents
   can use the shop without new code.
5. **Works on a cheap phone.** One mobile page, no app install, photos shrunk on the phone before upload.

Model settings: `claude-opus-5-5` at effort `medium` (change with `MODEL` and `EFFORT`). Server-side
refusal fallback is on (`fallbacks: "default"`), so a declined request is retried on a fallback model.
Thinking runs in adaptive mode; earlier turns are sent back unchanged so the model can reuse its reasoning.

## Accuracy

`npm run eval` runs 14 price lists (clean, WhatsApp emoji, "k" prices, per-piece prices, tables, Pidgin,
Hausa, "was/now" lines, look-alike brands, items not stocked, a WhatsApp screenshot and a photo of a
paper list) through the same path the app uses, and grades every line: right product and unit cost
within 1.5%, or correctly left unmatched.

- Rules-only offline parser: **35/39 text lines (89.7%)**, 0 wrong matches. It misses Hausa words and
  "was X now Y" lines. Results in [docs/EVAL-offline.md](docs/EVAL-offline.md).
- Claude: run `npm run eval` with a key set; results go to `docs/EVAL.md`.

## Run it

Needs Node 20+.

```bash
npm install
export ANTHROPIC_API_KEY=...      # optional; without it the app runs in offline mode
npm start                         # http://localhost:3000
```

```bash
npm test          # pricing, approval gate, restock plan, supplier comparison, agent loop (fake API)
npm run eval      # price-list reading accuracy
npm run seed      # reload demo data
npm run mcp       # MCP server on stdio
```

Use it from Claude Desktop by adding to `claude_desktop_config.json`:

```json
{ "mcpServers": { "mai-shago": { "command": "npx", "args": ["tsx", "/path/to/mai-shago/src/mcp.ts"] } } }
```

Settings: `PORT`, `DB_PATH`, `SHOP_NAME`, `MODEL`, `EFFORT`, `ALLOW_RESET=false` to lock the demo reset.

The demo shop is "Assad Provisions, Bauchi": 43 real Nigerian products, 30 days of seeded sales
(busier Fridays and Saturdays) and three past supplier quotes. Sample images are in `test/fixtures/`.

## Why it matters

- **Who:** Nigeria has millions of small provision shops and kiosks. Most reprice by memory or a
  notebook. Inflation means costs change every few weeks, so wrong prices cost real money.
- **What changes for the owner:** a supplier list takes minutes instead of an evening; no item sells
  below cost by accident; cash goes to stock that actually sells.
- **Human agency:** the agent does the reading and the maths. The owner decides every price, sees why,
  and can override it. Nothing is hidden.
- **Adoption path:** works with what owners already do (forward the supplier's WhatsApp), runs in any
  phone browser, and can spread through wholesalers who send lists to hundreds of shops.

## Roadmap

1. WhatsApp Business channel (needs Meta business verification).
2. Voice notes in Hausa and Pidgin.
3. Shared supplier price feed across shops in a market, with consent.
4. Point-of-sale sync and offline-first phone app.
5. Credit sales ("book") tracking for regular customers.

## Project layout

```
src/agent.ts      Claude tool loop, system prompt, history handling
src/tools.ts      the 13 tools (shared by agent and MCP)
src/shop.ts       products, sales, stock, matching, price proposals, approvals
src/insights.ts   restock planner, supplier comparison, profit impact, daily brief
src/pricing.ts    margin and naira rounding
src/fallback.ts   offline mode
src/mcp.ts        MCP server
src/server.ts     HTTP API
public/           the phone web app
test/             smoke tests, agent-loop test, eval cases and runner, sample images
docs/             plan, eval results
```

Built during Agent Stack 48 (11 to 13 December 2026). All code was written after kickoff.
