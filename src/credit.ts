// Credit book ("bashi"): goods given to regular customers now, paid for later.
// Most provision shops keep this in a notebook. Mai Shago records a credit sale as a normal sale (so stock
// and profit stay right) plus what the customer owes, records payments, and drafts a polite WhatsApp reminder.
import { getDb } from "./db.js";
import * as shop from "./shop.js";
import { naira } from "./pricing.js";

export type Customer = { id: number; name: string; phone: string | null };
export const MAX_CREDIT = 2_000_000; // one credit sale above this is a typo, not a customer

const clean = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();

export function findCustomer(name: string): Customer | undefined {
  const n = clean(name);
  if (!n) return undefined;
  const d = getDb();
  return (d.prepare("SELECT id, name, phone FROM customers WHERE name = ? COLLATE NOCASE").get(n) as Customer | undefined)
    ?? (d.prepare("SELECT id, name, phone FROM customers WHERE name LIKE ? COLLATE NOCASE ORDER BY length(name) LIMIT 2").all(n + "%") as Customer[])
      .filter((_, __, all) => all.length === 1)[0];
}

function customerFor(name: string, phone?: string | null): Customer {
  const n = clean(name);
  if (n.length < 2 || n.length > 40) throw new Error("Give the customer's name (2 to 40 letters).");
  const found = findCustomer(n);
  const ph = phone ? normalisePhone(phone) : null;
  if (found) {
    if (ph && ph !== found.phone) getDb().prepare("UPDATE customers SET phone=? WHERE id=?").run(ph, found.id);
    return { ...found, phone: ph ?? found.phone };
  }
  const r = getDb().prepare("INSERT INTO customers(name, phone) VALUES (?, ?)").run(n, ph);
  return { id: Number(r.lastInsertRowid), name: n, phone: ph };
}

/** Nigerian numbers to the international form WhatsApp links need (0803… → 234803…). */
export function normalisePhone(p: string): string | null {
  let d = String(p).replace(/[^\d]/g, "");
  if (d.startsWith("0") && d.length === 11) d = "234" + d.slice(1);
  return /^\d{10,15}$/.test(d) ? d : null;
}

export function balanceOf(customerId: number): number {
  const r = getDb().prepare("SELECT COALESCE(SUM(CASE kind WHEN 'credit' THEN amount ELSE -amount END),0) AS owed FROM credit_entries WHERE customer_id=?").get(customerId) as { owed: number };
  return r.owed;
}

/** Goods given on credit: recorded as a sale (stock and profit stay right) and added to what the customer owes. */
export function recordCreditSale(customerName: string, items: Array<{ product_id: number; qty: number }>, actor: shop.Actor, phone?: string | null) {
  if (!items?.length) throw new Error("Say what they took, for example: 2 milo sachet, 1 indomie 70g");
  const c = customerFor(customerName, phone);
  const d = getDb();
  let sale!: ReturnType<typeof shop.recordSale>;
  d.transaction(() => {
    sale = shop.recordSale(items, actor);
    if (sale.total > MAX_CREDIT) throw new Error(`${naira(sale.total)} on credit in one go looks like a typo.`);
    d.prepare("INSERT INTO credit_entries(customer_id, kind, amount, note, created_at) VALUES (?, 'credit', ?, ?, ?)")
      .run(c.id, sale.total, sale.recorded.map((o) => `${o.qty} × ${o.name}`).join(", "), new Date().toISOString());
  })();
  const owed = balanceOf(c.id);
  shop.logEvent("credit_sale", `${c.name} took ${sale.recorded.map((o) => `${o.qty} × ${o.name}`).join(", ")} on credit (${naira(sale.total)}). Now owes ${naira(owed)}.`, actor);
  return { customer: c.name, items: sale.recorded, amount: sale.total, now_owes: owed };
}

export function recordPayment(customerName: string, amount: number, actor: shop.Actor) {
  const c = findCustomer(customerName);
  if (!c) throw new Error(`No one called "${clean(customerName)}" is in the credit book.`);
  const owed = balanceOf(c.id);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Payment must be a real amount above ₦0.");
  if (owed <= 0) throw new Error(`${c.name} doesn't owe anything.`);
  if (amount > owed) throw new Error(`${c.name} only owes ${naira(owed)}. Record ${naira(owed)} to clear it.`);
  getDb().prepare("INSERT INTO credit_entries(customer_id, kind, amount, note, created_at) VALUES (?, 'payment', ?, NULL, ?)")
    .run(c.id, Math.round(amount), new Date().toISOString());
  const left = balanceOf(c.id);
  shop.logEvent("credit_payment", `${c.name} paid ${naira(amount)}. ${left > 0 ? `Still owes ${naira(left)}.` : "All cleared."}`, actor);
  return { customer: c.name, paid: Math.round(amount), still_owes: left };
}

/** Everyone who owes money, biggest first, with how long and a ready WhatsApp reminder. */
export function whoOwesMe() {
  const d = getDb();
  const customers = d.prepare("SELECT id, name, phone FROM customers").all() as Customer[];
  const now = Date.now();
  const shopName = shop.shopName();
  const debtors = customers.map((c) => {
    const entries = d.prepare("SELECT kind, amount, note, created_at FROM credit_entries WHERE customer_id=? ORDER BY created_at, id").all(c.id) as Array<{ kind: string; amount: number; note: string | null; created_at: string }>;
    // Walk the book: "owing since" is the first credit after the balance was last zero.
    let bal = 0, since: string | null = null;
    for (const e of entries) {
      bal += e.kind === "credit" ? e.amount : -e.amount;
      if (bal <= 0) since = null; else if (!since) since = e.created_at;
    }
    if (bal <= 0) return null;
    const days = since ? Math.floor((now - new Date(since).getTime()) / 86_400_000) : 0;
    const lastPay = [...entries].reverse().find((e) => e.kind === "payment");
    const message = `Salaam ${c.name}, this is ${shopName}. A friendly reminder that ${naira(bal)} is still open on your account` +
      `${days >= 1 ? ` since ${new Date(since!).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}. You can pay any time you pass the shop. Thank you!`;
    return {
      id: c.id, name: c.name, owes: bal, owing_days: days,
      last_payment: lastPay ? { amount: lastPay.amount, at: lastPay.created_at } : null,
      recent: entries.filter((e) => e.kind === "credit").slice(-3).map((e) => e.note),
      reminder: message,
      // With a phone number the link opens that customer's chat; without one, WhatsApp asks who to send it to.
      whatsapp_url: `https://wa.me/${c.phone ?? ""}?text=${encodeURIComponent(message)}`,
    };
  }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => b.owes - a.owes);
  return {
    total_owed: debtors.reduce((a, x) => a + x.owes, 0),
    debtor_count: debtors.length,
    overdue: debtors.filter((x) => x.owing_days >= 14).map((x) => x.name),
    debtors,
  };
}
