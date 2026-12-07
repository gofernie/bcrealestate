// cma-vision-v1: read listing photos + description and rate condition (shared by the admin CMA and shared report links)
import { logAi } from "./aiLog";
import { imgUrl, xposurePhotos } from "./cma";

const envv = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
const VISION_CACHE = new Map<string, any>();
export async function readCondition(mls: string, user: any, fresh = false, uploaded: string[] = []) {
  // cma-dropphotos-v1: photos the agent saved from Matrix (data URLs), used instead of / on top of the feed's
  const up = (uploaded || []).map((d) => String(d).match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/)).filter(Boolean).slice(0, 15).map((m: any) => ({ media_type: m[1], data: m[2] }));
  if (!fresh && !up.length && VISION_CACHE.has(mls)) return VISION_CACHE.get(mls);
  const key = envv("ANTHROPIC_API_KEY"); if (!key) return { error: "No ANTHROPIC_API_KEY set." };
  const { createClient } = await import("@supabase/supabase-js");
  const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data } = await sb.from("listing_rows").select("images, image_url, description, year_built, normalized_type").eq("mls_number", mls).limit(5);
  let r: any = (data || []).sort((a: any, b: any) => (Array.isArray(b.images) ? b.images.length : 0) - (Array.isArray(a.images) ? a.images.length : 0))[0];
  if (!r || !(Array.isArray(r.images) && r.images.length >= 3)) { // sold-pitch-v1: fall back to the cached sale's photos
    const { data: sl } = await sb.from("sold_listings").select("images, description, year_built, normalized_type").eq("mls_number", mls).limit(1);
    if (sl?.[0] && Array.isArray(sl[0].images) && sl[0].images.length >= 3) r = { ...sl[0], description: r?.description || sl[0].description, year_built: r?.year_built || sl[0].year_built, normalized_type: r?.normalized_type || sl[0].normalized_type };
  }
  if (!r) { // cma-fe-v3: Fernie (Xposure) sale kept only in cma_sales
    const { data: cs } = await sb.from("cma_sales").select("photo_key, public_remarks, year_built, property_sub_type").eq("mls_no", mls).limit(1);
    const c: any = cs?.[0];
    if (c?.photo_key) { const ims = await xposurePhotos(c.photo_key); if (ims.length) r = { images: ims, description: c.public_remarks, year_built: c.year_built, normalized_type: c.property_sub_type }; }
  }
  if (!r) { // cma-soldphotos-v1: older sale not in our caches (e.g. found via the Matrix history): ask the board feed for that sale's photos
    const rk = envv("REPLIERS_API_KEY");
    if (rk) {
      try {
        const res = await fetch(`https://api.repliers.io/listings?mlsNumber=${encodeURIComponent(mls)}&status=U`, { headers: { "REPLIERS-API-KEY": rk } });
        if (res.ok) {
          const j: any = await res.json();
          const x: any = (j.listings || []).find((l: any) => String(l.mlsNumber || "") === mls) || (j.listings || [])[0];
          if (x && Array.isArray(x.images) && x.images.length >= 3) r = { images: x.images, description: x.details?.description || "", year_built: x.details?.yearBuilt || null, normalized_type: x.details?.propertyType || x.class || null };
        }
      } catch (e: any) { console.error("photo read: Repliers sold lookup failed", e?.message || e); }
    }
  }
  let all = r ? (Array.isArray(r.images) ? r.images : []).map((x: any) => imgUrl(typeof x === "string" ? x : x?.url || x?.src || "", "medium")).filter(Boolean) as string[] : [];
  // cma-textread-v1: no usable photos? read the sale's description on its own (Matrix history keeps the remarks)
  let textOnly = false;
  if (up.length) { // cma-dropphotos-v1: agent's photos replace the feed's; still bring the description along
    all = [];
    if (String(r?.description || "").length < 60) {
      const { data: cs } = await sb.from("cma_sales").select("public_remarks, year_built, property_sub_type").eq("mls_no", mls).limit(1);
      const c: any = cs?.[0];
      r = { images: [], description: r?.description || c?.public_remarks || "", year_built: r?.year_built || c?.year_built || null, normalized_type: r?.normalized_type || c?.property_sub_type || null };
    }
  } else if (all.length < 3) {
    let desc = String(r?.description || "");
    if (desc.length < 60) {
      const { data: cs } = await sb.from("cma_sales").select("public_remarks, year_built, property_sub_type").eq("mls_no", mls).limit(1);
      const c: any = cs?.[0];
      if (c && String(c.public_remarks || "").length >= 60) r = { images: [], description: c.public_remarks, year_built: r?.year_built || c.year_built, normalized_type: r?.normalized_type || c.property_sub_type };
      desc = String(r?.description || "");
    }
    if (desc.length < 60) return { error: "No photos or description on file for this home's last sale." };
    all = []; textOnly = true;
  }
  // spread 15 picks across the set (interiors sit in the middle of most listings)
  const n = Math.min(15, all.length), picks = n ? [...new Set(Array.from({ length: n }, (_, i) => all[Math.min(all.length - 1, Math.round((i * (all.length - 1)) / (Math.max(n, 2) - 1)))]))] : [];
  const prompt = `You are helping a BC real estate agent judge the condition of a ${r.normalized_type || "home"}${r.year_built ? ` built in ${r.year_built}` : ""} for a market valuation. Comparable sales are typical homes in average condition for their age. Look at the listing photos and read the description, then rate how this home's finish and condition compare with a typical home of its age in the area.

Description: """${String(r.description || "").slice(0, 2500)}"""

Judge only what you can see or what the description states. Ignore staging, furniture, photo quality and virtual staging. Note it if the photos look virtually staged or hide the kitchen or bathrooms.

Return ONLY JSON:
{"overall": "dated" | "average" | "updated" | "renovated",
 "suggested_pct": integer from -25 to 15. Judge AGAINST TYPICAL COMPARABLE HOMES OF THE SAME TYPE AND ERA in this market (that is what the comps are), not against new construction. Original-but-maintained finishes with a few cosmetic touch-ups are AVERAGE (0) for the home's age. A newer home in its original builder condition is also AVERAGE (0): its age is already priced in, so only renovations or upgrades beyond the original build count as updated. Only go negative when the home is clearly worse than a typical home of its age (worn out, damaged, neglected or unfinished). When unsure between two bands, choose the one closer to 0. Condos and townhouses: unit finishes move value less, so stay within -10 to +10 unless the unit is gutted or fully renovated. Use this same age-relative standard for every area label (kitchen, bathrooms, flooring, windows/exterior, overall): "dated" means worse than typical for its age, not simply original. Bands: stripped/teardown/major renovation needed -20 to -25, fixer -12 to -20, dated (worse than typical for its age) -5 to -10, average for its age 0, updated +3 to +7, fully renovated +8 to +12, like-new high-end recent renovation +13 to +15,
 "confidence": "low" | "medium" | "high",
 "areas": [{"area": "Kitchen" | "Bathrooms" | "Flooring" | "Windows/exterior" | "Overall finish", "rating": "dated" | "average" | "updated", "note": "under 14 words, what you saw"}],
 "summary": "one sentence an agent can read to a seller"}`;
  const content: any[] = picks.map((u) => ({ type: "image", source: { type: "url", url: u } })).concat(up.map((x) => ({ type: "image", source: { type: "base64", media_type: x.media_type, data: x.data } })));
  content.push({ type: "text", text: textOnly ? prompt.replace("Look at the listing photos and read the description", "No photos are available. Read the listing description") + "\n\nThere are NO photos: judge from the description only, discount marketing language a little, and set confidence no higher than \"medium\"." : prompt });
  const model = envv("CMA_VISION_MODEL") || "claude-sonnet-5-5";
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: 900, messages: [{ role: "user", content }] }),
  });
  const o: any = await res.json();
  if (!res.ok) return { error: o?.error?.message || "AI " + res.status };
  logAi({ user, kind: "cma-photos", model, usage: o.usage });
  const text = (o.content || []).map((c: any) => c.text || "").join("");
  let out: any;
  try { out = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); } catch { return { error: "Couldn't read the photo assessment." }; }
  out.suggested_pct = Math.max(-25, Math.min(15, Math.round(Number(out.suggested_pct) || 0)));
  out.photos = picks.length + up.length; out.textOnly = textOnly; out.uploaded = up.length;
  if (textOnly && out.confidence === "high") out.confidence = "medium";
  VISION_CACHE.set(mls, out);
  return out;
}
