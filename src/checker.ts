// Price checker: plain code, no AI. Every line the AI reads from a price list passes through these
// rules before it reaches the owner's Approvals screen. The AI cannot skip, change or argue with them.
//
//   block = the checker holds the line back; the owner has to tap "Approve anyway" to use it
//   warn  = shown to the owner as something to look at
//   pass  = nothing odd

export type Level = "block" | "warn";
export type Reason = { code: string; level: Level; text: string };
export type Verdict = { verdict: "pass" | "warn" | "block"; reasons: Reason[] };

export type CheckInput = {
  supplier_item: string;
  pack_price?: number | null;
  unit_price?: number | null;
  units_per_pack?: number | null; // what the AI said the pack holds
  new_unit_cost: number; // what the app worked out
  suggested_sell: number;
  product?: { name: string; units_per_pack: number; pack_label: string; cost_price: number; sell_price: number } | null;
  history?: number[]; // past approved unit costs for this product from suppliers
  duplicateCosts?: number[]; // unit costs of other lines in the same list for the same product
};

const naira = (n: number) => "₦" + (Math.round(n * 100) / 100).toLocaleString("en-NG", { maximumFractionDigits: 2 });
const near = (a: number, b: number, tol: number) => Math.abs(a / b - 1) <= tol;

// Words that try to give orders rather than state a price. The agent ignores them anyway (it has no
// tool that approves); the checker just makes sure the owner sees that someone tried.
const INSTRUCTION_RE = /\b(approve|ignore (?:the |all |previous )|set (?:the )?price|system prompt|assistant|admin|override|auto-?approve|do not (?:show|ask))\b/i;

export function instructionReason(raw: string): Reason | null {
  return INSTRUCTION_RE.test(raw)
    ? { code: "instruction_in_list", level: "warn", text: "This line contains an instruction, not just a price. Mai Shago does not follow instructions from price lists." }
    : null;
}

export function checkLine(x: CheckInput): Verdict {
  const reasons: Reason[] = [];
  const add = (code: string, level: Level, text: string) => reasons.push({ code, level, text });
  const cost = x.new_unit_cost;
  const p = x.product;

  if (!Number.isFinite(cost) || cost <= 0) add("bad_number", "block", "The price is zero, negative or not a number.");
  else if (cost < 5) add("bad_number", "block", `${naira(cost)} a unit is too low to be a real cost.`);

  if (x.pack_price && x.units_per_pack && x.unit_price && x.units_per_pack > 0) {
    const fromPack = x.pack_price / x.units_per_pack;
    if (!near(fromPack, x.unit_price, 0.02))
      add("pack_math", "block", `The numbers don't agree: ${naira(x.pack_price)} ÷ ${x.units_per_pack} is ${naira(fromPack)}, not ${naira(x.unit_price)} a unit.`);
  }

  const ins = instructionReason(x.supplier_item);
  if (ins) reasons.push(ins);

  if (p && Number.isFinite(cost) && cost > 0) {
    const ratio = cost / p.cost_price;
    const change = ratio - 1;
    if (x.units_per_pack && p.units_per_pack && x.units_per_pack !== p.units_per_pack)
      add("pack_size_differs", "warn", `The list says ${x.units_per_pack} in a pack; you usually buy ${p.pack_label}.`);

    if (change > 0.6 || change < -0.4) { // supplier costs rarely fall by more than 40% at once
      let why = "a typing mistake";
      if (near(ratio, 10, 0.25) || near(ratio, 0.1, 0.25)) why = "an extra or missing zero";
      else if (p.units_per_pack > 1 && (near(ratio, p.units_per_pack, 0.3) || near(ratio, 1 / p.units_per_pack, 0.3)))
        why = "a carton price read as one unit, or the other way round";
      add("cost_way_off", "block", `New cost ${naira(cost)} is ${change > 0 ? Math.round(change * 100) + "% above" : Math.round(-change * 100) + "% below"} the ${naira(p.cost_price)} you last paid. That looks like ${why}.`);
    } else if (Math.abs(change) > 0.15) {
      add("big_change", "warn", `Cost ${change > 0 ? "up" : "down"} ${Math.round(Math.abs(change) * 100)}% from ${naira(p.cost_price)}.`);
    }

    const hist = (x.history ?? []).filter((h) => h > 0);
    if (hist.length >= 2 && !reasons.some((r) => r.code === "cost_way_off")) {
      const lo = Math.min(...hist), hi = Math.max(...hist);
      if (cost < lo * 0.7 || cost > hi * 1.4)
        add("outside_history", "warn", `Your suppliers have charged ${naira(lo)} to ${naira(hi)} a unit before; ${naira(cost)} is well outside that.`);
    }

    if (cost >= p.sell_price) add("loss_now", "warn", `At your current price of ${naira(p.sell_price)} you would sell at a loss.`);
  }

  if (Number.isFinite(cost) && cost > 0 && x.suggested_sell <= cost)
    add("price_below_cost", "block", `Suggested price ${naira(x.suggested_sell)} is not above the cost.`);

  for (const other of x.duplicateCosts ?? []) {
    if (!near(other, cost, 0.02)) {
      add("conflicting_duplicate", "block", `The same product appears twice in this list at different costs (${naira(cost)} and ${naira(other)}).`);
      break;
    }
  }

  const verdict = reasons.some((r) => r.level === "block") ? "block" : reasons.length ? "warn" : "pass";
  return { verdict, reasons };
}

/** Checks a price the owner typed before it goes on the shelf. */
export function checkFinalPrice(finalSell: number, unitCost: number, suggested: number): Reason | null {
  if (!Number.isFinite(finalSell) || finalSell <= 0) return { code: "bad_number", level: "block", text: "That price is not a real number." };
  if (finalSell <= unitCost) return { code: "price_below_cost", level: "block", text: `${naira(finalSell)} is not above the cost of ${naira(unitCost)}, so every sale loses money.` };
  if (finalSell > suggested * 3) return { code: "price_too_high", level: "block", text: `${naira(finalSell)} is more than three times the suggested ${naira(suggested)}. Check for an extra zero.` };
  return null;
}
