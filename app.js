"use strict";
/* Spoils of the Fall.
   Data comes from the Google Sheet (data/config.js -> apiUrl), or from data/campaign.js when no sheet is set.
   Everything shown (map control, standings, who faced whom) is worked out from the warbands and the game log. */
const D = window.DISTRICTS, CFG = window.CONFIG || {};
const API = /^(https:\/\/|http:\/\/localhost[:/])/.test(CFG.apiUrl || "") ? CFG.apiUrl : "";
const DIST = Object.fromEntries(D.map(d => [d.id, d]));
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = u => typeof u === "string" && /^https:\/\//.test(u) ? u : "";
const safePath = p => typeof p === "string" && /^(tokens\/[A-Za-z0-9._-]+|https:\/\/\S+)$/.test(p) ? p : "";
const color = c => /^#[0-9a-f]{6}$/i.test(c || "") ? c : "#888888";
const fmtDate = s => { const d = new Date(s + "T12:00:00"); return isNaN(d) ? s : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); };
function toast(msg) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.append(t); setTimeout(() => t.remove(), 2600); }
const store = { get(k) { try { return localStorage.getItem(k) || ""; } catch { return ""; } }, set(k, v) { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} } };

/* Token sets from the Miro token tray. */
const TOKENS = [
  { key: "flail", label: "Flail", foothold: "tokens/flail-foothold.jpg", explored: "tokens/flail-explored.jpg" },
  { key: "pistol", label: "Pistol", foothold: "tokens/pistol-foothold.jpg", explored: "tokens/pistol-explored.jpg" },
  { key: "skull", label: "Black skull", foothold: "tokens/skull-foothold.jpg", explored: "tokens/skull-explored.jpg" },
  { key: "compass", label: "Compass", foothold: "tokens/compass-foothold.jpg", explored: "tokens/compass-explored.jpg" },
  { key: "bell", label: "Bell", foothold: "tokens/bell-foothold.jpg", explored: "tokens/bell-explored.jpg" },
  { key: "apple", label: "Bitten apple", foothold: "tokens/apple-foothold.jpg", explored: "tokens/apple-explored.jpg" },
  { key: "cracked-skull", label: "Cracked skull", foothold: "tokens/cracked-skull-foothold.jpg", explored: "tokens/cracked-skull-explored.jpg" },
  { key: "comet", label: "Comet", foothold: "tokens/comet-foothold.jpg", explored: "tokens/comet-explored.jpg" },
  { key: "raven", label: "Raven and skull", foothold: "tokens/raven-foothold.jpg", explored: "tokens/raven-explored.jpg" },
  { key: "fish", label: "Fish", foothold: "tokens/fish-foothold.jpg", explored: "tokens/fish-explored.jpg" },
  { key: "hammer", label: "Hammer", foothold: "tokens/hammer-foothold.jpg", explored: "tokens/hammer-explored.jpg" },
  { key: "spider", label: "Spider", foothold: "tokens/spider-foothold.jpg", explored: "tokens/spider-explored.jpg" },
  { key: "rat", label: "Rat", foothold: "tokens/rat-foothold.jpg", explored: "tokens/rat-explored.jpg" },
  { key: "possessed", label: "Possessed (picture)", image: "tokens/possessed.jpg" },
  { key: "huntress", label: "Huntress (picture)", image: "tokens/huntress.jpg" }
];

/* ---------- adjacency (made symmetric) ---------- */
const ADJ = Object.fromEntries(D.map(d => [d.id, new Set()]));
D.forEach(d => d.links.forEach(o => { if (ADJ[o]) { ADJ[d.id].add(o); ADJ[o].add(d.id); } }));

/* ---------- state ---------- */
let C = { settings: { name: "Spoils of the Fall", startDistricts: [], discordChannelUrl: "" }, warbands: [], games: [] };
let WB = {}, S = null, HOUSE_START = [], ENTRY = [];
let password = API ? store.get("sotf-pw") : "";
let offline = false; // true when the sheet could not be loaded: show the old copy, no editing

function normalize(data) {
  const st = data.settings || {};
  return {
    settings: { name: String(st.name || "Spoils of the Fall"), startDistricts: (st.startDistricts || []).filter(id => DIST[id]), discordChannelUrl: safeUrl(st.discordChannelUrl) },
    warbands: (data.warbands || []).filter(w => w && w.id).map(w => ({ ...w, id: String(w.id) })),
    games: (data.games || []).filter(g => g && g.id && Array.isArray(g.warbands)).map(g => ({ ...g, id: String(g.id), date: String(g.date || ""), photos: g.photos || [] }))
  };
}
function setData(data) {
  C = normalize(data);
  WB = Object.fromEntries(C.warbands.map(w => [w.id, w]));
  S = derive(C.games);
  HOUSE_START = C.settings.startDistricts;
  ENTRY = HOUSE_START.length ? HOUSE_START : D.filter(d => d.gate).map(d => d.id);
  renderAll();
}

/* ---------- talking to the sheet ---------- */
/* fetch with a time limit, so a stuck request ends in a message instead of hanging */
function fetchT(url, opts = {}, ms = 25000) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  return fetch(url, { ...opts, signal: ac.signal }).finally(() => clearTimeout(t));
}
/* Reading is safe to repeat. Google's script sometimes leaves a request hanging,
   while a fresh one answers in a few seconds, so give each try 10 s and try 3 times. */
async function apiLoad() {
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetchT(API, { cache: "no-store" }, 10000);
      if (!r.ok) throw new Error("The sheet answered " + r.status);
      return await r.json();
    } catch (e) { last = e; if (i < 2) banner("The campaign sheet is slow to answer. Trying again…"); }
  }
  throw last;
}
async function apiSave(action, data, pw = password) {
  let r;
  try {
    r = await fetchT(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ password: pw, action, data }) });
  } catch { throw new Error("Could not reach the sheet (no answer). Check your connection and try again."); }
  const j = await r.json().catch(() => ({ ok: false, error: "The sheet sent back something unexpected." }));
  if (!j.ok) {
    if (/password/i.test(j.error || "")) setPassword("");
    throw new Error(j.error || "Saving failed.");
  }
  return j;
}
function setPassword(pw) {
  password = pw; store.set("sotf-pw", pw);
  const on = !!(API && pw && !offline);
  document.body.classList.toggle("editing", on);
  const b = $("lockBtn");
  b.hidden = !API || offline; b.textContent = pw ? "Editing on · Lock" : "Unlock editing"; b.classList.toggle("on", !!pw);
  $("settingsBtn").hidden = !on;
  if (S) renderAll();
}
const canEdit = () => !!(API && password && !offline);
function banner(msg, warn) { const b = $("banner"); b.hidden = !msg; b.textContent = msg || ""; b.classList.toggle("warn", !!warn); }

