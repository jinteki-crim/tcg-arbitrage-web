const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const COUNTRIES = ["JP", "HK", "SG", "MY", "ID"];
const COUNTRY_NAME = { JP: "Jepang", HK: "Hong Kong", SG: "Singapura", MY: "Malaysia", ID: "Indonesia" };
const GAME_NAME = { pokemon: "Pokémon", onepiece: "One Piece", yugioh: "Yu-Gi-Oh!", mtg: "MTG", riftbound: "Riftbound" };
const LANG_NAME = { ja: "JP", en: "EN", zh: "TC", zhs: "SC", ko: "KR", id: "ID" };
const TYPE_NAME = { single: "Single", graded: "Graded", sealed: "Sealed" };

const idr = (n) => (n == null ? "–" : "Rp" + Math.round(n).toLocaleString("id-ID"));
const idrShort = (n) => {
  if (n == null) return "–";
  if (n >= 1e9) return "Rp" + (n / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + "M";
  if (n >= 1e6) return "Rp" + (n / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + "jt";
  if (n >= 1e3) return "Rp" + Math.round(n / 1e3).toLocaleString("id-ID") + "rb";
  return "Rp" + Math.round(n);
};
const money = (n, cur) => `${cur} ${Number(n).toLocaleString("id-ID", { maximumFractionDigits: 2 })}`;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ago = (iso) => {
  if (!iso) return "–";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 60) return `${m} mnt lalu`;
  if (m < 1440) return `${Math.round(m / 60)} jam lalu`;
  return `${Math.round(m / 1440)} hari lalu`;
};

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { "content-type": "application/json" }, ...opts });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error || res.statusText);
  return j;
}
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.add("hidden"), 4000);
}

/* ---------- Tabs ---------- */
$$(".tab").forEach((b) =>
  b.addEventListener("click", () => {
    $$(".tab").forEach((x) => x.classList.toggle("active", x === b));
    $$(".tabpane").forEach((p) => p.classList.toggle("hidden", p.id !== "tab-" + b.dataset.tab));
    if (b.dataset.tab === "sources") loadSources();
    if (b.dataset.tab === "settings") loadSettings();
    if (b.dataset.tab === "fb") loadFbSaved();
    if (b.dataset.tab === "market") loadMarket();
  })
);

/* ---------- Ringkasan ---------- */
async function loadSummary() {
  const s = await api("/api/summary");
  $("#lastRun").textContent = s.lastRun ? `Data terakhir: ${new Date(s.lastRun).toLocaleString("id-ID")}` : "Belum ada data — klik Scrape sekarang";
  const byC = Object.fromEntries(s.counts.map((c) => [c.country, c]));
  $("#tiles").innerHTML = [
    ["Peluang impor", s.opportunities.toLocaleString("id-ID"), `margin ≥ ${s.thresholds.minMarginPct}% & profit ≥ ${idrShort(s.thresholds.minProfitIdr)}`],
    ["Peluang ekspor", (s.exportOpportunities ?? 0).toLocaleString("id-ID"), "beli di Indonesia, jual ke luar negeri"],
    ["Produk bisa dibandingkan", s.comparable.toLocaleString("id-ID"), `ada di ≥ 2 negara · ${s.suspect} perlu dicek manual`],
    ["Total listing", s.totalListings.toLocaleString("id-ID"), COUNTRIES.map((c) => `${c} ${(byC[c]?.n || 0).toLocaleString("id-ID")}`).join(" · ")],
  ]
    .map(([l, v, sub]) => `<div class="tile"><div class="label">${l}</div><div class="value">${v}</div><div class="sub">${sub}</div></div>`)
    .join("");
  const r = s.rates;
  $("#rates").textContent = `Kurs: 1 JPY = Rp${r.JPY?.toFixed(1)} · 1 HKD = Rp${Math.round(r.HKD)} · 1 SGD = Rp${Math.round(r.SGD)} · 1 MYR = Rp${Math.round(r.MYR)} · 1 USD = Rp${Math.round(r.USD)}`;
  $("#fMargin").placeholder = s.thresholds.minMarginPct;
}

