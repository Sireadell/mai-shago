import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { CATALOG, CATEGORY_MARGINS } from "./catalog.js";

// Vercel functions can only write to /tmp; the demo reseeds itself there when empty.
const DB_PATH = process.env.DB_PATH
  ?? (process.env.VERCEL ? "/tmp/shop.db" : path.join(process.cwd(), "data", "shop.db"));

let db: Database.Database | null = null;

export function dbPath() { return DB_PATH; }

/** Close the open database, let `swap` replace the file, and open it again on next use. */
export function reloadDb(swap: () => void) {
  if (db) { db.close(); db = null; }
  swap();
}

export function getDb(): Database.Database {
  if (db) return db;
  if (DB_PATH !== ":memory:") fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  const count = db.prepare("SELECT COUNT(*) AS n FROM products").get() as { n: number };
  if (count.n === 0) seed(db);
  freshenDemo(db);
  return db;
}

const lagosDay = (t: Date) => Math.floor((t.getTime() + 3_600_000) / 86_400_000);

/**
 * The demo's simulated sales are dated from the day the shop was seeded. When a later day starts (Lagos time),
 * move those simulated sales forward by the same number of days, so "today" and "this week" are never empty.
 * Sales the owner recorded after seeding are left alone.
 */
export function freshenDemo(d: Database.Database, now = new Date()) {
  const row = d.prepare("SELECT value FROM settings WHERE key='seed_until'").get() as { value: string } | undefined;
  if (!row) return 0;
  const until = new Date(row.value);
  const days = lagosDay(now) - lagosDay(until);
  if (!(days > 0)) return 0;
  const shift = days * 86_400_000;
  const rows = d.prepare("SELECT id, sold_at FROM sales WHERE sold_at <= ?").all(row.value) as Array<{ id: number; sold_at: string }>;
  const credit = d.prepare("SELECT id, created_at FROM credit_entries WHERE created_at <= ?").all(row.value) as Array<{ id: number; created_at: string }>;
  const upd = d.prepare("UPDATE sales SET sold_at=? WHERE id=?");
  const updC = d.prepare("UPDATE credit_entries SET created_at=? WHERE id=?");
  const moved = (t: string) => new Date(Math.min(now.getTime(), new Date(t).getTime() + shift)).toISOString();
  d.transaction(() => {
    for (const r of rows) upd.run(moved(r.sold_at), r.id);
    for (const r of credit) updC.run(moved(r.created_at), r.id);
    d.prepare("UPDATE settings SET value=? WHERE key='seed_until'").run(new Date(Math.min(now.getTime(), until.getTime() + shift)).toISOString());
  })();
  return days;
}

