const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
const API = isLocal && location.port !== "8000" ? "http://127.0.0.1:8000" : "";
const FEATS = [["Clump Thickness", "Thickness of the cell clump"], ["Uniformity of Cell Size", "Uniformity of cell size"],
  ["Uniformity of Cell Shape", "Uniformity of cell shape"], ["Marginal Adhesion", "Marginal adhesion between cells"],
  ["Single Epithelial Cell Size", "Size of a single epithelial cell"], ["Bare Nuclei", "Bare nuclei (can be left empty)"],
  ["Bland Chromatin", "Chromatin texture"], ["Normal Nucleoli", "Normal nucleoli"], ["Mitoses", "Number of mitoses"]];
const EXAMPLES = [[5, 1, 1, 1, 2, 1, 3, 1, 1], [8, 10, 10, 8, 7, 10, 9, 7, 1]];
const NAV = [["dashboard", "layout-dashboard", "Dashboard"], ["analyse", "flask-conical", "New Analysis"],
  ["historique", "history", "Analysis History"], ["profil", "sliders-horizontal", "Profile & Settings"]];
const CLS = { "Bénin": "ok", "Suspect": "bad", "Indéterminé": "mid" };
const LBL = { "Bénin": "Benign", "Suspect": "Suspicious", "Indéterminé": "Undetermined" }, T = l => LBL[l] || l;
const REC = {
  "Bénin": ["A benign predicted result does not rule out a disease.", "Do not make any medical decision based on this prediction."],
  "Suspect": ["A suspicious result must be interpreted by a healthcare professional.", "This prediction is not a diagnosis: consult a doctor for any follow-up."],
  "Indéterminé": ["The model is not confident enough: the result remains undetermined.", "Do not draw any conclusion from this prediction; a healthcare professional's opinion remains essential."]
};
const S = { user: null, list: [], q: "", st: "Tous", from: "", to: "", page: 1, mode: "manual", vals: Array(9).fill(""), csv: null, pname: "", res: null, saved: null, months: 6 };
let CH = {}, drawHist = null;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const token = () => localStorage.getItem("bc_t") || sessionStorage.getItem("bc_t");
const clearTok = () => { localStorage.removeItem("bc_t"); sessionStorage.removeItem("bc_t"); };
const ic = (n, c = "") => `<i data-lucide="${n}" class="${c}"></i>`, icons = () => window.lucide && lucide.createIcons();
const fmtD = d => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const fmtDT = d => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const pct = x => (x * 100).toFixed(1) + " %";
const badge = l => `<span class="badge ${CLS[l]}">● ${T(l)}</span>`;
const initials = n => n.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();

async function api(path, o = {}) {
  const h = { "Content-Type": "application/json" };
  if (token()) h.Authorization = "Bearer " + token();
  let r;
  try { r = await fetch(API + "/api" + path, { method: o.method || "GET", headers: h, body: o.body ? JSON.stringify(o.body) : undefined }); }
  catch { throw new Error("Unable to reach the API. Start the backend: uvicorn main:app --reload"); }
  if (o.blob && r.ok) return r.blob();
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && !o.noRedirect) { clearTok(); S.user = null; location.hash = "#/login"; }
    throw new Error(typeof d.detail === "string" ? d.detail : "Invalid data: check the fields you entered.");
  }
  return d;
}
function toast(m, t = "ok") {
  if (t === "ok" && S.user && !S.user.notif) return;
  const e = document.createElement("div"); e.className = "toast " + t; e.textContent = m; $("#toasts").append(e); setTimeout(() => e.remove(), 3500);
}
function modal(html, cls = "") {
  const m = $("#modal"); m.innerHTML = `<div class="ov"><div class="dlg ${cls}">${html}</div></div>`; icons();
  m.onclick = e => { if (e.target.classList.contains("ov") || e.target.closest("[data-close]")) closeM(); };
}
const closeM = () => { $("#modal").innerHTML = ""; };
const confirmBox = (t, x) => new Promise(res => {
  modal(`<h3>${t}</h3><p class="mut">${x}</p><div class="row end"><button class="btn" data-close>Cancel</button><button class="btn danger" id="yes">Delete</button></div>`);
  $("#yes").onclick = () => { closeM(); res(true); };
  $("#modal").addEventListener("click", e => { if (e.target.closest("[data-close]") || e.target.classList.contains("ov")) res(false); }, { once: true });
});
const theme = () => { document.documentElement.dataset.theme = S.user?.theme === "dark" ? "dark" : "light"; };

