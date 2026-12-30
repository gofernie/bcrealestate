// directory-v1: admin actions for directories (lists such as parks or beaches) and their entries. Checks site ownership itself.
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { getAdminUser } from "../../../lib/guideAccess";
import { logAi } from "../../../lib/aiLog";
import { purgeCityCache, purgeTags } from "../../../lib/cachePurge";
import { entryToRow, rowToDir, rowToEntry, slugify } from "../../../lib/directories";
import { directoryHomes } from "../../../lib/directoryHomes";
import { focusOfSite, runWithFocus } from "../../../lib/siteFocus";
import { starterParks } from "../../../data/mobileHomeParks";
export const prerender = false;

const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export const POST: APIRoute = async ({ request, locals, cookies }) => {
  const acc: any = (locals as any).adminAccess || {};
  const db = createClient(env("PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
  const canSite = (sid: any) => !!sid && (acc.isPlatformAdmin || (Array.isArray(acc.siteIds) && acc.siteIds.includes(String(sid))));
  let b: any = {}; let file: File | null = null;
  if ((request.headers.get("content-type") || "").includes("multipart")) { const f = await request.formData(); b = { action: "photo", dirId: String(f.get("dirId") || "") }; const x = f.get("photo"); file = x instanceof File ? x : null; }
  else b = await request.json().catch(() => ({}));

  // every action belongs to a site: work it out from the list or entry, never from what the browser says
  let dir: any = null, entry: any = null;
  if (b.id) { const { data } = await db.from("directory_entries").select("*").eq("id", b.id).maybeSingle(); entry = data; if (!entry) return json({ ok: false, error: "That page no longer exists" }, 404); }
  const dirId = entry?.directory_id || b.dirId;
  if (dirId) { const { data } = await db.from("directories").select("*").eq("id", dirId).maybeSingle(); dir = data; if (!dir) return json({ ok: false, error: "That list no longer exists" }, 404); }
  const siteId = dir?.site_id || b.siteId;
  if (!canSite(siteId)) return json({ ok: false, error: "Pick one of your sites first" }, 403);

  const refresh = async (d: any) => { await purgeCityCache(db, d.city, d.site_id); if (d.kind === "parks") await purgeTags(["city-parks", "city-mobile-home-parks-in-nanaimo"]); };
  const dupe = (e: any, what: string) => json({ ok: false, error: /duplicate|unique/i.test(e.message) ? `There's already ${what} with that web address` : e.message }, 400);

  try {
    switch (b.action) {
      case "saveDir": {
        const { data: site } = await db.from("sites").select("id, city, primary_city").eq("id", siteId).maybeSingle();
        const title = String(b.title || "").trim().slice(0, 80), city = dir?.city || slugify(site?.primary_city || site?.city);
        if (!title || !city) return json({ ok: false, error: "Give the list a name" }, 400);
        const row: any = { title, singular: String(b.singular || "").trim().slice(0, 40) || "place", intro: String(b.intro || "").trim().slice(0, 600) || null, status: b.status === "published" ? "published" : "draft", updated_at: new Date().toISOString() };
        const slug = slugify(b.slug || dir?.slug || title);
        if (!slug) return json({ ok: false, error: "Give the list a name" }, 400);
        const { data, error } = dir ? await db.from("directories").update(dir.kind === "parks" ? row : { ...row, slug }).eq("id", dir.id).select("*").single() : await db.from("directories").insert({ ...row, slug, site_id: siteId, city }).select("*").single();
        if (error) return dupe(error, "a list");
        await refresh(data);
        return json({ ok: true, dir: rowToDir(data) });
      }
      case "deleteDir": {
        if (!dir) return json({ ok: false, error: "No list" }, 400);
        const { count } = await db.from("directory_entries").select("id", { count: "exact", head: true }).eq("directory_id", dir.id);
        if (count) return json({ ok: false, error: `Delete its ${count} page${count === 1 ? "" : "s"} first, or set the list to Draft to hide it.` }, 400);
        const { error } = await db.from("directories").delete().eq("id", dir.id);
        if (error) return json({ ok: false, error: error.message }, 400);
        await refresh(dir);
        return json({ ok: true });
      }
      case "saveEntry": {
        if (!dir) return json({ ok: false, error: "No list" }, 400);
        const row: any = { ...entryToRow(b.entry || {}), status: b.status === "published" ? "published" : "draft" };
        if (!row.name || !row.slug) return json({ ok: false, error: "Give it a name" }, 400);
        const { data, error } = entry ? await db.from("directory_entries").update(row).eq("id", entry.id).select("*").single() : await db.from("directory_entries").insert({ ...row, directory_id: dir.id }).select("*").single();
        if (error) return dupe(error, "a page");
        await refresh(dir);
        return json({ ok: true, entry: rowToEntry(data) });
      }
      case "statusEntry": {
        if (!entry) return json({ ok: false, error: "No page" }, 400);
        const { error } = await db.from("directory_entries").update({ status: b.status === "published" ? "published" : "draft", updated_at: new Date().toISOString() }).eq("id", entry.id);
        if (error) return json({ ok: false, error: error.message }, 400);
        await refresh(dir);
        return json({ ok: true });
      }
      case "deleteEntry": {
        if (!entry) return json({ ok: false, error: "No page" }, 400);
        const { error } = await db.from("directory_entries").delete().eq("id", entry.id);
        if (error) return json({ ok: false, error: error.message }, 400);
        await refresh(dir);
        return json({ ok: true });
      }
      case "locate": {
        // BC government address geocoder: free, no key
        const q = String(b.address || "").trim(); if (!q) return json({ ok: false, error: "Type an address first" }, 400);
        const look = async (t: string) => { const r = await fetch(`https://geocoder.api.gov.bc.ca/addresses.json?maxResults=1&minScore=60&addressString=${encodeURIComponent(t)}`, { signal: AbortSignal.timeout(8000) }); return r.ok ? (await r.json())?.features?.[0] : null; };
        const f = await look(q);
        const c = f?.geometry?.coordinates;
        if (Array.isArray(c) && b.centre) return json({ ok: true, lat: c[1], lng: c[0] }); // just to open the map on the right town
        if (!Array.isArray(c) || !["CIVIC_NUMBER", "BLOCK", "INTERSECTION", "STREET", "UNIT", "SITE", "OCCUPANT"].includes(f.properties?.matchPrecision)) return json({ ok: false, error: "Couldn't find that address. Click the map to place the pin." });
        // the geocoder always guesses, so "zzqq 99, nanaimo" can land on Nanaimo St in Vancouver: ignore anything far from the site's town
        const t = dir && !b.centre ? (await look(`${String(dir.city).replace(/-/g, " ")}, BC`).catch(() => null))?.geometry?.coordinates : null;
        if (Array.isArray(t) && Math.hypot((c[1] - t[1]) * 111, (c[0] - t[0]) * 111 * Math.cos((t[1] * Math.PI) / 180)) > 45) return json({ ok: false, error: "Couldn't find that address near " + String(dir.city).replace(/-/g, " ").replace(/\b\w/g, (x: string) => x.toUpperCase()) + ". Click the map to place the pin." });
        return json({ ok: true, lat: c[1], lng: c[0], found: String(f.properties?.fullAddress || ""), exact: f.properties?.matchPrecision !== "STREET" });
      }
      case "homes": { // directory-homes-v1: what the page will show for this address or pin
        if (!dir) return json({ ok: false, error: "No list" }, 400);
        const { data: site } = await db.from("sites").select("*").eq("id", siteId).maybeSingle();
        const e = b.entry || {}, place = { address: String(e.address || "").slice(0, 200), matchAddresses: (Array.isArray(e.matchAddresses) ? e.matchAddresses : []).map(String).slice(0, 60), lat: e.lat ?? null, lng: e.lng ?? null };
        const r = await runWithFocus(focusOfSite(site), () => directoryHomes(db, dir.city, place, "id, address, price, lat, lng, normalized_city, listed_at", dir.kind !== "parks"));
        return json({ ok: true, here: r.here, homes: r.homes.slice(0, 60).map((l: any) => ({ address: l.address, price: Number(l.price) || 0, km: r.km[String(l.id)] ?? null })) });
      }
      case "photo": {
        if (!dir || !file || !/^image\//.test(file.type)) return json({ ok: false, error: "Choose an image" }, 400);
        const buf = await sharp(Buffer.from(await file.arrayBuffer()), { failOn: "none" }).rotate().resize({ width: 1800, height: 1400, fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
        const path = `sites/${dir.site_id}/directory/${randomUUID().slice(0, 12)}.webp`, ab = new ArrayBuffer(buf.length); new Uint8Array(ab).set(buf);
        const { error } = await db.storage.from("public-images").upload(path, ab, { contentType: "image/webp", cacheControl: "31536000", upsert: false });
        if (error) return json({ ok: false, error: error.message }, 400);
        return json({ ok: true, url: db.storage.from("public-images").getPublicUrl(path).data.publicUrl });
      }
      case "write": {
        const key = env("ANTHROPIC_API_KEY"); if (!key) return json({ ok: false, error: "No ANTHROPIC_API_KEY" }, 500);
        if (!dir) return json({ ok: false, error: "No list" }, 400);
        const e = b.entry || {}, a = b.answers || {}, qs: string[] = (b.questions || []).slice(0, 6);
        const prompt = `You write the copy for one page in a local directory on a BC real estate agent's website.

THE LIST: ${dir.title} in ${String(dir.city).replace(/-/g, " ")}
THIS PAGE: ${e.name || "(unnamed)"} (a ${dir.singular})${e.address ? `, ${e.address}` : ""}
FACTS ENTERED BY THE AGENT: ${JSON.stringify({ facts: e.facts, highlights: e.highlights, ...(dir.kind === "parks" ? e.extra : {}) })}

THE AGENT'S OWN ANSWERS (your only source; keep their specifics and their voice):
${qs.map((q, i) => `- ${q}: ${String(a["q" + (i + 1)] || "").slice(0, 2500) || "(not answered)"}`).join("\n")}

RULES
- Canadian spelling. Plain, warm, confident, short sentences. No hype (stunning, nestled, boasts, hidden gem).
- Use only what the agent wrote above. Never add facts, distances, rules, history or opinions they didn't give, even if you know the place.
- No prices or number of homes for sale (the page shows live listings).
- my_take is in the first person as the agent. Never invent stories or clients.
- Don't say who should live somewhere by family status, religion, origin or similar. A stated age rule may be repeated as a fact.
- Don't mention AI or this prompt.

Return ONLY JSON:
{"summary": "1-2 sentences, under 40 words: what and where it is",
 "my_take": "2-4 short paragraphs separated by a blank line, first person",
 "highlights": ["3-6 items, 2-4 words each"]}`;
        const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify({ model: env("COPY_MODEL") || "claude-sonnet-5-5", max_tokens: 1800, messages: [{ role: "user", content: prompt }] }) });
        const o: any = await r.json();
        if (!r.ok) return json({ ok: false, error: o?.error?.message || "AI " + r.status }, 500);
        await logAi({ user: await getAdminUser(cookies), site_id: dir.site_id, kind: "copy-directory-write", model: o.model, usage: o.usage });
        const text = (o.content || []).map((c: any) => c.text || "").join("");
        return json({ ok: true, fields: JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) });
      }
      case "importParks": {
        if (!acc.isPlatformAdmin) return json({ ok: false, error: "Platform admin only" }, 403);
        const { data: site } = await db.from("sites").select("id, domain").eq("id", siteId).maybeSingle();
        if (String(site?.domain || "").replace(/^www\./, "") !== "nanaimomobiles.com") return json({ ok: false, error: "The parks belong to nanaimomobiles.com. Pick that site first." }, 400);
        let { data: d } = await db.from("directories").select("*").eq("kind", "parks").eq("city", "nanaimo").maybeSingle();
        if (!d) {
          const r = await db.from("directories").insert({ site_id: siteId, city: "nanaimo", slug: "mobile-home-parks", title: "Mobile home parks", singular: "park", kind: "parks", status: "published", intro: "Compare Nanaimo’s mobile home parks by age rule, pet policy and location." }).select("*").single();
          if (r.error) return json({ ok: false, error: r.error.message }, 400);
          d = r.data;
        }
        // only adds parks that aren't there yet; never overwrites an edit
        const { data: have } = await db.from("directory_entries").select("slug").eq("directory_id", d.id);
        const seen = new Set((have || []).map((x: any) => x.slug));
        const rows = starterParks.filter((p) => !seen.has(p.slug)).map((p) => ({ ...entryToRow({ slug: p.slug, name: p.name, address: p.address, lat: p.lat, lng: p.lng, summary: p.description, myTake: (p.about || []).join("\n\n"), highlights: p.features, matchAddresses: p.matchAddresses || [], extra: { age: p.age, category: p.category, pets: p.pets, petType: p.petType } }), directory_id: d.id, status: "published" }));
        if (rows.length) { const { error } = await db.from("directory_entries").insert(rows); if (error) return json({ ok: false, error: error.message }, 400); }
        await refresh(d);
        return json({ ok: true, added: rows.length, dir: rowToDir(d) });
      }
    }
    return json({ ok: false, error: "Unknown action" }, 400);
  } catch (err: any) {
    return json({ ok: false, error: String(err?.message || err) }, 500);
  }
};
