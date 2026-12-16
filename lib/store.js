// Where the data lives.
// On Vercel: a Redis database connected from the dashboard (Storage -> Create Database).
//   Upstash for Redis (free) gives a web address + token: KV_REST_API_URL / KV_REST_API_TOKEN,
//   possibly with a prefix you chose, e.g. STORAGE_KV_REST_API_URL.
//   Other Redis providers give a single REDIS_URL (redis://...). Both work.
// On your computer (npm run dev) with no database set: a local file, .data/db.json.
import fs from "node:fs/promises";
import path from "node:path";

const KEY = () => process.env.DATA_KEY || "research-finder:doc";
const FILE = path.join(process.cwd(), ".data", "db.json");
const env = process.env;

// Upstash-style web API: any *_REST_API_URL or *_REST_URL with a matching *_TOKEN.
function restConfig() {
  for (const k of Object.keys(env).sort((a, b) => a.length - b.length)) {
    if (!/REST(_API)?_URL$/.test(k) || !/^https:\/\//.test(env[k] || "")) continue;
    const token = env[k.replace(/URL$/, "TOKEN")];
    if (token) return { url: env[k].replace(/\/$/, ""), token };
  }
  return null;
}

// Plain Redis connection string: any *REDIS_URL or *KV_URL starting with redis:// or rediss://.
function tcpUrl() {
  for (const k of Object.keys(env).sort((a, b) => a.length - b.length)) {
    if (/(REDIS|KV)_URL$/.test(k) && /^rediss?:\/\//.test(env[k] || "")) return env[k];
  }
  return null;
}

let tcpClient = null;
async function tcp() {
  if (!tcpClient) {
    tcpClient = (async () => {
      const { createClient } = await import("redis");
      const c = createClient({
        url: tcpUrl(),
        // Give up after a few tries instead of retrying forever, so the page shows an error.
        socket: { connectTimeout: 8000, reconnectStrategy: (n) => (n >= 2 ? new Error("Could not reach the database") : 300) },
      });
      c.on("error", () => {});
      await c.connect();
      return c;
    })().catch((e) => { tcpClient = null; throw e; });
  }
  return tcpClient;
}

function noDatabase() {
  const seen = Object.keys(env).filter((k) => /REDIS|KV|UPSTASH/i.test(k));
  return new Error(
    "No database connected. In Vercel: Storage -> Create Database -> Upstash for Redis -> connect it to this project, then Deployments -> Redeploy." +
      (seen.length ? ` (Database settings found: ${seen.join(", ")})` : " (No database settings found in this deployment.)")
  );
}

export async function load() {
  const r = restConfig();
  if (r) {
    const res = await fetch(`${r.url}/get/${encodeURIComponent(KEY())}`, { headers: { Authorization: `Bearer ${r.token}` }, cache: "no-store" });
    if (!res.ok) throw new Error(`Database read failed (${res.status})`);
    const { result } = await res.json();
    return result ? JSON.parse(result) : null;
  }
  if (tcpUrl()) {
    const v = await (await tcp()).get(KEY());
    return v ? JSON.parse(v) : null;
  }
  if (env.VERCEL) throw noDatabase();
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8"));
  } catch {
    return null;
  }
}

export async function save(doc) {
  const r = restConfig();
  if (r) {
    const res = await fetch(r.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${r.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(["SET", KEY(), JSON.stringify(doc)]),
    });
    if (!res.ok) throw new Error(`Database write failed (${res.status})`);
    return;
  }
  if (tcpUrl()) {
    await (await tcp()).set(KEY(), JSON.stringify(doc));
    return;
  }
  if (env.VERCEL) throw noDatabase();
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(doc, null, 2));
}
