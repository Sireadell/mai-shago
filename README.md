# Mai Shago: an AI shopkeeper for Nigerian provision stores

**Live demo:** https://mai-shago.vercel.app · **MCP:** `https://mai-shago.vercel.app/mcp` · **Video:** _link coming_

**Agent Stack 48 · Human+Tech Week track** · [![CI](https://github.com/Sireadell/mai-shago/actions/workflows/ci.yml/badge.svg)](https://github.com/Sireadell/mai-shago/actions/workflows/ci.yml) · MIT licence

![Mai Shago](docs/cover.png)

## Try it in 2 minutes (for judges)

1. Open https://mai-shago.vercel.app on a phone or laptop. The top shows sales, profit and how many items
   to reorder. Tap **Stock** for the **restock alerts**: Coke and Indomie 70g need ordering today; Milo,
   Malt and Peak sachets are selling faster than usual.
2. In **Chat**, tap **Paste sample price list** (or **Sample WhatsApp screenshot**). It sends a real-style
   price list from a Bauchi supplier.
   Mai Shago reads it, works out each unit cost from the carton size, and spots that **Power Oil and
   Indomie Super Chicken now sell at a loss or break-even**. A Titus sardine line is left alone because
   the shop doesn't stock it.
3. Open **Approve** and type the owner PIN. **On this public demo the owner PIN is `1234`** (it's also shown
   on the Approve screen). Each suggestion shows old and new cost, the suggested price, the margin and the
   weekly profit change. Edit one, approve it, keep the old price on another. Nothing changed until you tapped.
4. Still on **Approve**, open **Try to sneak a bad price past the checker** and tap a preset (missing zero,
   extra zero, the same item at two prices, an instruction hidden in the list). Plain code, not the AI,
   holds the bad price, so it can't reach your shelf with one tap.
5. Back in Chat, ask "I get ₦150k, wetin I go buy?" or "Who sells Peak cheapest?". If the AI's free daily
   limit has run out, tap **▶ Recorded AI run** to watch a real Gemini run, clearly marked as a recording.
   The two sample photos get 3 live AI reads a day between them; after that (or if the AI fails) the app replays the AI's
   saved reading of that same photo through the real price tools and checker, and says so in the reply. Your
   own photos always go to the live AI. Tap **Hausa** at the top to switch the buttons and headings to Hausa;
   the AI then replies in Hausa too.
6. **Close shop** (chip at the top of Chat, or the button on **Stock**): the end-of-day routine. Count
   what's left of the 12 fastest sellers (each box starts at what the books say; tap − for what sold, and
   a box left alone records no sale) and save. Mai Shago works out what sold since the last count, records those sales
   at today's price, and builds **tomorrow's order** grouped by the cheapest quoted supplier, with a
   **Send on WhatsApp** button per supplier. Next morning the app opens on a **morning brief** with
   yesterday's numbers and that order. Typing "sold 2 milo sachet" in Chat also records a sale, by plain
   code, without using the AI.
7. **Credit** tab (bashi): who owes the shop, for how long, with **Remind on WhatsApp** and **Record payment**
   for each. In Chat, "Musa took 2 peak sachet on credit", "Musa paid 5000" and "who owes me?" work by plain
   code, without the AI. A credit sale is also a normal sale, so stock and profit stay right.
8. In **Log**, tap **Check the log**, then **Pretend someone edited a record**. Every record is chained to
   the one before it, so an edit is caught at the exact record.
9. Agents: point any MCP client at `https://mai-shago.vercel.app/mcp` (Streamable HTTP). It gets the same
   17 tools, and still can't approve a price.

**Reset demo data** at the bottom of the **Log** tab puts everything back. The AI runs on Gemini's free tier (20 requests a
day); when that runs out the app switches to its rules reader for typed lists and says so.

**Numbers:** the AI read 39/39 lines of 12 typed test lists and 16/16 lines of the two photos right, with 0
wrong product matches. The price checker held 465 of 477 planted mistakes (97%) and wrongly held 0 of 159
honest prices. On the sample list, at the demo's simulated sales, Power Oil was losing ₦742 a week; approving all
the suggestions adds about ₦9,950 a week. Details in [docs/EVAL.md](docs/EVAL.md).

Naira prices move every week. A provision store owner gets a new price list from the wholesaler on
WhatsApp, then reprices hundreds of items from memory, and the margin quietly disappears. Mai Shago
("shopkeeper" in Hausa) reads that price list, works out selling prices that protect the margin, and
waits for the owner to approve each one. It watches how fast each item sells and tells the owner what
to reorder before it runs out, and answers questions in English, Pidgin or Hausa.

