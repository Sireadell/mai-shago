# Price-list reading eval

Mode: **offline parser** · run 2026-12-11 18:08 UTC

**35/39 lines right (89.7%)**, 0 wrong product matches.

A line is right when it is matched to the correct product and its unit cost is within 1.5%, or, for an item
the shop doesn't stock, when it is left unmatched. Cases are in `test/eval-cases.ts`. The two image cases need Claude and are skipped here.

| Case | Kind | Right | Notes |
|---|---|---|---|
| clean | clean typed list | 4/4 |  |
| k-suffix | messy WhatsApp, k prices | 3/3 |  |
| pidgin | Pidgin message | 3/3 |  |
| per-unit | prices per piece | 4/4 |  |
| unknown-mixed | items we don't stock mixed in | 4/4 |  |
| table | table with columns | 4/4 |  |
| n-prefix | N and ₦ signs | 3/3 |  |
| single-bags | bags sold singly | 2/2 |  |
| hausa | Hausa message | 1/3 | missed Sukari; missed Power oil |
| was-now | old and new price on one line | 0/2 | missed Power oil; missed Peak |
| brand-confusion | similar names | 3/3 |  |
| toiletries | household list | 4/4 |  |
