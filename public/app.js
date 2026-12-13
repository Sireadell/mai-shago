const $ = (s) => document.querySelector(s);
const naira = (n) => (n == null ? "–" : "₦" + Math.round(n).toLocaleString("en-NG"));
const pct = (n) => (n == null ? "–" : (n * 100).toFixed(1) + "%");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// Hausa switch: labels in index.html carry data-ha (and data-ha-ph for placeholders); English is kept in data-en.
let LANG = localStorage.ms_lang === "ha" ? "ha" : "en";
const tr = (en, ha) => (LANG === "ha" ? ha : en);
const WELCOME = {
  en: "Sannu! I'm Mai Shago, your shop assistant. Send me your supplier's new price list (paste it or snap a photo) and I'll suggest selling prices that keep your margin. You approve every change.\n\nYou can also ask things like “what's my profit on Indomie this week?”",
  ha: "Sannu! Ni ne Mai Shago, mataimakin shagonka. Aiko mini sabon jerin farashin mai kawo maka kaya (liƙa shi ko ɗauki hoto), zan ba da shawarar farashin sayarwa da zai kiyaye ribarka. Kai ne kake amincewa da kowane canji.\n\nKana iya tambaya kamar “nawa ne ribata a kan Indomie a makon nan?”",
};
function applyLang() {
  document.documentElement.lang = LANG;
  document.querySelectorAll("[data-ha]").forEach((el) => {
    if (el.dataset.en === undefined) el.dataset.en = el.textContent;
    el.textContent = LANG === "ha" ? el.dataset.ha : el.dataset.en;
  });
  document.querySelectorAll("[data-ha-ph]").forEach((el) => {
    if (el.dataset.enPh === undefined) el.dataset.enPh = el.placeholder;
    el.placeholder = LANG === "ha" ? el.dataset.haPh : el.dataset.enPh;
  });
  $("#langBtn").textContent = LANG === "ha" ? "English" : "Hausa";
  const w = document.getElementById("welcome");
  if (w) w.textContent = WELCOME[LANG];
}
const sessionId = localStorage.ms_session ?? (localStorage.ms_session = Math.random().toString(36).slice(2));

const SAMPLE = `Naheem Central 🙏 New prices today
Indomie chicken 70g ctn x42 - 9,900
Indomie super chicken 120g ctn - 15,400
Peak tin ctn(24) 17,500
Sugar ctn x35 = 74,000
Power oil 45ml ctn 19,200
IRS spaghetti ctn(20) 13,100
Milo sachet ctn 36,750
Maggi star ctn 32,000
Titus sardine ctn 58,500
Thank you sir`;

async function api(path, body, method = "POST") {
  const r = await fetch(path, body ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.error || "Request failed"), { needs_override: !!j.needs_override, needs_pin: !!j.needs_pin });
  return j;
}

// ---------- tabs ----------
function go(tab) {
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + tab));
  if (tab === "approvals") loadProposals();
  if (tab === "stock") loadStock();
  if (tab === "log") loadLog();
  if (tab === "credit") loadCredit();
}
document.querySelectorAll(".tabs button").forEach((b) => (b.onclick = () => go(b.dataset.tab)));
document.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => go(b.dataset.go)));
const judgePinBtn = document.getElementById("judgePinBtn");
if (judgePinBtn) judgePinBtn.onclick = () => { go("approvals"); const p = document.getElementById("ownerPin"); if (p) { p.value = "1234"; p.focus(); } };

// ---------- overview ----------
async function loadOverview() {
  const o = await api("/api/overview");
  $("#shopName").textContent = o.shop_name;
  $("#mode").textContent = o.mode === "gemini" ? "Gemini agent" : o.mode === "claude" ? "Claude agent" : "Offline mode";
  $("#mode").classList.toggle("on", o.mode !== "offline");
  $("#sToday").textContent = naira(o.today.revenue);
  $("#sWeek").textContent = naira(o.week.profit);
  $("#sLow").textContent = o.restock_alerts;
  $("#sPending").textContent = o.pending;
  $("#badge").hidden = !o.pending;
  $("#badge").textContent = o.pending;
}