/* ---------- derive campaign state from the game log ---------- */
function derive(games) {
  const foothold = {}, explored = {}, stats = {}, faced = {};
  D.forEach(d => { foothold[d.id] = new Set(); explored[d.id] = new Set(); });
  C.warbands.forEach(w => { stats[w.id] = { games: 0, w: 0, l: 0, d: 0 }; faced[w.id] = {}; });
  const sorted = [...games].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const g of sorted) {
    const ids = g.warbands.filter(id => WB[id]);
    if (!DIST[g.district]) continue;
    ids.forEach(id => { stats[id].games++; explored[g.district].add(id); });
    if (g.winner && WB[g.winner]) {
      stats[g.winner].w++;
      foothold[g.district].add(g.winner);
      ids.filter(id => id !== g.winner).forEach(id => { stats[id].l++; foothold[g.district].delete(id); });
    } else ids.forEach(id => stats[id].d++);
    // The row warband either won the game or lost it (in a multi-warband game, everyone but the winner lost).
    for (const a of ids) for (const b of ids) if (a !== b) {
      const cell = faced[a][b] || (faced[a][b] = { w: 0, l: 0 });
      if (g.winner === a) cell.w++; else cell.l++;
    }
  }
  const control = {};
  D.forEach(d => { control[d.id] = foothold[d.id].size === 1 ? [...foothold[d.id]][0] : null; });
  C.warbands.forEach(w => {
    const s = stats[w.id];
    s.footholds = D.filter(d => foothold[d.id].has(w.id)).length;
    const ctl = D.filter(d => control[d.id] === w.id);
    s.controls = ctl.length;
    s.points = ctl.reduce((p, d) => p + (d.hard ? 3 : 1), 0);
  });
  return { foothold, explored, control, stats, faced, sorted };
}

/* Where a warband may fight. Rules as written: a gate (first game), or a district it fought in or next to one.
   House rule (start districts set): everyone starts there instead, so those and their neighbours are always open. */
function reachable(wbId) {
  const ex = D.filter(d => S.explored[d.id].has(wbId)).map(d => d.id);
  if (!HOUSE_START.length && !ex.length) return new Set(ENTRY);
  const base = HOUSE_START.length ? [...HOUSE_START, ...ex] : ex;
  const r = new Set([...base, ...ENTRY]);
  base.forEach(id => ADJ[id].forEach(n => r.add(n)));
  return r;
}

/* ---------- tokens ---------- */
/* Returns [src, framed]: framed = the picture already has its red/black frame. */
function tokSrc(w, red) {
  if (red && safePath(w.token_foothold)) return [w.token_foothold, true];
  if (!red && safePath(w.token_explored)) return [w.token_explored, true];
  return [safePath(w.token_image) || safePath(w.token_explored) || safePath(w.token_foothold), false];
}
const tokChip = (w, red = false) => {
  const [src, framed] = tokSrc(w, red);
  return `<span class="tokchip ${framed ? "framed" : ""} ${red ? "red" : ""}" title="${esc(w.name)}">${src ? `<img src="${esc(src)}" alt="">` : ""}</span>`;
};

/* ---------- map ---------- */
const VW = 1000, VH = 650, px = d => d.x * VW / 100, py = d => d.y * VH / 100;
let selected = "middle-bridge", reachFor = "";
function drawMap() {
  const svg = $("citymap"), NS = "http://www.w3.org/2000/svg";
  svg.textContent = "";
  const mk = (tag, attrs, parent = svg) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.append(e); return e; };
  mk("rect", { x: 0, y: 0, width: VW, height: VH, fill: "#d9ccae" });
  mk("ellipse", { cx: 268, cy: 305, rx: 178, ry: 215, fill: "#cdbd98", stroke: "#2b2217", "stroke-width": 3, "stroke-dasharray": "2 5" });
  mk("ellipse", { cx: 640, cy: 290, rx: 200, ry: 232, fill: "#cdbd98", stroke: "#2b2217", "stroke-width": 3, "stroke-dasharray": "2 5" });
  const river = "M565 0 C 500 70, 430 160, 420 290 S 450 470, 420 560 S 430 620, 440 650";
  mk("path", { d: river, fill: "none", stroke: "#9fb0a8", "stroke-width": 30, opacity: .85 });
  mk("path", { d: river, fill: "none", stroke: "#2b2217", "stroke-width": 1, opacity: .45 });
  if (reachFor && !WB[reachFor]) reachFor = "";
  const reach = reachFor ? reachable(reachFor) : null;
  const done = new Set();
  for (const a in ADJ) for (const b of ADJ[a]) {
    const k = [a, b].sort().join("|"); if (done.has(k)) continue; done.add(k);
    const A = DIST[a], B = DIST[b];
    const on = !reach || (reach.has(a) && reach.has(b));
    mk("line", { x1: px(A), y1: py(A), x2: px(B), y2: py(B), stroke: "#8b1e12", "stroke-width": 2.6, opacity: on ? .6 : .15, "stroke-linecap": "round" });
  }
  D.forEach(d => {
    const x = px(d), y = py(d), r = d.gate ? 14 : 18;
    const cls = ["node"]; if (selected === d.id) cls.push("sel");
    if (reach) cls.push(reach.has(d.id) ? "reach" : "dim");
    const g = mk("g", { class: cls.join(" "), tabindex: 0, role: "button", "aria-label": d.name, "data-id": d.id });
    const ctl = WB[S.control[d.id]];
    mk("circle", { cx: x, cy: y, r, fill: ctl ? color(ctl.color) : "#ece3ca" }, g);
    mk("circle", { class: "ring", cx: x, cy: y, r }, g);
    const marks = [d.gate && "gate", d.hard && "fish", d.abundance && "comet"].filter(Boolean);
    marks.forEach((m, i) => {
      const s = 12, ox = x - (marks.length * s) / 2 + i * s, oy = y - s / 2;
      mk("use", { href: "#mk-" + m, x: ox, y: oy, width: s, height: s }, mk("g", { class: "mk" }, g));
    });
    // tokens: footholds (red) then explored-only (black), in a row above the district
    const toks = [...S.foothold[d.id]].map(id => [id, true]).concat([...S.explored[d.id]].filter(id => !S.foothold[d.id].has(id)).map(id => [id, false]));
    const ts = 22, gap = 2, tw = toks.length * (ts + gap) - gap;
    toks.forEach(([id, red], i) => {
      const w = WB[id]; if (!w) return;
      const tx = x - tw / 2 + i * (ts + gap), ty = y - r - ts - 4;
      const tg = mk("g", { class: "tok" }, g);
      mk("title", {}, tg).textContent = `${w.name}: ${red ? "foothold" : "explored"}`;
      const [src, framed] = tokSrc(w, red);
      if (framed) mk("image", { href: src, x: tx, y: ty, width: ts, height: ts, preserveAspectRatio: "xMidYMid slice" }, tg);
      else {
        mk("rect", { class: "bg", x: tx, y: ty, width: ts, height: ts, stroke: red ? "#a3261b" : "#000", "stroke-width": 2.5 }, tg);
        if (src) mk("image", { href: src, x: tx + 1.5, y: ty + 1.5, width: ts - 3, height: ts - 3, preserveAspectRatio: "xMidYMid slice" }, tg);
      }
    });
    mk("text", { class: "lbl", x, y: y + r + 15, "text-anchor": "middle" }, g).textContent = d.name;
    g.addEventListener("click", () => select(d.id));
    g.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(d.id); } });
  });
}
function select(id) { selected = id; drawMap(); renderDossier(); }