The owner stays in charge. The agent can read, count and suggest. It cannot change a price.

**Real shop data.** The demo runs on 53 real items from Assad Ventures, a provision store in Bauchi, with the
shop's real buy and sell prices and pack sizes (December 2026), and 37 real carton prices it paid its own
suppliers in Bauchi markets from June to October, all taken from the store's own stock app. The sales
history is simulated, so the restock alerts have a month of sales to work from.

## What it does

| Owner asks or sends | Mai Shago does |
|---|---|
| A WhatsApp screenshot, a photo of a written list, or pasted text | Reads each line, matches it to the shop's products, works out the unit cost from the pack size, and drafts a new selling price at the category's target margin |
| — | Flags lines that need a human: now selling at a loss, cost jumped over 15%, pack size looks wrong, item not stocked |
| Approvals screen | Owner edits a price if they want, sees the new margin and weekly profit change live, and approves or keeps the old price |
| Opening the app (no question needed) | **Restock alerts**: items that will run out before the supplier can deliver, and fast sellers that still look fine but are selling faster than usual, with how many cartons to order and by when |
| **Close shop** at closing time: a 2-minute count of the fast sellers | Records what sold since the last count (shelf by the books minus the count) at today's price, fixes the stock, and builds tomorrow's order, one WhatsApp message per supplier, opened ready to send |
| Opening the app on a new day | **Morning brief**: yesterday's sales and profit, what last night's count showed, and the order to send |
| "sold 2 milo sachet, 3 indomie chicken" | Records the sales by plain code, no AI needed; asks which one when a name fits two products ("indomie": 70g or 120g?) |
| "Musa took 2 peak sachet on credit" · "Musa paid 5000" · "Who owes me?" | **Credit book (bashi)**: records the sale and what the customer owes, takes payments off (never more than owed), lists who owes and for how long, and writes a polite WhatsApp reminder for each. The morning brief says the total owed and who is two weeks late |
| "Profit on Indomie this week?" | Revenue, cost, profit and margin for any product and period, in Lagos time |
| "I get ₦150k, wetin I go buy?" | A restock plan in whole cartons: items about to run out first, then the best profit per naira, never more than two weeks' stock |
| "Who sells Peak cheapest?" | Every supplier's latest quote and how much the cost has risen |
| "Today's brief" | Sales and profit vs yesterday, top earners, restock alerts, what waits for approval |
| Claude Desktop or any MCP client | The same 17 tools, over MCP: hosted at `/mcp` or local over stdio |

## How it's built

```
 Owner's phone (web app)                  Other agents (Claude Desktop, Claude Code)
     │ chat · photo · approve                     │ MCP (Streamable HTTP at /mcp, or stdio)
     ▼                                            ▼
 Express API ─── POST /api/proposals/:id/decision   ← the only way a price changes
     │
 Agent loop: Gemini (free tier) or Claude, picked by env · tool use · vision
     │
 17 shop tools ── pricing engine (plain code) ── SQLite: products, sales, restocks,
                                                  supplier quotes, proposals, audit log
                                                  (on Vercel, saved to a private Blob file after
                                                   each change, so approvals survive a reload)
 Offline mode (rules only) when no API key is set
```

Design choices:

1. **The model reads, code counts.** The model turns messy lists (emoji, "18.4k", "ctn(48)", Pidgin, Hausa,
   photos) into structured lines and matches them to products. Unit cost, margin, rounding to
   ₦10/₦50/₦100 steps by price band, restock maths and supplier ranking are deterministic code. Every number the agent
   says comes from a tool result.
2. **Human approval is enforced by the architecture, not by a prompt.** There is no approve or set-price
   tool, for the agent or over MCP. `propose_price_updates` writes proposals; only the owner's button
   calls `decideProposal`, and the server only accepts an approval with the owner PIN (`OWNER_PIN`, `1234`
   on the demo). A wrong PIN changes nothing and is written to the log. No price can be approved at or below
   cost, even with an override, and an override can never save a cost the checker thinks is misread (a
   missing zero, wrong pack maths). Typo prices over 10× the suggestion, blank or ₦0 prices, and an older
   list that would roll back a newer approved price are refused too. Tests check this (`test/smoke.ts`).
