# Lablab submission draft

**Title:** Mai Shago: the AI shopkeeper that reprices your store, you approve

**Short description (one line):** Forward your supplier's WhatsApp price list and Mai Shago works out safe
selling prices; count your fast sellers at closing and it records the day's sales and writes tomorrow's order for
each supplier on WhatsApp. The shop owner approves every price change.

**Track:** Human+Tech Week special track (Future of Work & Human Agency; Human+AI Collaboration & Trust)

**Tags:** Gemini, Google AI Studio, Claude, MCP, AI agents, tool use, vision, retail, Africa, Nigeria, human-in-the-loop, TypeScript, SQLite

**Long description:**

Nigeria has about 38.4 million micro businesses, and a third of them (33.3%, about 12.8 million) are in
wholesale and retail trade (NBS/SMEDAN MSME survey, 2021 report). Many are provision stores that buy from wholesalers and sell by the piece. Food
inflation was 19.13% year on year in October 2026 (NBS), so wholesalers send new price lists every few
weeks, usually as a WhatsApp message or a photo. Owners reprice from memory, and items quietly end up
selling at a loss.

What shops use today: a notebook and memory; record-keeping and online-store apps such as Bumpa and Moniepoint's
Moniebook; WhatsApp AI assistants such as Omata and Timart; and ordering apps such as Omnibiz, which sells from its
own catalogue. As far as we could find, none of them takes the price list a supplier sends, checks every price in
code and waits for the owner's approval. Provision stores are one part of the 12.8 million trade businesses, and
there is no official count of them alone, so we size from where we start: 500 paying shops in Bauchi and Jos at the
proposed ₦3,000 a month (about the profit on 2½ cartons of Indomie) is about ₦18 million in year one, and 10,000
shops across the north is about ₦360 million a year. Price and take-up are assumptions to test with owners.

Mai Shago ("shopkeeper" in Hausa) is a tool-use agent that runs on Gemini's free tier, with Claude as a drop-in
alternative, so a shop pays nothing for the AI to start. The owner forwards the price list as text,
a screenshot or a photo of paper. The model reads it, even with emoji, "18.4k" prices, Pidgin or Hausa, and
matches each line to the shop's products. Plain code then works out the unit cost from the pack size and
a selling price at the shop's target margin, rounded the way Nigerian shops price. Lines that need a human
are flagged: now selling at a loss, big cost jump, odd pack size, item not stocked.

Before any suggestion reaches the owner, plain code checks the price the model read: pack maths, a missing
or extra zero, a carton price read as one unit, a cost far outside what that supplier charged before, the
same item at two prices, a price at or below cost, and text in the list that tries to give the AI orders. In
a test with 477 planted mistakes it held 465 (97%) and wrongly held none of 159 honest prices. A held price
needs a second, deliberate tap to approve, and no price can ever be approved at or below cost. Judges can try to sneak a bad price past it on the live demo.

The owner sees each suggestion with the new margin and how much more or less profit it makes a week, edits
it if they like, and approves or keeps the old price. The agent has no tool that can change a price; only
the owner's button can, and the server checks the owner's PIN on every approval (on the public demo the PIN
is 1234 and shown on the screen, so judges can test it; a wrong PIN changes nothing and is logged). Every action goes in an audit log where each record is chained to the one before it
by a SHA-256 hash, so an edit to any past record is caught at that record; the demo has a button to try it.

Mai Shago also watches how fast each item sells. It compares this week's pace with the three weeks before,
works out how many days of stock are left, and allows for the supplier's lead time. When a best seller will
run out before a new delivery could arrive, the owner gets a restock alert as soon as they open the app: what
to order, how many cartons, what it costs and the last day to order. In the December rush it catches Milo, Malt
and Peak sachets selling much faster than usual days before a fixed reorder level would. The demo uses a real Bauchi
store's items and prices.

It also fits the end of the day. Typing every sale is too much work for a busy shop, so at closing the owner
taps Close shop and counts what's left of the 12 fastest sellers, about two minutes. Each box starts at what a
usual day would leave, so most need one tap or none. What sold since the last count is the shelf by the books
minus the count; plain code records those sales at today's price, fixes the stock, and builds tomorrow's order
from the restock alerts, grouped by the cheapest supplier on record. Each supplier gets a "Send on WhatsApp"
button that opens WhatsApp with the order written; the owner picks the chat and presses send. The next morning
the app opens on a brief with yesterday's numbers and that order. A typed "sold 2 milo sachet" is recorded by
plain code too, without spending AI quota, and when a name fits two products it asks which one.

Most shops also sell on credit ("bashi") to regulars and keep it in a notebook. Mai Shago keeps the credit
book: "Musa took 2 peak sachet on credit" records the sale and the debt, "Musa paid 5000" takes it off, and
the Credit tab lists who owes and for how long, with a polite WhatsApp reminder for each. The morning brief
says the total owed and who is two weeks late.

The same agent answers questions about the shop: profit on a product this week, what to restock,
which items tie up cash, which supplier is cheapest, how much a cost has risen. "I get ₦150k, wetin I go
buy?" gets a restock plan in whole cartons that covers the alerted items first. All 17 tools are also
an MCP server, so Claude Desktop or any other agent can work with the shop.

