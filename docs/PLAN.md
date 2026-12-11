# Mai Shago — Agent Stack 48 plan

Mai Shago ("shopkeeper" in Hausa) is an AI agent for Nigerian provision stores. It reads supplier price lists
(WhatsApp text, screenshots, photos of handwritten lists), works out margin-safe selling prices, watches how fast
each item sells and says what to reorder before it runs out, and answers the owner's questions. The owner approves every price change. The agent cannot change one.

## 1. What the judges score, and how we hit each point

Sources: the event page and lablab's rule book, read 11 Dec 2026.

| Judging point | Where it comes from | How Mai Shago scores |
|---|---|---|
| Technical execution / Application of technology | Event page; rule book (demo video with all features, working link, good GitHub) | Tool-use agent with vision (Gemini free tier by default, Claude as a drop-in), 14 tools, proactive restock alerts, deterministic pricing engine, SQLite, MCP server, eval harness with measured accuracy, live demo link, clean public repo with commits all after kickoff |
| Innovation / Originality | Event page; rule book (novel approach, competitive analysis) | Turns the supplier's WhatsApp message itself into the input. Price guard that protects margin in an inflationary market. Approval gate built into the architecture, not a prompt |
| Practical utility / Business value | Event page; rule book (market, revenue, scale) | Real daily pain for millions of small shops (wrong prices, best sellers running out); free to run on Gemini's free tier; works on a cheap phone; pricing and distribution model in slides |
| Demonstrated functionality | Event page | Live link with seeded realistic shop, 4-minute video showing every feature |
| Human+Tech requirements | Human+Tech track | Clear human need; human keeps the decision; better than notebook/Excel; adoption path via wholesalers and WhatsApp |
| Presentation | Rule book (under 5 min, problem/solution/value, market, revenue, future plans, competition) | Slides PDF + video script cover each of these |

## 2. Track and prizes

- Enter the **Human+Tech Week** track (Future of Work & Human Agency, and Human+AI Collaboration & Trust). Its prize, the
  $399 summit ticket, is the one this project fits best. Main tracks share no cash pool; the prizes are partner prizes.
- Optional extra chances (each needs your account and your yes):
  - **BoxLite prizes** ($200/$100/$50 credits): host the live demo on BoxLite Cloud instead of Render.
  - **Wellknown prize** (free year of Wellknown Build): list Mai Shago's MCP server in the Wellknown index so other agents can find it.

## 3. Architecture

```
 Owner (phone browser / PWA)          Other AI agents (Claude Desktop, Claude Code, ...)
        |  chat, photo, approve                    |  MCP (stdio)
        v                                          v
 Express API  ──── /api/proposals/:id/decision  (the ONLY route that changes a price)
        |
 Agent loop: Gemini (free tier, default) or Claude, set by env (tool use + vision)
        |  calls
 Shop tools (14) ── pricing engine (deterministic) ── SQLite (products, sales, restocks,
                                                        price lists, proposals, audit log)
 Offline fallback (rule-based) keeps the demo alive with no API key
```

Design choices that matter for judges:
- **The LLM reads; code decides the numbers.** The model extracts items, pack sizes and prices and matches them to the
  catalogue. The pricing engine computes unit cost, target-margin price and rounding (₦10 steps under ₦1,000, then ₦50, then ₦100). Every number
  the agent states comes from a tool result.
- **Human approval is enforced, not requested.** There is no approve tool for the agent or over MCP. Prices change only
  through the owner's button. Every action is in the audit log with who did it.
- **Ask when unsure.** Low-confidence matches, assumed pack sizes and unknown items are flagged on the approval card.

## 4. Features

Built tonight (working):
1. Price list in: paste text, or photo/screenshot (model vision).
2. Price proposals with flags: selling at a loss, big cost jump, margin below target, check pack size, not in catalogue.
3. Approval screen: edit the price, see the new margin live, approve or keep the old price.
4. Stock: days of cover, low-stock alerts, suggested order in supplier packs, record sale/delivery.
5. Questions in plain words: profit by product and period, slow items, what to reorder. English, Pidgin, Hausa.
6. MCP server with the same tools.
7. Audit log and demo reset.

