// Demo catalogue: a typical northern-Nigerian provision store (retail + small wholesale).
// Prices are per selling unit, in naira, as a shop might see them in December 2026.
// velocity = average units sold per day (used only to generate demo sales history).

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

export const CATEGORY_MARGINS: Record<Category, number> = {
  "Noodles & pasta": 0.12,
  "Grains & staples": 0.08,
  "Oil & salt": 0.1,
  Beverages: 0.14,
  "Seasoning & tins": 0.15,
  "Soft drinks & water": 0.16,
  "Toiletries & household": 0.18,
  Snacks: 0.18,
};

const i = (
  sku: string, name: string, brand: string, category: Category, unit: string,
  pack_label: string, units_per_pack: number, cost: number, sell: number,
  stock: number, reorder: number, velocity: number, aliases: string[] = [],
): CatalogItem => ({ sku, name, brand, category, unit, pack_label, units_per_pack, cost, sell, stock, reorder, velocity, aliases });

export const CATALOG: CatalogItem[] = [
  i("IND70", "Indomie Chicken 70g", "Indomie", "Noodles & pasta", "pack", "carton of 40", 40, 262, 300, 22, 40, 14, ["indomie", "indomie small", "indomie 70g", "indomie chicken"]),
  i("IND120", "Indomie Belle-full 120g", "Indomie", "Noodles & pasta", "pack", "carton of 40", 40, 425, 480, 58, 30, 6, ["indomie belle full", "indomie big", "indomie 120g", "hungry man size"]),
  i("GPSPAG", "Golden Penny Spaghetti 500g", "Golden Penny", "Noodles & pasta", "pack", "bag of 20", 20, 1150, 1300, 46, 20, 5, ["spaghetti", "gp spaghetti", "golden penny spag"]),
  i("DGSPAG", "Dangote Spaghetti 500g", "Dangote", "Noodles & pasta", "pack", "bag of 20", 20, 1050, 1200, 37, 20, 3.5, ["dangote spag"]),
  i("GPMAC", "Golden Penny Macaroni 500g", "Golden Penny", "Noodles & pasta", "pack", "bag of 20", 20, 1100, 1250, 18, 10, 1.2, ["macaroni"]),
  i("MGRICE50", "Mama Gold Rice 50kg", "Mama Gold", "Grains & staples", "bag", "single bag", 1, 78000, 85000, 5, 3, 0.35, ["mama gold", "rice 50kg", "bag of rice"]),
  i("MPRICE5", "Mama's Pride Rice 5kg", "Mama's Pride", "Grains & staples", "bag", "bale of 6", 6, 9200, 10000, 14, 6, 1.1, ["mamas pride", "rice 5kg"]),
  i("DGSUG1", "Dangote Sugar 1kg", "Dangote", "Grains & staples", "pack", "bale of 10", 10, 1700, 1850, 31, 15, 3, ["sugar", "dangote sugar"]),
  i("STLOUIS", "St Louis Sugar Cubes 500g", "St Louis", "Grains & staples", "pack", "carton of 24", 24, 1600, 1800, 21, 6, 0.1, ["st louis", "sugar cubes"]),
  i("HWSEMO1", "Honeywell Semovita 1kg", "Honeywell", "Grains & staples", "pack", "bale of 10", 10, 1650, 1800, 27, 10, 2.2, ["semo", "semovita", "honeywell semo"]),
  i("GPSEMO2", "Golden Penny Semovita 2kg", "Golden Penny", "Grains & staples", "pack", "bale of 6", 6, 3200, 3500, 12, 6, 1, ["gp semo", "semovita 2kg"]),
  i("POWOIL1", "Power Oil 1L", "Power Oil", "Oil & salt", "bottle", "carton of 12", 12, 3300, 3600, 16, 12, 2.4, ["power oil", "vegetable oil 1l"]),
  i("KINGS3", "Kings Vegetable Oil 3L", "Kings", "Oil & salt", "bottle", "carton of 4", 4, 9500, 10300, 7, 4, 0.5, ["kings oil", "kings 3l"]),
  i("DGSALT", "Dangote Salt 500g", "Dangote", "Oil & salt", "pack", "bale of 20", 20, 400, 450, 40, 15, 2.8, ["salt"]),
  i("PEAKTIN", "Peak Evaporated Milk 160g", "Peak", "Beverages", "tin", "carton of 48", 48, 520, 600, 19, 24, 7, ["peak", "peak tin", "peak milk", "milk tin"]),
  i("PEAK360", "Peak Milk Powder Refill 360g", "Peak", "Beverages", "pack", "carton of 12", 12, 4300, 4900, 11, 6, 0.9, ["peak powder", "peak refill"]),
  i("DANO360", "Dano Milk Powder Refill 360g", "Dano", "Beverages", "pack", "carton of 12", 12, 3900, 4500, 9, 6, 0.8, ["dano", "dano refill"]),
  i("MILO400", "Milo Refill 400g", "Nestle", "Beverages", "pack", "carton of 12", 12, 3600, 4150, 13, 6, 1.1, ["milo"]),
  i("BVITA500", "Bournvita Refill 500g", "Cadbury", "Beverages", "pack", "carton of 12", 12, 4100, 4700, 8, 6, 0.7, ["bournvita"]),
  i("LIPTON50", "Lipton Yellow Label Tea 50 bags", "Lipton", "Beverages", "pack", "carton of 12", 12, 1700, 1950, 10, 4, 0.4, ["lipton", "tea"]),
  i("NESCAF50", "Nescafe Classic 50g", "Nestle", "Beverages", "jar", "carton of 12", 12, 2300, 2650, 12, 3, 0.07, ["nescafe", "coffee"]),
  i("MAGGI100", "Maggi Star Cubes (100)", "Maggi", "Seasoning & tins", "pack", "carton of 24", 24, 1700, 1950, 25, 10, 2.5, ["maggi", "maggi star"]),
  i("KNORR50", "Knorr Chicken Cubes (50)", "Knorr", "Seasoning & tins", "pack", "carton of 24", 24, 1300, 1500, 17, 8, 1.3, ["knorr"]),
  i("GINO70", "Gino Tomato Paste 70g sachet", "Gino", "Seasoning & tins", "sachet", "carton of 50", 50, 165, 200, 95, 50, 11, ["gino", "tomato paste sachet", "tomatoes sachet"]),
  i("TITUS125", "Titus Sardine 125g", "Titus", "Seasoning & tins", "tin", "carton of 50", 50, 1150, 1350, 34, 20, 2.6, ["titus", "sardine"]),
  i("DERICA400", "De Rica Tomato Paste 400g", "De Rica", "Seasoning & tins", "tin", "carton of 24", 24, 1400, 1650, 9, 4, 0.12, ["de rica", "derica"]),
  i("COKE50", "Coca-Cola 50cl PET", "Coca-Cola", "Soft drinks & water", "bottle", "pack of 12", 12, 380, 450, 14, 24, 9, ["coke", "coca cola"]),
  i("FANTA50", "Fanta Orange 50cl PET", "Coca-Cola", "Soft drinks & water", "bottle", "pack of 12", 12, 380, 450, 30, 24, 5, ["fanta"]),
  i("MALTA33", "Malta Guinness Can 33cl", "Guinness", "Soft drinks & water", "can", "pack of 24", 24, 650, 750, 41, 24, 4, ["malta", "malta guinness"]),
  i("HOLL1L", "Hollandia Yoghurt 1L", "Hollandia", "Soft drinks & water", "pack", "carton of 12", 12, 2700, 3100, 10, 6, 1.2, ["hollandia", "yoghurt"]),
  i("EVA75", "Eva Table Water 75cl", "Eva", "Soft drinks & water", "bottle", "pack of 12", 12, 200, 250, 60, 24, 8, ["eva", "water", "eva water"]),
  i("BIGI60", "Bigi Cola 60cl", "Bigi", "Soft drinks & water", "bottle", "pack of 12", 12, 250, 300, 36, 24, 4.5, ["bigi"]),
  i("CLOSEUP", "Close-Up Toothpaste 140g", "Close-Up", "Toiletries & household", "tube", "carton of 24", 24, 1150, 1400, 15, 6, 0.8, ["close up", "closeup", "toothpaste"]),
  i("DETTOL70", "Dettol Soap 70g", "Dettol", "Toiletries & household", "bar", "carton of 72", 72, 550, 650, 33, 12, 1.5, ["dettol"]),
  i("PREMIER", "Premier Cool Soap 110g", "Premier", "Toiletries & household", "bar", "carton of 48", 48, 420, 500, 26, 12, 1.4, ["premier", "premier cool"]),
  i("OMO900", "Omo Detergent 900g", "Omo", "Toiletries & household", "pack", "bale of 12", 12, 2600, 3050, 11, 6, 0.9, ["omo"]),
  i("ARIEL900", "Ariel Detergent 900g", "Ariel", "Toiletries & household", "pack", "bale of 12", 12, 2900, 3400, 8, 4, 0.5, ["ariel"]),
  i("VIVA900", "Viva Plus Detergent 900g", "Viva", "Toiletries & household", "pack", "bale of 12", 12, 1900, 2250, 12, 6, 0.8, ["viva"]),
  i("MFRESH", "Morning Fresh Dishwash 400ml", "Morning Fresh", "Toiletries & household", "bottle", "carton of 12", 12, 1250, 1500, 9, 4, 0.6, ["morning fresh"]),
  i("HYPO1L", "Hypo Bleach 1L", "Hypo", "Toiletries & household", "bottle", "carton of 12", 12, 1000, 1200, 14, 4, 0.1, ["hypo", "bleach"]),
  i("ALWAYS8", "Always Ultra Pads (8)", "Always", "Toiletries & household", "pack", "carton of 24", 24, 1100, 1300, 13, 6, 0.15, ["always", "pads", "sanitary pad"]),
  i("CABIN", "Cabin Biscuit", "Cabin", "Snacks", "pack", "carton of 24", 24, 450, 550, 28, 12, 2.2, ["cabin", "cabin biscuit"]),
  i("GALA", "Gala Sausage Roll", "UAC", "Snacks", "piece", "carton of 24", 24, 200, 250, 12, 24, 9, ["gala"]),
];