function renderDossier() {
  const d = DIST[selected], ctl = WB[S.control[d.id]];
  const fh = [...S.foothold[d.id]].map(id => WB[id]).filter(Boolean);
  const ex = [...S.explored[d.id]].filter(id => !S.foothold[d.id].has(id)).map(id => WB[id]).filter(Boolean);
  const games = S.sorted.filter(g => g.district === d.id).reverse();
  const tags = [d.gate && `<span class="tag"><svg class="ico"><use href="#mk-gate"/></svg>Gate</span>`,
    d.hard && `<span class="tag"><svg class="ico"><use href="#mk-fish"/></svg>Hard fought</span>`,
    d.abundance && `<span class="tag"><svg class="ico"><use href="#mk-comet"/></svg>Wyrdstone +1D3</span>`,
    HOUSE_START.includes(d.id) && `<span class="tag">Starting district</span>`].filter(Boolean).join("");
  let status;
  if (ctl) status = `<div class="eyebrow">Controlled by</div><div class="wbline">${tokChip(ctl, true)}<span class="who">${esc(ctl.name)}</span></div><div class="muted" style="font-size:.85rem">Attack it with Scenario 9, Surprise Attack. ${esc(ctl.name)} defends.</div>`;
  else if (fh.length > 1) status = `<div class="eyebrow">Contested</div>${fh.map(w => `<div class="wbline">${tokChip(w, true)}${esc(w.name)}</div>`).join("")}<div class="muted" style="font-size:.85rem">More than one foothold, so nobody controls it. Fight it out with Scenario 1, Defend the Find.</div>`;
  else status = `<div class="eyebrow">Unclaimed</div><div class="muted">No warband has won here yet.</div>`;
  $("dossier").innerHTML = `
    <div><div class="eyebrow">${d.gate ? "City gate" : "District"}</div><h2>${esc(d.name)}</h2></div>
    ${tags ? `<div class="tags">${tags}</div>` : ""}
    <p class="perk">${esc(d.adv)}</p>
    <div class="ctrl">${status}</div>
    ${ex.length ? `<div><div class="eyebrow" style="margin-bottom:6px">Also explored by</div><div class="chips">${ex.map(w => `<span class="wbline">${tokChip(w)}${esc(w.name)}</span>`).join("")}</div></div>` : ""}
    <div><div class="eyebrow" style="margin-bottom:6px">Next to</div><div class="chips">${[...ADJ[d.id]].map(n => `<button class="chip" type="button" data-go="${n}">${esc(DIST[n].name)}</button>`).join("")}</div></div>
    <div><div class="eyebrow" style="margin-bottom:6px">Games here: ${games.length}</div>
      ${games.length ? `<ul class="mini">${games.map(g => `<li><div class="d">${esc(fmtDate(g.date))} · ${esc(g.scenario)}</div><a href="#game-${esc(g.id)}">${g.warbands.map(id => esc(WB[id]?.name || id)).join(" vs ")}</a>${WB[g.winner] ? ` · <b>${esc(WB[g.winner].name)}</b> won` : " · draw"}</li>`).join("")}</ul>` : `<p class="muted" style="margin:0">No games yet.</p>`}</div>
    <button class="btn" type="button" id="fightHere">Log a game here</button>`;
  $("dossier").querySelectorAll("[data-go]").forEach(b => b.onclick = () => select(b.dataset.go));
  $("fightHere").onclick = () => openGame(null, d.id);
}

