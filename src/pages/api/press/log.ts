// press-portal v1: record what a journalist took (so Chris can check for the link back).
import type { APIRoute } from "astro";
import { pressDb, readPressSession, json } from "../../../lib/press";
export const prerender = false;
const KINDS = new Set(["csv", "chart", "copy-table", "copy-quote", "open-guide", "interview"]);
export const POST: APIRoute = async ({ request, cookies }) => {
  const c = await readPressSession(cookies);
  if (!c) return json({ ok: false }, 401);
  const b: any = await request.json().catch(() => ({}));
  const kind = String(b.kind || "");
  if (!KINDS.has(kind)) return json({ ok: false }, 400);
  const detail = b.detail && typeof b.detail === "object" ? JSON.parse(JSON.stringify(b.detail).slice(0, 2000) || "{}") : {};
  await pressDb().from("press_downloads").insert({ contact_id: c.id, kind, city: String(b.city || "").slice(0, 60) || null, detail });
  return json({ ok: true });
};
