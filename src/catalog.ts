// Demo catalogue: real items and real buy/sell prices from Assad Ventures, a provision store in Bauchi,
// taken from the shop's own stock app (Price Keeper) in December 2026. Prices are per selling unit, in naira,
// rounded to the nearest naira. Stock is the shop's real count where it had one.
// velocity = average units sold per day. It is an estimate used only to generate demo sales history:
// the sales in the demo are simulated, the items and prices are real.

export type CatalogItem = {
  sku: string;
  name: string;
  brand: string;
  category: Category;
  unit: string; // what one unit on the shelf is
  pack_label: string; // how the supplier sells it
  units_per_pack: number;
  cost: number; // cost per unit
  sell: number; // current selling price per unit
  stock: number; // units on hand now
  reorder: number; // reorder level in units
  velocity: number;
  aliases: string[];
};

export type Category =
  | "Noodles & pasta"
  | "Grains & staples"
  | "Oil & salt"
  | "Beverages"
  | "Seasoning & tins"
  | "Soft drinks & water"
  | "Toiletries & household"
  | "Snacks";

// Target margin per category: set from the shop's own real prices (about the thinnest quarter of its margins
// in each category), so Mai Shago only flags prices that are thin even by this shop's standards.
export const CATEGORY_MARGINS: Record<Category, number> = {
  "Noodles & pasta": 0.035,
  "Grains & staples": 0.14,
  "Oil & salt": 0.07,
  Beverages: 0.05,
  "Seasoning & tins": 0.045,
  "Soft drinks & water": 0.06,
  "Toiletries & household": 0.05,
  Snacks: 0.06,
};

const i = (
  sku: string, name: string, brand: string, category: Category, unit: string,
  pack_label: string, units_per_pack: number, cost: number, sell: number,
  stock: number, reorder: number, velocity: number, aliases: string[] = [],
): CatalogItem => ({ sku, name, brand, category, unit, pack_label, units_per_pack, cost, sell, stock, reorder, velocity, aliases });