/* ---------- standings ---------- */
/* Click a column heading to sort by it; click again to flip. # always shows the campaign rank (by points). */
let sortKey = "points", sortDir = -1;
const TEXT_COLS = ["name", "player"];
function sortVal(w, k) { return TEXT_COLS.includes(k) ? String(w[k] || "").toLowerCase() : k === "rating" ? (Number(w.rating) || 0) : S.stats[w.id][k]; }
function renderStandings() {
  const ranked = [...C.warbands].sort((a, b) => {
    const A = S.stats[a.id], B = S.stats[b.id];
    return (B.points - A.points) || (B.w - A.w) || (B.footholds - A.footholds) || ((b.rating || 0) - (a.rating || 0));
  });
  const rank = Object.fromEntries(ranked.map((w, i) => [w.id, i + 1]));
  const rows = [...ranked].sort((a, b) => {
    const x = sortVal(a, sortKey), y = sortVal(b, sortKey);
    return (x < y ? -1 : x > y ? 1 : 0) * sortDir || rank[a.id] - rank[b.id];
  });
  const ed = canEdit();
  $("standingsBody").innerHTML = rows.length ? rows.map(w => {
    const s = S.stats[w.id];
    return `<tr><td class="rank">${rank[w.id]}</td>
      <td><div class="wb">${tokChip(w)}<div><div class="n">${esc(w.name)}</div><div class="f">${esc(w.faction)}</div></div></div></td>
      <td>${esc(w.player)}</td><td class="num">${s.games}</td><td class="num">${s.w}</td><td class="num">${s.l}</td>
      <td class="num">${s.footholds}</td><td class="num">${s.controls}</td><td class="num pts">${s.points}</td>
      <td class="num">${w.rating ? esc(w.rating) : `<span class="muted">–</span>`}</td>
      ${ed ? `<td class="act"><button class="btn small" type="button" data-edit-wb="${esc(w.id)}">Edit</button></td>` : ""}</tr>`;
  }).join("") : `<tr><td colspan="12" class="muted" style="text-align:center;padding:24px">No warbands yet.</td></tr>`;
  const head = $("standingsBody").closest("table").querySelector("thead tr");
  head.querySelectorAll("th[data-sort]").forEach(th => {
    const on = th.dataset.sort === sortKey;
    th.setAttribute("aria-sort", on ? (sortDir > 0 ? "ascending" : "descending") : "none");
    th.classList.toggle("sorted", on); th.dataset.dir = on ? (sortDir > 0 ? "▲" : "▼") : "";
  });
  const actTh = head.querySelector("th.act");
  if (ed && !actTh) head.insertAdjacentHTML("beforeend", `<th class="act"></th>`);
  if (!ed && actTh) actTh.remove();
  $("standingsBody").querySelectorAll("[data-edit-wb]").forEach(b => b.onclick = () => openWarband(b.dataset.editWb));
}

/* ---------- who faced whom ---------- */
function renderMatrix() {
  const ws = C.warbands;
  let h = `<thead><tr><th class="rowh">vs</th>${ws.map(w => `<th title="${esc(w.name)}">${esc(w.player)}</th>`).join("")}</tr></thead><tbody>`;
  const unplayed = [];
  ws.forEach((a, i) => {
    h += `<tr><th class="rowh"><div class="wb">${tokChip(a)}<span>${esc(a.player)}</span></div></th>`;
    ws.forEach((b, j) => {
      if (a.id === b.id) { h += `<td class="self"></td>`; return; }
      const c = S.faced[a.id][b.id];
      if (!c) { h += `<td><span class="res none">·</span></td>`; if (j > i) unplayed.push(`${a.player} – ${b.player}`); return; }
      const label = [c.w && `${c.w}W`, c.l && `${c.l}L`].filter(Boolean).join(" ");
      const cls = c.w && !c.l ? "w" : c.l && !c.w ? "l" : "m";
      h += `<td><span class="res ${cls}" title="${esc(`${a.name} vs ${b.name}: won ${c.w}, lost ${c.l}`)}">${label}</span></td>`;
    });
    h += `</tr>`;
  });
  $("matrix").innerHTML = h + "</tbody>";
  $("unplayed").textContent = !ws.length ? "" : unplayed.length ? `Still to play: ${unplayed.join(", ")}.` : "Everyone has faced everyone.";
}

/* ---------- chronicle ---------- */
function discordText(g) {
  const d = DIST[g.district], win = WB[g.winner];
  const lines = [`**${g.warbands.map(id => WB[id]?.name || id).join(" vs ")}**`,
    `${fmtDate(g.date)} · ${g.scenario} · ${d ? d.name : g.district}`,
    `Result: ${win ? `**${win.name}** won` : "Draw"}${g.result ? ` (${g.result})` : ""}`];
  if (win && d) lines.push(`${win.name} gains a foothold in ${d.name}.`);
  parseReports(g.story).forEach(r => { lines.push("", WB[r.by] ? `__${WB[r.by].name}'s report__` : "__Report__", r.text); });
  return lines.join("\n");
}
async function copyText(txt, msg) {
  try { await navigator.clipboard.writeText(txt); toast(msg); }
  catch { const ta = document.createElement("textarea"); ta.value = txt; document.body.append(ta); ta.select(); try { document.execCommand("copy"); toast(msg); } catch { toast("Select the text and copy it."); } ta.remove(); }
}
function renderGames() {
  const f = $("filterWb").value, ed = canEdit();
  const list = S.sorted.filter(g => !f || g.warbands.includes(f)).slice().reverse();
  if (!list.length) { $("games").innerHTML = `<div class="empty">No games logged yet.</div>`; return; }
  $("games").innerHTML = list.map(g => {
    const d = DIST[g.district];
    return `<article class="game" id="game-${esc(g.id)}">
      <div class="body">
        <div class="line1"><span>${esc(fmtDate(g.date))}</span><span>${esc(g.scenario)}</span>${d ? `<a href="#map" data-go="${d.id}">${esc(d.name)}</a>` : `<span>${esc(g.district)}</span>`}</div>
        <h3>${esc(g.result || "Battle in " + (d ? d.name : "Mordheim"))}</h3>
        <div class="vs">${g.warbands.map(id => { const w = WB[id]; return w ? `<span class="wbline ${g.winner === id ? "win" : ""}">${tokChip(w, g.winner === id)}${esc(w.name)}${g.winner === id ? " · won" : ""}</span>` : `<span class="muted">${esc(id)} (warband removed)</span>`; }).join("")}${!g.winner ? `<span class="muted">Draw</span>` : ""}</div>
        ${parseReports(g.story).map(r => `<div class="report">${WB[r.by] ? `<div class="by">${tokChip(WB[r.by])}${esc(WB[r.by].name)}'s report</div>` : ""}<p class="story">${esc(r.text)}</p></div>`).join("")}
      </div>
      <div class="acts"><button class="btn small" type="button" data-copy-game="${esc(g.id)}">Copy for Discord</button>
        ${ed ? `<button class="btn small" type="button" data-edit-game="${esc(g.id)}">Edit</button>` : ""}</div>
    </article>`;
  }).join("");
  $("games").querySelectorAll("[data-go]").forEach(a => a.onclick = () => select(a.dataset.go));
  $("games").querySelectorAll("[data-copy-game]").forEach(b => b.onclick = () => copyText(discordText(C.games.find(g => g.id === b.dataset.copyGame)), "Copied. Paste it in Discord."));
  $("games").querySelectorAll("[data-edit-game]").forEach(b => b.onclick = () => openGame(b.dataset.editGame));
}

