// Where the data lives.
// On Vercel: an Upstash Redis database (free), connected from the Vercel dashboard
//   (Storage -> Create Database -> Upstash for Redis). Vercel then sets
//   KV_REST_API_URL and KV_REST_API_TOKEN for you.
// On your computer (npm run dev) with no database set: a local file, .data/db.json.
import fs from "node:fs/promises";
import path from "node:path";

const KEY = () => process.env.DATA_KEY || "research-finder:doc";
const redis = () => {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
};
const FILE = path.join(process.cwd(), ".data", "db.json");

export async function load() {
  const r = redis();
  if (r) {
    const res = await fetch(`${r.url}/get/${encodeURIComponent(KEY())}`, {
      headers: { Authorization: `Bearer ${r.token}` },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Database read failed (${res.status})`);
    const { result } = await res.json();
    return result ? JSON.parse(result) : null;
  }
  if (process.env.VERCEL) throw new Error("No database connected. In Vercel: Storage -> Create Database -> Upstash for Redis, connect it to this project, then redeploy.");
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8"));
  } catch {
    return null;
  }
}

export async function save(doc) {
  const r = redis();
  if (r) {
    const res = await fetch(r.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${r.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(["SET", KEY(), JSON.stringify(doc)]),
    });
    if (!res.ok) throw new Error(`Database write failed (${res.status})`);
    return;
  }
  if (process.env.VERCEL) throw new Error("No database connected.");
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(doc, null, 2));
}