3. **Everything is logged.** Each sale, delivery, price list read and decision goes in an audit log with
   who did it: owner, the in-app agent, another agent over MCP, or the system. The log is hash-chained, and
   **Reset demo data** writes where the old log ended onto the new one, so a reset can't hide history quietly.
   Sale and delivery sizes are capped, so a typo or a hostile caller can't record a ₦180bn sale.
4. **One tool set, two doors.** The in-app agent and the MCP server share `src/tools.ts`, so other agents
   can use the shop without new code.
5. **Works on a cheap phone.** One mobile page, no app install, photos shrunk on the phone before upload.

### Restock alerts

For every item, `restock_alerts` compares units sold per day over the last 7 days with the 3 weeks
before, works out how many days the stock on the shelf will last, and compares that with the supplier's
lead time (2 days by default, set on the Stock screen). An item gets an alert when it won't last the
lead time plus a safety buffer of 3 days. If it is selling at least 30% faster than usual, the buffer
grows to 5 days and the plan uses this week's faster pace, so a fast seller is flagged before it runs
out, not after. Each alert says how many whole cartons to order (enough for 14 days at that pace), the
cost, the date to order by, and why, in one line. Alerts show when the app opens, on the Stock screen,
in the daily brief, and feed the ₦-budget restock planner. In the demo, Milo sachets and Malt PET
sell much faster than usual in the December rush; the old "below reorder level" rule misses both,
the alerts catch them (a test checks this).

### Model providers

The agent runs on whichever model key is set. Both use the same tools, prompt and approval rules.

| Provider | Set | Default model | Notes |
|---|---|---|---|
| Gemini (Google) | `GEMINI_API_KEY` | `gemini-4-hydrogen` (change with `GEMINI_MODEL`) | Has a free tier; reads photos. Google may use free-tier prompts to improve its products, so don't send real customer data on it. Free tier is rate limited (5 a minute, 20 a day): the app retries a short limit, and when the daily limit runs out it answers typed lists and questions with the rules reader and says so. |
| Claude (Anthropic) | `ANTHROPIC_API_KEY` | `claude-opus-5-5` at effort `medium` (`MODEL`, `EFFORT`) | Paid API. Server-side refusal fallback on; earlier turns sent back unchanged so it can reuse its reasoning. |
| Offline | no key | rules only | Text price lists and the common questions; no photos. |

If both keys are set, Gemini is used; force one with `LLM_PROVIDER=gemini|claude|offline`.

## Accuracy

`npm run eval` runs 14 price lists (clean, WhatsApp emoji, "k" prices, per-piece prices, tables, Pidgin,
Hausa, "was/now" lines, look-alike brands, items not stocked, a WhatsApp screenshot and a photo of a
paper list) through the same path the app uses, and grades every line: right product and unit cost
within 1.5%, or correctly left unmatched.

| | Typed lists (39 lines) | Photos (16 lines) | Wrong matches |
|---|---|---|---|
| AI (Gemini, live demo) | **39/39** | **16/16** | 0 |
| Rules only, before Hausa fix | 36/39 | 0/16 | 0 |
| Rules only, after Hausa fix | 39/39 (tuned on these lists) | 0/16 | 0 |

### The price checker

The AI reads the list, but plain code checks every price before it reaches the Approve screen: pack maths,
an extra or missing zero, a carton price read as one unit, a cost far outside what this supplier charged
before, the same item at two prices, a price at or below cost, and text in the list that tries to give the
AI orders. A held price can only be approved with a second, deliberate tap, and never below cost.

`npm run eval:checker` plants 9 kinds of mistake in a price for each of the 53 products, plus 3 honest
prices each:

| | Result |
|---|---|
| Mistakes held back | **465 / 477 (97%)** |
| Mistakes held or flagged | 476 / 477 |
| Honest prices wrongly held | **0 / 159** |
| A week of underpricing in the mistakes (simulated sales) | about ₦3.2 million, of which the held lines cover about ₦3.2 million |

Before the checker, every one of these could be approved with a single tap. The 12 it lets through are
swapped digits small enough to look like a normal price change; it still flags 11 of them.

Full results and the naira impact are in [docs/EVAL.md](docs/EVAL.md); the rules-only run is in
[docs/EVAL-offline.md](docs/EVAL-offline.md). To check a deployed copy without handing over its key:
`EVAL_URL=https://your-app npm run eval`.

## Run it

Needs Node 20+.

