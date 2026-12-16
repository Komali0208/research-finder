// On the separate tracker site, <meta name="finder-url"> says where the finder lives.
const API = (document.querySelector('meta[name="finder-url"]')?.content || "").replace(/\/$/, "") + "/api/progress";
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const N = (v) => Number(v) || 0;
const fmtD = (d) => { const [y, m, dd] = (d || "").split("-").map(Number); return y ? new Date(y, m - 1, dd).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : d || ""; };
const fmtT = (t) => { const [h, m] = (t || "").split(":").map(Number); if (isNaN(h)) return t || ""; const d = new Date(); d.setHours(h, m || 0, 0, 0); return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); };
const bars = (list) => { const mx = Math.max(1, ...list.map((x) => N(x[1]))); return list.map(([k, v]) => `<div class="bar"><span class="small">${esc(k)}</span><i><span style="width:${(N(v) / mx) * 100}%"></span></i><b>${N(v)}</b></div>`).join(""); };

let cur = null;

function show(D) {
  $("#t").textContent = D.title;
  document.title = D.title;
  const ago = D.at ? Math.round((Date.now() - D.at) / 60000) : null;
  $("#sub").textContent =
    (ago == null ? "Not started yet" : ago < 2 ? "Updated just now" : ago < 60 ? `Updated ${ago} minutes ago` : ago < 1440 ? `Updated ${Math.round(ago / 60)} hours ago` : "Updated " + fmtD(D.updated)) +
    `. ${D.total} people found so far. This page updates by itself.`;
  $("#done").textContent = D.done;
  $("#meter").style.width = Math.min(100, (N(D.done) / Math.max(1, N(D.goal))) * 100) + "%";
  $("#goalT").textContent = `Goal: ${D.goal} interviews` + (D.goal > D.done ? `, ${D.goal - D.done} to go` : ", reached");
  const rr = D.contacted ? Math.round((D.replied / D.contacted) * 100) + "%" : "–";
  $("#kpis").innerHTML = [[D.scheduled, "Scheduled"], [D.contacted, "Contacted"], [rr, "Replied after contact"], [D.referrals, "From referrals"]]
    .map(([v, l]) => `<div><b>${esc(v)}</b><span>${l}</span></div>`).join("");
  $("#note").hidden = !D.note;
  $("#note").textContent = D.note || "";
  $("#pipe").innerHTML = bars(D.pipe);
  $("#up").innerHTML = D.upcoming.length
    ? D.upcoming.map((u) => `<li><b>${esc(fmtD(u.d))}${u.t ? ", " + esc(fmtT(u.t)) : ""}</b><span>${esc(u.who)}</span></li>`).join("")
    : `<li class="mute">None booked right now.</li>`;
  const past = D.past || [];
  $("#past").innerHTML = past.length
    ? past.map((u, i) => `<li><b>${u.d ? esc(fmtD(u.d)) + (u.t ? ", " + esc(fmtT(u.t)) : "") : "Date not recorded"}</b><span>${esc(u.who)}</span><span class="mute" style="margin-left:auto">#${D.done - i}</span></li>`).join("") +
      (D.pastMore ? `<li class="mute">and ${D.pastMore} earlier</li>` : "")
    : `<li class="mute">None yet.</li>`;
  const wm = Math.max(1, ...D.weeks.map((w) => N(w[1])));
  $("#wk").innerHTML = D.weeks.map(([, v]) => `<div><b>${N(v) || ""}</b><span style="height:${(N(v) / wm) * 85}%"></span></div>`).join("");
  $("#wkl").innerHTML = D.weeks.map(([k]) => `<span>${esc(k)}</span>`).join("");
  $("#src").innerHTML = D.sources.length ? bars(D.sources) : `<p class="mute">Nothing yet.</p>`;
  $("#mix").innerHTML = D.mix.map(([t, l]) => `<div><h2 style="font-size:17px">${esc(t)}</h2>${l.length && l.some((x) => x[1]) ? bars(l) : '<p class="mute">Nothing yet.</p>'}</div>`).join("");
}

async function pull() {
  try {
    const r = await fetch(API, { cache: "no-store" });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || r.statusText);
    cur = d;
    show(cur);
  } catch (e) {
    if (!cur) { $("#t").textContent = "Progress is not available right now"; $("#sub").textContent = e.message; }
  }
}
pull();
setInterval(() => { if (!document.hidden) pull(); }, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) pull(); });
