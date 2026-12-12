# Price-list reading: AI vs rules only

Same 14 test lists, same grading (`test/eval.ts`, cases in `test/eval-cases.ts`): a line is right when it is
matched to the correct product and its unit cost is within 1.5%, or, for an item the shop doesn't stock,
when it is left unmatched instead of being matched to the wrong product.

Run on 12 December 2026 against the live demo (https://mai-shago.vercel.app), Gemini `gemini-4-hydrogen`, free tier.

| | Typed lists (12 lists, 39 lines) | Photos (2 lists, 16 lines) | Wrong product matches |
|---|---|---|---|
| **AI (Gemini)** | **39/39 (100%)** | not measured yet (see below) | 0 |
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
  rules reader can't read them at all. The photo cases were not run yet because Gemini's free tier allows
  20 requests a day and the typed lists used them up; they will be added here.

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
