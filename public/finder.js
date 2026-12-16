import { STAGES, OUTCOMES, SOURCES, emptyDoc, merge, summarize, breakdowns, todayStr, parseDate } from "./shared.js";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
const N = (v) => Number(v) || 0;
const norm = (s) => String(s || "").trim().toLowerCase();
const fld = (f, n) => f.elements.namedItem(n);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

const COUNTRIES = [
  ["", "Any country", ""], ["United States", "United States", "103644278"], ["United Kingdom", "United Kingdom", "101165590"],
  ["India", "India", "102713980"], ["Canada", "Canada", "101174742"], ["Australia", "Australia", "101452733"],
  ["Germany", "Germany", "101282230"], ["France", "France", "105015875"], ["Netherlands", "Netherlands", "102890719"],
  ["Ireland", "Ireland", "104738515"], ["Singapore", "Singapore", "102454443"], ["United Arab Emirates", "United Arab Emirates", "104305776"],
];

// ---------- state ----------
let pw = localStorage.getItem("pf_pw") || "";
let doc = null;
let tab = "find";
let mixMode = "sample";
let saveTimer = null, saving = false, again = false, dirty = false;

// ---------- server ----------
async function api(method, body) {
  const r = await fetch("/api/data", {
    method,
    headers: { Authorization: "Bearer " + pw, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) throw Object.assign(new Error(j.error || "Wrong password"), { auth: true });
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

function cacheLocal() {
  try { localStorage.setItem("pf_doc", JSON.stringify(doc)); } catch {}
}

function changed() {
  dirty = true;
  cacheLocal();
  render();
  status("Saving…");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(push, 500);
}

async function push() {
  if (saving) { again = true; return; }
  saving = true;
  try {
    const res = await api("PUT", doc);
    dirty = false;
    doc = merge(doc, res);
    doc.v = res.v;
    cacheLocal();
    render();
    status("Saved");
  } catch (e) {
    if (e.auth) return signOut("Your password changed. Sign in again.");
    status("Not saved yet: " + e.message + ". Retrying…", true);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(push, 8000);
  } finally {
    saving = false;
    if (again) { again = false; push(); }
  }
}

async function pull() {
  if (dirty || saving || document.hidden || !doc) return;
  try {
    const res = await api("GET");
    if ((res.v || 0) !== (doc.v || 0)) {
      doc = merge(doc, res);
      doc.v = res.v;
      cacheLocal();
      render();
    }
  } catch (e) {
    if (e.auth) signOut("Your password changed. Sign in again.");
  }
}

let statusTimer;
function status(msg, bad = false) {
  const el = $("#status");
  el.textContent = msg;
  el.className = "status show" + (bad ? " bad" : "");
  clearTimeout(statusTimer);
  if (!bad && msg !== "Saving…") statusTimer = setTimeout(() => (el.className = "status"), 1600);
}

// ---------- login ----------
async function start() {
  const cached = localStorage.getItem("pf_doc");
  if (!pw) return showLogin();
  try {
    const res = await api("GET");
    doc = cached ? merge(JSON.parse(cached), res) : res;
    doc.v = res.v;
    // If this device had edits that never reached the server, send them now.
    if (cached && JSON.stringify(merge(res, JSON.parse(cached)).people) !== JSON.stringify(res.people)) changed();
    showApp();
  } catch (e) {
    if (e.auth || !cached) return showLogin(e.message);
    doc = JSON.parse(cached);
    showApp();
    status("Offline: showing the copy saved on this device", true);
  }
}

function showLogin(err = "") {
  $("#app").hidden = true;
  $("#login").hidden = false;
  $("#loginErr").textContent = err;
  $("#pw").focus();
}

function showApp() {
  $("#login").hidden = true;
  $("#app").hidden = false;
  fillSettingsForm();
  render();
}

function signOut(msg = "") {
  localStorage.removeItem("pf_pw");
  localStorage.removeItem("pf_doc");
  pw = "";
  doc = null;
  showLogin(msg);
}

$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  pw = $("#pw").value.trim();
  $("#loginErr").textContent = "Checking…";
  try {
    const res = await api("GET");
    localStorage.setItem("pf_pw", pw);
    doc = res;
    $("#pw").value = "";
    showApp();
  } catch (err) {
    $("#loginErr").textContent = err.message;
  }
});

// ---------- rendering ----------
function render() {
  if (!doc) return;
  const S = doc.settings;
  $("#title").textContent = S.title;
  $("#topic").textContent = S.topic;
  document.title = "Participant finder: " + S.title;
  const sum = summarize(doc);
  const p = sum.pipe;
  $("#kpis").innerHTML =
    [[p[0][1], "Found in total"], [p[1][1], "Reached contacted"], [p[2][1], "Reached replied"], [p[3][1], "Reached scheduled"], [p[4][1], "Reached interviewed"]]
      .map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join("") +
    `<div class="goal"><b>${sum.done}/${sum.goal}</b><span>Interview goal</span></div>`;
  fillLists();
  if (tab === "find") renderFind();
  if (tab === "tracker") renderTracker();
  if (tab === "referrals") renderReferrals();
  if (tab === "mix") renderMix();
}

function fillLists() {
  const uniq = (k) => [...new Set(doc.people.map((p) => String(p[k] || "").trim()).filter(Boolean))].sort();
  $("#roleList").innerHTML = [...new Set([...doc.settings.titles, ...uniq("role")])].map((v) => `<option value="${esc(v)}">`).join("");
  $("#industryList").innerHTML = [...new Set([...doc.settings.keywords, ...uniq("industry")])].map((v) => `<option value="${esc(v)}">`).join("");
  $("#peopleList").innerHTML = uniq("name").map((v) => `<option value="${esc(v)}">`).join("");
}

// ----- Find people -----
const quote = (s) => (/[\s-]/.test(s) ? `"${s}"` : s);
const group = (arr) => (arr.length > 1 ? `(${arr.map(quote).join(" OR ")})` : arr.length ? quote(arr[0]) : "");

function searches() {
  const S = doc.settings;
  const titles = S.selTitles.filter((t) => S.titles.includes(t));
  const kws = S.selKeywords.filter((t) => S.keywords.includes(t));
  const topics = S.selTopics.filter((t) => S.topics.includes(t));
  const excl = String(S.exclude || "").split(",").map((s) => s.trim()).filter(Boolean);
  const country = COUNTRIES.find((c) => c[0] === S.country) || COUNTRIES[0];

  const liPeople = [group(titles), group(kws)].filter(Boolean).join(" AND ") + excl.map((w) => ` NOT ${quote(w)}`).join("");
  const liPosts = [group(topics), group(titles)].filter(Boolean).join(" AND ");
  const gPeople = ["site:linkedin.com/in", group(titles), group(kws), country[0] ? quote(country[0]) : "", ...excl.map((w) => "-" + quote(w))].filter(Boolean).join(" ");
  const gPosts = ["(site:linkedin.com/posts OR site:linkedin.com/pulse)", group(topics), group(titles)].filter(Boolean).join(" ");
  const geo = country[2] ? `&geoUrn=${encodeURIComponent(JSON.stringify([country[2]]))}` : "";
  const g = (q) => "https://www.google.com/search?q=" + encodeURIComponent(q);

  return [
    { h: "LinkedIn people search", d: "Profiles whose headline or job matches." + (geo ? " Country filter is applied." : ""), q: liPeople,
      url: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(liPeople)}${geo}&origin=FACETED_SEARCH` },
    { h: "LinkedIn posts", d: "Recent posts on your topic by people in these roles. Good for warm first messages.", q: liPosts,
      url: `https://www.linkedin.com/search/results/content/?keywords=${encodeURIComponent(liPosts)}&sortBy=%22date_posted%22&origin=FACETED_SEARCH` },
    { h: "Google: LinkedIn profiles", d: "Finds public profiles, including ones outside your network.", q: gPeople, url: g(gPeople) },
    { h: "Google: LinkedIn posts and articles", d: "Older posts and articles on your topic.", q: gPosts, url: g(gPosts) },
  ];
}

function renderChips(kind) {
  const S = doc.settings;
  const all = S[kind], sel = S["sel" + kind[0].toUpperCase() + kind.slice(1)];
  $(`[data-chips="${kind}"]`).innerHTML = all.map((t, i) => {
    const on = sel.includes(t);
    return `<span class="chip${on ? " on" : ""}"><button type="button" class="t" data-i="${i}" aria-pressed="${on}">${esc(t)}</button><button type="button" class="x" data-x="${i}" aria-label="Remove ${esc(t)}">×</button></span>`;
  }).join("");
}

function renderFind() {
  ["titles", "keywords", "topics"].forEach(renderChips);
  const S = doc.settings;
  const c = $("#country");
  if (!c.options.length) c.innerHTML = COUNTRIES.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("");
  if (document.activeElement !== c) c.value = S.country || "";
  if (document.activeElement !== $("#exclude")) $("#exclude").value = S.exclude || "";
  $("#searches").innerHTML = searches().map((s) => `<div class="search"><h3>${esc(s.h)}</h3><p class="small mute" style="margin:0">${esc(s.d)}</p>
    <pre>${esc(s.q || "Pick at least one word on the left.")}</pre>
    <div class="acts"><a class="btn dark" href="${esc(s.url)}" target="_blank" rel="noopener">Open ↗</a><button class="btn" data-copy="${esc(s.q)}">Copy words</button></div></div>`).join("");
}

for (const kind of ["titles", "keywords", "topics"]) {
  const selKey = "sel" + kind[0].toUpperCase() + kind.slice(1);
  $(`[data-chips="${kind}"]`).addEventListener("click", (e) => {
    const S = doc.settings;
    const t = e.target.closest("button");
    if (!t) return;
    if (t.dataset.x != null) {
      const v = S[kind][t.dataset.x];
      S[kind] = S[kind].filter((x) => x !== v);
      S[selKey] = S[selKey].filter((x) => x !== v);
    } else {
      const v = S[kind][t.dataset.i];
      S[selKey] = S[selKey].includes(v) ? S[selKey].filter((x) => x !== v) : [...S[selKey], v];
    }
    touchSettings();
  });
  $(`[data-add="${kind}"]`).addEventListener("submit", (e) => {
    e.preventDefault();
    const inp = $("input", e.target);
    const v = inp.value.trim();
    if (!v) return;
    const S = doc.settings;
    if (!S[kind].some((x) => norm(x) === norm(v))) S[kind] = [...S[kind], v];
    const real = S[kind].find((x) => norm(x) === norm(v));
    if (!S[selKey].includes(real)) S[selKey] = [...S[selKey], real];
    inp.value = "";
    touchSettings();
  });
}
$("#country").addEventListener("change", (e) => { doc.settings.country = e.target.value; touchSettings(); });
$("#exclude").addEventListener("input", (e) => { doc.settings.exclude = e.target.value; touchSettings(); });
$("#searches").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-copy]");
  if (!b) return;
  await navigator.clipboard.writeText(b.dataset.copy).catch(() => {});
  status("Copied");
});