/* ---------- Pemeriksaan gambar ---------- */
const IMG = {
  same: ["imgok", "✓ gambar cocok", "Foto barang yang dibeli dan pembandingnya terbaca sebagai kartu yang sama"],
  diff: ["warn", "✗ gambar beda", "Foto barang yang dibeli dan pembandingnya terbaca sebagai kartu/versi yang berbeda"],
  unsure: ["", "? gambar tidak yakin", "Foto belum cukup jelas untuk dipastikan"],
};
const imgLabels = (m) => `Beli: ${m.buy || "tidak terbaca"} — Pembanding: ${m.sell || "tidak terbaca"}`;
const imgBadge = (m) => (m ? `<span class="badge ${IMG[m.status][0]}" title="${esc(IMG[m.status][2] + ". " + imgLabels(m))}">${IMG[m.status][1]}</span>` : "");

/* ---------- Status terhadap acuan market ---------- */
const FAR = (d) => d > 500 || d < -85; // selisih tidak wajar: kemungkinan beda versi/kondisi
function marketBadge(diff, title = "") {
  if (diff == null) return "";
  const pct = Math.abs(diff).toLocaleString("id-ID", { maximumFractionDigits: 0 }) + "%";
  const [cls, text] = Math.abs(diff) < 0.5 ? ["same", "= market"] : diff < 0 ? ["below", `▼ Below market ${pct}`] : ["above", `▲ Above market ${pct}`];
  return `<span class="mk ${cls}" title="${esc(title)}">${text}</span>`;
}

