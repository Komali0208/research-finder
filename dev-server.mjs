// Run the whole app on your computer: `npm run dev`, then open http://localhost:3000
// Data is kept in .data/db.json. Password is "dev" unless you set APP_PASSWORD in .env.local.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
try {
  for (const line of (await fs.readFile(path.join(root, ".env.local"), "utf8")).split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
} catch {}
process.env.APP_PASSWORD ||= "dev";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };
const PORT = Number(process.env.PORT) || 3000;

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith("/api/")) {
      const name = url.pathname.slice(5).replace(/[^a-z0-9-]/gi, "");
      const mod = await import(pathToFileURL(path.join(root, "api", `${name}.js`)).href + `?t=${Date.now()}`);
      let raw = "";
      for await (const chunk of req) raw += chunk;
      req.body = raw && /json/.test(req.headers["content-type"] || "") ? JSON.parse(raw) : raw || undefined;
      req.query = Object.fromEntries(url.searchParams);
      res.status = (c) => ((res.statusCode = c), res);
      res.json = (o) => (res.setHeader("Content-Type", "application/json"), res.end(JSON.stringify(o)));
      return await mod.default(req, res);
    }
    let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, "");
    if (p.includes("..")) throw new Error("bad path");
    let file = path.join(root, "public", p || "index.html");
    const stat = await fs.stat(file).catch(() => null);
    if (!stat || stat.isDirectory()) file = stat ? path.join(file, "index.html") : file + ".html";
    const body = await fs.readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(body);
  } catch (e) {
    if (!res.headersSent) res.writeHead(e.code === "ENOENT" ? 404 : 500, { "Content-Type": "text/plain" });
    res.end(e.code === "ENOENT" ? "Not found" : String(e.stack || e));
  }
}).listen(PORT, () => console.log(`Research finder running at http://localhost:${PORT}  (password: ${process.env.APP_PASSWORD === "dev" ? "dev" : "from .env.local"})`));
