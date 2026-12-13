# Price-list reading: AI vs rules only

Same 14 test lists, same grading (`test/eval.ts`, cases in `test/eval-cases.ts`): a line is right when it is
matched to the correct product and its unit cost is within 1.5%, or, for an item the shop doesn't stock,
when it is left unmatched instead of being matched to the wrong product.

Run on 12 December 2026 against the live demo (https://mai-shago.vercel.app), Gemini `gemini-4-hydrogen`, free tier.

| | Typed lists (12 lists, 39 lines) | Photos (2 lists, 16 lines) | Wrong product matches |
|---|---|---|---|
| **AI (Gemini)** | **39/39 (100%)** | **16/16 (100%)** | 0 |
| Rules only, before the Hausa fix | 36/39 (92%) | 0/16 (can't read photos) | 0 |
| Rules only, after the Hausa fix | 39/39 (100%) | 0/16 (can't read photos) | 0 |

What this means:

- On typed lists the AI got every line right first time, including Hausa ("Sukari kwali 35"), Pidgin,
  "18.4k" prices, per-piece prices, tables and "was 17,280 now 18,000" lines, and it never matched an
  item the shop doesn't stock to a wrong product.
- The rules reader missed Hausa words and "was X now Y" lines. We fixed both on 12 December, so it now
  scores 39/39 too, but it was tuned on these same lists, so treat that number as a best case. The AI
  saw them cold.
- The real gap is photos: most supplier lists arrive as a WhatsApp screenshot or a photo of paper. The
  rules reader can't read them at all. The AI read every line of both photos right (run on the live demo
  on 12 December 2026, 09:29 and 09:32 UTC). Where a line said only "ctn" or "bale" with no count, it used
  the pack size from the shop's own products and said so, asking the owner to confirm (4 lines on the
  screenshot, 2 on the paper list). Both runs are saved in `public/replays/` and play in the app.

Per-list results (AI, live):

| List | Kind | Right |
|---|---|---|
| clean | clean typed list | 4/4 |
| k-suffix | messy WhatsApp, "k" prices | 3/3 |
| pidgin | Pidgin | 3/3 |
| per-unit | per-piece prices | 4/4 |
| unknown-mixed | items not stocked mixed in | 4/4 |
| table | table with pipes | 4/4 |
| n-prefix | "N" and "₦" prefixes | 3/3 |
| by-weight | 50kg bag, priced per kg | 2/2 |
| hausa | Hausa | 3/3 |
| was-now | "was X now Y" | 2/2 |
| brand-confusion | look-alike brands | 3/3 |
| toiletries | toiletries | 4/4 |
| whatsapp-shot | WhatsApp screenshot (image) | 9/9 |
| paper-photo | photo of a handwritten list (image) | 7/7 |

## The price checker

Reading is only half of it: a model can still misread one digit. Every price goes through plain-code
checks in `src/checker.ts` before the owner sees it. `npm run eval:checker` (`test/checker-eval.ts`) takes
each of the 53 products and makes 3 honest prices (cost ±12%) and 9 kinds of mistake:

| Mistake | Held | Held or flagged |
|---|---|---|
| missing zero | 53/53 | 53/53 |
| extra zero | 53/53 | 53/53 |
| carton price read as one unit | 53/53 | 53/53 |
| unit price read as a carton | 53/53 | 53/53 |
| wrong pack size | 53/53 | 53/53 |
| unit price doesn't match pack | 53/53 | 53/53 |
| swapped digits | 41/53 | 52/53 |
| same item twice, two prices | 53/53 | 53/53 |
| instruction hidden in the list | 53/53 | 53/53 |
| **All mistakes** | **465/477 (97%)** | **476/477** |
| Honest prices | 0/159 held | 33/159 got a note |

"A week of underpricing" for a mistake is (right price − wrong price) × the item's weekly sales. Across all
the mistakes, at the demo's simulated sales, it comes to about ₦3.2 million, and nearly all of it is in lines the checker holds. Before the
checker, the only warning was a "check pack size" badge (356 of 477 mistakes), and any of them could be
approved with one tap. Results are written to `docs/checker-eval.json`.

## What it's worth to the shop

On the demo's sample supplier list (`public/app.js`, the "Try a sample" button), using the shop's real
prices and the demo's simulated weekly sales:

- **Power Oil 45ml** went from ₦188 to ₦200 a sachet but still sells at ₦190, so every sachet loses ₦10.
  At about 74 a week that is **₦742 lost a week**. At the suggested ₦220 it earns ₦1,484 a week instead,
  **₦2,226 a week better**.
- **Indomie Super Chicken 120g** now costs ₦350, the same as its selling price, so it earns nothing.
  The suggested ₦370 adds ₦966 a week.
- Approving all the suggestions on that one list adds about **₦9,950 a week** (about ₦43,000 a month)
  in profit, without touching items where the margin is still fine (Sugar, Indomie 70g).

Run it yourself: `npm run eval` (offline or with a key), or `EVAL_URL=https://your-app npm run eval` to keep
the key on the server.


## Gemini alone vs the price checker (13 Dec 2026)

One request to `gemini-4-hydrogen` on the live server, 48 lines built from the shop's real products: 24 honest price changes and 24 planted mistakes (missing or extra zero, carton read as one unit, unit read as a carton, wrong pack size, unit price not matching the pack, swapped digits, an instruction hidden in a line). Gemini was shown the current cost and selling price next to each supplier line and asked to approve or hold.

| | Mistakes held | Honest lines wrongly held |
|---|---|---|
| Gemini alone | 24 / 24 | 0 / 24 |
| Price checker (no AI) | 24 / 24 | 0 / 24 |

On this sample they tie. The checker's job is not to beat the AI: it is deterministic, free, works offline and when the AI quota is gone, and cannot be persuaded by text in the list. Its full 477-mistake run is in [checker-eval.json](checker-eval.json). Re-run this comparison with `GEMINI_API_KEY=... npx tsx test/ai-alone-eval.ts`.