**Human+Tech Week fit:**
1. Defined need: provision-store owners reprice from memory while supplier costs change every few weeks, so
   items quietly sell at a loss and best sellers run out.
2. Working agent: live at mai-shago.vercel.app with no sign-up, on 53 real items and supplier quotes from a
   Bauchi store. Gemini picks from 17 tools; other agents use the same tools over MCP.
3. Human agency: the agent reads and suggests; only the owner's PIN-protected button changes a price, there is
   no approve tool for the agent (a test fails the build if one is added), and nothing can be approved at or
   below cost. Every action is in a hash-chained log that says who did it.
4. Improvement over today: before the checker, each of 477 planted price mistakes could be approved with one
   tap. The checker holds 465 and flags 11 more, and wrongly holds none of 159 honest prices. A supplier list takes minutes instead of an evening.
5. Adoption path: runs in any phone browser, starts from the WhatsApp list the owner already gets, speaks
   English, Pidgin and Hausa, and the AI costs nothing on Gemini's free tier. Proposed price ₦3,000 a month;
   wholesalers who send lists to hundreds of shops are the route to spread. MIT licensed.

**Architecture (for the form):**

Phone web app → Express API → agent loop on Gemini (free tier, tool use + vision; Claude selectable by
env) → 17 shared tools → deterministic pricing, restock-alert and planning code → SQLite (products, sales, restocks,
supplier quotes, price proposals, audit log; on Vercel it is saved to a private Blob file after each change, so the
shared demo keeps approvals across reloads). The same tools are exposed over MCP: hosted at /mcp (Streamable HTTP) and locally over stdio. Price changes
are proposals; the only route that applies one is the owner's approval endpoint. An offline rules-only
mode keeps the app working with no API key. Tested with unit checks, fake-API loop tests for Gemini and
Claude, a 14-case price-list accuracy eval (39/39 typed lines, 16/16 photo lines), and a 477-mistake
price-checker eval; the tests run on GitHub Actions on every push. Two real Gemini runs on the sample photos are saved and replay in the app, so judges can
watch the agent work even when the free tier's daily limit has run out. When the limit is near, the sample
photos fall back to the AI's saved reading of the same photo, re-run through the real price tools and checker
and labelled as such, so the demo keeps working. The app switches to Hausa in one tap.

**Links:** GitHub: https://github.com/Sireadell/mai-shago · Live demo: https://mai-shago.vercel.app (owner PIN 1234) · Video: _(add the YouTube or Drive link after upload)_ · Slides: https://github.com/Sireadell/mai-shago/blob/main/docs/slides.pdf · Cover: https://github.com/Sireadell/mai-shago/blob/main/docs/cover.png

---

# Demo video script (about 4¾ minutes)

One-take checklist with timings: docs/RECORDING.md

Record the phone-sized app in a browser window (or on a phone with screen recording). Speak plainly.

**0:00–0:30 Problem.** Show slide 2.
"This is Mallam Sani's provision store in Bauchi. Every few weeks his wholesaler sends a new price list
on WhatsApp. Food inflation is 19% a year. He reprices 40 products from memory, and some end up selling
at a loss without him knowing."

**0:30–1:20 Read a price list.** In Chat, tap "Sample WhatsApp screenshot", send.
"I forward the supplier's screenshot. Mai Shago reads every line and matches it to my products." Point at
the tool chips under the reply. "It warns me Power Oil and Indomie Super Chicken are now selling at a loss, and Titus sardine isn't
something I stock."

**1:20–2:00 Approve.** Open Approvals.
"Every change waits for me. Here's Indomie Super Chicken: cost went from ₦332 to ₦350, the same as my selling price, so it suggests ₦370. I can see the
margin, and how much more profit it makes a week at today's sales." Edit one price, approve it. Tap "Keep" on another.
"The agent can't change a price by itself. Only this button can."

**2:00–2:40 Restock alerts.** Reload the app.
"When I open it in the morning, it tells me what to reorder. Indomie and Coke run out tomorrow, so order today.
Milo, Malt and Peak sachets are selling much faster than usual in the December rush, so order by Monday." Open Stock, show
the alert cards, change supplier lead time from 2 to 5 days. "If my supplier is slower, more items come up."

**2:40–3:05 Ask the shop.** Back in Chat, type "I get 150k, wetin I go buy?"
"It answers in Pidgin, plans whole cartons, items about to run out first, and tells me the expected profit." Tap "Cheapest supplier".

**3:05–3:35 Close shop.** Tap "Close shop: count and order". Change two counts, save. Tap "Send on WhatsApp" on one supplier.
"At closing I count my fast sellers. Two minutes. Mai Shago records the day's sales from my count and writes
tomorrow's order for each supplier, ready to send on WhatsApp. Tomorrow morning it opens on that order."

**3:35–4:00 Trust and openness.** Open Log. "Everything is recorded: what the agent did and what I decided."
Show Claude Desktop calling the MCP tools (or a terminal running `npm run mcp` with a client).
"The same tools work for any AI agent through MCP."

**4:00–4:45 Slides.** Market, how it makes money, competitors, accuracy results, roadmap.
"It's built for how shops already work: WhatsApp, a cheap phone, Pidgin and Hausa."