function migrate(d: Database.Database) {
  d.exec(`
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, phone TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')));
  CREATE TABLE IF NOT EXISTS credit_entries (id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(id),
    kind TEXT NOT NULL CHECK (kind IN ('credit','payment')), amount INTEGER NOT NULL CHECK (amount > 0), note TEXT, created_at TEXT NOT NULL);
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
  // Columns added after the first release: add them to older databases.
  const has = (table: string, col: string) => (d.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).some((c) => c.name === col);
  if (!has("price_proposals", "check_verdict")) d.exec("ALTER TABLE price_proposals ADD COLUMN check_verdict TEXT NOT NULL DEFAULT 'pass'");
  if (!has("price_proposals", "check_reasons")) d.exec("ALTER TABLE price_proposals ADD COLUMN check_reasons TEXT NOT NULL DEFAULT '[]'");
  if (!has("events", "prev_hash")) d.exec("ALTER TABLE events ADD COLUMN prev_hash TEXT");
  if (!has("events", "hash")) d.exec("ALTER TABLE events ADD COLUMN hash TEXT");
  // Records written before the chain existed get linked once, in order, the first time this runs.
  const unlinked = d.prepare("SELECT COUNT(*) AS n FROM events WHERE hash IS NULL").get() as { n: number };
  if (unlinked.n > 0) {
    let prev = GENESIS;
    const upd = d.prepare("UPDATE events SET prev_hash=?, hash=? WHERE id=?");
    for (const r of d.prepare("SELECT * FROM events ORDER BY id").all() as EventRow[]) {
      const h = eventHash(prev, r.kind, r.detail, r.actor, r.created_at);
      upd.run(prev, h, r.id);
      prev = h;
    }
  }
}

// ---------- tamper-evident activity log ----------
// Each record stores the hash of the record before it, so changing or deleting any past record
// breaks every link after it. verifyLog() recomputes the whole chain.
export const GENESIS = "0".repeat(64);

function eventHash(prev: string, kind: string, detail: string, actor: string, createdAt: string): string {
  return crypto.createHash("sha256").update(JSON.stringify([prev, kind, detail, actor, createdAt])).digest("hex");
}

export function appendEvent(d: Database.Database, kind: string, detail: string, actor: string) {
  const last = d.prepare("SELECT hash FROM events ORDER BY id DESC LIMIT 1").get() as { hash: string | null } | undefined;
  const prev = last?.hash ?? GENESIS;
  const createdAt = new Date().toISOString().slice(0, 19).replace("T", " ");
  d.prepare("INSERT INTO events(kind, detail, actor, created_at, prev_hash, hash) VALUES (?,?,?,?,?,?)")
    .run(kind, detail, actor, createdAt, prev, eventHash(prev, kind, detail, actor, createdAt));
}

type EventRow = { id: number; kind: string; detail: string; actor: string; created_at: string; prev_hash: string | null; hash: string | null };

/** Recomputes the chain. With `pretend`, checks it as if one record had been edited, without changing anything. */
export function verifyLog(pretend?: { id: number; detail: string }) {
  const rows = getDb().prepare("SELECT * FROM events ORDER BY id").all() as EventRow[];
  let prev = GENESIS;
  for (let i = 0; i < rows.length; i++) {
    const r = pretend && rows[i].id === pretend.id ? { ...rows[i], detail: pretend.detail } : rows[i];
    const expect = eventHash(prev, r.kind, r.detail, r.actor, r.created_at);
    if (r.prev_hash !== prev || r.hash !== expect)
      return { ok: false, records: rows.length, checked: i, broken_at: r.id, record: { id: r.id, detail: r.detail },
        reason: r.prev_hash !== prev ? "This record does not point to the one before it, so a record was removed or reordered." : "This record's content no longer matches its fingerprint, so it was changed after it was written." };
    prev = r.hash!;
  }
  return { ok: true, records: rows.length, checked: rows.length, last_hash: prev };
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

const SURGE: Record<string, number> = { MILO: 2, MALTPET: 1.8, PEAKSACH: 1.5 };

export function seed(d: Database.Database, days = 30) {
  const rnd = mulberry32(2026);
  const tx = d.transaction(() => {
    const setSetting = d.prepare("INSERT OR REPLACE INTO settings(key, value) VALUES (?, ?)");
    setSetting.run("shop_name", process.env.SHOP_NAME ?? "Assad Provisions, Bauchi");
    setSetting.run("category_margins", JSON.stringify(CATEGORY_MARGINS));
    setSetting.run("lead_time_days", "2"); // days from ordering to stock on the shelf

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
        // December rush: a few items sell faster over the last week, so restock alerts have a real trend to catch
        const surge = day <= 6 ? (SURGE[item.sku] ?? 1) : 1;
        let units = poisson(item.velocity * boost * share * surge, rnd);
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
    seedSupplierHistory(d, now);
    seedCredit(d, now);
    // Anchor the date shift on the last simulated sale, not the seed time: a reset just after midnight in Lagos
    // still has its "today" sales on the day before, and those should move to the next day the shop opens.
    const last = (d.prepare("SELECT MAX(sold_at) AS t FROM sales").get() as { t: string | null }).t;
    setSetting.run("seed_until", last ?? now.toISOString());
    appendEvent(d, "seed", `Loaded ${CATALOG.length} products and ${days} days of sales`, "system");
  });
  tx();
}

/** Demo credit book: a few regulars, dated relative to today (names are made up; the demo's sales are simulated too). */
function seedCredit(d: Database.Database, now: Date) {
  const ins = d.prepare("INSERT INTO customers(name, phone) VALUES (?, NULL)");
  const e = d.prepare("INSERT INTO credit_entries(customer_id, kind, amount, note, created_at) VALUES (?,?,?,?,?)");
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const book: Array<[string, Array<[number, "credit" | "payment", number, string | null]>]> = [
    ["Mama Ngozi", [[19, "credit", 8400, "1 × carton of noodles"], [12, "payment", 3000, null], [6, "credit", 2600, "2 × Peak sachet, 1 × sugar"]]],
    ["Malam Musa", [[9, "credit", 12300, "Rice, oil and Maggi for the week"]]],
    ["Halima", [[3, "credit", 4200, "Milo, bread spread, biscuits"], [1, "payment", 2000, null]]],
    ["Uncle Sunday", [[25, "credit", 6000, "Drinks for a naming ceremony"], [10, "payment", 6000, null]]],
  ];
  for (const [name, entries] of book) {
    const id = Number(ins.run(name).lastInsertRowid);
    for (const [days, kind, amount, note] of entries) e.run(id, kind, amount, note, ago(days));
  }
}

// Real past supplier quotes from the shop's Price Keeper (carton prices the owner paid, June to October 2026),
// so price comparison and the cost history show this shop's own suppliers and inflation.
const REAL_QUOTES: Array<[sku: string, supplier: string, cartonPrice: number, date: string]> = [
  ["IRSFLOUR", "Naheem Central", 50100, "2026-07-05"], ["IRSFLOUR", "Naheem Central", 49700, "2026-07-30"],
  ["PEAKLIQ", "Naheem Central", 16550, "2026-06-14"], ["PEAKLIQ", "Naheem Central", 16750, "2026-08-09"],
  ["COUSCOUS", "Naheem Central", 18900, "2026-06-30"], ["COUSCOUS", "Uba Railway", 20000, "2026-06-30"],
  ["IRSSPAG", "Naheem Central", 12100, "2026-06-27"], ["IRSSPAG", "Naheem Central", 11950, "2026-06-30"],
  ["IRSSPAG", "Naheem Central", 12500, "2026-09-13"], ["IRSSPAG", "Naheem Central", 12580, "2026-09-14"],
  ["IRSSPAG", "Naheem Central", 13200, "2026-09-17"], ["IRSSPAG", "Naheem Central", 12900, "2026-09-24"],
  ["IRSSPAG", "Naheem Central", 13150, "2026-10-15"],
  ["MAGGISTAR", "Uba Railway", 32150, "2026-06-28"], ["MAGGISTAR", "Uba Railway", 31900, "2026-06-30"],
  ["MAGGISTAR", "Naheem Central", 31900, "2026-09-23"],
  ["SUGAR", "Naheem Central", 67500, "2026-06-14"], ["SUGAR", "Naheem Central", 67100, "2026-06-30"],
  ["SUGAR", "Naheem Central", 66500, "2026-07-30"], ["SUGAR", "Naheem Central", 74000, "2026-09-13"],
  ["MILO", "Naheem Central", 35000, "2026-07-05"],
  ["VIVA800", "Naheem Central", 12550, "2026-07-09"], ["VIVA170", "Naheem Central", 10200, "2026-07-09"],
  ["BANBISC", "Naheem Central", 2000, "2026-06-14"], ["BANBISC", "Naheem Central", 1970, "2026-10-15"],
  ["IND120", "Naheem Central", 14600, "2026-06-27"],
  ["FABBISC", "Naheem Central", 9050, "2026-06-17"],
  ["CHECKERS", "Naheem Central", 15100, "2026-07-05"],
  ["SEMO", "Naheem Central", 14900, "2026-07-30"],
  ["LACASERA", "Justice Railway", 2900, "2026-05-29"],
  ["CENTERFR", "Justice Railway", 43400, "2026-07-05"],
  ["OKI", "Justice Railway", 72500, "2026-07-05"],
  ["KREMELA", "Uba Railway", 16050, "2026-06-14"], ["KREMELA", "Uba Railway", 16100, "2026-07-31"],
  ["HORSEPWR", "Daddy Central", 9000, "2026-06-17"],
  ["PAMPER10", "Uba Railway", 9350, "2026-09-03"],
  ["ALPEN", "Alpenliebe promoter", 29500, "2026-07-05"],
];
function seedSupplierHistory(d: Database.Database, _now: Date) {
  const products = d.prepare("SELECT * FROM products").all() as Array<{ id: number; sku: string; name: string; pack_label: string; units_per_pack: number; cost_price: number; sell_price: number; category: string }>;
  const margins: Record<string, number> = CATEGORY_MARGINS;
  const insB = d.prepare("INSERT INTO price_batches(supplier, source, raw_text, extracted_by, created_at) VALUES (?,?,?,?,?)");
  const insP = d.prepare(`INSERT INTO price_proposals(batch_id, product_id, supplier_item, pack_label, units_per_pack, pack_price, new_unit_cost,
    old_unit_cost, old_sell, target_margin, suggested_sell, margin_at_old_price, flags, match_note, status, final_sell, decided_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const batches = new Map<string, number>(); // one batch per supplier per day
  for (const [sku, supplier, packPrice, date] of [...REAL_QUOTES].sort((a, b) => a[3].localeCompare(b[3]))) {
    const p = products.find((x) => x.sku === sku);
    if (!p) continue;
    const at = `${date} 09:00:00`;
    const key = `${supplier}|${date}`;
    if (!batches.has(key)) batches.set(key, Number(insB.run(supplier, "price_keeper", null, "price_keeper", at).lastInsertRowid));
    const unitCost = Math.round((packPrice / p.units_per_pack) * 100) / 100;
    insP.run(batches.get(key), p.id, `${p.name} ${p.pack_label}`, p.pack_label, p.units_per_pack, packPrice, unitCost, null, null,
      margins[p.category] ?? 0.05, p.sell_price, null, "", null, "approved", p.sell_price, at);
    appendEvent(d, "import", `From Price Keeper: ${p.name} from ${supplier}, ₦${packPrice.toLocaleString("en-NG")} for a ${p.pack_label} (${date})`, "system");
  }
}

export function resetDb() {
  const d = getDb();
  // The reset itself goes on the new log, with where the old log ended, so a reset can't hide history quietly.
  const head = d.prepare("SELECT COUNT(*) AS n, (SELECT hash FROM events ORDER BY id DESC LIMIT 1) AS hash FROM events").get() as { n: number; hash: string | null };
  d.exec(`DELETE FROM events; DELETE FROM price_proposals; DELETE FROM price_batches; DELETE FROM restocks;
          DELETE FROM sales; DELETE FROM products; DELETE FROM settings;
          DELETE FROM credit_entries; DELETE FROM customers;`);
  seed(d);
  appendEvent(d, "reset", `Demo data was reset. The old log had ${head.n} records, ending in hash ${(head.hash ?? GENESIS).slice(0, 16)}…`, "system");
}