/* Two-step delete: first press arms the button, second press within 4 s does it. */
function armDelete(btn, label, action) {
  btn.onclick = async () => {
    if (!btn.classList.contains("armed")) {
      btn.classList.add("armed"); btn.textContent = "Press again to delete";
      clearTimeout(btn._t); btn._t = setTimeout(() => { btn.classList.remove("armed"); btn.textContent = label; }, 4000);
      return;
    }
    clearTimeout(btn._t); btn.classList.remove("armed"); btn.textContent = label;
    await action();
  };
}
async function busy(btn, text, fn) {
  const old = btn.textContent; btn.disabled = true; btn.textContent = text;
  try { return await fn(); } finally { btn.disabled = false; btn.textContent = old; }
}

/* ---------- reports ----------
   All reports of a game live in the sheet's "story" cell, separated by a line of ---.
   A report may start with a line "by: <warband id>" naming who wrote it. */
function parseReports(story) {
  return String(story || "").split(/\r?\n\s*-{3,}\s*(?:\r?\n|$)/).map(t => t.trim()).filter(Boolean).map(t => {
    const m = t.match(/^by:\s*([a-z0-9-]+)\s*(?:\r?\n|$)/i);
    return m ? { by: m[1], text: t.slice(m[0].length).trim() } : { by: "", text: t };
  });
}
const joinReports = rs => rs.filter(r => r.text).map(r => (r.by ? `by: ${r.by}\n` : "") + r.text.replace(/^\s*-{3,}\s*$/gm, "- - -")).join("\n\n---\n\n");
function authorOptions(cur) {
  const ids = picked(); if (cur && !ids.includes(cur) && WB[cur]) ids.push(cur);
  return `<option value="">Written by…</option>` + ids.map(id => `<option value="${esc(id)}"${id === cur ? " selected" : ""}>${esc(WB[id].name)}</option>`).join("");
}
function addReport(r) {
  const div = document.createElement("div"); div.className = "rep";
  div.innerHTML = `<div class="rephead"><select aria-label="Who wrote this report">${authorOptions(r.by)}</select>
    <button class="btn small" type="button">Remove</button></div>
    <textarea maxlength="6000" aria-label="Report" placeholder="Turn by turn, deaths, heroics, wyrdstone found"></textarea>`;
  div.querySelector("textarea").value = r.text;
  div.querySelector("button").onclick = () => div.remove();
  $("g_reports").append(div);
}
function syncAuthors() { $("g_reports").querySelectorAll("select").forEach(sel => { sel.innerHTML = authorOptions(sel.value); }); }
const readReports = () => [...$("g_reports").querySelectorAll(".rep")].map(d => ({ by: d.querySelector("select").value, text: d.querySelector("textarea").value.trim() }));

/* ---------- game dialog ---------- */
let editingGame = null;
function openGame(gameId, distId) {
  if (!API) { toast("Logging games needs the campaign sheet (see backend/SETUP.md)."); return; }
  if (offline) { toast("The campaign sheet is not reachable. Reload to try again."); return; }
  if (API && !canEdit()) { openUnlock(() => openGame(gameId, distId)); return; }
  const g = gameId ? C.games.find(x => x.id === gameId) : null;
  editingGame = g;
  $("gameDlgTitle").textContent = g ? "Edit game" : "Log a game";
  $("g_district").innerHTML = [...D].sort((a, b) => a.name.localeCompare(b.name)).map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join("");
  $("g_wbs").innerHTML = C.warbands.map(w => `<label><input type="checkbox" value="${esc(w.id)}"> ${esc(w.name)} <span class="muted">(${esc(w.player)})</span></label>`).join("") || `<span class="muted">Add warbands first.</span>`;
  $("g_date").value = g ? g.date : new Date().toISOString().slice(0, 10);
  $("g_district").value = g ? g.district : (distId || selected);
  $("g_wbs").querySelectorAll("input").forEach(i => i.checked = !!g && g.warbands.includes(i.value));
  $("g_scenario").value = g ? g.scenario : "";
  $("g_result").value = g ? g.result : "";
  $("g_reports").textContent = "";
  const reps = g ? parseReports(g.story) : [];
  (reps.length ? reps : [{ by: "", text: "" }]).forEach(addReport);
  $("g_err").textContent = "";
  syncWinner(g ? g.winner : "");
  advise();
  $("g_delete").hidden = !(g && API);
  $("gameDlg").showModal();
}
const picked = () => [...$("g_wbs").querySelectorAll("input:checked")].map(i => i.value);
function syncWinner(keep) {
  const ids = picked(), cur = keep ?? $("g_winner").value;
  $("g_winner").innerHTML = `<option value="">Draw</option>` + ids.map(id => `<option value="${esc(id)}">${esc(WB[id].name)}</option>`).join("");
  $("g_winner").value = ids.includes(cur) ? cur : "";
}
function advise() {
  const dist = $("g_district").value, ids = picked(), el = $("g_advice");
  el.className = "advice full"; if (!ids.length || editingGame) { el.textContent = ""; return; }
  const notes = [];
  if (!ids.some(id => reachable(id).has(dist))) { notes.push(`None of these warbands can reach this district yet. Pick one next to where they have fought${HOUSE_START.length ? ", or next to " + HOUSE_START.map(id => DIST[id].name).join(" / ") : ", or a gate"}.`); el.classList.add("warn"); }
  const ctl = S.control[dist], fh = [...S.foothold[dist]];
  if (ctl && ids.includes(ctl)) { notes.push(`Play Scenario 9, Surprise Attack. ${WB[ctl].name} controls ${DIST[dist].name} and defends.`); if (!$("g_scenario").value) $("g_scenario").value = "Surprise Attack"; }
  else if (ids.filter(id => fh.includes(id)).length >= 2) { notes.push("Both sides hold a foothold here: play Scenario 1, Defend the Find."); if (!$("g_scenario").value) $("g_scenario").value = "Defend the Find"; }
  if (!HOUSE_START.length) ids.filter(id => S.stats[id].games === 0).forEach(id => { if (!DIST[dist].gate) { notes.push(`${WB[id].name} has not played yet and must start at a gate.`); el.classList.add("warn"); } });
  const toll = ids.filter(id => !S.foothold[dist].has(id) && DIST[dist].gate);
  if (toll.length) notes.push(`Gate toll: ${toll.map(id => WB[id].name).join(", ")} pay 5 gc unless they hold a foothold here.`);
  el.textContent = notes.join(" ");
}
$("g_wbs").addEventListener("change", () => { syncWinner(); syncAuthors(); advise(); });
$("g_addReport").onclick = () => { addReport({ by: "", text: "" }); $("g_reports").lastElementChild.querySelector("textarea").focus(); };
$("g_district").addEventListener("change", advise);
$("gameForm").addEventListener("submit", async e => {
  e.preventDefault();
  const ids = picked(), err = $("g_err"); err.textContent = "";
  if (!$("g_date").value) { err.textContent = "Pick the date the game was played."; return; }
  if (ids.length < 2) { err.textContent = "Tick at least two warbands."; return; }
  const scenario = $("g_scenario").value.trim(); if (!scenario) { err.textContent = "Name the scenario."; $("g_scenario").focus(); return; }
  const story = joinReports(readReports());
  if (story.length > 8000) { err.textContent = `The reports are too long together (${story.length} characters, the limit is 8000). Shorten one.`; return; }
  const g = { id: editingGame ? editingGame.id : "", date: $("g_date").value, warbands: ids, winner: $("g_winner").value, scenario, district: $("g_district").value,
    result: $("g_result").value.trim(), story, photos: [], discord: "" };
  try {
    const res = await busy($("g_submit"), "Saving…", () => apiSave("saveGame", g));
    setData(res); $("gameDlg").close();
    toast(editingGame ? "Changes saved." : "Game saved. The map and standings are updated.");
  } catch (x) { err.textContent = x.message; }
});
armDelete($("g_delete"), "Delete game", async () => {
  try { const res = await busy($("g_delete"), "Deleting…", () => apiSave("deleteGame", { id: editingGame.id })); setData(res); $("gameDlg").close(); toast("Game deleted."); }
  catch (x) { $("g_err").textContent = x.message; }
});