// ---------- chat ----------
const chatEl = $("#chat");
function bubble(cls, html) {
  const d = document.createElement("div");
  d.className = "msg " + cls;
  d.innerHTML = html;
  chatEl.appendChild(d);
  chatEl.scrollTop = chatEl.scrollHeight;
  return d;
}
const TOOL_LABEL = {
  find_products: "looked up products", sales_summary: "checked sales", stock_levels: "checked stock",
  slow_movers: "checked slow items", record_sale: "recorded a sale", record_credit_sale: "wrote it in the credit book", record_payment: "recorded a payment", who_owes_me: "checked the credit book", record_restock: "recorded a delivery",
  propose_price_updates: "drafted price changes", pending_price_changes: "checked approvals",
  price_check: "worked out a price", recent_activity: "read the log",
  plan_restock: "planned a restock", restock_alerts: "checked what to reorder", supplier_prices: "compared suppliers", daily_brief: "pulled the day's numbers",
};
bubble("bot", esc(WELCOME[LANG])).id = "welcome";
applyLang();
$("#langBtn").onclick = () => {
  LANG = LANG === "ha" ? "en" : "ha";
  localStorage.ms_lang = LANG;
  applyLang();
  loadProposals();
  loadCredit();
};

// Restock alerts arrive on their own: when the app opens, say what needs ordering before it runs out.
async function proactiveAlerts() {
  try {
    const r = await api("/api/restock-alerts");
    if (!r.count) return;
    const today = r.alerts.filter((a) => a.urgency === "order_today");
    const fast = r.alerts.filter((a) => a.urgency === "selling_fast");
    const names = (xs) => xs.slice(0, 4).map((a) => esc(a.name)).join(", ");
    let html = `<b>Restock alert</b><br>`;
    if (today.length) html += `Order today, these run out before a new delivery would arrive: ${names(today)}.<br>`;
    if (fast.length) html += `Selling faster than usual, order by ${esc(fast[0].order_by)} so they don't run out: ${names(fast)}.<br>`;
    html += `<button class="cta" data-go-stock>See the ${r.count} items and what to order</button>`;
    const b = bubble("bot alert", html);
    b.querySelector("[data-go-stock]").onclick = () => go("stock");
  } catch { /* the chat still works without it */ }
}
// First open of the day: the morning brief (yesterday's numbers and the order to send). Otherwise the restock alert.
morningBrief(false).then((shown) => { if (!shown) proactiveAlerts(); });

let pendingImage = null;
let pendingSample = null; // "whatsapp" | "paper" when a sample chip attached the photo
$("#photo").onchange = async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  pendingImage = await shrink(f);
  pendingSample = null;
  $("#attachImg").src = pendingImage;
  $("#attach").hidden = false;
  e.target.value = "";
};
$("#attachX").onclick = () => { pendingImage = null; pendingSample = null; $("#attach").hidden = true; };

function shrink(file, max = 1568) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL("image/jpeg", 0.85));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

const msg = $("#msg");
msg.addEventListener("input", () => { msg.style.height = "auto"; msg.style.height = Math.min(160, msg.scrollHeight) + "px"; });
msg.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !matchMedia("(pointer:coarse)").matches) { e.preventDefault(); $("#composer").requestSubmit(); } });
document.querySelectorAll("#chips button").forEach((b) => (b.onclick = () => {
  if (b.dataset.replay) { playReplay(b.dataset.replay); return; }
  if (b.dataset.close) { openCloseShop(); return; }
  if (b.dataset.morning) { morningBrief(true); return; }
  if (b.dataset.sample) { msg.value = SAMPLE; msg.dispatchEvent(new Event("input")); msg.focus(); }
  else if (b.dataset.img) {
    fetch(b.dataset.img).then((r) => r.blob()).then(shrink).then((url) => {
      pendingImage = url; pendingSample = /paper/.test(b.dataset.img) ? "paper" : "whatsapp"; $("#attachImg").src = url; $("#attach").hidden = false; msg.focus();
    });
  }
  else send(b.dataset.q);
}));
$("#composer").onsubmit = (e) => { e.preventDefault(); send(msg.value.trim()); };