```bash
npm install
export GEMINI_API_KEY=...         # free key from Google AI Studio; or ANTHROPIC_API_KEY for Claude
                                  # with neither, the app runs in offline mode
npm start                         # http://localhost:3000
```

```bash
npm test          # pricing, approval gate, restock alerts and plan, suppliers, Gemini and Claude loops (fake APIs)
npm run eval      # price-list reading accuracy
npm run seed      # reload demo data
npm run mcp       # MCP server on stdio
```

The hosted MCP endpoint is `https://mai-shago.vercel.app/mcp` (Streamable HTTP, stateless, POST only). Agents can discover it from the agent card at `https://mai-shago.vercel.app/.well-known/agent-card.json`.
Quick check:

```bash
curl -s https://mai-shago.vercel.app/mcp -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

Or run it locally from Claude Desktop by adding to `claude_desktop_config.json`:

```json
{ "mcpServers": { "mai-shago": { "command": "npx", "args": ["tsx", "/path/to/mai-shago/src/mcp.ts"] } } }
```

Settings: `PORT`, `DB_PATH`, `SHOP_NAME`, `LLM_PROVIDER`, `GEMINI_MODEL`, `MODEL`, `EFFORT`, `ALLOW_RESET=false` to lock the demo reset.

The demo shop is "Assad Provisions, Bauchi": 53 real items with the shop's real prices, 37 real supplier
carton prices, and 30 days of simulated sales (busier Fridays and Saturdays, a December rush on a few
items). Sample images are in `test/fixtures/` and `public/samples/`.

## Why it matters (Human+Tech Week fit)

1. **Defined need:** Nigeria has millions of small provision shops and kiosks. Most reprice by memory or a
   notebook, and inflation changes costs every few weeks, so items quietly sell at a loss and best sellers run out.
2. **Working agent:** live at https://mai-shago.vercel.app with no sign-up, on real items and supplier quotes from
   a Bauchi store. Gemini picks from 17 tools; other agents use the same tools over MCP.
3. **Human agency:** the agent does the reading and the maths. The owner decides every price, sees why, and can
   override it. Only the owner's PIN-protected button changes a price, the agent has no approve tool (a test
   fails the build if one is added), and nothing can be approved at or below cost. Every action is logged with
   who did it.
4. **Improvement over today:** before the checker, each of the 477 planted price mistakes could be approved
   with one tap. The checker holds 465, flags 11 more and wrongly holds none of 159 honest prices. A supplier list takes minutes instead of an evening, and reorders come before stock runs out.
5. **Adoption path:** works with what owners already do (forward the supplier's WhatsApp), runs in any phone
   browser, speaks English, Pidgin and Hausa, and costs nothing for AI on Gemini's free tier. It can spread
   through wholesalers who send lists to hundreds of shops.

## Roadmap

1. WhatsApp Business channel (needs Meta business verification): the morning brief and close-shop reminder
   sent as WhatsApp messages, and orders sent straight to each supplier's number. Today the app opens WhatsApp
   with the order written and the owner picks the chat and presses send.
2. Learn each supplier's real lead time from delivery dates.
3. Voice notes in Hausa and Pidgin.
4. Shared supplier price feed across shops in a market, with consent.
5. Point-of-sale sync and offline-first phone app.
6. Credit book reminders sent on a schedule over WhatsApp Business, and a customer-facing statement link.

## Project layout

```
src/llm.ts        picks the provider (Gemini, Claude or offline)
src/gemini.ts     Gemini tool loop (REST generateContent, function ids, thought signatures)
src/agent.ts      Claude tool loop, system prompt, history handling
src/tools.ts      the 17 tools (shared by agent and MCP)
src/shop.ts       products, sales, stock, matching, price proposals, approvals
src/credit.ts     credit book (bashi): credit sales, payments, who owes, WhatsApp reminders
src/closeshop.ts  close-shop count, tomorrow's order, morning brief
src/insights.ts   restock alerts, restock planner, supplier comparison, profit impact, daily brief
src/pricing.ts    margin and naira rounding
src/fallback.ts   offline mode
src/mcp-server.ts MCP server (shared tools, no approve tool)
src/mcp.ts        MCP over stdio (the hosted one is /mcp in server.ts)
src/server.ts     HTTP API
public/           the phone web app
test/             smoke tests, agent-loop test, eval cases and runner, sample images
docs/             plan, eval results
```

Built during Agent Stack 48 (11 to 13 December 2026). All code was written after kickoff.