/* ---------- warband dialog ---------- */
let editingWb = null;
function tokenKey(w) { const t = TOKENS.find(t => (t.foothold && t.foothold === w.token_foothold) || (t.image && t.image === w.token_image)); return t ? t.key : ""; }
function showTokPreview() {
  const t = TOKENS.find(t => t.key === $("w_token").value) || {};
  const fake = { name: "preview", token_foothold: t.foothold || "", token_explored: t.explored || "", token_image: t.image || "" };
  $("w_tokpreview").innerHTML = t.key ? `${tokChip(fake, true)} foothold ${tokChip(fake)} explored` : `<span>No token: the map shows a plain frame.</span>`;
}
function openWarband(id) {
  if (!canEdit()) { openUnlock(() => openWarband(id)); return; }
  const w = id ? WB[id] : null; editingWb = w;
  $("wbDlgTitle").textContent = w ? "Edit warband" : "Add warband";
  $("w_name").value = w ? w.name : ""; $("w_faction").value = w ? w.faction : ""; $("w_player").value = w ? w.player : "";
  $("w_rating").value = w && w.rating ? w.rating : "";
  $("w_color").value = color(w ? w.color : "#c9503f");
  const used = new Set(C.warbands.filter(x => x !== w).map(tokenKey));
  $("w_token").innerHTML = `<option value="">No token</option>` + TOKENS.map(t => `<option value="${t.key}">${esc(t.label)}${used.has(t.key) ? " (taken)" : ""}</option>`).join("");
  $("w_token").value = w ? tokenKey(w) : (TOKENS.find(t => !used.has(t.key)) || {}).key || "";
  showTokPreview();
  $("w_err").textContent = ""; $("w_delete").hidden = !w;
  $("wbDlg").showModal();
}
$("w_token").addEventListener("change", showTokPreview);
$("wbForm").addEventListener("submit", async e => {
  e.preventDefault(); const err = $("w_err"); err.textContent = "";
  const name = $("w_name").value.trim(); if (!name) { err.textContent = "Give the warband a name."; $("w_name").focus(); return; }
  const t = TOKENS.find(t => t.key === $("w_token").value) || {};
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  const data = { id: editingWb ? editingWb.id : (WB[slug] ? "" : slug), name, faction: $("w_faction").value.trim(), player: $("w_player").value.trim(),
    color: $("w_color").value, rating: $("w_rating").value, roster: editingWb ? editingWb.roster || "" : "", token_foothold: t.foothold || "", token_explored: t.explored || "", token_image: t.image || "" };
  try { const res = await busy($("w_submit"), "Saving…", () => apiSave("saveWarband", data)); setData(res); $("wbDlg").close(); toast("Warband saved."); }
  catch (x) { err.textContent = x.message; }
});
armDelete($("w_delete"), "Delete warband", async () => {
  try { const res = await busy($("w_delete"), "Deleting…", () => apiSave("deleteWarband", { id: editingWb.id })); setData(res); $("wbDlg").close(); toast("Warband deleted."); }
  catch (x) { $("w_err").textContent = x.message; }
});

/* ---------- settings dialog ---------- */
function openSettings() {
  if (!canEdit()) { openUnlock(openSettings); return; }
  $("s_name").value = C.settings.name;
  $("s_start").innerHTML = [...D].sort((a, b) => (b.gate - a.gate) || a.name.localeCompare(b.name)).map(d =>
    `<label><input type="checkbox" value="${d.id}"${HOUSE_START.includes(d.id) ? " checked" : ""}> ${esc(d.name)}</label>`).join("");
  $("s_err").textContent = ""; $("setDlg").showModal();
}
$("setForm").addEventListener("submit", async e => {
  e.preventDefault(); const err = $("s_err"); err.textContent = "";
  const data = { name: $("s_name").value.trim(), discordChannelUrl: "", startDistricts: [...$("s_start").querySelectorAll("input:checked")].map(i => i.value) };
  try { const res = await busy($("s_submit"), "Saving…", () => apiSave("saveSettings", data)); setData(res); $("setDlg").close(); toast("Settings saved."); }
  catch (x) { err.textContent = x.message; }
});

