// Shared by the browser pages and the server functions (api/*.js import this file).
// Keep it dependency-free.

export const STAGES = ["Found", "Contacted", "Replied", "Scheduled", "Interviewed"];
export const OUTCOMES = { "": "Active", "declined": "Declined", "no-reply": "No reply", "not-eligible": "Not eligible" };
export const SOURCES = ["LinkedIn search", "LinkedIn post", "Google", "Referral", "Community / Slack", "Other"];
export const YEAR_BUCKETS = ["Under 2", "2 to 5", "6 to 10", "Over 10"];

export function yearBucket(y) {
  if (y === "" || y == null || isNaN(Number(y))) return "";
  const n = Number(y);
  return n < 2 ? YEAR_BUCKETS[0] : n <= 5 ? YEAR_BUCKETS[1] : n <= 10 ? YEAR_BUCKETS[2] : YEAR_BUCKETS[3];
}

export function emptyDoc() {
  return {
    v: 0,
    savedAt: 0,
    settings: {
      u: 0,
      title: "My research study",
      topic: "Build searches, log who you find, and follow each person to an interview.",
      goal: 20,
      note: "",
      titles: ["account executive", "SDR", "BDR", "sales development representative", "business development representative", "account manager", "enterprise account executive", "key account manager", "sales manager", "head of sales"],
      selTitles: ["account executive", "SDR", "BDR", "account manager"],
      keywords: ["SaaS", "B2B", "software", "fintech", "cybersecurity", "enterprise"],
      selKeywords: ["B2B"],
      topics: ["quota", "pressure", "burnout", "mental health", "stress"],
      selTopics: ["pressure"],
      country: "",
      exclude: "intern, student, recruiter",
    },
    people: [],
    deleted: {},
  };
}

// Combine two copies of the data. Each person carries `u` (last edit time);
// the newer edit wins. Deleted people are remembered in `deleted` so they stay gone.
export function merge(a, b) {
  if (!a) return b;
  if (!b) return a;
  const deleted = { ...(a.deleted || {}) };
  for (const [id, t] of Object.entries(b.deleted || {})) deleted[id] = Math.max(deleted[id] || 0, t);
  const byId = new Map();
  for (const p of [...(a.people || []), ...(b.people || [])]) {
    const q = byId.get(p.id);
    if (!q || (p.u || 0) > (q.u || 0)) byId.set(p.id, p);
  }
  const people = [...byId.values()].filter((p) => !(deleted[p.id] >= (p.u || 0)));
  const sa = a.settings || {}, sb = b.settings || {};
  const settings = { ...emptyDoc().settings, ...((sb.u || 0) > (sa.u || 0) ? sb : sa) };
  return {
    v: Math.max(a.v || 0, b.v || 0),
    savedAt: Math.max(a.savedAt || 0, b.savedAt || 0),
    settings,
    people,
    deleted,
  };
}

export const pad = (n) => String(n).padStart(2, "0");
export const dateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => dateStr(new Date());
export const parseDate = (s) => {
  const [y, m, d] = String(s || "").split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
};
const monday = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
};

// Counts values ignoring case and extra spaces ("SDR" and "sdr " count together),
// and shows each under the spelling first seen.
const countBy = (list, key) => {
  const m = new Map();
  for (const p of list) {
    const label = String(key(p) || "").trim().replace(/\s+/g, " ");
    if (!label) continue;
    const k = label.toLowerCase();
    const cur = m.get(k) || [label, 0];
    cur[1]++;
    m.set(k, cur);
  }
  return [...m.values()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
};

export function breakdowns(list) {
  const years = YEAR_BUCKETS.map((b) => [b, list.filter((p) => yearBucket(p.years) === b).length]);
  return [
    ["Role", countBy(list, (p) => p.role).slice(0, 10)],
    ["Years in sales", years],
    ["Industry", countBy(list, (p) => p.industry).slice(0, 10)],
  ];
}

// The totals-only summary used by the public progress page. No names leave the server.
export function summarize(doc, now = new Date()) {
  const P = doc.people || [];
  const S = doc.settings || emptyDoc().settings;
  const reached = (i) => P.filter((p) => Number(p.stage) >= i).length;
  const today = dateStr(now);
  const active = (p) => !p.outcome;
  const who = (p) => [String(p.role || "").trim(), String(p.industry || "").trim()].filter(Boolean).join(", ") || "Participant";

  const upcoming = P.filter((p) => Number(p.stage) === 3 && active(p) && p.date && p.date >= today)
    .sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")))
    .slice(0, 10)
    .map((p) => ({ d: p.date, t: p.time || "", who: who(p) }));

  // Interviews already done, newest first. Date and role only, never names.
  const past = P.filter((p) => Number(p.stage) >= 4)
    .map((p) => {
      const d = p.interviewedOn || p.date || "";
      return { d, t: d && d === p.date ? p.time || "" : "", who: who(p) };
    })
    .sort((a, b) => (b.d + b.t).localeCompare(a.d + a.t));

  const start = monday(now);
  start.setDate(start.getDate() - 7 * 7);
  const weeks = [];
  for (let i = 0; i < 8; i++) {
    const w = new Date(start);
    w.setDate(start.getDate() + i * 7);
    weeks.push([w.toLocaleDateString("en-US", { month: "short", day: "numeric" }), 0, w.getTime()]);
  }
  for (const p of P) {
    if (Number(p.stage) < 4) continue;
    const d = parseDate(p.interviewedOn || p.date);
    if (!d) continue;
    const idx = Math.floor((monday(d).getTime() - start.getTime()) / (7 * 864e5) + 0.01);
    if (idx >= 0 && idx < 8) weeks[idx][1]++;
  }

  const sample = P.filter((p) => Number(p.stage) >= 3 && p.outcome !== "declined" && p.outcome !== "not-eligible");
  return {
    at: doc.savedAt || 0,
    title: S.title,
    note: S.note || "",
    updated: doc.savedAt ? dateStr(new Date(doc.savedAt)) : today,
    goal: Number(S.goal) || 0,
    total: P.length,
    done: reached(4),
    scheduled: P.filter((p) => Number(p.stage) === 3 && active(p)).length,
    contacted: reached(1),
    replied: reached(2),
    referrals: P.filter((p) => p.source === "Referral").length,
    pipe: STAGES.map((s, i) => [s, reached(i)]),
    upcoming,
    past: past.slice(0, 30),
    pastMore: Math.max(0, past.length - 30),
    weeks: weeks.map(([k, v]) => [k, v]),
    sources: countBy(P, (p) => p.source),
    mix: breakdowns(sample),
  };
}