export const CATALOG: CatalogItem[] = [
  i("IND70", "Indomie Chicken 70g", "Indomie", "Noodles & pasta", "pack", "carton of 42", 42, 221, 250, 40, 42, 20, ["indomie", "indomie small", "indomie 70g", "indomie chicken"]),
  i("IND120", "Indomie Super Chicken 120g", "Indomie", "Noodles & pasta", "pack", "carton of 44", 44, 332, 350, 110, 44, 6, ["indomie super", "indomie super chicken", "indomie big", "indomie 120g", "belle full", "indomie belle full", "indomie babba"]),
  i("MINIMIE", "Minimie Noodles 120g", "Minimie", "Noodles & pasta", "pack", "carton of 40", 40, 316, 330, 60, 20, 3, ["minimie"]),
  i("IRSSPAG", "IRS Spaghetti 500g", "IRS", "Noodles & pasta", "pack", "carton of 20", 20, 653, 670, 500, 40, 8, ["irs spaghetti", "irs spag", "spaghetti", "spag"]),
  i("OBASPAG", "Oba Spaghetti 500g", "Oba", "Noodles & pasta", "pack", "carton of 20", 20, 688, 713, 40, 20, 3, ["oba spaghetti", "oba spag"]),
  i("MACARONI", "Macaroni 500g", "", "Noodles & pasta", "pack", "carton of 20", 20, 625, 650, 57, 20, 2.5, ["macaroni"]),
  i("COUSCOUS", "Couscous 500g", "", "Noodles & pasta", "pack", "carton of 20", 20, 956, 1000, 40, 10, 1.2, ["couscous"]),
  i("SUGAR", "Sugar", "", "Grains & staples", "pack", "carton of 35", 35, 2114, 2500, 75, 20, 4, ["sugar", "dangote sugar", "sukari"]),
  i("SEMO", "Semovita", "", "Grains & staples", "pack", "bale of 10", 10, 1508, 1800, 40, 10, 3.5, ["semo", "semovita"]),
  i("IRSFLOUR", "IRS Flour", "IRS", "Grains & staples", "kg", "bag of 50kg", 50, 997, 1200, 89, 25, 6, ["flour", "irs flour"]),
  i("GMORN", "Golden Morn sachet", "Nestle", "Grains & staples", "sachet", "carton of 100", 100, 194, 250, 150, 50, 10, ["golden morn"]),
  i("CFLAKES", "Corn Flakes sachet", "", "Grains & staples", "sachet", "carton of 120", 120, 147, 170, 160, 40, 6, ["corn flakes", "cornflakes"]),
  i("POWOIL45", "Power Oil 45ml sachet", "Power Oil", "Oil & salt", "sachet", "carton of 96", 96, 188, 190, 140, 48, 10, ["power oil", "power oil sachet"]),
  i("DGSALT", "Dangote Salt", "Dangote", "Oil & salt", "pack", "carton of 80", 80, 106, 115, 69, 40, 6, ["salt", "dangote salt"]),
  i("DAHIR", "Dahir Curry sachet", "Dahir", "Oil & salt", "sachet", "carton of 200", 200, 30, 40, 510, 100, 15, ["curry", "dahir curry"]),
  i("PEAKLIQ", "Peak Liquid Milk tin", "Peak", "Beverages", "tin", "carton of 24", 24, 697, 730, 120, 24, 6, ["peak tin", "peak liquid", "peak liquid milk", "peak milk tin", "peak evap"]),
  i("PEAKSACH", "Peak Milk sachet", "Peak", "Beverages", "sachet", "carton of 200", 200, 165, 180, 300, 100, 25, ["peak sachet", "peak powder sachet"]),
  i("MILO", "Milo sachet", "Nestle", "Beverages", "sachet", "carton of 210", 210, 167, 180, 201, 50, 18, ["milo"]),
  i("BVITA20", "Bournvita 20g sachet", "Cadbury", "Beverages", "sachet", "carton of 200", 200, 162, 180, 220, 60, 8, ["bournvita"]),
  i("COWBELL", "Cowbell sachet", "Cowbell", "Beverages", "sachet", "carton of 200", 200, 111, 130, 280, 80, 14, ["cowbell"]),
  i("OKI", "Oki Condensed Milk", "Oki", "Beverages", "tin", "carton of 24", 24, 3021, 3150, 17, 6, 0.8, ["oki", "condensed milk"]),
  i("NESC3IN1", "Nescafe 3in1 sachet", "Nestle", "Beverages", "sachet", "carton of 210", 210, 172, 190, 180, 50, 5, ["nescafe", "nescafe 3in1", "coffee"]),
  i("CHECKERS", "Checkers 3in1 Custard sachet", "Checkers", "Beverages", "sachet", "carton of 80", 80, 189, 200, 100, 30, 4, ["checkers", "custard"]),
  i("MAGGISTAR", "Maggi Star (pack)", "Maggi", "Seasoning & tins", "pack", "carton of 23", 23, 1389, 1450, 140, 23, 6, ["maggi", "maggi star"]),
  i("ONGACUBE", "Onga Cube (pack)", "Onga", "Seasoning & tins", "pack", "carton of 20", 20, 685, 721, 78, 20, 3, ["onga", "onga cube"]),
  i("TERRA", "Terra Gold (pack)", "Terra", "Seasoning & tins", "pack", "carton of 23", 23, 1107, 1350, 46, 10, 1.5, ["terra", "terra gold"]),
  i("MRCHEF", "Mr Chef Mixed Spices (pack)", "Mr Chef", "Seasoning & tins", "pack", "carton of 25", 25, 1260, 1400, 30, 10, 1, ["mr chef", "mixed spices"]),
  i("COKE50", "Coke 50cl", "Coca-Cola", "Soft drinks & water", "bottle", "pack of 12", 12, 363, 460, 0, 24, 6, ["coke", "coca cola"]),
  i("FANTA50", "Fanta 50cl", "Coca-Cola", "Soft drinks & water", "bottle", "pack of 12", 12, 375, 400, 30, 24, 3.5, ["fanta"]),
  i("MALTPET", "Malt PET (rubber)", "", "Soft drinks & water", "bottle", "pack of 12", 12, 417, 442, 30, 12, 3, ["malt", "malt pet", "malt rubber", "malta"]),
  i("POPCOLA", "Pop Cola", "", "Soft drinks & water", "bottle", "pack of 12", 12, 179, 200, 108, 24, 6, ["pop cola"]),
  i("LACASERA", "La Casera", "La Casera", "Soft drinks & water", "bottle", "pack of 12", 12, 242, 258, 24, 12, 2, ["lacasera", "la casera"]),
  i("FEARLESS", "Fearless Energy Drink", "Fearless", "Soft drinks & water", "bottle", "pack of 12", 12, 392, 440, 30, 12, 2.5, ["fearless"]),
  i("KLIN80", "Klin 80g", "Klin", "Toiletries & household", "pack", "carton of 50", 50, 188, 200, 196, 50, 7, ["klin", "klin 80g"]),
  i("KLIN850", "Klin 850g", "Klin", "Toiletries & household", "pack", "carton of 7", 7, 1600, 1650, 14, 7, 0.8, ["klin 850g", "klin big"]),
  i("VIVA170", "Viva 170g", "Viva", "Toiletries & household", "pack", "carton of 26", 26, 387, 408, 312, 26, 5, ["viva", "viva 170g"]),
  i("VIVA800", "Viva 800g", "Viva", "Toiletries & household", "pack", "carton of 7", 7, 1789, 2000, 48, 7, 1, ["viva 800g", "viva big"]),
  i("RAFA", "Rafa Detergent 125g", "Rafa", "Toiletries & household", "pack", "carton of 31", 31, 218, 250, 62, 15, 2, ["rafa"]),
  i("MFRESH", "Morning Fresh", "Morning Fresh", "Toiletries & household", "bottle", "carton of 24", 24, 619, 700, 24, 6, 1, ["morning fresh"]),
  i("DUDUOSUN", "Dudu Osun Soap", "Dudu Osun", "Toiletries & household", "bar", "carton of 48", 48, 760, 850, 90, 24, 2, ["dudu osun", "black soap"]),
  i("EVASOAP", "Eva Soap", "Eva", "Toiletries & household", "bar", "carton of 48", 48, 526, 575, 48, 12, 1.5, ["eva soap", "eva"]),
  i("FAMCARE", "Family Care Soap", "Family Care", "Toiletries & household", "bar", "carton of 30", 30, 617, 650, 37, 10, 1.2, ["family care"]),
  i("SIRI", "Siri Soap", "Siri", "Toiletries & household", "bar", "carton of 48", 48, 594, 625, 52, 12, 1.5, ["siri", "siri soap"]),
  i("HORSEPWR", "Horse Power Soap", "Horse Power", "Toiletries & household", "bar", "carton of 24", 24, 396, 440, 60, 12, 1.5, ["horse power"]),
  i("PAMPER10", "Pamper (pack of 10)", "", "Toiletries & household", "pack", "carton of 10", 10, 933, 1000, 5, 5, 0.6, ["pamper", "pampers", "diaper"]),
  i("TOPBISC", "Top Biscuit 58.5g", "Top", "Snacks", "pack", "carton of 24", 24, 169, 179, 216, 48, 8, ["top biscuit"]),
  i("FABBISC", "Fab Biscuit", "Fab", "Snacks", "pack", "carton of 24", 24, 377, 400, 72, 24, 3, ["fab biscuit"]),
  i("BANBISC", "Banana Biscuit", "", "Snacks", "pack", "carton of 48", 48, 41, 46, 336, 96, 15, ["banana biscuit"]),
  i("PARLEG", "Parle-G 30g", "Parle", "Snacks", "pack", "carton of 36", 36, 81, 86, 108, 36, 8, ["parle g", "parle"]),
  i("BUTTERMINT", "Buttermint 160g", "", "Snacks", "pack", "carton of 24", 24, 731, 800, 33, 12, 1, ["buttermint"]),
  i("ALPEN", "Alpenliebe Sweet", "Alpenliebe", "Snacks", "pack", "carton of 40", 40, 738, 800, 10, 10, 0.8, ["alpenliebe"]),
  i("CENTERFR", "Center Fruit", "Center Fruit", "Snacks", "pack", "carton of 24", 24, 1833, 2000, 12, 6, 0.5, ["center fruit"]),
  i("KREMELA", "Kremela 12g", "Kremela", "Snacks", "piece", "carton of 200", 200, 79, 85, 900, 200, 20, ["kremela"]),
];