/* ---------- unlock ---------- */
let afterUnlock = null;
function openUnlock(then) { afterUnlock = then || null; $("pw_in").value = ""; $("pw_err").textContent = ""; $("pwDlg").showModal(); $("pw_in").focus(); }
$("pwForm").addEventListener("submit", async e => {
  e.preventDefault(); const pw = $("pw_in").value; if (!pw) { $("pw_err").textContent = "Enter the group password."; return; }
  try {
    await busy($("pw_submit"), "Checking…", () => apiSave("check", {}, pw));
    setPassword(pw); $("pwDlg").close(); toast("Editing unlocked on this device.");
    const f = afterUnlock; afterUnlock = null; if (f) f();
  } catch (x) { $("pw_err").textContent = x.message; }
});
$("lockBtn").onclick = () => { if (password) { setPassword(""); toast("Editing locked."); } else openUnlock(); };
$("settingsBtn").onclick = openSettings;
$("addWbBtn").onclick = () => openWarband(null);
$("newGameBtn").onclick = () => openGame();
document.querySelectorAll("[data-close]").forEach(b => b.onclick = () => b.closest("dialog").close());

/* ---------- rosters ---------- */
/* A roster is plain text (see the help in the Edit roster dialog). Until a warband edits its roster
   on the site, the copy taken from the Miro board (data/rosters.js) is shown. */
