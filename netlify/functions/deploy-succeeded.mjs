// warm-cache-v1: Netlify runs this automatically when a deploy goes live; it starts the background warm-up
import { createHash } from "node:crypto";
export default async (req) => {
  let ctx = "";
  try { const b = await req.json(); ctx = b?.payload?.context || ""; } catch {}
  if (ctx && ctx !== "production") return new Response("skip " + ctx);
  const key = createHash("sha256").update("warm:" + (process.env.SUPABASE_SERVICE_ROLE_KEY || "")).digest("hex");
  const base = process.env.URL || "https://bc.realestate";
  const r = await fetch(`${base}/.netlify/functions/warm-cache-background`, { method: "POST", headers: { "x-warm-key": key } });
  console.log("warm started", r.status);
  return new Response("warm started " + r.status);
};