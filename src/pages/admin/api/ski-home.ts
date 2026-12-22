// ski-home-override-v1: platform-admin actions for the ski page's featured home (look up, save, clear).
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { lookupSkiListing } from "../../../lib/skiHomeOverride";
export const prerender = false;

const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });

export const POST: APIRoute = async ({ request, locals }) => {
  const acc: any = (locals as any).adminAccess || {};
  if (!acc.isPlatformAdmin) return json({ ok: false, error: "Platform admin only" }, 403);
  const b: any = await request.json().catch(() => ({}));
  const db = createClient(env("PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
  const city = "fernie";
  const mls = String(b.mls || "").trim().replace(/\s+/g, "");
  try {
    if (b.action === "lookup") {
      if (!mls) return json({ ok: false, error: "Enter an MLS number" });
      const h = await lookupSkiListing(mls, false);
      if (!h) return json({ ok: false, error: "MLS " + mls + " isn't in the listings table" });
      return json({ ok: true, home: h });
    }
    if (b.action === "save") {
      const row = { city, mls: mls || null, kicker: String(b.kicker || "").trim().slice(0, 40) || null, headline: String(b.headline || "").trim().slice(0, 120) || null, updated_at: new Date().toISOString() };
      const { error } = await db.from("ski_featured_home").upsert(row, { onConflict: "city" });
      if (error) return json({ ok: false, error: error.message });
      return json({ ok: true });
    }
    if (b.action === "clear") {
      const { error } = await db.from("ski_featured_home").delete().eq("city", city);
      if (error) return json({ ok: false, error: error.message });
      return json({ ok: true });
    }
    return json({ ok: false, error: "Unknown action" }, 400);
  } catch (e: any) {
    return json({ ok: false, error: String(e?.message || e) }, 500);
  }
};