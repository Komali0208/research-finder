import crypto from "node:crypto";

const hash = (s) => crypto.createHash("sha256").update(String(s)).digest();

// The finder sends the password as "Authorization: Bearer <password>".
// APP_PASSWORD is set in Vercel: Project -> Settings -> Environment Variables.
export function authorized(req) {
  // Spaces at either end are ignored, on both sides: easy to paste by accident.
  const want = String(process.env.APP_PASSWORD || "").trim();
  if (!want) return false;
  const got = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  return crypto.timingSafeEqual(hash(got), hash(want));
}
