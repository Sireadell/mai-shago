const $ = (s) => document.querySelector(s);
const naira = (n) => (n == null ? "–" : "₦" + Math.round(n).toLocaleString("en-NG"));
const pct = (n) => (n == null ? "–" : (n * 100).toFixed(1) + "%");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const sessionId = localStorage.ms_session ?? (localStorage.ms_session = Math.random().toString(36).slice(2));

const SAMPLE = `Alhaji Musa Wholesale 🙏 New prices today
Indomie chicken 70g ctn x40 - 11,200
Indomie belle full ctn - 18,400
Peak tin ctn(48) 26,400
Dangote sugar 1kg bale x10 = 18,200
Power oil 1L ctn 44,400
Golden penny spag bag(20) 24,000
Titus sardine ctn 58,500
Milo refill 400g ctn 46,800
Golden Morn 500g ctn x12 30,000
Thank you sir`;

async function api(path, body, method = "POST") {
  const r = await fetch(path, body ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "Request failed");
  return j;
}

// ---------- tabs ----------
function go(tab) {
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + tab));
  if (tab === "approvals") loadProposals();
  if (tab === "stock") loadStock();
  if (tab === "log") loadLog();
}
document.querySelectorAll(".tabs button").forEach((b) => (b.onclick = () => go(b.dataset.tab)));
document.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => go(b.dataset.go)));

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
  slow_movers: "checked slow items", record_sale: "recorded a sale", record_restock: "recorded a delivery",
  propose_price_updates: "drafted price changes", pending_price_changes: "checked approvals",
  price_check: "worked out a price", recent_activity: "read the log",
  plan_restock: "planned a restock", restock_alerts: "checked what to reorder", supplier_prices: "compared suppliers", daily_brief: "pulled the day's numbers",
};
bubble("bot", "Sannu! I'm Mai Shago, your shop assistant. Send me your supplier's new price list (paste it or snap a photo) and I'll suggest selling prices that keep your margin. You approve every change.\n\nYou can also ask things like “what's my profit on Indomie this week?”");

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
proactiveAlerts();

let pendingImage = null;
$("#photo").onchange = async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  pendingImage = await shrink(f);
  $("#attachImg").src = pendingImage;
  $("#attach").hidden = false;
  e.target.value = "";
};
$("#attachX").onclick = () => { pendingImage = null; $("#attach").hidden = true; };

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
  if (b.dataset.sample) { msg.value = SAMPLE; msg.dispatchEvent(new Event("input")); msg.focus(); }
  else if (b.dataset.img) {
    fetch(b.dataset.img).then((r) => r.blob()).then(shrink).then((url) => {
      pendingImage = url; $("#attachImg").src = url; $("#attach").hidden = false; msg.focus();
    });
  }
  else send(b.dataset.q);
}));
$("#composer").onsubmit = (e) => { e.preventDefault(); send(msg.value.trim()); };

async function send(text) {
  if (!text && !pendingImage) return;
  const image = pendingImage;
  bubble("me", (image ? `<img src="${image}" alt="price list photo">` : "") + esc(text));
  msg.value = ""; msg.style.height = "auto";
  pendingImage = null; $("#attach").hidden = true;
  $("#send").disabled = true;
  const t = bubble("bot typing", image ? "Reading the price list…" : "Thinking…");
  try {
    const r = await api("/api/chat", { session_id: sessionId, message: text, image });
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
    const c = document.createElement("div");
    c.className = "card" + (risky ? " risk" : "");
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
        <div class="price-edit"><span>New price</span><input type="number" inputmode="numeric" value="${p.suggested_sell}" /><span class="m"></span></div>
        ${p.impact && p.impact.units_per_week ? `<div class="row impact"><span>Profit a week (${p.impact.units_per_week} sold)</span><b class="iv"></b></div>` : ""}
        <div class="actions"><button data-act="reject">Keep ${naira(p.old_sell)}</button><button data-act="approve" class="approve">Approve</button></div>`;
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
      try {
        await api(`/api/proposals/${p.id}/decision`, { decision: b.dataset.act, final_sell: c.querySelector("input")?.value });
        c.style.opacity = 0.4; setTimeout(loadProposals, 250); loadOverview();
      } catch (e) { alert(e.message); b.disabled = false; }
    }));
    el.appendChild(c);
  }
  const done = await api("/api/proposals?status=decided");
  $("#decided").innerHTML = done.map((p) => `<div class="mini">${esc(p.product_name ?? p.supplier_item)}: ${p.status === "approved" ? `approved at ${naira(p.final_sell)}` : p.status === "rejected" ? `kept at ${naira(p.old_sell)}` : "dismissed"}</div>`).join("") || `<div class="mini">Nothing yet.</div>`;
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
  const who = { owner: "You", agent: "Mai Shago", system: "System" };
  $("#log").innerHTML = ev.map((e) => `<div class="mini"><b>${who[e.actor] ?? e.actor}</b> · ${esc(e.detail)}<br><span>${new Date(e.created_at.replace(" ", "T") + "Z").toLocaleString()}</span></div>`).join("");
}
$("#resetBtn").onclick = async () => {
  if (!confirm("Reset all demo data?")) return;
  await api("/api/reset", {});
  location.reload();
};

loadOverview();