function touchSettings() {
  doc.settings.u = Date.now();
  changed();
}

// Quick add
const sourceOpts = (sel) => SOURCES.map((s) => `<option${s === sel ? " selected" : ""}>${esc(s)}</option>`).join("");
$('#quickAdd select[name="source"]').innerHTML = sourceOpts("LinkedIn search");

function findDuplicate(name, url, exceptId) {
  const n = norm(name), u = norm(url).replace(/\/+$/, "").replace(/^https?:\/\/(www\.)?/, "");
  return doc.people.find((p) => p.id !== exceptId && ((u && norm(p.url).replace(/\/+$/, "").replace(/^https?:\/\/(www\.)?/, "") === u) || (n && norm(p.name) === n)));
}

$("#quickAdd").addEventListener("input", (e) => {
  if (!["name", "url"].includes(e.target.name)) return;
  const f = e.currentTarget;
  const d = findDuplicate(fld(f, "name").value, fld(f, "url").value);
  $("#dupWarn").textContent = d ? `Already in your tracker: ${d.name} (${STAGES[N(d.stage)]}).` : "";
});

$("#quickAdd").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const data = Object.fromEntries(new FormData(f));
  const d = findDuplicate(data.name, data.url);
  if (d && !confirm(`${d.name} is already in your tracker. Add again anyway?`)) return;
  addPerson(data);
  f.reset();
  fld(f, "source").value = data.source;
  $("#dupWarn").textContent = `Added ${data.name}.`;
  fld(f, "name").focus();
});

