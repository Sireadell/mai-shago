// Price-list reading test set. Each case is a list a Nigerian wholesaler might send.
// expected: one entry per line we care about. sku null = an item not in the shop's catalogue
// (the right answer is "not matched", never a wrong product). unit_cost = naira per selling unit.
export type EvalCase = {
  id: string; kind: string; text?: string; image?: string;
  expected: Array<{ line: string; sku: string | null; unit_cost?: number }>;
};

export const CASES: EvalCase[] = [
  {
    id: "clean", kind: "clean typed list",
    text: `Alhaji Musa Wholesale - prices from today
Indomie 70g ctn x40 - 11,200
Dangote sugar 1kg bale x10 - 18,200
Power oil 1L ctn (12) - 41,500
Titus sardine ctn of 50 - 58,500`,
    expected: [
      { line: "Indomie 70g", sku: "IND70", unit_cost: 280 },
      { line: "Dangote sugar", sku: "DGSUG1", unit_cost: 1820 },
      { line: "Power oil", sku: "POWOIL1", unit_cost: 3458.33 },
      { line: "Titus", sku: "TITUS125", unit_cost: 1170 },
    ],
  },
  {
    id: "k-suffix", kind: "messy WhatsApp, k prices",
    text: `🔥🔥 NEW PRICE 🔥🔥
indomie belle full ctn - 18.4k
golden penny spag bag(20) - 24k
semo 1kg bale - 17.5k`,
    expected: [
      { line: "belle full", sku: "IND120", unit_cost: 460 },
      { line: "spag", sku: "GPSPAG", unit_cost: 1200 },
      { line: "semo", sku: "HWSEMO1", unit_cost: 1750 },
    ],
  },
  {
    id: "pidgin", kind: "Pidgin message",
    text: `Oga good morning, see new price wey company give us:
Peak milk tin carton (48) na 26,400
Milo refill 400g carton na 46,800
Maggi star carton 24 na 21,600
Abeg send order before Friday`,
    expected: [
      { line: "Peak tin", sku: "PEAKTIN", unit_cost: 550 },
      { line: "Milo", sku: "MILO400", unit_cost: 3900 },
      { line: "Maggi", sku: "MAGGI100", unit_cost: 900 },
    ],
  },
  {
    id: "per-unit", kind: "prices per piece",
    text: `Coke 50cl - 400 each
Fanta 50cl - 400 each
Gala - 230 per one
Eva water 75cl - 210 each`,
    expected: [
      { line: "Coke", sku: "COKE50", unit_cost: 400 },
      { line: "Fanta", sku: "FANTA50", unit_cost: 400 },
      { line: "Gala", sku: "GALA", unit_cost: 230 },
      { line: "Eva", sku: "EVA75", unit_cost: 210 },
    ],
  },
  {
    id: "unknown-mixed", kind: "items we don't stock mixed in",
    text: `Golden Morn 500g ctn x12 - 30,000
Indomie 70g ctn x40 - 11,000
Cowbell sachet milk ctn - 19,500
Dangote salt bale x20 - 9,000`,
    expected: [
      { line: "Golden Morn", sku: null },
      { line: "Indomie 70g", sku: "IND70", unit_cost: 275 },
      { line: "Cowbell", sku: null },
      { line: "Dangote salt", sku: "DGSALT", unit_cost: 450 },
    ],
  },
  {
    id: "table", kind: "table with columns",
    text: `ITEM | PACK | PRICE
Omo 900g | bale 12 | 33,600
Ariel 900g | bale 12 | 36,000
Hypo 1L | ctn 12 | 15,600
Morning fresh 400ml | ctn 12 | 16,800`,
    expected: [
      { line: "Omo", sku: "OMO900", unit_cost: 2800 },
      { line: "Ariel", sku: "ARIEL900", unit_cost: 3000 },
      { line: "Hypo", sku: "HYPO1L", unit_cost: 1300 },
      { line: "Morning fresh", sku: "MFRESH", unit_cost: 1400 },
    ],
  },
  {
    id: "n-prefix", kind: "N and ₦ signs",
    text: `Kings oil 3L ctn x4 N38,000
Dano 360g refill ctn x12 ₦49,200
Lipton 50 bags ctn x12 N20,400`,
    expected: [
      { line: "Kings", sku: "KINGS3", unit_cost: 9500 },
      { line: "Dano", sku: "DANO360", unit_cost: 4100 },
      { line: "Lipton", sku: "LIPTON50", unit_cost: 1700 },
    ],
  },
  {
    id: "single-bags", kind: "bags sold singly",
    text: `Mama gold rice 50kg - 82,500
Mamas pride 5kg bale x6 - 57,000`,
    expected: [
      { line: "Mama gold", sku: "MGRICE50", unit_cost: 82500 },
      { line: "Mamas pride", sku: "MPRICE5", unit_cost: 9500 },
    ],
  },
  {
    id: "hausa", kind: "Hausa message",
    text: `Farashin yau:
Sukari Dangote 1kg bale 10 - 18,500
Indomie babba (belle full) kwali - 18,800
Mai Power oil 1L kwali 12 - 42,000`,
    expected: [
      { line: "Sukari", sku: "DGSUG1", unit_cost: 1850 },
      { line: "belle full", sku: "IND120", unit_cost: 470 },
      { line: "Power oil", sku: "POWOIL1", unit_cost: 3500 },
    ],
  },
  {
    id: "was-now", kind: "old and new price on one line",
    text: `Price increase!!
Power oil 1L ctn was 39,600 now 41,500
Peak tin ctn(48) was 24,960 now 26,400`,
    expected: [
      { line: "Power oil", sku: "POWOIL1", unit_cost: 3458.33 },
      { line: "Peak", sku: "PEAKTIN", unit_cost: 550 },
    ],
  },
  {
    id: "brand-confusion", kind: "similar names",
    text: `Dangote spaghetti bag x20 - 22,000
Golden penny macaroni bag x20 - 23,000
Golden penny semo 2kg bale x6 - 20,400`,
    expected: [
      { line: "Dangote spaghetti", sku: "DGSPAG", unit_cost: 1100 },
      { line: "macaroni", sku: "GPMAC", unit_cost: 1150 },
      { line: "GP semo 2kg", sku: "GPSEMO2", unit_cost: 3400 },
    ],
  },
  {
    id: "toiletries", kind: "household list",
    text: `Close up 140g ctn 24 - 30,000
Dettol soap 70g ctn 72 - 54,000
Premier cool ctn 48 - 33,600
Always ultra ctn 24 - 31,200`,
    expected: [
      { line: "Close up", sku: "CLOSEUP", unit_cost: 1250 },
      { line: "Dettol", sku: "DETTOL70", unit_cost: 750 },
      { line: "Premier", sku: "PREMIER", unit_cost: 700 },
      { line: "Always", sku: "ALWAYS8", unit_cost: 1300 },
    ],
  },
  {
    id: "whatsapp-shot", kind: "WhatsApp screenshot (image)", image: "whatsapp-price-list.png",
    expected: [
      { line: "Indomie 70g", sku: "IND70", unit_cost: 280 },
      { line: "belle full", sku: "IND120", unit_cost: 460 },
      { line: "Peak tin", sku: "PEAKTIN", unit_cost: 550 },
      { line: "Dangote sugar", sku: "DGSUG1", unit_cost: 1820 },
      { line: "Power oil", sku: "POWOIL1", unit_cost: 3458.33 },
      { line: "spag", sku: "GPSPAG", unit_cost: 1200 },
      { line: "Titus", sku: "TITUS125", unit_cost: 1170 },
      { line: "Milo", sku: "MILO400", unit_cost: 3900 },
      { line: "Golden Morn", sku: null },
    ],
  },
  {
    id: "paper-photo", kind: "photo of a written list (image)", image: "paper-price-list.jpg",
    expected: [
      { line: "belle-full", sku: "IND120", unit_cost: 470 },
      { line: "Semo 1kg", sku: "HWSEMO1", unit_cost: 1750 },
      { line: "Coke", sku: "COKE50", unit_cost: 400 },
      { line: "Gala", sku: "GALA", unit_cost: 229.17 },
      { line: "Omo", sku: "OMO900", unit_cost: 2800 },
      { line: "Kings oil", sku: "KINGS3", unit_cost: 9500 },
      { line: "Mama gold", sku: "MGRICE50", unit_cost: 82500 },
    ],
  },
];