/** Link ke situs luar (tab baru); teks biasa bila tidak ada URL. */
const ext = (url, text, title = "") => (/^https?:\/\//.test(url || "") ? `<a class="ext" href="${esc(url)}" target="_blank" rel="noopener" title="${esc(title)}">${esc(text)} ↗</a>` : esc(text));

let MARKET = null, mShown = 100, mSort = { key: "diff", dir: 1 };
async function loadMarket(force = false) {
  if (!MARKET || force) {
    $("#mCount").textContent = "Memuat…";
    MARKET = await api("/api/market");
  }
  renderMarket();
}
function renderMarket() {
  if (!MARKET) return;
  const q = $("#mSearch").value.trim().toLowerCase(), g = $("#mGame").value, c = $("#mCountry").value, st = $("#mStatus").value, min = Number($("#mMin").value || 0);
  const rows = [];
  for (const o of MARKET) {
    if ((g && o.game !== g) || o.ref.idr < min || (q && !o.title.toLowerCase().includes(q) && !o.code.toLowerCase().includes(q) && !o.ref.label.toLowerCase().includes(q))) continue;
    const country = c || Object.keys(o.prices).reduce((a, b) => (o.prices[b].idr < o.prices[a].idr ? b : a));
    const p = o.prices[country];
    if (!p || (st === "below" && !(p.diff <= -0.5)) || (st === "above" && !(p.diff >= 0.5))) continue;
    rows.push({ o, p, country });
  }
  const val = (r) => ({ title: r.o.title, ref: r.o.ref.idr, price: r.p.idr, diff: r.p.diff })[mSort.key];
  // Selisih tidak wajar selalu di bawah saat diurutkan per status, supaya tidak menutupi yang masuk akal.
  rows.sort((a, b) => (mSort.key === "diff" && FAR(a.p.diff) - FAR(b.p.diff)) || (typeof val(a) === "string" ? val(a).localeCompare(val(b)) : val(a) - val(b)) * mSort.dir);
  $("#mTable tbody").innerHTML = rows.slice(0, mShown).map(({ o, p, country }, i) => `<tr data-i="${i}">
    <td>${o.image ? `<img class="thumb" loading="lazy" src="${esc(o.image)}" alt="">` : ""}</td>
    <td><div class="title" title="${esc(o.title)}">${esc(o.title)}</div><div class="badges"><span class="badge">${GAME_NAME[o.game]}</span><span class="badge">${LANG_NAME[o.lang] || o.lang}</span><span class="badge">${esc(o.code)}</span>${o.variant !== "normal" ? `<span class="badge">${esc(o.variant)}</span>` : ""}</div></td>
    <td class="num" title="${esc(o.ref.label)}">${idr(o.ref.idr)}<div class="muted">${money(o.ref.price, o.ref.currency)}</div><div>${ext(o.ref.url, o.ref.ref, `Buka acuan: ${o.ref.label}`)}</div></td>
    <td class="num">${idr(p.idr)}<div class="muted"><span class="dot" style="--c:var(--c-${country})"></span>${ext(p.url, p.source, "Buka halaman toko")}</div></td>
    <td>${marketBadge(p.diff)}${FAR(p.diff) ? '<div class="badge warn">⚠ cek</div>' : ""}</td>
    ${COUNTRIES.map((k) => { const x = o.prices[k]; return x ? `<td class="num cc ${x.diff <= -0.5 ? "mk-below" : x.diff >= 0.5 ? "mk-above" : ""}" title="${esc(x.source)}">${/^https?:/.test(x.url || "") ? `<a class="plain" href="${esc(x.url)}" target="_blank" rel="noopener">${idrShort(x.idr)}</a>` : idrShort(x.idr)}<div>${x.diff > 0 ? "+" : ""}${Math.round(x.diff).toLocaleString("id-ID")}%</div></td>` : '<td class="num cc">–</td>'; }).join("")}
  </tr>`).join("");
  $("#mTable tbody")._rows = rows;
  $("#mEmpty").classList.toggle("hidden", rows.length > 0);
  $("#mMore").classList.toggle("hidden", rows.length <= mShown);
  const below = rows.filter((r) => r.p.diff <= -0.5).length, above = rows.filter((r) => r.p.diff >= 0.5).length;
  $("#mCount").textContent = rows.length ? `Menampilkan ${Math.min(mShown, rows.length).toLocaleString("id-ID")} dari ${rows.length.toLocaleString("id-ID")} kartu · ${below.toLocaleString("id-ID")} below · ${above.toLocaleString("id-ID")} above` : "";
  $$("#mTable th[data-msort]").forEach((th) => {
    th.classList.toggle("sorted", th.dataset.msort === mSort.key);
    th.classList.toggle("asc", th.dataset.msort === mSort.key && mSort.dir === 1);
  });
}
["#mSearch", "#mGame", "#mCountry", "#mStatus", "#mMin"].forEach((s) => $(s).addEventListener("input", () => { mShown = 100; renderMarket(); }));
$("#mMore").addEventListener("click", () => { mShown += 200; renderMarket(); });
$$("#mTable th[data-msort]").forEach((th) => th.addEventListener("click", () => {
  const k = th.dataset.msort;
  mSort = { key: k, dir: mSort.key === k ? -mSort.dir : k === "title" || k === "diff" ? 1 : -1 };
  renderMarket();
}));
$("#mTable tbody").addEventListener("click", (e) => {
  if (e.target.closest("a")) return; // link dibuka biasa, tanpa membuka detail
  const tr = e.target.closest("tr");
  if (tr) openDetail({ ...$("#mTable tbody")._rows[Number(tr.dataset.i)].o, type: "single" });
});

/* ---------- Tabel peluang ---------- */
let OPPS = [];
let shown = 100;
let sort = { key: "marginPct", dir: -1 };

async function loadOpps() {
  OPPS = await api("/api/opportunities");
  render();
}

const dir = () => $("[name=fDir]:checked").value;

function filtered() {
  const q = $("#fSearch").value.trim().toLowerCase();
  const d = dir();
  const g = $("#fGame").value, t = $("#fType").value, l = $("#fLang").value, c = $("#fCountry").value, b = $("#fBasis").value;
  const minM = Number($("#fMargin").value || -Infinity);
  const minP = Number($("#fMinPrice").value || 0);
  const showSuspect = $("#fSuspect").checked;
  const showSoldOut = $("#fSoldOut").checked;
  const img = $("#fImg").value;
  const val = (o) =>
    ({ title: o.title, buy: (d === "export" ? o.sell.country : o.buy.country) + o.buy.source, landed: o.buy.landed, sellRef: o.sellRef, profit: o.profit, marginPct: o.marginPct })[sort.key];
  return OPPS.filter(
    (o) =>
      o.direction === d &&
      (showSuspect || !o.suspect) && (!img || (img === "nodiff" ? o.img?.status !== "diff" : o.img?.status === img)) && (showSoldOut || !o.soldOut) && (!g || o.game === g) && (!t || o.type === t) && (!l || o.lang === l) &&
      (!c || (d === "export" ? o.sell.country : o.buy.country) === c) && (d === "export" || !b || o.basis === b) &&
      o.marginPct >= minM && o.buy.landed >= minP &&
      (!q || o.title.toLowerCase().includes(q) || o.code.toLowerCase().includes(q))
  ).sort((a, b2) => {
    const x = val(a), y = val(b2);
    return (typeof x === "string" ? x.localeCompare(y) : x - y) * sort.dir;
  });
}

function soldOutNote(o) {
  return o.direction === "export"
    ? `Di ${o.sell.country} semua listing sedang habis; harga jual = harga terakhir yang tercatat`
    : "Di Indonesia semua listing sedang habis; harga jual = harga terakhir yang tercatat";
}

function render() {
  const exp = dir() === "export";
  $("#thLanded").textContent = exp ? "Modal + kirim" : "Modal sampai ID";
  $("#fCountryAll").textContent = exp ? "Jual ke mana saja" : "Beli dari mana saja";
  $("#fBasis").classList.toggle("hidden", exp);
  $("#noteExport").classList.toggle("hidden", !exp);
  const rows = filtered();
  const tb = $("#oppTable tbody");
  tb.innerHTML = rows
    .slice(0, shown)
    .map((o, i) => {
      const prices = COUNTRIES.map((c) => o.perCountry[c]);
      const minIdr = Math.min(...prices.filter(Boolean).map((p) => p.price_idr));
      const cells = prices
        .map((p) => (p ? `<td class="num cc ${p.price_idr === minIdr ? "best" : ""} ${p.in_stock ? "" : "oos"}" title="${esc(p.source)}${p.in_stock ? "" : " (stok habis)"}">${idrShort(p.price_idr)}</td>` : `<td class="num cc">–</td>`))
        .join("");
      const pos = o.profit >= 0;
      return `<tr data-i="${i}">
        <td>${o.image ? `<img class="thumb" loading="lazy" src="${esc(o.image)}" alt="">` : ""}</td>
        <td><div class="title" title="${esc(o.title)}">${esc(o.title)}</div>
          <div class="badges"><span class="badge">${GAME_NAME[o.game] || o.game}</span><span class="badge">${TYPE_NAME[o.type] || o.type}</span>
          <span class="badge">${LANG_NAME[o.lang] || o.lang}</span><span class="badge">${esc(o.code)}</span>${o.variant !== "normal" ? `<span class="badge">${esc(o.variant)}</span>` : ""}${imgBadge(o.img)}${o.suspect ? `<span class="badge warn">⚠ perlu dicek</span>` : ""}${o.soldOut ? `<span class="badge soldout" title="${esc(soldOutNote(o))}">sold out</span>` : ""}</div></td>
        <td><span class="dot" style="--c:var(--c-${o.buy.country})"></span>${esc(o.buy.source)}<div class="muted">${money(o.buy.price, o.buy.currency)}</div>${o.market ? marketBadge(o.market.diff, `Acuan ${o.market.ref}: ${idr(o.market.idr)}`) : ""}</td>
        <td class="num">${idr(o.buy.landed)}</td>
        <td class="num">${idr(o.sellRef)}<div class="muted">${o.direction === "export" ? `<span class="dot" style="--c:var(--c-${o.sell.country})"></span>${o.sell.country} · ${esc(o.sell.source)}${o.soldOut ? " · habis" : ""}` : o.basis === "ID" ? `ID · ${o.idListings} listing${o.soldOut ? " habis" : ""}` : "median Asia"}</div></td>
        <td class="num ${pos ? "pos" : "neg"}">${pos ? "▲" : "▼"} ${idrShort(Math.abs(o.profit))}</td>
        <td class="num ${pos ? "pos" : "neg"}">${o.marginPct.toLocaleString("id-ID")}%</td>
        ${cells}
      </tr>`;
    })
    .join("");
  tb._rows = rows;
  $("#emptyOpps").classList.toggle("hidden", rows.length > 0);
  $("#btnMore").classList.toggle("hidden", rows.length <= shown);
  $("#countInfo").textContent = rows.length ? `Menampilkan ${Math.min(shown, rows.length).toLocaleString("id-ID")} dari ${rows.length.toLocaleString("id-ID")}` : "";
  $$("#oppTable th[data-sort]").forEach((th) => {
    th.classList.toggle("sorted", th.dataset.sort === sort.key);
    th.classList.toggle("asc", th.dataset.sort === sort.key && sort.dir === 1);
  });
}

$$("[name=fDir]").forEach((r) => r.addEventListener("change", () => { shown = 100; render(); }));
["#fSearch", "#fGame", "#fType", "#fLang", "#fCountry", "#fBasis", "#fMargin", "#fMinPrice", "#fImg", "#fSuspect", "#fSoldOut"].forEach((s) =>
  $(s).addEventListener("input", () => {
    shown = 100;
    render();
  })
);
$$("#oppTable th[data-sort]").forEach((th) =>
  th.addEventListener("click", () => {
    sort = sort.key === th.dataset.sort ? { key: sort.key, dir: -sort.dir } : { key: th.dataset.sort, dir: th.dataset.sort === "title" ? 1 : -1 };
    render();
  })
);
$("#btnMore").addEventListener("click", () => {
  shown += 200;
  render();
});
$("#oppTable tbody").addEventListener("click", (e) => {
  const tr = e.target.closest("tr");
  if (!tr) return;
  openDetail($("#oppTable tbody")._rows[Number(tr.dataset.i)]);
});

/* ---------- Detail + grafik riwayat harga ---------- */
async function openDetail(o) {
  $("#dTitle").textContent = o.title;
  $("#dKey").textContent = `${GAME_NAME[o.game]} · ${TYPE_NAME[o.type]} · bahasa ${LANG_NAME[o.lang] || o.lang} · ${o.code}${o.variant !== "normal" ? " · " + o.variant : ""}`;
  $("#dChart").innerHTML = '<div class="nodata">Memuat…</div>';
  $("#dTable tbody").innerHTML = "";
  $("#dMarket").textContent = "";
  $("#dImg").innerHTML = o.img ? `${imgBadge(o.img)} ${esc(imgLabels(o.img))}` : "";
  $("#detail").showModal();
  const d = await api("/api/group?key=" + encodeURIComponent(o.key));
  const mk = d.market;
  $("#dMarket").innerHTML = mk ? `Acuan market: <a href="${esc(mk.url)}" target="_blank" rel="noopener">${esc(mk.ref)}</a> ${money(mk.price, mk.currency)} = <strong>${idr(mk.idr)}</strong> (${esc(mk.label)})` : "Tidak ada acuan market untuk kartu ini.";
  $("#dTable tbody").innerHTML = d.listings
    .map(
      (l) => `<tr onclick="window.open('${esc(l.url)}','_blank')">
      <td>${esc(l.source)}</td><td><span class="dot" style="--c:var(--c-${l.country})"></span>${l.country}</td>
      <td><div class="title">${esc(l.title)}</div></td>
      <td class="num">${money(l.price, l.currency)}</td><td class="num">${idr(l.price_idr)}</td><td>${mk ? marketBadge((l.price_idr / mk.idr - 1) * 100) : "–"}</td>
      <td class="num">${idr((l.ship || 0) + (l.tax || 0))}</td><td class="num">${idr(l.landed)}</td>
      <td>${l.in_stock ? "Ada" : "Habis"}</td></tr>`
    )
    .join("");
  drawChart(d.history);
}
$("#dClose").addEventListener("click", () => $("#detail").close());

function drawChart(hist) {
  const wrap = $("#dChart");
  // Harga termurah per negara per hari
  const byC = {};
  for (const h of hist) {
    const day = h.ts.slice(0, 10);
    byC[h.country] ??= {};
    const cur = byC[h.country][day];
    if (cur == null || h.price_idr < cur) byC[h.country][day] = h.price_idr;
  }
  const series = COUNTRIES.filter((c) => byC[c]).map((c) => ({ c, pts: Object.entries(byC[c]).sort().map(([d, v]) => ({ d, v })) }));
  const days = [...new Set(series.flatMap((s) => s.pts.map((p) => p.d)))].sort();
  $("#dLegend").innerHTML = series.map((s) => `<span><span class="dot" style="--c:var(--c-${s.c})"></span>${COUNTRY_NAME[s.c]}</span>`).join("");
  if (days.length < 2) {
    wrap.innerHTML = `<div class="nodata">Riwayat harga baru terkumpul ${days.length} hari. Grafik tren muncul setelah scrape di hari berikutnya.</div>`;
    return;
  }
  const W = 1000, H = 260, m = { l: 70, r: 70, t: 12, b: 28 };
  const vals = series.flatMap((s) => s.pts.map((p) => p.v));
  const lo = Math.min(...vals) * 0.95, hi = Math.max(...vals) * 1.05;
  const x = (d) => m.l + (days.indexOf(d) / (days.length - 1)) * (W - m.l - m.r);
  const y = (v) => H - m.b - ((v - lo) / (hi - lo || 1)) * (H - m.t - m.b);
  const ticks = Array.from({ length: 4 }, (_, i) => lo + ((hi - lo) * i) / 3);
  let svg = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Riwayat harga termurah per negara">`;
  svg += ticks.map((t) => `<line class="gridline" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><g class="axis"><text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${idrShort(t)}</text></g>`).join("");
  const step = Math.ceil(days.length / 8);
  svg += days.filter((_, i) => i % step === 0).map((d) => `<g class="axis"><text x="${x(d)}" y="${H - 8}" text-anchor="middle">${d.slice(5)}</text></g>`).join("");
  for (const s of series) {
    const path = s.pts.map((p, i) => `${i ? "L" : "M"}${x(p.d)},${y(p.v)}`).join("");
    svg += `<path d="${path}" fill="none" stroke="var(--c-${s.c})" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
    const last = s.pts[s.pts.length - 1];
    svg += `<g class="axis"><text x="${x(last.d) + 6}" y="${y(last.v) + 4}">${s.c}</text></g>`;
  }
  svg += `<line id="xh" y1="${m.t}" y2="${H - m.b}" stroke="var(--text-secondary)" stroke-width="1" vector-effect="non-scaling-stroke" opacity="0"/>`;
  svg += `<rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent" id="hit"/></svg><div class="tip hidden" id="tip"></div>`;
  wrap.innerHTML = svg;
  const svgEl = $("svg", wrap), tip = $("#tip"), xh = $("#xh");
  $("#hit").addEventListener("mousemove", (e) => {
    const r = svgEl.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(days.length - 1, Math.round(((px - m.l) / (W - m.l - m.r)) * (days.length - 1))));
    const d = days[i];
    xh.setAttribute("x1", x(d)); xh.setAttribute("x2", x(d)); xh.setAttribute("opacity", 1);
    tip.innerHTML = `<strong>${d}</strong><br>` + series.map((s) => `<span class="dot" style="--c:var(--c-${s.c})"></span>${s.c}: ${idr(byC[s.c][d])}`).join("<br>");
    tip.classList.remove("hidden");
    const left = (x(d) / W) * r.width;
    tip.style.left = `${Math.min(left + 12, r.width - 170)}px`;
    tip.style.top = "8px";
  });
  $("#hit").addEventListener("mouseleave", () => { tip.classList.add("hidden"); xh.setAttribute("opacity", 0); });
}

/* ---------- Sumber ---------- */
async function loadSources() {
  const list = await api("/api/sources");
  $("#srcTable tbody").innerHTML = list
    .map((s) => {
      const manual = s.adapter === "manual";
      const st = manual ? ["ok", "Manual"] : !s.enabled ? ["off", "Nonaktif"] : !s.lastRun ? ["off", "Belum dijalankan"] : s.lastRun.status === "ok" ? ["ok", "OK"] : s.lastRun.status === "running" ? ["off", "Berjalan…"] : ["error", "Gagal"];
      return `<tr>
        <td><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a><div class="muted">${esc(s.adapter)}</div></td>
        <td><span class="dot" style="--c:var(--c-${s.country})"></span>${COUNTRY_NAME[s.country]}</td>
        <td class="status-${st[0]}">${st[1]}</td>
        <td class="num">${(s.listings?.n || 0).toLocaleString("id-ID")}</td>
        <td class="num">${(s.listings?.matched || 0).toLocaleString("id-ID")}</td>
        <td>${ago(s.lastRun?.finished_at)}</td>
        <td class="muted">${esc(s.enabled && s.lastRun?.status === "error" ? s.lastRun.message : s.note)}</td>
        <td>${manual ? `<button class="btn ghost" data-gotab="fb">Buka</button>` : s.enabled ? `<button class="btn ghost" data-run="${esc(s.id)}">Jalankan</button>` : ""}</td></tr>`;
    })
    .join("");
}
$("#srcTable").addEventListener("click", (e) => {
  const id = e.target.dataset?.run;
  if (id) startScrape([id]);
  if (e.target.dataset?.gotab) $(`.tab[data-tab="${e.target.dataset.gotab}"]`).click();
});

/* ---------- Scrape ---------- */
async function startScrape(sources = []) {
  const r = await api("/api/scrape", { method: "POST", body: JSON.stringify({ sources }) });
  if (!r.started) toast(r.message);
  pollStatus();
}
$("#btnScrape").addEventListener("click", () => startScrape());
$("#toggleLog").addEventListener("click", () => $("#logBox").classList.toggle("hidden"));

async function pollStatus() {
  const s = await api("/api/status");
  $("#progress").classList.toggle("hidden", !s.running && !pollStatus.was);
  $("#btnScrape").disabled = s.running;
  $("#logBox").textContent = s.log.join("\n");
  $("#logBox").scrollTop = 1e9;
  if (s.running) {
    pollStatus.was = true;
    $("#progressTitle").textContent = `Scraping… ${s.done.length} sumber selesai${s.current ? `, sedang: ${s.current}` : ""}`;
    setTimeout(pollStatus, 2000);
  } else if (pollStatus.was) {
    pollStatus.was = false;
    const fail = s.done.filter((d) => !d.ok);
    $("#progressTitle").textContent = `Selesai: ${s.done.length - fail.length}/${s.done.length} sumber berhasil${fail.length ? ` (gagal: ${fail.map((f) => f.id).join(", ")})` : ""}`;
    refresh();
  }
}

$("#btnSheets").addEventListener("click", async () => {
  $("#btnSheets").disabled = true;
  try {
    const r = await api("/api/export/sheets", { method: "POST" });
    toast(`Diekspor ke Google Sheets: ${r.rows.Peluang} peluang, ${r.rows.Harga} harga`);
  } catch (e) {
    toast("Ekspor gagal: " + e.message);
  } finally {
    $("#btnSheets").disabled = false;
  }
});

/* ---------- Pengaturan ---------- */
let SETTINGS = null;
const getPath = (o, p) => p.split(".").reduce((a, k) => a?.[k], o);
const setPath = (o, p, v) => {
  const ks = p.split(".");
  ks.slice(0, -1).reduce((a, k) => (a[k] ??= {}), o)[ks.at(-1)] = v;
};

async function loadSettings() {
  SETTINGS = await api("/api/settings");
  const types = ["single", "graded", "sealed", "other"];
  $("#shipTable").innerHTML =
    `<tr><th>Negara</th>${types.map((t) => `<th class="num">${TYPE_NAME[t] || "Lainnya"}</th>`).join("")}</tr>` +
    ["JP", "HK", "SG", "MY"].map((c) => `<tr><td>${COUNTRY_NAME[c]}</td>${types.map((t) => `<td class="num"><input type="number" step="1000" data-ship="${c}.${t}" value="${SETTINGS.shippingIdr?.[c]?.[t] ?? 0}"></td>`).join("")}</tr>`).join("");
  $("#exShipTable").innerHTML =
    `<tr><th>Ke</th>${types.map((t) => `<th class="num">${TYPE_NAME[t] || "Lainnya"}</th>`).join("")}</tr>` +
    ["JP", "HK", "SG", "MY"].map((c) => `<tr><td>${COUNTRY_NAME[c]}</td>${types.map((t) => `<td class="num"><input type="number" step="1000" data-exship="${c}.${t}" value="${SETTINGS.export?.shippingIdr?.[c]?.[t] ?? 0}"></td>`).join("")}</tr>`).join("");
  $$("#settingsForm [name]").forEach((el) => {
    const v = getPath(SETTINGS, el.name);
    if (el.type === "checkbox") el.checked = !!v;
    else el.value = v ?? "";
  });
  const wl = await api("/api/watchlist");
  $("#wlHareruya").value = (wl.hareruya_mtg || []).join("\n");
  $("#wlMagi").value = (wl.magi || []).join("\n");
  $("#wlSnkr").value = (wl.snkrdunk || []).join("\n");
}

$("#settingsForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $$("#settingsForm [name]").forEach((el) => {
    const v = el.type === "checkbox" ? el.checked : el.type === "number" ? Number(el.value) : el.value;
    setPath(SETTINGS, el.name, v);
  });
  $$("[data-ship]").forEach((el) => setPath(SETTINGS, "shippingIdr." + el.dataset.ship, Number(el.value)));
  $$("[data-exship]").forEach((el) => setPath(SETTINGS, "export.shippingIdr." + el.dataset.exship, Number(el.value)));
  await api("/api/settings", { method: "PUT", body: JSON.stringify(SETTINGS) });
  const lines = (s) => $(s).value.split("\n").map((x) => x.trim()).filter(Boolean);
  const wl = await api("/api/watchlist");
  await api("/api/watchlist", { method: "PUT", body: JSON.stringify({ ...wl, hareruya_mtg: lines("#wlHareruya"), magi: lines("#wlMagi"), snkrdunk: lines("#wlSnkr") }) });
  $("#saveMsg").textContent = "Tersimpan. Perhitungan peluang diperbarui.";
  refresh();
});