async function send(text) {
  if (!text && !pendingImage) return;
  const image = pendingImage, sample = image ? pendingSample : null;
  bubble("me", (image ? `<img src="${image}" alt="price list photo">` : "") + esc(text));
  msg.value = ""; msg.style.height = "auto";
  pendingImage = null; pendingSample = null; $("#attach").hidden = true;
  $("#send").disabled = true;
  const t = bubble("bot typing", image ? tr("Reading the price list…", "Ina karanta jerin farashi…") : tr("Thinking…", "Ina tunani…"));
  try {
    const r = await api("/api/chat", { session_id: sessionId, message: text, image, sample, lang: LANG });
    t.remove();
    const trace = r.trace?.length
      ? `<div class="trace">${r.trace.map((s) => `<span class="${s.ok ? "" : "err"}" title="${esc(JSON.stringify(s.input))}">${esc(TOOL_LABEL[s.tool] ?? s.tool)}</span>`).join("")}</div>` : "";
    const d = bubble("bot", esc(r.text) + trace);
    if (r.proposals_created) {
      const b = document.createElement("button");
      b.className = "cta"; b.textContent = `Review ${r.proposals_created} price change${r.proposals_created > 1 ? "s" : ""}`;
      b.onclick = () => go("approvals");
      d.appendChild(b);
    }
  } catch (err) {
    t.remove(); bubble("bot", "Sorry, something went wrong: " + esc(err.message));
  } finally {
    $("#send").disabled = false;
    loadOverview();
  }
}

