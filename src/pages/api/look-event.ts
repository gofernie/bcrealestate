// look-events v1: anonymous usage counts for "Search this look" (see /admin/photo-searches).
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";

export const prerender = false;

const EVENTS = new Set(["shown", "opened", "searched", "clicked"]);
const TARGETS = new Set(["store", "original", "homes"]);
const text = (v: unknown, max: number) => {
  const s = String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  return s || null;
};
const done = () => new Response(null, { status: 204 });

export const POST: APIRoute = async ({ request }) => {
  try {
    const raw = await request.text();
    if (raw.length > 2000) return done();
    const b = JSON.parse(raw);
    const visit = String(b?.visit || "");
    if (!EVENTS.has(b?.event) || !/^[a-z0-9-]{8,40}$/i.test(visit)) return done();
    const host = String(request.headers.get("x-forwarded-host") || request.headers.get("host") || "")
      .split(",")[0].trim().toLowerCase().replace(/^www\./, "").split(":")[0];
    if (!host) return done();
    const db = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
    const { error } = await db.from("look_events").insert({
      event: b.event,
      host: host.slice(0, 120),
      visit,
      device: b.device === "phone" ? "phone" : "desktop",
      listing_id: text(b.listingId, 64),
      item: text(b.item, 80),
      target: TARGETS.has(b.target) ? b.target : null,
      detail: text(b.detail, 100),
    });
    if (error) console.error("look-event", error.message);
  } catch (e) {
    console.error("look-event", e);
  }
  return done(); // counting must never get in a buyer's way
};
