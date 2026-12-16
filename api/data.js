// Private: the finder reads and saves everything here. Needs the password.
import { load, save } from "../lib/store.js";
import { authorized } from "../lib/auth.js";
import { emptyDoc, merge } from "../public/shared.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!String(process.env.APP_PASSWORD || "").trim()) {
    return res.status(500).json({ error: "APP_PASSWORD is not set. Add it in Vercel: Settings -> Environment Variables, then redeploy." });
  }
  if (!authorized(req)) return res.status(401).json({ error: "Wrong password" });

  try {
    if (req.method === "GET") {
      return res.status(200).json((await load()) || emptyDoc());
    }
    if (req.method === "PUT") {
      const incoming = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      if (!incoming || !Array.isArray(incoming.people) || typeof incoming.settings !== "object") {
        return res.status(400).json({ error: "Bad data" });
      }
      const current = (await load()) || emptyDoc();
      const merged = merge(current, incoming);
      merged.v = (current.v || 0) + 1;
      merged.savedAt = Date.now();
      await save(merged);
      return res.status(200).json(merged);
    }
    res.setHeader("Allow", "GET, PUT");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (e) {
    return res.status(500).json({ error: e.message || "Server error" });
  }
}
