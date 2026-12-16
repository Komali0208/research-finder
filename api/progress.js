// Public: totals only, for the progress page. No names or profile links.
import { load } from "../lib/store.js";
import { emptyDoc, summarize } from "../public/shared.js";

export default async function handler(req, res) {
  // Lets the separate tracker site (another domain) read these totals.
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const doc = (await load()) || emptyDoc();
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=15, stale-while-revalidate=30");
    return res.status(200).json(summarize(doc));
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(500).json({ error: e.message || "Server error" });
  }
}