function addPerson(data) {
  const now = Date.now();
  const p = {
    id: uid(), u: now, createdAt: now, name: "", url: "", role: "", company: "", industry: "", years: "", location: "",
    source: "LinkedIn search", referredBy: "", stage: 0, outcome: "", contactedOn: "", repliedOn: "", date: "", time: "",
    interviewedOn: "", askedReferral: false, notes: "", ...data,
  };
  p.stage = N(p.stage);
  if (p.referredBy && !data.source) p.source = "Referral";
  doc.people.push(p);
  changed();
  return p;
}

// ----- Tracker -----
const daysAgo = (s) => { const d = parseDate(s); return d ? Math.floor((Date.now() - d.getTime()) / 864e5) : null; };
const ago = (n) => (n == null ? "" : n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`);
const fmtD = (s) => { const d = parseDate(s); return d ? d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : ""; };
const needsFollowUp = (p) => !p.outcome && N(p.stage) === 1 && daysAgo(p.contactedOn) >= 5;

const FILTERS = [["all", "Everyone"], ["active", "Still active"], ["follow", "Needs a follow-up"], ...STAGES.map((s, i) => [String(i), "Stage: " + s]), ["closed", "Declined or dropped"]];
$("#fStage").innerHTML = FILTERS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("");
$("#fStage").addEventListener("change", renderTracker);
$("#q").addEventListener("input", renderTracker);

function lastStep(p) {
  const s = N(p.stage);
  if (p.outcome) return OUTCOMES[p.outcome];
  if (s >= 4) return "Interviewed " + ago(daysAgo(p.interviewedOn));
  if (s === 3) return "Booked";
  if (s === 2) return "Replied " + ago(daysAgo(p.repliedOn));
  if (s === 1) return "Contacted " + ago(daysAgo(p.contactedOn));
  return "Added " + ago(Math.floor((Date.now() - (p.createdAt || Date.now())) / 864e5));
}

function renderTracker() {
  const q = norm($("#q").value);
  const f = $("#fStage").value;
  let list = doc.people.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  if (q) list = list.filter((p) => [p.name, p.company, p.role, p.industry, p.notes, p.referredBy].some((v) => norm(v).includes(q)));
  if (f === "active") list = list.filter((p) => !p.outcome);
  else if (f === "follow") list = list.filter(needsFollowUp);
  else if (f === "closed") list = list.filter((p) => p.outcome);
  else if (f !== "all") list = list.filter((p) => String(N(p.stage)) === f);

  $("#rows").innerHTML = list.length ? list.map((p) => {
    const url = safeUrl(p.url);
    const name = url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(p.name)}</a>` : esc(p.name);
    const sub = [p.role, p.company].filter(Boolean).join(" · ");
    const iv = p.date && N(p.stage) >= 3 ? `${esc(fmtD(p.date))}${p.time ? ", " + esc(p.time) : ""}` : "";
    return `<tr data-id="${esc(p.id)}" class="${p.outcome ? "closed" : ""}">
      <td class="who"><b>${name}${needsFollowUp(p) ? '<span class="tag">Follow up</span>' : ""}</b><span>${esc(sub)}</span></td>
      <td class="small">${esc(p.source)}${p.referredBy ? `<br><span class="mute">via ${esc(p.referredBy)}</span>` : ""}</td>
      <td><select data-stage aria-label="Stage for ${esc(p.name)}">${STAGES.map((s, i) => `<option value="${i}"${i === N(p.stage) ? " selected" : ""}>${s}</option>`).join("")}</select>
        ${p.outcome ? `<span class="tag grey">${esc(OUTCOMES[p.outcome])}</span>` : ""}</td>
      <td class="small">${iv}</td>
      <td class="small mute">${esc(lastStep(p))}</td>
      <td><button class="btn small" data-edit>Edit</button></td></tr>`;
  }).join("") : `<tr><td colspan="6"><div class="empty">${doc.people.length ? "Nobody matches." : "Nobody yet. Log people from the Find people tab, or import a CSV."}</div></td></tr>`;
  $("#count").textContent = `Showing ${list.length} of ${doc.people.length}.`;
}

