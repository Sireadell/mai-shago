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
Indomie 70g ctn x42 - 9,300
Sugar ctn x35 - 74,000
Power oil 45ml ctn (96) - 18,000
Peak liquid milk ctn of 24 - 16,720`,
    expected: [
      { line: "Indomie 70g", sku: "IND70", unit_cost: 221.43 },
      { line: "Sugar", sku: "SUGAR", unit_cost: 2114.29 },
      { line: "Power oil", sku: "POWOIL45", unit_cost: 187.5 },
      { line: "Peak liquid", sku: "PEAKLIQ", unit_cost: 696.67 },
    ],
  },
  {
    id: "k-suffix", kind: "messy WhatsApp, k prices",
    text: `🔥🔥 NEW PRICE 🔥🔥
indomie super chicken ctn - 14.6k
irs spag ctn(20) - 13.1k
semo bale - 15k`,
    expected: [
      { line: "super chicken", sku: "IND120", unit_cost: 331.82 },
      { line: "irs spag", sku: "IRSSPAG", unit_cost: 655 },
      { line: "semo", sku: "SEMO", unit_cost: 1500 },
    ],
  },
  {
    id: "pidgin", kind: "Pidgin message",
    text: `Oga good morning, see new price wey company give us:
Peak tin carton (24) na 16,800
Milo sachet carton na 35,000
Maggi star carton 23 na 32,200
Abeg send order before Friday`,
    expected: [
      { line: "Peak tin", sku: "PEAKLIQ", unit_cost: 700 },
      { line: "Milo", sku: "MILO", unit_cost: 166.67 },
      { line: "Maggi", sku: "MAGGISTAR", unit_cost: 1400 },
    ],
  },
  {
    id: "per-unit", kind: "prices per piece",
    text: `Coke 50cl - 365 each
Fanta 50cl - 380 each
Pop cola - 180 per one
Lacasera - 245 each`,
    expected: [
      { line: "Coke", sku: "COKE50", unit_cost: 365 },
      { line: "Fanta", sku: "FANTA50", unit_cost: 380 },
      { line: "Pop cola", sku: "POPCOLA", unit_cost: 180 },
      { line: "Lacasera", sku: "LACASERA", unit_cost: 245 },
    ],
  },
  {
    id: "unknown-mixed", kind: "items we don't stock mixed in",
    text: `Mama gold rice 50kg - 82,500
Indomie 70g ctn x42 - 9,450
Titus sardine ctn - 58,500
Dangote salt ctn x80 - 8,600`,
    expected: [
      { line: "Mama gold", sku: null },
      { line: "Indomie 70g", sku: "IND70", unit_cost: 225 },
      { line: "Titus", sku: null },
      { line: "Dangote salt", sku: "DGSALT", unit_cost: 107.5 },
    ],
  },
  {
    id: "table", kind: "table with columns",
    text: `ITEM | PACK | PRICE
Klin 80g | ctn 50 | 9,400
Viva 170g | ctn 26 | 10,100
Morning fresh | ctn 24 | 14,900
Dudu osun | ctn 48 | 36,500`,
    expected: [
      { line: "Klin 80g", sku: "KLIN80", unit_cost: 188 },
      { line: "Viva 170g", sku: "VIVA170", unit_cost: 388.46 },
      { line: "Morning fresh", sku: "MFRESH", unit_cost: 620.83 },
      { line: "Dudu osun", sku: "DUDUOSUN", unit_cost: 760.42 },
    ],
  },
  {
    id: "n-prefix", kind: "N and ₦ signs",
    text: `Oki condensed milk ctn x24 N72,500
Cowbell sachet ctn x200 ₦22,250
Nescafe 3in1 ctn x210 N36,050`,
    expected: [
      { line: "Oki", sku: "OKI", unit_cost: 3020.83 },
      { line: "Cowbell", sku: "COWBELL", unit_cost: 111.25 },
      { line: "Nescafe", sku: "NESC3IN1", unit_cost: 171.67 },
    ],
  },
  {
    id: "by-weight", kind: "sold by the kg from a bag",
    text: `IRS flour 50kg bag - 49,900