const ROSTERS = window.ROSTERS || {};
const isText = r => typeof r === "string" && r.trim() && !/^https:\/\/\S+$/.test(r.trim());
const rosterOf = w => isText(w.roster) ? w.roster : (ROSTERS[w.id] || "");
const SECTIONS = { heroes: "Heroes", henchmen: "Henchmen", "hired swords": "Hired swords", log: "Log" };
const STATS = ["M", "WS", "BS", "S", "T", "W", "I", "A", "Ld", "Sv"];
function parseRoster(text) {
  const r = { info: [], groups: [], log: [] };
  let group = null, f = null;
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim();
    const sec = line.match(/^#+\s*(.+)$/);
    if (sec) { const k = sec[1].trim(); group = { title: SECTIONS[k.toLowerCase()] || k, log: k.toLowerCase() === "log", fighters: [] }; f = null; if (!group.log) r.groups.push(group); continue; }
    if (group && group.log) { r.log.push(line); continue; }
    if (!line) { f = null; continue; }
    const kv = line.match(/^([A-Za-z][A-Za-z ]{0,20}):\s*(.*)$/);
    if (!group) { if (kv) r.info.push([kv[1], kv[2]]); else r.info.push(["", line]); continue; }
    if (kv && f) { f.lines.push([kv[1], kv[2]]); continue; }
    const [name, type = ""] = line.split("|").map(x => x.trim());
    const cnt = type.match(/\s+x\s*(\d+)$/i);
    f = { name, type: cnt ? type.slice(0, cnt.index) : type, count: cnt ? cnt[1] : "", lines: [] };
    group.fighters.push(f);
  }
  r.groups = r.groups.filter(g => g.fighters.length);
  return r;
}
function profileHtml(v) {
  // tokens like M4, S4(5), A1(2), Sv5+, Sv5+/5+
  const vals = {};
  String(v).split(/[\s,]+/).forEach(t => { const m = t.match(/^(WS|BS|LD|SV|M|S|T|W|I|A)(\d.*)$/i); if (m) vals[STATS.find(k => k.toUpperCase() === m[1].toUpperCase())] = m[2]; });
  if (!STATS.some(k => vals[k])) return `<dd>${esc(v)}</dd>`;
  const cols = STATS.filter(k => k !== "Sv" || vals.Sv);
  return `<dd class="prof"><table><tr>${cols.map(k => `<th>${k}</th>`).join("")}</tr><tr>${cols.map(k => `<td>${esc(vals[k] || "–")}</td>`).join("")}</tr></table></dd>`;
}
function fighterHtml(f) {
  const rows = f.lines.map(([k, v]) => /^profile$/i.test(k) ? `<dt>Profile</dt>${profileHtml(v)}` : `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
  return `<li class="fighter"><div class="fname"><b>${esc(f.name)}</b>${f.type ? `<span>${esc(f.type)}${f.count ? ` ×${esc(f.count)}` : ""}</span>` : ""}</div>${rows ? `<dl>${rows}</dl>` : ""}</li>`;
}
function rosterHtml(w) {
  const text = rosterOf(w), r = parseRoster(text);
  const head = `<header class="rhead" style="--wb:${color(w.color)}">
      <div>${tokChip(w, true)}</div>
      <div class="rtitle"><h3>${esc(w.name)}</h3><p>${esc([w.faction, w.player].filter(Boolean).join(" · "))}${w.rating ? ` · rating ${esc(w.rating)}` : ""}</p></div>
      ${canEdit() ? `<button class="btn small" type="button" data-roster="${esc(w.id)}">Edit roster</button>` : ""}</header>`;
  if (!text.trim()) return `<article class="roster" id="roster-${esc(w.id)}">${head}<p class="hint">No roster yet.${canEdit() ? "" : " Unlock editing to add one."}</p></article>`;
  const info = r.info.length ? `<dl class="rinfo">${r.info.map(([k, v]) => k ? `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>` : `<dd class="wide">${esc(v)}</dd>`).join("")}</dl>` : "";
  const groups = r.groups.map(g => `<h4>${esc(g.title)}</h4><ul class="fighters">${g.fighters.map(fighterHtml).join("")}</ul>`).join("");
  const paras = r.log.join("\n").trim().split(/\n\s*\n/).filter(Boolean);
  const log = paras.length ? `<h4>Log</h4><div class="rlog">${paras.map(p => `<p>${esc(p)}</p>`).join("")}</div>` : "";
  const src = isText(w.roster) ? "" : `<p class="hint src">${esc((window.ROSTER_SOURCES || {})[w.id] || "Copied from the Miro board, 3 Dec 2026.")}</p>`;
  return `<article class="roster" id="roster-${esc(w.id)}">${head}${info}${groups}${log}${src}</article>`;
}
/* alphabetical, ignoring a leading "The" */
const nameKey = w => String(w.name || "").replace(/^the\s+/i, "");
const byName = list => [...list].sort((a, b) => nameKey(a).localeCompare(nameKey(b), undefined, { sensitivity: "base" }));
function renderRosters() {
  const pick = $("rosterPick").value;
  const list = byName(C.warbands).filter(w => !pick || w.id === pick);
  $("rosters").innerHTML = list.map(rosterHtml).join("") || `<p class="hint">No warbands yet.</p>`;
  $("rosters").querySelectorAll("[data-roster]").forEach(b => b.onclick = () => openRoster(b.dataset.roster));
}
let editingRoster = null;
function openRoster(id) {
  if (!canEdit()) { openUnlock(() => openRoster(id)); return; }
  const w = WB[id]; if (!w) return; editingRoster = w;
  $("rosterDlgTitle").textContent = `Roster: ${w.name}`;
  $("r_text").value = rosterOf(w); $("r_err").textContent = "";
  $("rosterDlg").showModal(); $("r_text").focus();
}
$("rosterForm").addEventListener("submit", async e => {
  e.preventDefault(); const err = $("r_err"); err.textContent = "";
  const w = editingRoster, text = $("r_text").value.replace(/\s+$/, "");
  if (text.length > 20000) { err.textContent = `That is ${text.length} characters; the limit is 20000.`; return; }
  const data = { ...w, roster: text };
  try {
    const res = await busy($("r_submit"), "Saving…", () => apiSave("saveWarband", data));
    const back = (res.warbands || []).find(x => x.id === w.id);
    if (text && back && back.roster !== text) { setData(res); err.textContent = "The sheet's script is an older version and did not keep the roster. Paste backend/Code.gs into Apps Script again and deploy a new version (see backend/SETUP.md)."; return; }
    setData(res); $("rosterDlg").close(); toast("Roster saved.");
  } catch (x) { err.textContent = x.message; }
});
$("rosterPick").onchange = renderRosters;

/* ---------- pages (tabs) ---------- */
const PAGES = ["campaign", "warbands", "house-rules", "weather"];
function showPage() {
  const h = decodeURIComponent(location.hash.slice(1));
  const page = PAGES.includes(h) ? h : "campaign";
  PAGES.forEach(p => { $("page-" + p).hidden = p !== page; });
  document.querySelectorAll("nav.tabs a").forEach(a => { if (a.dataset.page === page) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  if (PAGES.includes(h) || !h) window.scrollTo(0, 0);
  else { const el = document.getElementById(h); if (el) el.scrollIntoView(); }
}
window.addEventListener("hashchange", showPage);
$("rollWeather").onclick = () => {
  const a = 1 + Math.floor(Math.random() * 6), b = 1 + Math.floor(Math.random() * 6), n = a + b;
  const rows = [...document.querySelectorAll("#weatherList .wx")];
  const hit = rows.find(r => { const [lo, hi = lo] = r.dataset.roll.split("-").map(Number); return n >= lo && n <= hi; });
  rows.forEach(r => r.classList.toggle("hit", r === hit));
  const out = $("weatherRoll"); out.hidden = false;
  out.innerHTML = `Rolled <b>${a} + ${b} = ${n}</b>: ${esc(hit.querySelector("h3").textContent)}.`;
  hit.scrollIntoView({ block: "nearest", behavior: "smooth" });
};

/* ---------- render everything ---------- */
function renderLegend() {
  $("legend").innerHTML = `<span class="lead">District colour = who controls it:</span>` +
    C.warbands.map(w => `<span><i class="dot" style="background:${color(w.color)}"></i>${esc(w.name)}</span>`).join("") +
    `<span><i class="dot none"></i>Nobody (empty or contested)</span>`;
}
function renderHeader() {
  document.title = C.settings.name;
  $("campaignName").textContent = C.settings.name;
  const last = S.sorted[S.sorted.length - 1];
  $("campaignLine").textContent = `${C.games.length} games · ${C.warbands.length} warbands${last ? ` · last on ${fmtDate(last.date)}` : ""}`;
  $("houseRule").innerHTML = HOUSE_START.length
    ? `<b>House rule:</b> every warband starts at ${esc(HOUSE_START.map(id => DIST[id].name).join(" / "))} instead of a gate, so the rich districts come into reach sooner. A battle may be fought there, in a district a warband has already fought in, or in any district next to those.`
    : `We play the rules as written: each warband's first game is at a gate.`;
}
function fillSelect(sel, first, list = C.warbands) {
  const cur = sel.value;
  sel.innerHTML = `<option value="">${first}</option>` + list.map(w => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join("");
  sel.value = WB[cur] ? cur : "";
}
function renderAll() {
  fillSelect($("reachSel"), "everyone"); fillSelect($("filterWb"), "all warbands"); fillSelect($("rosterPick"), "all warbands", byName(C.warbands));
  reachFor = $("reachSel").value;
  renderHeader(); renderLegend(); drawMap(); renderDossier(); renderStandings(); renderMatrix(); renderGames(); renderRosters();
}
$("reachSel").onchange = () => { reachFor = $("reachSel").value; drawMap(); };
$("filterWb").onchange = renderGames;
document.querySelectorAll("#standings th[data-sort]").forEach(th => {
  th.tabIndex = 0;
  const go = () => { const k = th.dataset.sort; if (k === sortKey) sortDir = -sortDir; else { sortKey = k; sortDir = TEXT_COLS.includes(k) ? 1 : -1; } renderStandings(); };
  th.onclick = go; th.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } };
});

/* ---------- boot ---------- */
showPage();
setPassword(password);
if (!API) {
  setData(window.CAMPAIGN || {});
} else {
  banner("Loading the campaign…");
  setData(window.CAMPAIGN || {}); // show the last known copy straight away
  apiLoad().then(d => { setData(d); banner(""); })
    .catch(() => { offline = true; setPassword(password); banner("Could not reach the campaign sheet, so this is an older copy. Edits are off until it loads. Reload to try again.", true); });
}