function setStage(p, s) {
  const t = todayStr();
  p.stage = s;
  if (s >= 1 && !p.contactedOn) p.contactedOn = t;
  if (s >= 2 && !p.repliedOn) p.repliedOn = t;
  if (s >= 4 && !p.interviewedOn) p.interviewedOn = p.date && p.date <= t ? p.date : t;
  if (s < 4) p.interviewedOn = "";
  p.u = Date.now();
}

$("#rows").addEventListener("change", (e) => {
  if (!e.target.matches("[data-stage]")) return;
  const p = doc.people.find((x) => x.id === e.target.closest("tr").dataset.id);
  const s = N(e.target.value);
  setStage(p, s);
  changed();
  if (s === 3 && !p.date) openEdit(p, "date");
});
$("#rows").addEventListener("click", (e) => {
  if (!e.target.matches("[data-edit]")) return;
  openEdit(doc.people.find((x) => x.id === e.target.closest("tr").dataset.id));
});
$("#newPerson").addEventListener("click", () => openEdit(null));

// ----- Edit dialog -----
const ef = $("#editForm");
fld(ef, "source").innerHTML = sourceOpts();
fld(ef, "stage").innerHTML = STAGES.map((s, i) => `<option value="${i}">${s}</option>`).join("");
fld(ef, "outcome").innerHTML = Object.entries(OUTCOMES).map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
let editing = null;