Couscous ctn x20 - 19,100`,
    expected: [
      { line: "IRS flour", sku: "IRSFLOUR", unit_cost: 998 },
      { line: "Couscous", sku: "COUSCOUS", unit_cost: 955 },
    ],
  },
  {
    id: "hausa", kind: "Hausa message",
    text: `Farashin yau:
Sukari kwali 35 - 74,500
Indomie babba (super chicken 120g) kwali - 14,800
Mai Power oil sachet kwali 96 - 18,200`,
    expected: [
      { line: "Sukari", sku: "SUGAR", unit_cost: 2128.57 },
      { line: "Indomie babba", sku: "IND120", unit_cost: 336.36 },
      { line: "Power oil", sku: "POWOIL45", unit_cost: 189.58 },
    ],
  },
  {
    id: "was-now", kind: "old and new price on one line",
    text: `Price increase!!
Power oil 45ml ctn was 17,280 now 18,000
Peak tin ctn(24) was 16,200 now 16,720`,
    expected: [
      { line: "Power oil", sku: "POWOIL45", unit_cost: 187.5 },
      { line: "Peak", sku: "PEAKLIQ", unit_cost: 696.67 },
    ],
  },
  {
    id: "brand-confusion", kind: "similar names",
    text: `Oba spaghetti ctn x20 - 13,750
IRS spaghetti ctn x20 - 13,000
Klin 850g ctn x7 - 11,200`,
    expected: [
      { line: "Oba spaghetti", sku: "OBASPAG", unit_cost: 687.5 },
      { line: "IRS spaghetti", sku: "IRSSPAG", unit_cost: 650 },
      { line: "Klin 850g", sku: "KLIN850", unit_cost: 1600 },
    ],
  },
  {
    id: "toiletries", kind: "soap list",
    text: `Siri soap ctn 48 - 28,500
Eva soap ctn 48 - 25,250
Family care ctn 30 - 18,500
Horse power soap ctn 24 - 9,500`,
    expected: [
      { line: "Siri", sku: "SIRI", unit_cost: 593.75 },
      { line: "Eva soap", sku: "EVASOAP", unit_cost: 526.04 },
      { line: "Family care", sku: "FAMCARE", unit_cost: 616.67 },
      { line: "Horse power", sku: "HORSEPWR", unit_cost: 395.83 },
    ],
  },
  {
    id: "whatsapp-shot", kind: "WhatsApp screenshot (image)", image: "whatsapp-price-list.png",
    expected: [
      { line: "Indomie 70g", sku: "IND70", unit_cost: 235.71 },
      { line: "super chicken", sku: "IND120", unit_cost: 350 },
      { line: "Peak tin", sku: "PEAKLIQ", unit_cost: 729.17 },
      { line: "Sugar", sku: "SUGAR", unit_cost: 2114.29 },
      { line: "Power oil", sku: "POWOIL45", unit_cost: 200 },
      { line: "IRS spaghetti", sku: "IRSSPAG", unit_cost: 655 },
      { line: "Milo", sku: "MILO", unit_cost: 175 },
      { line: "Maggi star", sku: "MAGGISTAR", unit_cost: 1391.3 },
      { line: "Titus", sku: null },
    ],
  },
  {
    id: "paper-photo", kind: "photo of a written list (image)", image: "paper-price-list.jpg",
    expected: [
      { line: "super chicken", sku: "IND120", unit_cost: 336.36 },
      { line: "Semo", sku: "SEMO", unit_cost: 1500 },
      { line: "Coke", sku: "COKE50", unit_cost: 366.67 },
      { line: "Kremela", sku: "KREMELA", unit_cost: 80 },
      { line: "Klin 80g", sku: "KLIN80", unit_cost: 190 },
      { line: "IRS flour", sku: "IRSFLOUR", unit_cost: 998 },
      { line: "Mama gold", sku: null },
    ],
  },
];
