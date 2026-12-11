# Lablab submission draft

**Title:** Mai Shago: the AI shopkeeper that reprices your store, you approve

**Short description (one line):** Forward your supplier's WhatsApp price list; Mai Shago works out safe
selling prices, tracks stock and profit, and plans restocks, while the shop owner approves every change.

**Track:** Human+Tech Week special track (Future of Work & Human Agency; Human+AI Collaboration & Trust)

**Tags:** Claude, Anthropic, MCP, AI agents, tool use, vision, retail, Africa, Nigeria, human-in-the-loop, TypeScript, SQLite

**Long description:**

Nigeria has about 39.7 million micro, small and medium businesses, almost all of them micro
(NBS/SMEDAN 2020 survey). Many are provision stores that buy from wholesalers and sell by the piece. Food
inflation was 19.13% year on year in October 2026 (NBS), so wholesalers send new price lists every few
weeks, usually as a WhatsApp message or a photo. Owners reprice from memory, and items quietly end up
selling at a loss.

Mai Shago ("shopkeeper" in Hausa) is an agent built on Claude. The owner forwards the price list as text,
a screenshot or a photo of paper. Claude reads it, even with emoji, "18.4k" prices, Pidgin or Hausa, and
matches each line to the shop's products. Plain code then works out the unit cost from the pack size and
a selling price at the shop's target margin, rounded the way Nigerian shops price. Lines that need a human
are flagged: now selling at a loss, big cost jump, odd pack size, item not stocked.

The owner sees each suggestion with the new margin and how much more or less profit it makes a week, edits
it if they like, and approves or keeps the old price. The agent has no tool that can change a price; only
the owner's button can. Every action goes in an audit log.

The same agent answers questions about the shop: profit on a product this week, what is running low,
which items tie up cash, which supplier is cheapest, how much a cost has risen. "I get ₦150k, wetin I go
buy?" gets a restock plan in whole cartons that covers items about to run out first. All 13 tools are also
an MCP server, so Claude Desktop or any other agent can work with the shop.

**Architecture (for the form):**

Phone web app → Express API → Claude Opus 5.5 agent loop (tool use + vision, server-side refusal
fallback) → 13 shared tools → deterministic pricing and planning code → SQLite (products, sales, restocks,
supplier quotes, price proposals, audit log). The same tools are exposed over MCP (stdio). Price changes
are proposals; the only route that applies one is the owner's approval endpoint. An offline rules-only
mode keeps the app working with no API key. Tested with unit checks, a fake-API agent-loop test and a
14-case price-list accuracy eval.

**Links:** GitHub: _(to add)_ · Live demo: _(to add)_ · Video: _(upload MP4)_ · Slides: _(upload PDF)_ · Cover: _(upload 16:9)_

---

# Demo video script (about 4 minutes)

Record the phone-sized app in a browser window (or on a phone with screen recording). Speak plainly.

**0:00–0:30 Problem.** Show slide 2.
"This is Mallam Sani's provision store in Bauchi. Every few weeks his wholesaler sends a new price list
on WhatsApp. Food inflation is 19% a year. He reprices 40 products from memory, and some end up selling
at a loss without him knowing."

**0:30–1:20 Read a price list.** In Chat, tap "Sample WhatsApp screenshot", send.
"I forward the supplier's screenshot. Mai Shago reads every line and matches it to my products." Point at
the tool chips under the reply. "It warns me Power Oil is now selling at a loss, and Golden Morn isn't
something I stock."

**1:20–2:00 Approve.** Open Approvals.
"Every change waits for me. Here's Indomie: cost went from ₦262 to ₦280, it suggests ₦320. I can see the
margin, and that I'd make about ₦2,100 more a week at today's sales." Edit one price, approve it. Tap "Keep" on another.
"The agent can't change a price by itself. Only this button can."

**2:00–2:50 Ask the shop.** Back in Chat, type: "How much I gain for Indomie this week?" then
"I get 150k, wetin I go buy?"
"It answers in Pidgin, from my real sales. And with ₦150,000 it plans whole cartons, items about to run out
first, and tells me the expected profit." Tap "Cheapest supplier".

**2:50–3:20 Trust and openness.** Open Log. "Everything is recorded: what the agent did and what I decided."
Show Claude Desktop calling the MCP tools (or a terminal running `npm run mcp` with a client).
"The same tools work for any AI agent through MCP."

**3:20–4:15 Slides.** Market, how it makes money, competitors, accuracy results, roadmap.
"It's built for how shops already work: WhatsApp, a cheap phone, Pidgin and Hausa."