// ---------- close shop ----------
// At closing the owner counts what's left of the fast movers. What sold = shelf by the books − the count,
// so a two-minute count replaces typing every sale. Then tomorrow's order goes to each supplier on WhatsApp.
const closeDlg = $("#closeDlg");
$("#closeX").onclick = () => closeDlg.close();
$("#closeFromStock").onclick = () => openCloseShop();
async function openCloseShop() {
  const body = $("#closeBody");
  body.innerHTML = `<div class="m">Loading the count sheet…</div>`;
  closeDlg.showModal();
  try {
    const sheet = await api("/api/close-shop");
    body.innerHTML = `<p class="m">Count what's left on the shelf for your ${sheet.items.length} fastest sellers. Each box starts at what the books say. Tap − for what sold today; anything you leave as it is records no sale.</p>
      <div class="count-list">${sheet.items.map((i) => `<div class="count-row" data-id="${i.id}">
        <div class="cn"><b>${esc(i.name)}</b><span class="m">books say ${i.on_shelf_by_books} · usually ${i.usual_per_day}/day · <span class="sold-n">no sale</span></span></div>
        <div class="stepper"><button type="button" data-d="-1" aria-label="One less">−</button><input type="number" inputmode="numeric" min="0" value="${i.on_shelf_by_books}" aria-label="Count of ${esc(i.name)}"><button type="button" data-d="1" aria-label="One more">+</button></div>
      </div>`).join("")}</div>
      <button class="cta wide" id="closeSave">Save count and build tomorrow's order</button>
      ${sheet.last_close ? `<div class="m">Last count: ${new Date(sheet.last_close.at).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" })}.</div>` : ""}`;
    body.querySelectorAll(".stepper button").forEach((b) => (b.onclick = () => {
      const inp = b.parentElement.querySelector("input");
      inp.value = Math.max(0, (parseInt(inp.value, 10) || 0) + Number(b.dataset.d));
      inp.oninput();
    }));
    body.querySelectorAll(".count-row").forEach((r) => {
      const inp = r.querySelector("input"), books = sheet.items.find((i) => i.id === Number(r.dataset.id)).on_shelf_by_books, out = r.querySelector(".sold-n");
      inp.oninput = () => { const d = books - (parseInt(inp.value, 10) || 0); out.textContent = d > 0 ? `${d} sold` : d < 0 ? `${-d} more than books` : "no sale"; };
    });
    $("#closeSave").onclick = async () => {
      const counts = [...body.querySelectorAll(".count-row")].map((r) => ({ product_id: Number(r.dataset.id), counted: parseInt(r.querySelector("input").value, 10) }));
      if (counts.some((c) => !Number.isInteger(c.counted) || c.counted < 0)) { alert("Every count needs to be a whole number, 0 or more."); return; }
      $("#closeSave").disabled = true;
      try {
        const r = await api("/api/close-shop", { counts });
        body.innerHTML = closeResultHtml(r);
        loadOverview();
      } catch (e) { alert(e.message); $("#closeSave").disabled = false; }
    };
  } catch (e) { body.innerHTML = `<div class="m">${esc(e.message)}</div>`; }
}
function orderHtml(order) {
  if (!order.item_count) return `<div class="mini">Nothing needs ordering tomorrow.</div>`;
  return `<h4>Tomorrow's order · ${order.item_count} item${order.item_count > 1 ? "s" : ""}, about ${naira(order.total_cost)}</h4>` +
    order.suppliers.map((s) => `<div class="card supplier">
      <div class="row"><b>${esc(s.supplier)}</b><span>${naira(s.estimated_cost)}</span></div>
      ${s.lines.map((l) => `<div class="m">${esc(l.name)}: ${esc(l.order)}</div>`).join("")}
      <a class="wa" href="${esc(s.whatsapp_url)}" target="_blank" rel="noopener">Send on WhatsApp</a>
    </div>`).join("") +
    `<div class="m">WhatsApp opens with the message written. You pick the supplier's chat and press send. Prices are estimates from the last quotes.</div>`;
}
function closeResultHtml(r) {
  const c = r.from_count;
  return `<div class="close-result">
    <h4>From your count</h4>
    <div class="row"><span>Sold since the last count</span><b>${c.units} units</b></div>
    <div class="row"><span>Sales</span><b>${naira(c.revenue)}</b></div>
    <div class="row"><span>Profit</span><b>${naira(c.profit)}</b></div>
    ${r.sold.length ? `<div class="m">Best earners: ${r.sold.slice(0, 3).map((x) => `${esc(x.name)} (${x.qty} sold, ${naira(x.profit)})`).join(", ")}.</div>` : ""}
    ${r.corrected.length ? `<div class="m">More on the shelf than the books for ${r.corrected.map((x) => esc(x.name)).join(", ")}. Stock now matches your count. Was a delivery not recorded?</div>` : ""}
    ${orderHtml(r.order)}
  </div>`;
}

// ---------- morning brief ----------
async function morningBrief(force) {
  const today = new Date().toLocaleDateString("en-CA");
  if (!force && localStorage.ms_morning === today) return false;
  try {
    const m = await api("/api/morning");
    localStorage.ms_morning = today;
    const y = m.yesterday;
    const hr = new Date().getHours();
    const hello = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
    let html = `<b>${hello}</b><br>Yesterday: ${naira(y.revenue)} sales, ${naira(y.profit)} profit.<br>`;
    if (m.last_close) html += `Last count: ${m.last_close.units} units sold since the count before, ${naira(m.last_close.profit)} profit (from your count).<br>`;
    else html += `Tonight, try Close shop: a two-minute count gives real sales numbers and tomorrow's order.<br>`;
    if (m.credit?.debtor_count) html += `Credit: ${m.credit.debtor_count} customer${m.credit.debtor_count > 1 ? "s owe" : " owes"} you ${naira(m.credit.total_owed)}${m.credit.overdue.length ? `, ${esc(m.credit.overdue.join(", "))} for 2 weeks or more` : ""}.<br>`;
    if (m.pending_price_changes) html += `${m.pending_price_changes} price change${m.pending_price_changes > 1 ? "s" : ""} wait for you.<br>`;
    const d = bubble("bot alert", html);
    const o = document.createElement("div");
    o.className = "brief-order";
    o.innerHTML = orderHtml(m.order);
    d.appendChild(o);
    return true;
  } catch { return false; }
}

// ---------- replay of a recorded AI run ----------
// A real Gemini run on the sample WhatsApp screenshot, saved with every tool call and result, so anyone can
// watch the agent work even when the AI's free daily limit has run out. It is clearly marked as a recording.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let replaying = false;
async function playReplay(name) {
  if (replaying) return;
  replaying = true;
  try {
    const rec = await (await fetch(`replays/${name}.json`)).json();
    const when = new Date(rec.recorded_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    bubble("bot note", `<b>Replay of a recorded run</b> · ${esc(rec.model)}, ${esc(when)}. Nothing here calls the AI or changes your shop.`);
    await wait(700);
    bubble("me", `<img src="${esc(rec.image)}" alt="price list photo">${esc(rec.message)}`);
    const live = bubble("bot typing", "Reading the price list…");
    const steps = document.createElement("div");
    steps.className = "trace";
    live.appendChild(steps);
    for (const s of rec.trace) {
      await wait(Math.min(2500, Math.max(900, (s.ms ?? 1500) / 4)));
      const sp = document.createElement("span");
      sp.textContent = (TOOL_LABEL[s.tool] ?? s.tool) + (s.tool === "propose_price_updates" ? ` (${s.input.items?.length ?? 0} lines read)` : "");
      sp.title = JSON.stringify(s.input);
      steps.appendChild(sp);
    }
    await wait(1200);
    live.remove();
    const held = rec.proposals.filter((p) => p.check_verdict === "block");
    const d = bubble("bot", esc(rec.text) + `<div class="trace">${rec.trace.map((s) => `<span title="${esc(JSON.stringify(s.input))}">${esc(TOOL_LABEL[s.tool] ?? s.tool)}</span>`).join("")}</div>`);
    const list = document.createElement("div");
    list.className = "replay-list";
    list.innerHTML = `<b>What it read, and what the price checker said</b>` + rec.proposals.map((p) =>
      `<div class="mini">${esc(p.product_name ?? p.supplier_item)}: ${naira(p.new_unit_cost)} a unit${p.product_id ? `, suggest ${naira(p.suggested_sell)}` : " (not in your products)"} · ${p.check_verdict === "block" ? "<b class='bad'>held</b>" : p.check_verdict === "warn" ? "note" : "✓"}</div>`).join("")
      + `<div class="m">${rec.proposals.length} lines, ${held.length} held by the checker. In a live run these wait on the Approve screen for you.</div>`;
    d.appendChild(list);
  } catch (e) {
    bubble("bot", "The recording couldn't be loaded: " + esc(e.message));
  } finally { replaying = false; }
}

// ---------- approvals ----------
const FLAG = (f) => {
  if (f === "loss_at_current_price") return ["red", "Selling at a loss now"];
  if (f === "big_jump") return ["amber", "Big cost jump"];
  if (f === "below_target_margin") return ["amber", "Margin below target"];
  if (f === "check_pack_size") return ["red", "Check pack size"];
  if (f === "not_in_catalogue") return ["", "Not in your products"];
  if (f === "no_change_needed") return ["gold", "Current price still fine"];
  if (f.startsWith("cost_up_")) return ["", "Cost up " + f.slice(8)];
  if (f.startsWith("cost_down_")) return ["gold", "Cost down " + f.slice(10)];
  return ["", f];
};

async function loadProposals() {
  const list = await api("/api/proposals?status=pending");
  const el = $("#proposals");
  el.innerHTML = list.length ? "" : `<div class="empty">No price changes waiting. Send a supplier price list in Chat.</div>`;
  for (const p of list) {
    const risky = p.flags.some((f) => ["loss_at_current_price", "check_pack_size", "big_jump"].includes(f));
    const held = p.check_verdict === "block";
    // A hold on the cost itself (misread zero, pack maths): no override, because the wrong cost would go into the books.
    const costHeld = held && p.check_reasons.some((r) => r.level === "block" && ["bad_number", "pack_math", "cost_way_off", "conflicting_duplicate"].includes(r.code));
    const c = document.createElement("div");
    c.className = "card" + (held ? " held" : risky ? " risk" : "");
    const checker = checkerHtml(p.check_verdict, p.check_reasons);
    if (!p.product_id) {
      c.innerHTML = `<h4>${esc(p.supplier_item)}</h4><div class="from">Not in your product list · supplier cost ${naira(p.new_unit_cost)}${p.units_per_pack ? " per unit" : ""}</div>
        <div class="actions"><button data-act="reject">Dismiss</button></div>`;
    } else {
      const change = p.old_unit_cost ? (p.new_unit_cost - p.old_unit_cost) / p.old_unit_cost : 0;
      const newMargin = (sell) => (sell - p.new_unit_cost) / sell;
      c.innerHTML = `<h4>${esc(p.product_name)}</h4>
        <div class="from">From “${esc(p.supplier_item)}”${p.pack_price ? ` · ${naira(p.pack_price)} per ${esc(p.pack_label ?? "pack")}` : ""}</div>
        <div class="row"><span>Unit cost</span><b>${naira(p.old_unit_cost)} → <b class="${change > 0 ? "up" : "down"}">${naira(p.new_unit_cost)}</b></b></div>
        <div class="row"><span>Your price now</span><b>${naira(p.old_sell)} · ${pct(p.margin_at_old_price)} margin</b></div>
        <div class="row"><span>Target margin</span><b>${pct(p.target_margin)}</b></div>
        <div class="badges">${p.flags.map((f) => { const [k, t] = FLAG(f); return `<span class="badge ${k}">${esc(t)}</span>`; }).join("")}</div>
        ${p.match_note ? `<div class="from">${esc(p.match_note)}</div>` : ""}
        ${checker}
        <div class="price-edit"><span>New price</span><input type="number" inputmode="numeric" value="${p.suggested_sell}" /><span class="m"></span></div>
        ${p.impact && p.impact.units_per_week ? `<div class="row impact"><span>Profit a week (${p.impact.units_per_week} sold)</span><b class="iv"></b></div>` : ""}
        <div class="actions"><button data-act="reject">${tr("Keep", "Bar")} ${naira(p.old_sell)}</button>${costHeld ? "" : `<button data-act="approve" class="approve${held ? " anyway" : ""}">${held ? tr("Approve anyway", "Amince duk da haka") : tr("Approve", "Amince")}</button>`}</div>
        ${costHeld ? `<div class="m">The cost on this line looks misread, so it can't be approved. Keep the old price and send the list again.</div>` : ""}`;
      const inp = c.querySelector("input"), m = c.querySelector(".price-edit .m");
      const iv = c.querySelector(".iv");
      const upd = () => {
        const sell = Number(inp.value) || 0;
        m.textContent = pct(newMargin(sell)) + " margin";
        if (iv) {
          const wk = p.impact.units_per_week;
          const atNew = wk * (sell - p.new_unit_cost), atOld = p.impact.weekly_profit_at_old_price;
          const d = atNew - atOld;
          iv.innerHTML = `${naira(atNew)} <span class="${d >= 0 ? "down" : "up"}">(${d >= 0 ? "+" : "−"}${naira(Math.abs(d))} vs keeping ${naira(p.old_sell)})</span>`;
        }
      };
      inp.oninput = upd; upd();
    }
    c.querySelectorAll("[data-act]").forEach((b) => (b.onclick = async () => {
      b.disabled = true;
      const body = { decision: b.dataset.act, final_sell: c.querySelector(".price-edit input")?.value, pin: $("#ownerPin")?.value };
      try {
        if (b.dataset.act === "approve" && held && !confirm("The price checker held this line:\n\n" + p.check_reasons.filter((r) => r.level === "block").map((r) => "• " + r.text).join("\n") + "\n\nApprove it anyway?")) { b.disabled = false; return; }
        await api(`/api/proposals/${p.id}/decision`, { ...body, override: held });
        c.style.opacity = 0.4; setTimeout(loadProposals, 250); loadOverview();
      } catch (e) {
        if (e.needs_override && confirm(e.message + "\n\nUse this price anyway?")) {
          try { await api(`/api/proposals/${p.id}/decision`, { ...body, override: true }); c.style.opacity = 0.4; setTimeout(loadProposals, 250); loadOverview(); return; }
          catch (e2) { alert(e2.message); }
        } else if (!e.needs_override) { alert(e.message); if (e.needs_pin) $("#ownerPin")?.focus(); }
        b.disabled = false;
      }
    }));
    el.appendChild(c);
  }
  const done = await api("/api/proposals?status=decided");
  $("#decided").innerHTML = done.map((p) => `<div class="mini">${esc(p.product_name ?? p.supplier_item)}: ${p.status === "approved" ? `approved at ${naira(p.final_sell)}` : p.status === "rejected" ? `kept at ${naira(p.old_sell)}` : "dismissed"}</div>`).join("") || `<div class="mini">Nothing yet.</div>`;
}

function checkerHtml(verdict, reasons) {
  if (verdict === "block") return `<div class="checker block"><b>Price checker held this</b><ul>${reasons.map((r) => `<li class="${r.level}">${esc(r.text)}</li>`).join("")}</ul></div>`;
  if (verdict === "warn") return `<div class="checker warn"><b>Price checker notes</b><ul>${reasons.map((r) => `<li>${esc(r.text)}</li>`).join("")}</ul></div>`;
  return `<div class="checker pass">✓ Price checker: nothing odd</div>`;
}

// ---------- try to sneak a bad price through ----------
document.querySelectorAll("#tryChips button").forEach((b) => (b.onclick = () => { $("#tryText").value = b.dataset.t; runTry(); }));
$("#tryGo").onclick = () => runTry();
async function runTry() {
  const out = $("#tryOut");
  out.innerHTML = `<div class="m">Checking…</div>`;
  try {
    const r = await api("/api/checker/try", { text: $("#tryText").value });
    out.innerHTML = r.lines.map((l) => `<div class="tryline">
      <div class="row"><b>${esc(l.line)}</b></div>
      <div class="m">${l.product ? `Matched to ${esc(l.product)} · last cost ${naira(l.current_cost)}` : "Not matched to a product"}${l.unit_cost != null ? ` · reads as ${naira(l.unit_cost)} a unit` : ""}</div>
      ${checkerHtml(l.verdict, l.reasons)}
      <div class="m">${l.verdict === "block" ? "This would reach Approvals held, and could only be used if you tap Approve anyway." : l.verdict === "warn" ? "This would reach Approvals with the notes above." : "This would reach Approvals as a normal suggestion."}</div>
    </div>`).join("");
  } catch (e) { out.innerHTML = `<div class="m">${esc(e.message)}</div>`; }
}

// ---------- stock ----------
let stockCache = [];
const URGENCY = { order_today: ["red", "Order today"], selling_fast: ["gold", "Selling fast"], order_soon: ["amber", "Order soon"] };
async function loadStock() {
  const [stock, alerts] = await Promise.all([api("/api/stock"), api("/api/restock-alerts")]);
  stockCache = stock;
  renderAlerts(alerts);
  renderStock();
}
function renderAlerts(r) {
  const head = `<div class="alerts-head"><h3>Reorder before it runs out</h3>
    <label class="lead">Supplier delivers in <input id="leadDays" type="number" min="0" max="30" value="${r.lead_time_days}"> days</label></div>`;
  if (!r.count) { $("#alerts").innerHTML = head + `<div class="mini">Nothing needs ordering yet.</div>`; }
  else $("#alerts").innerHTML = head + r.alerts.map((a) => `<div class="card alert-card">
      <div class="row"><b>${esc(a.name)}</b><span class="badge ${URGENCY[a.urgency][0]}">${URGENCY[a.urgency][1]}</span></div>
      <div class="m">${esc(a.why)}</div>
      <div class="row"><span>Order</span><b>${esc(a.suggested_order)} · ${naira(a.estimated_cost)}</b></div>
      <div class="row"><span>Order by</span><b>${esc(a.order_by)}</b></div>
    </div>`).join("") + `<div class="mini">All ${r.count}: about ${naira(r.total_cost)}. Short on cash? Ask in Chat, e.g. “I have ₦150k, what should I restock?”</div>`;
  $("#leadDays").onchange = async (e) => {
    await api("/api/settings/lead-time", { days: Number(e.target.value) }, "PUT");
    loadStock(); loadOverview();
  };
}
function renderStock() {
  const q = $("#stockSearch").value.toLowerCase();
  const list = stockCache.filter((s) => s.name.toLowerCase().includes(q)).sort((a, b) => (b.low - a.low) || a.name.localeCompare(b.name));
  $("#stockList").innerHTML = list.map((s) => `<div class="item ${s.low ? "low" : ""}">
    <div><div class="n">${esc(s.name)}</div><div class="m">${naira(s.sell_price)} · cost ${naira(s.cost_price)} · ${pct(s.margin)} · sells ${s.sold_per_day}/day</div></div>
    <div class="q"><b>${s.stock_qty} ${esc(s.unit)}${s.stock_qty === 1 ? "" : "s"}</b><span class="m">${s.days_of_cover == null ? "" : s.days_of_cover + " days left"}</span></div>
    <button data-id="${s.id}">Record</button></div>`).join("");
  $("#stockList").querySelectorAll("button").forEach((b) => (b.onclick = () => openRecord(stockCache.find((s) => s.id == b.dataset.id))));
}
$("#stockSearch").oninput = renderStock;

function openRecord(item) {
  const dlg = $("#saleDlg");
  $("#saleTitle").textContent = item.name;
  $("#saleQty").value = 1;
  dlg.showModal();
  dlg.onclose = async () => {
    if (dlg.returnValue !== "ok") return;
    const qty = parseInt($("#saleQty").value, 10);
    const kind = dlg.querySelector("input[name=kind]:checked").value;
    try {
      if (kind === "sale") await api("/api/sale", { items: [{ product_id: item.id, qty }] });
      else await api("/api/restock", { product_id: item.id, units: qty });
      loadStock(); loadOverview();
    } catch (e) { alert(e.message); }
  };
}

// ---------- log ----------
async function loadLog() {
  const ev = await api("/api/activity");
  const who = { owner: "You", agent: "Mai Shago", mcp: "Another agent (MCP)", system: "System" };
  $("#log").innerHTML = ev.map((e) => `<div class="mini"><b>${who[e.actor] ?? e.actor}</b> · ${esc(e.detail)}<br><span>${new Date(e.created_at.replace(" ", "T") + "Z").toLocaleString()} · record #${e.id}${e.hash ? ` · <code title="${esc(e.hash)}">${esc(e.hash.slice(0, 8))}</code>` : ""}</span></div>`).join("");
  checkChain();
}
async function checkChain() {
  const el = $("#chainStatus");
  try {
    const { real } = await api("/api/log/verify");
    el.innerHTML = real.ok ? `<b class="okc">✓ Log intact</b> · all ${real.records} records link up, none changed or removed`
      : `<b class="bad">✗ Log broken at record #${real.broken_at}</b> · ${esc(real.reason)}`;
  } catch (e) { el.textContent = e.message; }
}
$("#chainCheck").onclick = () => { $("#chainTamperOut").innerHTML = ""; checkChain(); };
$("#chainTamper").onclick = async () => {
  const ev = await api("/api/activity");
  const target = ev.find((e) => e.kind === "price_approved") ?? ev.find((e) => /\d/.test(e.detail)) ?? ev.at(-1);
  const r = await api("/api/log/verify?pretend=" + target.id);
  const t = r.pretend;
  $("#chainTamperOut").innerHTML = `<div class="checker block"><b>Pretend edit of record #${t.id}</b>
    <ul><li>Was: ${esc(t.original)}</li><li>Changed to: ${esc(t.edited)}</li>
    <li>${t.result.ok ? "Not caught" : `Caught: the chain breaks at record #${t.result.broken_at}. ${esc(t.result.reason)}`}</li></ul>
    <div class="m">Nothing was really changed. The real log is still intact.</div></div>`;
};
$("#resetBtn").onclick = async () => {
  if (!confirm("Reset all demo data?")) return;
  await api("/api/reset", {});
  location.reload();
};

loadOverview();

// ---------- credit book (bashi) ----------
async function loadCredit() {
  try {
    const c = await api("/api/credit");
    $("#creditTotal").innerHTML = c.debtor_count
      ? `<div class="m">Customers owe you</div><div class="credit-total">${naira(c.total_owed)}</div><div class="m">${c.debtor_count} customer${c.debtor_count > 1 ? "s" : ""}${c.overdue.length ? ` · ${c.overdue.length} open 2 weeks or more` : ""}</div>`
      : `<div class="m">No one owes you anything right now.</div>`;
    $("#creditList").innerHTML = c.debtors.map((d) => `<div class="card debtor" data-name="${esc(d.name)}" data-owes="${d.owes}">
      <div class="row"><b>${esc(d.name)}</b><span class="owes">${naira(d.owes)}</span></div>
      <div class="m ${d.owing_days >= 14 ? "late" : ""}">${d.owing_days >= 1 ? `Owing for ${d.owing_days} day${d.owing_days > 1 ? "s" : ""}` : "Since today"}${d.last_payment ? ` · last paid ${naira(d.last_payment.amount)}` : ""}</div>
      ${d.recent.length ? `<div class="m">Took: ${esc(d.recent.join("; "))}</div>` : ""}
      <div class="actions"><button data-pay="1">${tr("Record payment", "Karɓi biya")}</button><a class="wa" href="${esc(d.whatsapp_url)}" target="_blank" rel="noopener">${tr("Remind on WhatsApp", "Tunatar ta WhatsApp")}</a></div>
    </div>`).join("");
    $("#creditList").querySelectorAll("[data-pay]").forEach((b) => (b.onclick = async () => {
      const card = b.closest(".debtor"), name = card.dataset.name, owes = Number(card.dataset.owes);
      const v = prompt(`How much did ${name} pay? They owe ${naira(owes)}.`, String(owes));
      if (v === null) return;
      try { await api("/api/credit/payment", { customer: name, amount: Number(String(v).replace(/[^\d.]/g, "")) }); loadCredit(); }
      catch (e) { alert(e.message); }
    }));
  } catch (e) { $("#creditList").innerHTML = `<div class="m">${esc(e.message)}</div>`; }
}
$("#creditForm").onsubmit = async (ev) => {
  ev.preventDefault();
  const btn = ev.target.querySelector("button"); btn.disabled = true;
  try {
    const r = await api("/api/credit/sale", { customer: $("#crName").value, items: $("#crItems").value, phone: $("#crPhone").value || null });
    $("#crName").value = $("#crItems").value = $("#crPhone").value = "";
    alert(`Written: ${r.customer} took ${r.items.map((x) => `${x.qty} × ${x.name}`).join(", ")} (${naira(r.amount)}). Now owes ${naira(r.now_owes)}.`);
    loadCredit(); loadOverview();
  } catch (e) { alert(e.message); }
  btn.disabled = false;
};