/* ---------- Lelang FB (input manual) ---------- */
const GAME_OPTS = ["pokemon", "onepiece", "yugioh", "mtg", "riftbound"];
const LANG_OPTS = { ja: "Jepang", en: "Inggris", zh: "Mandarin Trad.", zhs: "Mandarin Sed.", ko: "Korea", id: "Indonesia" };
const sel = (name, opts, v) => `<select data-f="${name}"><option value="">–</option>${Object.entries(opts).map(([k, t]) => `<option value="${k}" ${k === v ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
let FB = [];
$("#fbDate").value = new Date().toISOString().slice(0, 10);

$("#fbParse").addEventListener("click", async () => {
  const text = $("#fbText").value.trim();
  if (!text) return toast("Tempel teks postingan dulu");
  FB = await api("/api/fb/parse", { method: "POST", body: JSON.stringify({ text }) });
  $("#fbMsg").textContent = `${FB.length} item ditemukan`;
  renderFb();
});

function renderFb() {
  $("#fbEmpty").classList.toggle("hidden", FB.length > 0);
  $("#fbSave").disabled = !FB.length;
  $("#fbPreview tbody").innerHTML = FB.map((e, i) => `<tr data-i="${i}">
    <td><input type="checkbox" data-f="on" ${e.price && e.code ? "checked" : ""} aria-label="Simpan baris ini"></td>
    <td class="fbtext">${esc(e.title)}</td>
    <td>${sel("game", Object.fromEntries(GAME_OPTS.map((g) => [g, GAME_NAME[g]])), e.game)}</td>
    <td>${sel("type", TYPE_NAME, e.type)}</td>
    <td>${sel("lang", LANG_OPTS, e.lang)}</td>
    <td><input class="code" data-f="code" value="${esc(e.code)}" placeholder="OP05-119"></td>
    <td><input data-f="variant" value="${esc(e.variant)}"></td>
    <td><input class="price" type="number" step="1000" data-f="price" value="${e.price ?? ""}"></td>
    <td class="muted">${esc(e.priceKind)}${e.detail?.bids ? ` · ${e.detail.bids} tawaran` : ""}${e.detail?.bin && e.priceKind !== "BIN" ? ` · BIN ${idrShort(e.detail.bin)}` : ""}</td>
  </tr>`).join("");
}

$("#fbSave").addEventListener("click", async () => {
  const entries = $$("#fbPreview tbody tr").filter((tr) => $("[data-f=on]", tr).checked).map((tr) => {
    const e = { ...FB[Number(tr.dataset.i)] };
    $$("[data-f]", tr).forEach((el) => el.dataset.f !== "on" && (e[el.dataset.f] = el.type === "number" ? Number(el.value) : el.value.trim()));
    return e;
  });
  if (!entries.length) return toast("Centang minimal satu baris");
  const r = await api("/api/fb/save", { method: "POST", body: JSON.stringify({ entries, url: $("#fbUrl").value.trim(), date: $("#fbDate").value }) });
  toast(`${r.saved} harga lelang disimpan${r.errors.length ? ` · ${r.errors.length} dilewati: ${r.errors[0]}` : ""}`);
  if (r.saved) {
    FB = [];
    renderFb();
    $("#fbText").value = "";
    $("#fbMsg").textContent = "";
    loadFbSaved();
    refresh();
  }
});

async function loadFbSaved() {
  const list = await api("/api/fb/entries");
  $("#fbSaved tbody").innerHTML = list.length
    ? list.map((e) => `<tr>
        <td>${new Date(e.updated_at).toLocaleDateString("id-ID")}</td>
        <td><div class="title" title="${esc(e.title)}">${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a>` : esc(e.title)}</div></td>
        <td class="muted">${esc(e.card_key)}</td>
        <td class="num">${idr(e.price)}</td>
        <td><button class="btn ghost" data-del="${esc(e.id)}">Hapus</button></td></tr>`).join("")
    : `<tr><td colspan="5" class="muted">Belum ada data lelang.</td></tr>`;
}
$("#fbSaved").addEventListener("click", async (e) => {
  const id = e.target.dataset?.del;
  if (!id) return;
  await api("/api/fb/delete", { method: "POST", body: JSON.stringify({ id }) });
  loadFbSaved();
  refresh();
});

/* ---------- Mulai ---------- */
async function refresh() {
  const srcVisible = !$("#tab-sources").classList.contains("hidden");
  MARKET = null;
  const mVisible = !$("#tab-market").classList.contains("hidden");
  await Promise.all([loadSummary(), loadOpps(), srcVisible ? loadSources() : null, mVisible ? loadMarket() : null]);
}
refresh().catch((e) => toast("Gagal memuat: " + e.message));
pollStatus();