function openEdit(p, focus, preset = {}) {
  editing = p;
  const v = p || { name: "", stage: 0, source: "LinkedIn search", outcome: "", ...preset };
  $("#editTitle").textContent = p ? p.name : "Add a person";
  $("#delBtn").hidden = !p;
  for (const el of ef.elements) {
    if (!el.name) continue;
    if (el.type === "checkbox") el.checked = !!v[el.name];
    else el.value = v[el.name] ?? "";
  }
  $("#edit").showModal();
  fld(ef, focus || "name").focus();
}

$("#edit").addEventListener("close", () => {
  const act = $("#edit").returnValue;
  $("#edit").returnValue = "";
  if (act === "delete" && editing) {
    if (!confirm(`Delete ${editing.name}? This cannot be undone.`)) return;
    doc.people = doc.people.filter((x) => x !== editing);
    doc.deleted[editing.id] = Date.now();
    changed();
    return;
  }
  if (act !== "save") return;
  const data = {};
  for (const el of ef.elements) {
    if (!el.name) continue;
    data[el.name] = el.type === "checkbox" ? el.checked : el.value.trim();
  }
  data.stage = N(data.stage);
  if (editing) {
    const stageChanged = data.stage !== N(editing.stage);
    Object.assign(editing, data);
    if (stageChanged) setStage(editing, data.stage);
    editing.u = Date.now();
    changed();
  } else {
    const p = addPerson(data);
    if (p.stage) setStage(p, p.stage);
  }
});

