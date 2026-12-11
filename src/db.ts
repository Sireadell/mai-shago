import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { CATALOG, CATEGORY_MARGINS } from "./catalog.js";

const DB_PATH = process.env.DB_PATH ?? path.join(process.cwd(), "data", "shop.db");

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;
  if (DB_PATH !== ":memory:") fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  const count = db.prepare("SELECT COUNT(*) AS n FROM products").get() as { n: number };
  if (count.n === 0) seed(db);
  return db;
}

function migrate(d: Database.Database) {
  d.exec(`
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY,
    sku TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    brand TEXT NOT NULL,
    category TEXT NOT NULL,
    unit TEXT NOT NULL,
    pack_label TEXT NOT NULL,
    units_per_pack INTEGER NOT NULL,
    cost_price REAL NOT NULL,
    sell_price REAL NOT NULL,
    stock_qty INTEGER NOT NULL,
    reorder_level INTEGER NOT NULL,
    aliases TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES products(id),
    qty INTEGER NOT NULL,
    unit_price REAL NOT NULL,
    unit_cost REAL NOT NULL,
    sold_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sales_product_time ON sales(product_id, sold_at);
  CREATE TABLE IF NOT EXISTS restocks (
    id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES products(id),
    qty INTEGER NOT NULL,
    unit_cost REAL NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS price_batches (
    id INTEGER PRIMARY KEY,
    supplier TEXT,
    source TEXT NOT NULL,
    raw_text TEXT,
    extracted_by TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS price_proposals (
    id INTEGER PRIMARY KEY,
    batch_id INTEGER NOT NULL REFERENCES price_batches(id),
    product_id INTEGER REFERENCES products(id),
    supplier_item TEXT NOT NULL,
    pack_label TEXT,
    units_per_pack INTEGER,
    pack_price REAL,
    new_unit_cost REAL NOT NULL,
    old_unit_cost REAL,
    old_sell REAL,
    target_margin REAL NOT NULL,
    suggested_sell REAL NOT NULL,
    margin_at_old_price REAL,
    flags TEXT NOT NULL DEFAULT '',
    match_note TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    final_sell REAL,
    decided_at TEXT
  );
  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,
    detail TEXT NOT NULL,
    actor TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  `);
}

// Small seeded PRNG so the demo data is the same on every fresh start.
function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function poisson(lambda: number, rnd: () => number) {
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k++; p *= rnd(); } while (p > L);
  return k - 1;
}

export function seed(d: Database.Database, days = 30) {
  const rnd = mulberry32(2026);
  const tx = d.transaction(() => {
    const setSetting = d.prepare("INSERT OR REPLACE INTO settings(key, value) VALUES (?, ?)");
    setSetting.run("shop_name", process.env.SHOP_NAME ?? "Assad Provisions, Bauchi");
    setSetting.run("category_margins", JSON.stringify(CATEGORY_MARGINS));

    const insP = d.prepare(`INSERT INTO products(sku,name,brand,category,unit,pack_label,units_per_pack,cost_price,sell_price,stock_qty,reorder_level,aliases)
      VALUES (@sku,@name,@brand,@category,@unit,@pack_label,@units_per_pack,@cost,@sell,@stock,@reorder,@aliases)`);
    const insS = d.prepare("INSERT INTO sales(product_id,qty,unit_price,unit_cost,sold_at) VALUES (?,?,?,?,?)");
    const now = new Date();
    for (const item of CATALOG) {
      const { lastInsertRowid } = insP.run({ ...item, aliases: item.aliases.join("|") });
      const pid = Number(lastInsertRowid);
      for (let day = days; day >= 0; day--) {
        const date = new Date(now.getTime() - day * 86_400_000);
        const dow = date.getUTCDay();
        const boost = dow === 5 || dow === 6 ? 1.35 : dow === 0 ? 0.8 : 1; // Fri/Sat busier
        // today is only partly done
        const share = day === 0 ? Math.min(1, (now.getUTCHours() + 1) / 14) : 1;
        let units = poisson(item.velocity * boost * share, rnd);
        while (units > 0) {
          const q = Math.min(units, 1 + Math.floor(rnd() * Math.min(4, units)));
          units -= q;
          const t = new Date(date);
          t.setUTCHours(6 + Math.floor(rnd() * 13), Math.floor(rnd() * 60), 0, 0);
          if (t > now) t.setTime(now.getTime() - Math.floor(rnd() * 3_600_000));
          insS.run(pid, q, item.sell, item.cost, t.toISOString());
        }
      }
    }
    d.prepare("INSERT INTO events(kind, detail, actor) VALUES ('seed', ?, 'system')")
      .run(`Loaded ${CATALOG.length} demo products and ${days} days of sales`);
  });
  tx();
}

export function resetDb() {
  const d = getDb();
  d.exec(`DELETE FROM events; DELETE FROM price_proposals; DELETE FROM price_batches; DELETE FROM restocks;
          DELETE FROM sales; DELETE FROM products; DELETE FROM settings;`);
  seed(d);
}