Adding Friday night / Saturday (the "sophistication" layer):
8. **Restock planner under a cash budget**: "I have ₦150,000, what should I buy?" Picks whole cartons that give the
   most profit per naira without overstocking slow items.
9. **Supplier comparison and price history**: keep every supplier's list; "who is cheapest for Peak?"; show how a
   product's cost moved over time (inflation tracker).
10. **Impact before you approve**: each card shows how much more (or less) profit per week the new price makes at
    current sales.
11. **End-of-day brief**: sales, profit, restock alerts and what waits for approval, in one message.
13. **Auto restock alerts** (added at your request): for each item, sales per day this week vs the 3 weeks before,
    days of stock left, and the supplier's lead time (2 days default, set on the Stock screen). Alert when stock won't
    last lead time + 3 days; items selling 30%+ faster than usual get 5 days and use this week's pace, so fast sellers
    are flagged before they run out. Says how many cartons, the cost, the order-by date and why. Shows when the app
    opens, on the Stock screen, in the daily brief, and feeds the budget planner. Demo: Milo and Malta sell about
    twice as fast in the December rush; the old reorder-level rule misses them, the alerts catch them.
14. **Model choice**: Gemini free tier (gemini-4-hydrogen, reads photos) is the default so the demo costs nothing;
    the Claude path stays, switched by env. Same tools and approval rules on both.
12. **Evaluation harness**: about 12 test price lists (clean, messy WhatsApp, Pidgin, screenshot, handwritten photo) with
    expected answers. The README reports extraction and matching accuracy.

Not doing (and why): real WhatsApp Business API needs Meta business verification, which won't happen in 48 hours. The
demo uses WhatsApp screenshots as input instead, which is what shop owners already do. It goes on the roadmap.

## 5. Demo video script (about 4 minutes)

1. 0:00 Problem: naira prices change weekly; small shops reprice by memory and lose margin.
2. 0:30 Forward a WhatsApp screenshot of a supplier's list. Agent reads 9 lines, flags Power Oil sold at a loss and an
   unknown item.
3. 1:20 Approvals: edit one price, approve the rest, keep one. Show weekly profit impact.
4. 2:00 Restock alert that greets the owner when the app opens: Indomie and Coke to order today; Milo and Malta
   selling twice as fast as usual, order by Monday. Open the Stock screen, change the supplier lead time, watch the list change.
5. 2:40 Ask in Pidgin "how much I gain for Indomie this week?"; then "I get ₦150k, wetin I go buy?"
6. 3:10 Audit log; same tools used from Claude Desktop over MCP.
7. 3:30 Slides: architecture, market, pricing, roadmap.

## 6. Submission checklist

| Item | Who |
|---|---|
| Title, short and long description, tags, architecture text | Claude drafts (done) |
| Track: Human+Tech Week | You pick on the form |
| Public GitHub repo | You create the empty repo, Claude pushes; you make it public before submitting |
| Live demo URL | Claude prepares deploy; your yes and account (Render or BoxLite); you paste your free Gemini key there |
| Accuracy on Gemini | Claude runs the eval against the live link once it's up |
| Video MP4 | Claude writes the script; you record |
| Slides PDF, cover image 16:9 | Claude makes |
| Submit on lablab | You, by Sunday 2 PM Lagos (hard close 4 PM) |

## 7. Schedule (Lagos time)

- Fri 7 PM – 1 AM: core (done), then planner, supplier comparison, impact, brief.
- Sat 8 AM – 12 PM: eval harness, sample screenshots/photos, MCP test, UI polish.
- Sat 12 – 4 PM: GitHub push, deploy, README with architecture and eval results.
- Sat 4 – 9 PM: slides PDF, cover image, final script. You record the video Saturday night.
- Sun 8 AM – 12 PM: fixes and a full run-through. Sun by 2 PM: you submit.

## 8. Rules we are keeping

- All code written after kickoff (Fri 5 PM Lagos). The repo history shows it. Price Keeper is the idea's background only;
  no code reused.
- Public repo, working link, video, slides, as the rule book requires.