// ----- CSV -----
const CSV_COLS = ["name", "url", "role", "company", "industry", "years", "location", "source", "referredBy", "stage", "outcome", "contactedOn", "repliedOn", "date", "time", "interviewedOn", "askedReferral", "notes"];
const csvCell = (v) => {
  let s = String(v ?? "");
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$("#exportCsv").addEventListener("click", () => {
  const rows = [CSV_COLS, ...doc.people.map((p) => CSV_COLS.map((k) => (k === "stage" ? STAGES[N(p.stage)] : k === "outcome" ? (p.outcome ? OUTCOMES[p.outcome] : "") : p[k])))];
  download(`participants-${todayStr()}.csv`, "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n"), "text/csv");
});

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  text = text.replace(/^﻿/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}
const ALIASES = {
  name: ["name", "fullname", "participant", "person"], url: ["url", "link", "linkedin", "profile", "profilelink", "linkedinurl", "profileurl"],
  role: ["role", "title", "jobtitle", "position"], company: ["company", "employer", "organisation", "organization"], industry: ["industry", "sector"],
  years: ["years", "yearsinsales", "experience", "yearsofexperience"], location: ["location", "country", "city"], source: ["source", "foundthrough", "channel"],
  referredBy: ["referredby", "referrer", "referral", "referredfrom"], stage: ["stage", "status", "pipeline"], outcome: ["outcome", "result"],
  contactedOn: ["contactedon", "contacted", "datecontacted"], repliedOn: ["repliedon", "replied", "datereplied"], date: ["date", "interviewdate", "scheduledfor", "scheduled"],
  time: ["time", "interviewtime"], interviewedOn: ["interviewedon", "interviewed", "dateinterviewed"], askedReferral: ["askedreferral", "askedforreferrals"], notes: ["notes", "note", "comments", "comment"],
};
const toISO = (s) => {
  s = String(s || "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  return s && !isNaN(d) ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "";
};
$("#importCsv").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const rows = parseCsv(await file.text());
  if (rows.length < 2) return alert("That file has no rows.");
  const head = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const col = {};
  for (const [k, names] of Object.entries(ALIASES)) { const i = head.findIndex((h) => names.includes(h)); if (i >= 0) col[k] = i; }
  if (col.name == null) return alert('Could not find a "Name" column. The first row should be column names.');
  let added = 0, skipped = 0;
  for (const r of rows.slice(1)) {
    const g = (k) => (col[k] == null ? "" : String(r[col[k]] ?? "").trim().replace(/^'(?=[=+\-@])/, ""));
    if (!g("name")) continue;
    if (findDuplicate(g("name"), g("url"))) { skipped++; continue; }
    const st = norm(g("stage"));
    let stage = STAGES.findIndex((s) => st.startsWith(s.toLowerCase()));
    if (stage < 0) stage = /interview(ed)? done|complete/.test(st) ? 4 : /book/.test(st) ? 3 : 0;
    const oc = norm(g("outcome") || g("stage"));
    const outcome = /declin|not interest/.test(oc) ? "declined" : /no (reply|response)|ghost/.test(oc) ? "no-reply" : /not eligible|ineligible/.test(oc) ? "not-eligible" : "";
    const src = SOURCES.find((s) => norm(s) === norm(g("source"))) || g("source") || (g("referredBy") ? "Referral" : "Other");
    const p = {
      id: uid(), u: Date.now(), createdAt: Date.now(), name: g("name"), url: g("url"), role: g("role"), company: g("company"), industry: g("industry"),
      years: g("years").replace(/[^\d.]/g, ""), location: g("location"), source: src, referredBy: g("referredBy"), stage, outcome,
      contactedOn: toISO(g("contactedOn")), repliedOn: toISO(g("repliedOn")), date: toISO(g("date")), time: g("time"), interviewedOn: toISO(g("interviewedOn")),
      askedReferral: /^(y|yes|true|1)$/i.test(g("askedReferral")), notes: g("notes"),
    };
    if (stage >= 1 && !p.contactedOn) p.contactedOn = todayStr();
    if (stage >= 2 && !p.repliedOn) p.repliedOn = p.contactedOn;
    if (stage >= 4 && !p.interviewedOn) p.interviewedOn = p.date || todayStr();
    doc.people.push(p);
    added++;
  }
  changed();
  alert(`Imported ${added} ${added === 1 ? "person" : "people"}.` + (skipped ? ` Skipped ${skipped} already in the tracker.` : ""));
});

// ----- Referrals -----
function renderReferrals() {
  const refCount = (name) => doc.people.filter((p) => norm(p.referredBy) === norm(name)).length;
  const ask = doc.people.filter((p) => N(p.stage) >= 2 && p.outcome !== "not-eligible").sort((a, b) => N(b.stage) - N(a.stage));
  $("#askList").innerHTML = ask.length ? ask.map((p) => `<li data-id="${esc(p.id)}">
      <label class="check"><input type="checkbox" data-asked${p.askedReferral ? " checked" : ""}> Asked</label>
      <div class="grow"><b>${esc(p.name)}</b><span>${esc(STAGES[N(p.stage)])}${refCount(p.name) ? ` · brought ${refCount(p.name)}` : ""}</span></div>
      <button class="btn small" data-addref>Add referral</button></li>`).join("")
    : `<li class="mute">Nobody has replied yet.</li>`;

  const refs = doc.people.filter((p) => p.source === "Referral" || p.referredBy);
  const groups = new Map();
  for (const p of refs) {
    const k = p.referredBy || "Not recorded";
    groups.set(k, [...(groups.get(k) || []), p]);
  }
  $("#refList").innerHTML = refs.length
    ? `<p class="mute">${refs.length} of ${doc.people.length} people came through a referral.</p>` +
      [...groups.entries()].sort((a, b) => b[1].length - a[1].length).map(([k, list]) => `<div class="refGroup"><b>${esc(k)}</b> <span class="mute small">referred ${list.length}</span>
        <ul>${list.map((p) => `<li>${esc(p.name)} <span class="mute small">${esc(STAGES[N(p.stage)])}${p.outcome ? ", " + esc(OUTCOMES[p.outcome]) : ""}</span></li>`).join("")}</ul></div>`).join("")
    : `<div class="empty">No referrals yet. After a good interview, ask if they know one or two others who might take part.</div>`;
}
$("#askList").addEventListener("change", (e) => {
  if (!e.target.matches("[data-asked]")) return;
  const p = doc.people.find((x) => x.id === e.target.closest("li").dataset.id);
  p.askedReferral = e.target.checked;
  p.u = Date.now();
  changed();
});
$("#askList").addEventListener("click", (e) => {
  if (!e.target.matches("[data-addref]")) return;
  const p = doc.people.find((x) => x.id === e.target.closest("li").dataset.id);
  openEdit(null, "name", { source: "Referral", referredBy: p.name, industry: p.industry });
});

// ----- Sample mix -----
const bars = (list) => {
  const mx = Math.max(1, ...list.map((x) => N(x[1])));
  return list.map(([k, v]) => `<div class="bar"><span class="small">${esc(k)}</span><i><span style="width:${(N(v) / mx) * 100}%"></span></i><b>${N(v)}</b></div>`).join("");
};
function renderMix() {
  const list = mixMode === "all" ? doc.people : doc.people.filter((p) => N(p.stage) >= 3 && p.outcome !== "declined" && p.outcome !== "not-eligible");
  const extra = [
    ["Found through", [...list.reduce((m, p) => m.set(p.source || "Other", (m.get(p.source || "Other") || 0) + 1), new Map())].sort((a, b) => b[1] - a[1])],
    ["Location", [...list.reduce((m, p) => (p.location ? m.set(p.location, (m.get(p.location) || 0) + 1) : m), new Map())].sort((a, b) => b[1] - a[1]).slice(0, 10)],
  ];
  $("#mix").innerHTML = `<p class="mute" style="grid-column:1/-1;margin:0">${list.length} ${list.length === 1 ? "person" : "people"} counted.</p>` +
    [...breakdowns(list), ...extra].map(([t, l]) => `<div><h3>${esc(t)}</h3>${l.some((x) => x[1]) ? bars(l) : '<p class="mute">Nothing yet.</p>'}</div>`).join("");
}
$$("[data-mix]").forEach((b) => b.addEventListener("click", () => {
  mixMode = b.dataset.mix;
  $$("[data-mix]").forEach((x) => x.setAttribute("aria-pressed", x === b));
  renderMix();
}));

// ----- Settings -----
const pubUrl = () => location.origin + "/progress";
function fillSettingsForm() {
  const f = $("#settingsForm"), S = doc.settings;
  fld(f, "title").value = S.title; fld(f, "topic").value = S.topic; fld(f, "goal").value = S.goal; fld(f, "note").value = S.note || "";
  $("#pubLink").href = pubUrl();
  $("#pubLink").textContent = pubUrl();
}
$("#settingsForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target, S = doc.settings;
  S.title = fld(f, "title").value.trim() || "My research study";
  S.topic = fld(f, "topic").value.trim();
  S.goal = Math.max(1, N(fld(f, "goal").value) || 20);
  S.note = fld(f, "note").value.trim();
  touchSettings();
  $("#setMsg").textContent = "Saved.";
  setTimeout(() => ($("#setMsg").textContent = ""), 2000);
});
$("#copyPub").addEventListener("click", async () => { await navigator.clipboard.writeText(pubUrl()).catch(() => {}); status("Link copied"); });
$("#exportJson").addEventListener("click", () => download(`participant-finder-backup-${todayStr()}.json`, JSON.stringify(doc, null, 2), "application/json"));
$("#importJson").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.people)) throw new Error("not a backup file");
    const before = doc.people.length;
    doc = merge(doc, { ...data, deleted: {} });
    fillSettingsForm();
    changed();
    alert(`Restored. ${doc.people.length - before} people added.`);
  } catch (err) {
    alert("Could not read that file: " + err.message);
  }
});
$("#signOut").addEventListener("click", () => { if (confirm("Sign out on this device?")) signOut(); });

// ---------- tabs ----------
$$(".tabs button").forEach((b) => b.addEventListener("click", () => {
  tab = b.dataset.tab;
  $$(".tabs button").forEach((x) => x.setAttribute("aria-selected", x === b));
  $$("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== tab));
  if (tab === "settings") fillSettingsForm();
  history.replaceState(null, "", "#" + tab);
  render();
}));
const openHashTab = () => {
  const t = $(`.tabs [data-tab="${CSS.escape(location.hash.slice(1))}"]`);
  if (t && t.dataset.tab !== tab) t.click();
};
openHashTab();
window.addEventListener("hashchange", openHashTab);

setInterval(pull, 30000);
document.addEventListener("visibilitychange", pull);
window.addEventListener("beforeunload", (e) => { if (dirty) e.preventDefault(); });

start();