/* ---------- statistiques ---------- */
const mk = d => d.slice(0, 7);
function monthsBack(n) { const a = [], t = new Date(); for (let i = n - 1; i >= 0; i--) { const d = new Date(t.getFullYear(), t.getMonth() - i, 1); a.push(d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0")); } return a; }
const mlabel = k => new Date(k + "-01T00:00").toLocaleDateString("en-GB", { month: "short" }).replace(".", "");
function series(L, f, n = 6, avg = false) { return monthsBack(n).map(k => { const x = L.filter(a => mk(a.created) === k && f(a)); return avg ? (x.length ? x.reduce((s, a) => s + a.confidence, 0) / x.length * 100 : 0) : x.length; }); }
function dl(s) { const [p, c] = s.slice(-2); if (!p) return "No previous month"; const v = Math.round((c - p) / p * 100); return (v > 0 ? "+" : "") + v + " % vs previous month"; }
function spark(s, c) { const mx = Math.max(...s, 1), mn = Math.min(...s), r = mx - mn || 1; const pts = s.map((v, i) => `${i * 84 / (s.length - 1)},${26 - (v - mn) / r * 22}`).join(" "); return `<svg class="spark ${c}" viewBox="0 0 84 28"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`; }
function cards(L) {
  const all = () => true, b = a => a.label === "Bénin", s = a => a.label === "Suspect";
  const avg = L.length ? L.reduce((t, a) => t + a.confidence, 0) / L.length : null;
  const D = [["Total Analyses", "flask-conical", L.length, "p", series(L, all)], ["Benign Results", "shield-check", L.filter(b).length, "ok", series(L, b)],
    ["Suspicious Results", "circle-alert", L.filter(s).length, "bad", series(L, s)], ["Average Confidence", "gauge", avg === null ? "—" : pct(avg), "p", series(L, all, 6, true)]];
  return `<div class="grid4">${D.map(([t, i, v, c, sr]) => `<div class="card stat"><div class="srow"><span class="ico ${c === "p" ? "" : c}">${ic(i)}</span>${spark(sr, c)}</div><div class="lbl">${t}</div><div class="big">${v}</div><span class="pill ${c === "p" ? "" : c}">${dl(sr)}</span></div>`).join("")}</div>`;
}
function table(rows) {
  if (!rows.length) return `<div class="empty">${ic("inbox")}<p>No analyses saved yet.</p><a class="btn grad" href="#/analyse">Run an analysis</a></div>`;
  return `<div class="tw"><table><thead><tr><th>Analysis ID</th><th>Patient</th><th>Date</th><th>Predicted Result</th><th>Confidence Score</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows.map(a => `<tr><td><span class="fi">${ic("file-text")}</span><b>${a.code}</b></td><td>${a.patient ? esc(a.patient) : "—"}</td><td class="mut">${fmtD(a.created)}</td><td>${badge(a.label)}</td><td><b>${pct(a.confidence)}</b></td><td class="mut">Saved</td><td class="acts"><button class="icb" data-a="view" data-id="${a.id}" title="View details" aria-label="View details">${ic("eye")}</button><button class="icb" data-a="pdf" data-id="${a.id}" title="Download PDF" aria-label="Download PDF">${ic("download")}</button><button class="icb" data-a="del" data-id="${a.id}" title="Delete" aria-label="Delete">${ic("trash-2")}</button></td></tr>`).join("")}</tbody></table></div>`;
}
const bindTable = () => { $$("[data-a]").forEach(b => b.onclick = () => act(b.dataset.a, +b.dataset.id)); icons(); };
async function act(a, id) {
  const x = S.list.find(z => z.id === id);
  if (a === "view") return details(x);
  if (a === "pdf") return pdf(id, x.code);
  if (await confirmBox("Delete this analysis?", `Analysis ${x.code} will be permanently deleted.`)) {
    try { await api("/analyses/" + id, { method: "DELETE" }); S.list = S.list.filter(z => z.id !== id); toast("Analysis deleted."); route(); } catch (e) { toast(e.message, "err"); }
  }
}
async function pdf(id, code) {
  try { const b = await api(`/analyses/${id}/pdf`, { blob: true }); const u = URL.createObjectURL(b), a = document.createElement("a"); a.href = u; a.download = code + ".pdf"; a.click(); URL.revokeObjectURL(u); toast("PDF report downloaded."); } catch (e) { toast(e.message, "err"); }
}
function details(a) {
  const tone = CLS[a.label], icn = a.label === "Bénin" ? "shield-check" : a.label === "Suspect" ? "shield-alert" : "shield-question";
  modal(`<div class="dm"><div class="dm-h"><span class="rico ${tone}">${ic(icn)}</span><div><small>Analysis details</small><h3>${a.code}</h3><p class="mut dm-p">${ic("user")}${esc(a.patient || "—")}</p></div><button class="icb" data-close aria-label="Close">${ic("x")}</button></div>
  <div class="dm-top"><div class="dm-c">${ic("calendar")}<small>Date</small><b>${fmtDT(a.created)}</b></div><div class="dm-c">${ic("brain-circuit")}<small>Predicted Result</small>${badge(a.label)}</div><div class="dm-c">${ic("circle-check")}<small>Status</small><b>Saved</b></div></div>
  <div class="conf"><div class="cr"><span>Confidence Score</span><b>${pct(a.confidence)}</b></div><div class="bar"><i class="dm-b" data-w="${a.confidence * 100}"></i></div></div>
  <h4>${ic("microscope")}Cellular Characteristics</h4><div class="dm-g">${FEATS.map(([n], i) => `<div class="dm-f"><span>${n}</span><b>${a.values[i] ?? "—"}</b><div class="bar"><i class="dm-b" data-w="${(a.values[i] ?? 0) * 10}"></i></div></div>`).join("")}</div>
  <div class="row end"><button class="btn" data-close>Close</button><button class="btn grad" id="dp">${ic("download")}Download PDF</button></div></div>`, "wide");
  setTimeout(() => $$(".dm-b").forEach(b => b.style.width = b.dataset.w + "%"), 60);
  $("#dp").onclick = () => pdf(a.id, a.code);
}

/* ---------- gabarit ---------- */
function shell(page, title, sub, body, actions = "") {
  Object.values(CH).forEach(c => c.destroy()); CH = {};
  const u = S.user, ini = initials(u.name), today = new Date().toISOString().slice(0, 10), nt = S.list.filter(a => a.created.slice(0, 10) === today).length;
  $("#app").innerHTML = `<aside class="side"><a class="logo" href="#/dashboard" aria-label="BreastCare AI, dashboard"><img class="brand-img" src="assets/logo-full.png" alt="BreastCare AI"></a>
  <nav>${NAV.map(([k, i, t], x) => (x === 0 ? `<p class="sec">WORKSPACE</p>` : x === 3 ? `<p class="sec">PREFERENCES</p>` : "") + `<a href="#/${k}" class="${k === page ? "on" : ""}">${ic(i)}<span>${t}</span></a>`).join("")}</nav>
  <div class="side-b">
  <div class="me"><a href="#/profil" class="av">${ini}</a><a href="#/profil" class="who"><b>${esc(u.name)}</b><small>${u.demo ? "Demo access" : "Account"}</small></a><button class="icb" id="out" title="Log out" aria-label="Log out">${ic("log-out")}</button></div></div></aside>
  <div class="main"><header class="top"><div><small>Workspace › <b>${NAV.find(n => n[0] === page)[2]}</b></small><div class="hello">Hello, ${esc(u.name.split(" ")[0])}</div></div>
  <div class="tools"><form id="sf" class="search"><button class="icb" aria-label="Search">${ic("search")}</button><input id="sq" placeholder="Search an analysis" value="${esc(S.q)}" aria-label="Search an analysis" autocomplete="off"><button type="button" class="icb" id="sc" aria-label="Clear search" ${S.q ? "" : "hidden"}>${ic("x")}</button></form><span class="date">${ic("calendar")}${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</span><div class="nwrap"><button class="icb bell" id="bell" aria-label="Notifications" aria-expanded="false">${ic("bell")}<i class="dot" id="nb" hidden></i></button><div class="npan" id="npan"></div></div><a href="#/profil" class="av" aria-label="Profile">${ini}</a></div></header>
  <main class="page">${title ? `<div class="ph"><div><h1>${title}</h1><p>${sub}</p></div>${actions}</div>` : ""}${body}</main></div>`;
  $("#out").onclick = askLogout;
  const sq = $("#sq"), sc = $("#sc");
  const run = () => { S.q = sq.value; S.page = 1; sc.hidden = !S.q; const qc = $("#qc"); if (location.hash === "#/historique") { if ($("#q")) $("#q").value = S.q; if (qc) qc.hidden = !S.q; drawHist && drawHist(); } else if (S.q) { S.keep = true; location.hash = "#/historique"; } };
  sq.oninput = run; $("#sf").onsubmit = e => { e.preventDefault(); run(); };
  sc.onclick = () => { sq.value = ""; run(); sq.focus(); };
  if (S.keep) { S.keep = false; sq.focus(); sq.setSelectionRange(sq.value.length, sq.value.length); }
  bindBell();
}
function askLogout() {
  modal(`<div class="lo"><span class="rico">${ic("log-out")}</span><h3>Log out?</h3><p class="mut">Are you sure you want to log out of your account?</p><div class="row end"><button class="btn" data-close>Cancel</button><button class="btn grad" id="ly">Log out</button></div></div>`);
  $("#ly").onclick = () => { closeM(); logout(); };
}
async function logout() { api("/logout", { method: "POST", noRedirect: true }).catch(() => {}); clearTok(); S.user = null; S.list = []; location.hash = "#/login"; route(); }

/* ---------- pages ---------- */
const readKey = () => "bc_read_" + S.user.email;
const readSet = () => { try { return new Set(JSON.parse(localStorage.getItem(readKey()) || "[]")); } catch { return new Set(); } };
const saveRead = s => localStorage.setItem(readKey(), JSON.stringify([...s]));
function bindBell() {
  const b = $("#bell"), p = $("#npan"), N = () => S.list.slice(0, 10);
  const unread = () => { const r = readSet(); return N().filter(a => !r.has(a.id)).length; };
  const badgeUp = () => { const n = unread(), d = $("#nb"); d.hidden = !n; d.textContent = Math.min(n, 9); };
  const draw = () => {
    const r = readSet(), un = unread();
    p.innerHTML = `<div class="nh"><b>Notifications</b>${un ? `<span class="pill">${un} unread</span>` : ""}<button class="lk" id="mar" ${un ? "" : "disabled"}>Mark all as read</button></div>` +
      (N().length ? `<ul>${N().map(a => `<li data-id="${a.id}" class="${r.has(a.id) ? "" : "unread"}"><span class="ico ${CLS[a.label] === "mid" ? "" : CLS[a.label]}">${ic("file-check")}</span><div><b>Analysis ${a.code} saved</b><small>${a.patient ? esc(a.patient) + " · " : ""}${T(a.label)} · ${pct(a.confidence)}</small><small>${fmtDT(a.created)}</small></div>${r.has(a.id) ? "" : `<i class="ud"></i>`}</li>`).join("")}</ul>` : `<div class="empty">${ic("bell-off")}<p>You're all caught up.<br>No notifications yet.</p></div>`);
    icons();
    const m = $("#mar"); if (m) m.onclick = () => { const s = readSet(); N().forEach(a => s.add(a.id)); saveRead(s); draw(); badgeUp(); };
    $$("li", p).forEach(li => li.onclick = () => { const s = readSet(); s.add(+li.dataset.id); saveRead(s); badgeUp(); p.classList.remove("open"); b.setAttribute("aria-expanded", "false"); details(S.list.find(a => a.id === +li.dataset.id)); });
  };
  p.addEventListener("click", e => e.stopPropagation());
  b.onclick = e => { e.stopPropagation(); const o = !p.classList.contains("open"); if (o) draw(); p.classList.toggle("open", o); b.setAttribute("aria-expanded", String(o)); };
  badgeUp();
}

function dashboard() {
  const L = S.list;
  shell("dashboard", "", "", `
  <section class="banner"><div><h2>Your Intelligent Analysis Space</h2><p>Explore the analysis of cellular characteristics in an experimental, fast and secure environment.</p><a class="btn grad" href="#/analyse">${ic("plus")}New Analysis</a></div><img src="assets/hero.png" alt="BreastCare AI: early detection, better care"></section>
  <h3 class="sh">Overview</h3>${cards(L)}
  <div class="grid2"><div class="card"><div class="ch"><div><h3>Analysis Activity</h3><small>Monthly trend of saved analyses</small></div><select id="mn" aria-label="Period"><option value="6">Last 6 months</option><option value="12">Last 12 months</option></select></div><div class="cv"><canvas id="c1"></canvas></div></div>
  <div class="card"><div class="ch"><div><h3>Results Distribution</h3><small>Analysis categories</small></div></div><div class="cv"><canvas id="c2"></canvas><div class="donut-n"><b>${L.length}</b><small>Analyses</small></div></div></div></div>
  <div class="card"><div class="ch"><div><h3>Simulated Confidence Distribution</h3><small>Number and share of analyses by confidence level</small></div></div><div class="cv h"><canvas id="c3"></canvas></div></div>
  <div class="card"><div class="ch"><div><h3>Recent Analyses</h3><small>Your latest saved analyses</small></div><a class="btn" href="#/historique">View History ${ic("arrow-right")}</a></div>${table(L.slice(0, 5))}</div>`);
  const mc = (id, cfg) => { CH[id]?.destroy(); CH[id] = new Chart($("#" + id), cfg); };
  const opt = { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } };
  const y = { beginAtZero: true, ticks: { precision: 0 }, grid: { color: "#8884" } };
  const act1 = () => { const n = S.months, d = series(L, () => true, n); mc("c1", { type: "bar", data: { labels: monthsBack(n).map(mlabel), datasets: [{ data: d, backgroundColor: "#E84D9B", borderRadius: 8, label: "Analyses" }] }, options: { ...opt, scales: { y, x: { grid: { display: false } } } } }); };
  $("#mn").value = S.months; $("#mn").onchange = e => { S.months = +e.target.value; act1(); }; act1();
  const cnt = ["Bénin", "Suspect", "Indéterminé"].map(l => L.filter(a => a.label === l).length), empty = !L.length;
  mc("c2", { type: "doughnut", data: { labels: ["Benign", "Suspicious", "Undetermined"], datasets: [{ data: empty ? [1] : cnt, backgroundColor: empty ? ["#d9d4e4"] : ["#22A889", "#DF5685", "#E6A23C"], borderWidth: 0 }] }, options: { ...opt, cutout: "72%", plugins: { legend: { display: !empty, position: "bottom" }, tooltip: { enabled: !empty } } } });
  const bins = [0, 0, 0, 0, 0]; L.forEach(a => bins[Math.min(4, Math.floor(a.confidence * 5))]++);
  const lab = { id: "lab", afterDatasetsDraw(c) { const x = c.ctx; c.getDatasetMeta(0).data.forEach((b, i) => { const v = bins[i]; x.fillStyle = "#827487"; x.font = "600 11px Inter"; x.textAlign = "center"; x.fillText(`${v} · ${L.length ? Math.round(v / L.length * 100) : 0} %`, b.x, b.y - 6); }); } };
  mc("c3", { type: "bar", plugins: [lab], data: { labels: ["0–20 %", "20–40 %", "40–60 %", "60–80 %", "80–100 %"], datasets: [{ data: bins, backgroundColor: ["#E8DDF8", "#C9A9EE", "#F7B8D5", "#E84D9B", "#C93683"], borderRadius: 8 }] }, options: { ...opt, layout: { padding: { top: 18 } }, scales: { y, x: { grid: { display: false } } }, plugins: { legend: { display: false }, tooltip: { callbacks: { title: i => "Confidence " + i[0].label, label: i => `${i.raw} analyses · ${L.length ? (i.raw / L.length * 100).toFixed(1) : 0} % of total` } } } } });
  bindTable();
}

const manualPane = () => `<div class="fg">${FEATS.map(([n, h], i) => `<div class="fc" data-i="${i}"><div class="ft"><span class="num">${i + 1}</span><span>${n}</span><span class="hlp" title="${h}">${ic("circle-help")}</span></div><div class="st"><button class="icb" data-d="-1" aria-label="Decrease ${n}">${ic("minus")}</button><input type="number" min="1" max="10" step="1" inputmode="numeric" placeholder="—" value="${S.vals[i]}" aria-label="${n}"><button class="icb" data-d="1" aria-label="Increase ${n}">${ic("plus")}</button></div></div>`).join("")}</div>`;
const csvPane = () => `<div class="drop" id="drop">${ic("cloud-upload")}<p><b>Drag your CSV file here or browse your files.</b></p><small>CSV only · 200 KB max. · 100 rows max.</small><br><button class="btn" id="br">Browse Files</button><input type="file" id="file" accept=".csv" hidden><p class="ok-t" id="fi">${S.csv ? `${esc(S.csv.name)} : ${S.csv.rows.length} row(s) ready` : ""}</p></div>`;
function normDate(v, row) {
  v = (v || "").trim().replace(/"/g, ""); if (!v) return "";
  const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); if (m) v = `${m[3]}-${m[2]}-${m[1]}`;
  if (!/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?$/.test(v)) throw new Error(`Row ${row}: invalid date “${v}” (use YYYY-MM-DD).`);
  const t = new Date(v.replace(" ", "T")); if (isNaN(t) || t > new Date()) throw new Error(`Row ${row}: the date “${v}” is invalid or in the future.`);
  return v.replace(" ", "T");
}
function parseCSV(txt) {
  const L = txt.replace(/\r/g, "").split("\n").filter(l => l.trim());
  if (L.length < 2) throw new Error("The file contains no data rows.");
  const sep = L[0].includes(";") ? ";" : ",", H = L[0].split(sep).map(h => h.trim().replace(/"/g, "").toLowerCase());
  const idx = FEATS.map(([n]) => H.indexOf(n.toLowerCase())), miss = FEATS.filter((f, i) => idx[i] < 0).map(f => f[0]);
  if (miss.length) throw new Error("Missing columns: " + miss.join(", "));
  if (L.length - 1 > 100) throw new Error("100 rows maximum.");
  const rows = L.slice(1).map((l, r) => { const c = l.split(sep); return idx.map((j, i) => { const v = (c[j] || "").trim().replace(/"/g, ""); if (v === "" || v === "?") { if (i === 5) return null; throw new Error(`Row ${r + 2}: "${FEATS[i][0]}" is empty.`); } const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 10) throw new Error(`Row ${r + 2}: "${FEATS[i][0]}" must be an integer between 1 and 10.`); return n; }); });
  const ci = Math.max(H.indexOf("patient name"), H.indexOf("patient"));
  if (ci < 0) throw new Error("Missing column: Patient Name.");
  const names = L.slice(1).map((l, r) => { const n = (l.split(sep)[ci] || "").trim().replace(/"/g, "").replace(/\s+/g, " "); if (!n) throw new Error(`Row ${r + 2}: "Patient Name" is empty.`); if (n.length > 120 || !/\p{L}/u.test(n)) throw new Error(`Row ${r + 2}: invalid patient name (letters only, 120 characters maximum).`); return n; });
  const di = Math.max(H.indexOf("analysis date"), H.indexOf("date")), dates = di >= 0 ? L.slice(1).map((l, r) => normDate(l.split(sep)[di], r + 2)) : null;
  return { rows, names, dates };
}
function manualRow() {
  const bad = []; const row = S.vals.map((v, i) => { if (v === "") { if (i === 5) return null; bad.push(i); return 0; } const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 10) bad.push(i); return n; });
  $$(".fc").forEach((c, i) => c.classList.toggle("bad", bad.includes(i)));
  if (bad.length) throw new Error("Invalid or missing values: " + bad.map(i => FEATS[i][0]).join(", ") + ".");
  return row;
}
function analyse() {
  const m = S.mode;
  shell("analyse", "New Cellular Analysis", "Enter the 9 cellular characteristics to run a prediction.", `<div class="grid-a"><div class="card"><div class="ch"><div class="ttl"><span class="ico">${ic("pencil")}</span><h3>Cellular Characteristics</h3></div></div>
  ${m === "manual" ? `<div class="aid"><label class="f" for="pname">Patient full name</label><div class="inp">${ic("user")}<input id="pname" value="${esc(S.pname)}" maxlength="120" placeholder="First name Last name" autocomplete="off"></div><small class="mut">The Analysis ID is generated automatically.</small></div>` : ""}
  <div class="tabs"><button data-m="manual" class="${m === "manual" ? "on" : ""}">${ic("pencil")}Manual Entry</button><button data-m="csv" class="${m === "csv" ? "on" : ""}">${ic("upload")}Import CSV File</button></div>
  ${m === "manual" ? manualPane() : csvPane()}<div class="info">${ic("info")}${m === "csv" ? "Required columns: “Patient Name” and the 9 cellular characteristics. Optional: “Analysis Date” (YYYY-MM-DD). Values must be between 1 and 10; “Bare Nuclei” can be left empty." : "Values must be between 1 and 10. \"Bare Nuclei\" can be left empty."}</div><div class="err" id="err" role="alert"></div>
  <button class="btn big grad" id="go">${ic("sparkles")}Run Prediction</button></div>
  <div><div class="card" id="res"></div></div></div>`);
  const err = t => $("#err").textContent = t;
  const pn = $("#pname"); if (pn) pn.oninput = e => { S.pname = e.target.value; };
  $$("[data-m]").forEach(b => b.onclick = () => { S.mode = b.dataset.m; S.res = null; analyse(); });
  if (m === "manual") $$(".fc").forEach(c => { const i = +c.dataset.i, inp = $("input", c); inp.oninput = () => { S.vals[i] = inp.value; c.classList.remove("bad"); };
    $$("[data-d]", c).forEach(b => b.onclick = () => { const cur = inp.value === "" ? null : Number(inp.value); inp.value = S.vals[i] = String(cur === null ? 1 : Math.min(10, Math.max(1, cur + +b.dataset.d))); c.classList.remove("bad"); }); });
  else {
    const f = $("#file"), load = file => { if (!file) return; err(""); if (!/\.csv$/i.test(file.name)) return err("Only .csv files are accepted."); if (file.size > 200 * 1024) return err("File too large (200 KB maximum).");
      const r = new FileReader(); r.onload = () => { try { const pc = parseCSV(r.result); S.csv = { name: file.name, rows: pc.rows, names: pc.names, dates: pc.dates }; $("#fi").textContent = `${file.name} : ${S.csv.rows.length} row(s) ready`; toast("CSV file imported."); } catch (e) { S.csv = null; $("#fi").textContent = ""; err(e.message); } }; r.readAsText(file); };
    $("#br").onclick = () => f.click(); f.onchange = () => load(f.files[0]);
    const d = $("#drop"); d.ondragover = e => { e.preventDefault(); d.classList.add("over"); }; d.ondragleave = () => d.classList.remove("over"); d.ondrop = e => { e.preventDefault(); d.classList.remove("over"); load(e.dataTransfer.files[0]); };
  }
  $("#go").onclick = async () => {
    err(""); let rows;
    try { if (m === "csv") { if (!S.csv) throw new Error("Import a CSV file first."); rows = S.csv.rows; } else rows = [manualRow()]; } catch (e) { return err(e.message); }
    const names = getNames(rows.length), ne = checkNames(names); if (ne) { if (pn) pn.focus(); return err(ne); }
    const b = $("#go"); b.disabled = true;
    try { const r = await api("/predict-batch", { method: "POST", body: { rows } }); S.res = { rows, names, dates: S.mode === "csv" && S.csv ? S.csv.dates : null, out: r.results }; S.saved = null; renderRes(); } catch (e) { err(e.message); toast(e.message, "err"); } finally { b.disabled = false; }
  };
  renderRes();
}
async function saveRes() {
  if (S.saved) return S.saved;
  if (S.saving) return S.saving;
  S.saving = (async () => {
    try {
      const r = await api("/analyses", { method: "POST", body: { rows: S.res.rows, patients: S.res.names, dates: S.res.dates } });  // INSERT en base (transaction)
      S.saved = r.analyses;
      try { S.list = (await api("/analyses")).analyses; }  // l'historique est relu depuis la base
      catch { S.list = [...r.analyses, ...S.list].sort((a, b) => b.created.localeCompare(a.created) || b.id - a.id); }
      toast(r.analyses.length > 1 ? `${r.analyses.length} analyses saved.` : "Analysis saved.");
      return S.saved;
    } finally { S.saving = null; }
  })();
  return S.saving;
}
function renderRes() {
  const el = $("#res"), r = S.res;
  if (!r) { el.innerHTML = `<div class="ch"><div class="ttl"><span class="ico">${ic("brain-circuit")}</span><div><h3>Analysis Result</h3><small>Experimental analysis</small></div></div></div><div class="wait"><div class="orb">${ic("brain-circuit")}</div><h3>Waiting for Analysis</h3><p class="mut">Your analysis results will appear here.</p></div>`; return icons(); }
  const batch = r.out.length > 1 || S.mode === "csv", o = r.out[0];
  const head = `<div class="ch"><div class="ttl"><span class="ico">${ic("brain-circuit")}</span><div><h3>Analysis Result</h3><small>Experimental analysis</small></div></div></div>`;
  let mid;
  if (batch) {
    const c = l => r.out.filter(x => x.label === l).length, avg = r.out.reduce((s, x) => s + x.confidence, 0) / r.out.length;
    mid = `<div class="resv"><h2>${r.out.length} row(s) analysed</h2></div><div class="sum"><div><b>${c("Bénin")}</b>${badge("Bénin")}</div><div><b>${c("Suspect")}</b>${badge("Suspect")}</div><div><b>${c("Indéterminé")}</b>${badge("Indéterminé")}</div></div><div class="conf"><div class="cr"><span>Average confidence score</span><b>${pct(avg)}</b></div><div class="bar"><i id="bar"></i></div></div>`;
    r.w = avg;
  } else {
    r.w = o.confidence;
    mid = `<div class="resv"><div class="rico ${CLS[o.label]}">${ic(o.label === "Bénin" ? "shield-check" : o.label === "Suspect" ? "shield-alert" : "shield-question")}</div>${badge(o.label)}<h2>Predicted result: ${T(o.label)}</h2><p class="mut">Patient: <b>${esc(r.names[0])}</b>${S.saved ? ` · Analysis ID: <b>${esc(S.saved[0].code)}</b>` : ""}</p></div><div class="conf"><div class="cr"><span>Confidence score</span><b>${pct(o.confidence)}</b></div><div class="bar"><i id="bar"></i></div></div><h4>${ic("lightbulb")}Recommendations</h4><ul class="rec">${REC[o.label].map(x => `<li>${ic("check")}${x}</li>`).join("")}</ul>`;
  }
  el.innerHTML = head + mid + `<div class="btns"><button class="btn grad big" id="sv" ${S.saved ? "disabled" : ""}>${ic("save")}${S.saved ? "Analysis saved" : "Save Analysis"}</button>${batch ? "" : `<button class="btn big" id="pd">${ic("download")}Download PDF Report</button>`}${S.saved && !batch ? `<a class="btn big" href="#/historique">${ic("history")}View in History</a>` : ""}<button class="btn big" id="nw">${ic("plus")}New Analysis</button></div>`;
  icons(); setTimeout(() => { const b = $("#bar"); if (b) b.style.width = r.w * 100 + "%"; }, 60);
  $("#sv").onclick = async () => {
    const b = $("#sv"); b.disabled = true;
    try {
      await saveRes();
      if (batch) { S.csv = null; S.res = null; S.saved = null; S.page = 1; S.q = ""; S.st = "Tous"; S.from = S.to = ""; location.hash = "#/historique"; }  // import CSV : direction l'historique
      else renderRes();
    } catch (e) { b.disabled = false; toast(e.message, "err"); }
  };
  if (!batch) $("#pd").onclick = async () => { try { const s = await saveRes(); renderRes(); await pdf(s[0].id, s[0].code); } catch (e) { toast(e.message, "err"); } };
  $("#nw").onclick = () => { S.vals = Array(9).fill(""); S.pname = ""; S.csv = null; S.res = null; S.saved = null; analyse(); };
}

function getNames(n) { if (S.mode === "csv") return (S.csv && S.csv.names) || []; return Array(n).fill(S.pname.trim().replace(/\s+/g, " ")); }
function checkNames(names) {
  if (names.some(x => !x)) return S.mode === "csv" ? "Every row of the file needs a “Patient Name”." : "Enter the patient’s first and last name.";
  const bad = names.find(x => x.length > 120 || !/\p{L}/u.test(x)); if (bad) return `Invalid patient name “${bad.slice(0, 40)}”: use letters (120 characters maximum).`;
  return "";
}
const CHIPS = [["Tous", "All"], ["Bénin", "Benign"], ["Suspect", "Suspicious"], ["Indéterminé", "Undetermined"]], PER = 8;
function historique() {
  shell("historique", "Analysis History", "Browse and filter your saved analyses.", `${cards(S.list)}
  <div class="card"><div class="filters"><div class="grow"><label for="q">Search</label><div class="inp">${ic("search")}<input id="q" placeholder="Analysis ID, patient or date" value="${esc(S.q)}" autocomplete="off"><button type="button" class="icb" id="qc" aria-label="Clear search" ${S.q ? "" : "hidden"}>${ic("x")}</button></div></div><div><label for="d1">From</label><div class="inp"><input id="d1" type="date" value="${S.from}"></div></div><div><label for="d2">To</label><div class="inp"><input id="d2" type="date" value="${S.to}"></div></div></div>
  <div class="chips">${CHIPS.map(([k, t]) => `<button data-st="${k}" class="${S.st === k ? "on" : ""}">${t}</button>`).join("")}</div><div id="hl"></div></div>`, `<a class="btn" href="#/analyse">${ic("plus")}New Analysis</a>`);
  const draw = () => {
    const q = S.q.trim().toLowerCase(), F = S.list.filter(a => (S.st === "Tous" || a.label === S.st) && (!q || a.code.toLowerCase().includes(q) || (a.patient || "").toLowerCase().includes(q) || fmtD(a.created).toLowerCase().includes(q) || a.created.slice(0, 10).includes(q) || a.created.slice(0, 10).split("-").reverse().join("/").includes(q)) && (!S.from || a.created.slice(0, 10) >= S.from) && (!S.to || a.created.slice(0, 10) <= S.to));
    const n = Math.max(1, Math.ceil(F.length / PER)); S.page = Math.min(S.page, n);
    $("#hl").innerHTML = `<p class="mut">${F.length} result(s)</p>${F.length || !S.list.length ? table(F.slice((S.page - 1) * PER, S.page * PER)) : `<div class="empty">${ic("search-x")}<p>No analyses found${S.q ? ` for “${esc(S.q)}”` : ""}.</p><button class="btn" id="cf">Clear search and filters</button></div>`}${n > 1 ? `<div class="pager"><button data-p="${S.page - 1}" ${S.page === 1 ? "disabled" : ""} aria-label="Previous page">${ic("chevron-left")}</button>${Array.from({ length: n }, (_, i) => `<button data-p="${i + 1}" class="${i + 1 === S.page ? "on" : ""}">${i + 1}</button>`).join("")}<button data-p="${S.page + 1}" ${S.page === n ? "disabled" : ""} aria-label="Next page">${ic("chevron-right")}</button></div>` : ""}`;
    $$("[data-p]").forEach(b => b.onclick = () => { S.page = +b.dataset.p; draw(); }); bindTable(); const cf = $("#cf"); if (cf) cf.onclick = () => { S.q = ""; S.st = "Tous"; S.from = S.to = ""; S.page = 1; historique(); };
  };
  const syncQ = () => { $("#qc").hidden = !S.q; const t = $("#sq"); if (t) { t.value = S.q; $("#sc").hidden = !S.q; } };
  $("#q").oninput = e => { S.q = e.target.value; S.page = 1; syncQ(); draw(); };
  $("#qc").onclick = () => { S.q = ""; $("#q").value = ""; S.page = 1; syncQ(); draw(); $("#q").focus(); }; $("#d1").onchange = e => { S.from = e.target.value; S.page = 1; draw(); }; $("#d2").onchange = e => { S.to = e.target.value; S.page = 1; draw(); };
  $$("[data-st]").forEach(b => b.onclick = () => { S.st = b.dataset.st; S.page = 1; $$("[data-st]").forEach(x => x.classList.toggle("on", x === b)); draw(); });
  drawHist = draw; draw();
}

function profil() {
  const u = S.user;
  shell("profil", "Profile & Settings", "Manage your personal information, security and preferences.", `<div class="grid-p"><form class="card" id="pf"><div class="ttl ch">${ic("user")}<h3>Personal Information</h3></div><div class="hd"><span class="av lg2">${initials(u.name)}</span><div><b>${esc(u.name)}</b><br><small>Account created on ${fmtD(u.created)}</small></div></div>
  <label class="f" for="nm">Full name</label><div class="inp"><input id="nm" value="${esc(u.name)}" required></div><label class="f" for="em">Email address</label><div class="inp"><input id="em" type="email" value="${esc(u.email)}" required></div>
  <div class="two"><div><label class="f" for="th">Theme</label><select id="th" style="width:100%"><option value="light">Light</option><option value="dark">Dark</option></select></div><div><label class="f">Language</label><div class="inp">${ic("globe")}<input value="English (only language available)" disabled></div></div></div>
  <label class="chk"><input type="checkbox" id="nf" ${u.notif ? "checked" : ""}>Enable in-app notifications</label><div class="msg" id="pm" role="alert"></div><button class="btn grad">Save changes</button></form>
  <div class="card"><div class="ttl ch">${ic("lock")}<h3>Security</h3></div>${u.demo ? `<div class="info">${ic("info")}Changing the password requires an account.</div>` : `<form id="pw"><label class="f" for="p0">Current password</label><div class="inp"><input id="p0" type="password" autocomplete="current-password" required></div><label class="f" for="p1">New password</label><div class="inp"><input id="p1" type="password" autocomplete="new-password" minlength="12" placeholder="12 characters minimum" required></div><div class="msg" id="wm" role="alert"></div><button class="btn grad">Change password</button></form>`}
  <div class="sep"></div><button class="btn" id="lo">${ic("log-out")}Log out</button></div></div>`);
  $("#th").value = u.theme; $("#lo").onclick = askLogout;
  $("#pf").onsubmit = async e => { e.preventDefault(); try { S.user = await api("/me", { method: "PUT", body: { name: $("#nm").value, email: $("#em").value, notif: $("#nf").checked, theme: $("#th").value } }); theme(); toast("Changes saved."); profil(); } catch (x) { $("#pm").textContent = x.message; } };
  if ($("#pw")) $("#pw").onsubmit = async e => { e.preventDefault(); try { await api("/password", { method: "PUT", body: { current: $("#p0").value, new: $("#p1").value } }); toast("Password changed."); e.target.reset(); $("#wm").textContent = ""; } catch (x) { $("#wm").textContent = x.message; } };
}

/* ---------- authentification ---------- */
function authPage(reg) {
  $("#app").innerHTML = `<div class="auth"><section class="lhero"><div class="lh-in"><img src="assets/hero.png" alt="BreastCare AI: early detection, better care"><div class="lh-feat"><div>${ic("shield-check")}<b>Reliable Prediction</b><small>Trained ML model</small></div><div>${ic("brain-circuit")}<b>Advanced AI</b><small>Fast cellular analysis</small></div><div>${ic("heart-pulse")}<b>Health First</b><small>Early detection matters</small></div></div></div></section>
  <section class="fm"><div class="lgr"><img class="brand-img" src="assets/logo-full.png" alt="BreastCare AI"></div><p class="eyebrow">${reg ? "SIGN UP" : "LOGIN"}</p><h2>${reg ? "Create your account" : "Welcome to BreastCare AI"}</h2><p class="mut">${reg ? "Create your space to save your analyses." : "Log in to access your analysis space."}</p>
  <form id="af" novalidate>${reg ? `<label class="f" for="n">Full name</label><div class="inp">${ic("user")}<input id="n" autocomplete="name" placeholder="Camille Martin"></div>` : ""}<label class="f" for="e">Email address</label><div class="inp">${ic("mail")}<input id="e" type="email" autocomplete="email" placeholder="you@example.com"></div>
  <label class="f" for="p">Password</label><div class="inp">${ic("lock")}<input id="p" type="password" autocomplete="${reg ? "new" : "current"}-password" placeholder="${reg ? "12 characters minimum" : "Enter your password"}"><button type="button" class="icb" id="eye" aria-label="Show password">${ic("eye")}</button></div>
  ${reg ? "" : `<label class="chk"><input type="checkbox" id="rm">Remember me</label>`}<div class="msg" id="am" role="alert"></div><button class="btn grad big" id="sb">${reg ? "Create my account" : "Log in"} ${ic("arrow-right")}</button></form>
  <p style="text-align:center" class="mut">${reg ? "Already have an account?" : "Don't have an account yet?"} <a class="lk" href="#/${reg ? "login" : "register"}">${reg ? "Log in" : "Create an account"}</a></p><p class="mut" style="text-align:center;margin-top:1.5rem">© 2026 BreastCare AI. All rights reserved.</p></section></div>`;
  icons();
  $("#eye").onclick = () => { const p = $("#p"); p.type = p.type === "password" ? "text" : "password"; };
  const enter = async (call, remember) => { try { const { token: t } = await call(); clearTok(); (remember ? localStorage : sessionStorage).setItem("bc_t", t); await boot(); location.hash !== "#/dashboard" ? (location.hash = "#/dashboard") : route(); } catch (e) { $("#am").textContent = e.message; } };
  $("#af").onsubmit = e => { e.preventDefault(); const em = $("#e").value.trim(), pw = $("#p").value;
    if (!em || !pw || (reg && !$("#n").value.trim())) return $("#am").textContent = "Please fill in all fields.";
    enter(() => api(reg ? "/register" : "/login", { method: "POST", noRedirect: true, body: reg ? { name: $("#n").value, email: em, password: pw } : { email: em, password: pw } }), !reg && $("#rm").checked); };
}

async function boot() {
  if (!token()) return;
  try { const [u, l] = await Promise.all([api("/me"), api("/analyses")]); S.user = u; S.list = l.analyses; theme(); } catch { /* retour à la connexion */ }
}
function route() {
  const h = (location.hash || "#/dashboard").slice(2); closeM();
  if (!S.user) { document.documentElement.dataset.theme = "light"; return authPage(h === "register"); }
  if (h === "login" || h === "register") return void (location.hash = "#/dashboard");
  ({ dashboard, analyse, historique, profil }[h] || dashboard)(); icons(); window.scrollTo(0, 0);
}
document.addEventListener("click", e => { const p = $("#npan"); if (p && p.classList.contains("open") && !e.target.closest(".nwrap")) p.classList.remove("open"); });
document.addEventListener("keydown", e => { if (e.key === "Escape") { closeM(); const p = $("#npan"); if (p) p.classList.remove("open"); } });
window.addEventListener("hashchange", route);
boot().then(route);