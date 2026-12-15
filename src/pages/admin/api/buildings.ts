// buildings-admin-v1: platform-admin actions for building pages (look up an address, write copy, save, publish).
import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { getAdminUser } from "../../../lib/guideAccess";
import { logAi } from "../../../lib/aiLog";
import { lookupBuilding, buildingToRow, rowToBuilding, inferBuildingFacts } from "../../../lib/buildings";
import { purgeCityCache } from "../../../lib/cachePurge";
export const prerender = false;

const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });

export const POST: APIRoute = async ({ request, locals, cookies }) => {
  const acc: any = (locals as any).adminAccess || {};
  const b: any = await request.json().catch(() => ({}));
  const db = createClient(env("PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
  // buildings-site-v1: agents can manage buildings on their own sites; platform admin on any
  const canSite = (sid: any) => !!sid && (acc.isPlatformAdmin || (Array.isArray(acc.siteIds) && acc.siteIds.includes(String(sid))));
  if (b.id && ["save", "status", "delete"].includes(b.action)) {
    const { data: own } = await db.from("buildings").select("site_id").eq("id", b.id).maybeSingle();
    if (!own || !canSite(own.site_id)) return json({ ok: false, error: "Not your building" }, 403);
  }
  if (b.action === "save" && !canSite(b.building?.siteId)) return json({ ok: false, error: "Pick one of your sites first" }, 403);
  if (["lookup", "write"].includes(b.action) && !acc.isPlatformAdmin && !(Array.isArray(acc.siteIds) && acc.siteIds.length)) return json({ ok: false, error: "No site" }, 403);

  try {
    if (b.action === "lookup") {
      const lk: any = await lookupBuilding(db, String(b.address || ""));
      if (lk.error) return json({ ok: false, error: lk.error });
      const inf = await inferBuildingFacts(lk, { key: env("ANTHROPIC_API_KEY"), model: env("COPY_MODEL") || "claude-sonnet-5-5" });
      if (inf && (inf as any).error) lk.factsError = (inf as any).error;
      if (inf && !(inf as any).error) {
        const me = await getAdminUser(cookies);
        await logAi({ user: me, site_id: null, kind: "copy-building-facts", model: inf.model, usage: inf.usage });
        const x = inf.facts || {};
        const names = Array.isArray(x.building_names) ? x.building_names.filter(Boolean) : [];
        lk.suggest = { ...lk.suggest,
          name: lk.suggest.name || String(x.name || ""),
          buildingNames: names.join(", "),
          buildings: x.building_count ?? (names.length || ""),
          units: x.units ?? "",
          storeys: x.storeys ?? "" };
        if (!lk.suggest.slug || /^\d/.test(lk.suggest.slug)) lk.suggest.slug = String(x.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || lk.suggest.slug;
      }
      return json({ ok: true, ...lk });
    }

    if (b.action === "write") {
      const key = env("ANTHROPIC_API_KEY"); if (!key) return json({ ok: false, error: "No ANTHROPIC_API_KEY" }, 500);
      const me = await getAdminUser(cookies);
      const bl = b.building || {};
      const lk = await lookupBuilding(db, `${String(bl.streetNumber || "").split(/[\s,\/&]+/)[0]} ${bl.streetWord}`);
      const a = b.answers || {};
      const qs: string[] = b.questions || [];
      const prompt = `You write the copy for one strata building page on a BC real estate website.

BUILDING: ${bl.name || "(unnamed)"}, ${bl.address || ""}
FACTS FROM MLS RECORDS: ${JSON.stringify((lk as any).facts || {})}
FACTS ENTERED BY THE AGENT: ${JSON.stringify({ units: bl.units, buildings: bl.buildings, buildingNames: bl.buildingNames, storeys: bl.storeys, yearBuilt: bl.yearBuilt, sizeRange: bl.sizeRange })}

THE AGENT'S OWN ANSWERS (the most important input; keep their specifics and their voice):
${qs.map((q, i) => `- ${q}: ${a["q" + (i + 1)] || "(not answered)"}`).join("\n")}

PAST LISTING DESCRIPTIONS FOR UNITS IN THIS BUILDING (evidence for amenities, fees and rental rules only; never copy their wording):
${((lk as any).remarks || []).map((t: string, i: number) => `[${i + 1}] ${t}`).join("\n").slice(0, 7000)}

RULES
- Canadian spelling. Plain, warm, confident, short sentences. No hype (stunning, nestled, boasts, dream).
- Number-light in the intro and take: no prices, counts of sales or days on market (the page shows live figures).
- amenities, fee_covers and nightly_rentals ONLY from what the descriptions or the agent clearly say. If unclear, leave the list empty or use "unknown".
- my_take is written in the first person as the agent, built only from the agent's answers. Never invent stories, clients or opinions. If the answers are empty, return "".
- Never describe who should live somewhere by age, family status, religion or similar.
- Don't mention AI, MLS descriptions or this prompt.

Return ONLY JSON:
{"intro": "2-3 sentences, under 70 words: what and where the building is and what stands out",
 "my_take": "2-4 short paragraphs separated by a blank line, first person",
 "amenities": ["4-7 short items"],
 "fee_covers": ["what the strata fee includes, short items, or empty"],
 "fee_note": "one sentence on fee level if the descriptions give one, else empty",
 "nightly_rentals": "allowed | restricted | not-allowed | unknown",
 "rental_note": "1-2 sentences on rental rules with a check-the-bylaws reminder, or empty",
 "unit_mix": [{"type": "1 bedroom", "size": "616–663 sq ft"}],
 "location": [{"value": "5 min", "label": "Drive to the ski hill"}]}`;
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: env("COPY_MODEL") || "claude-sonnet-5-5", max_tokens: 2500, messages: [{ role: "user", content: prompt }] }),
      });
      const o: any = await r.json();
      if (r.ok) await logAi({ user: me, site_id: null, kind: "copy-building-write", model: o.model, usage: o.usage });
      if (!r.ok) return json({ ok: false, error: o?.error?.message || "AI " + r.status }, 500);
      const text = (o.content || []).map((c: any) => c.text || "").join("");
      const s = text.indexOf("{"), e = text.lastIndexOf("}");
      return json({ ok: true, fields: JSON.parse(text.slice(s, e + 1)) });
    }

    if (b.action === "save") {
      const row: any = buildingToRow(b.building || {});
      if (!row.name || !row.city || !row.slug || !row.street_number || !row.street_word) return json({ ok: false, error: "Name, city, street number and street word are required" }, 400);
      if (b.building?.status) row.status = b.building.status === "published" ? "published" : "draft";
      const q = b.id ? db.from("buildings").update(row).eq("id", b.id).select("*").maybeSingle() : db.from("buildings").insert(row).select("*").maybeSingle();
      const { data, error } = await q;
      if (error) return json({ ok: false, error: /duplicate|unique/i.test(error.message) ? `This site already has a building at /${row.city}/buildings/${row.slug}` : error.message }, 400);
      await purgeCityCache(db, data.city, data.site_id); // building-purge-v1: saved edits show on the live page right away
      return json({ ok: true, building: rowToBuilding(data) });
    }

    if (b.action === "status") {
      const status = b.status === "published" ? "published" : "draft";
      const { data: st, error } = await db.from("buildings").update({ status, updated_at: new Date().toISOString() }).eq("id", b.id).select("city,site_id").maybeSingle();
      if (!error && st) await purgeCityCache(db, st.city, st.site_id);
      return error ? json({ ok: false, error: error.message }, 400) : json({ ok: true, status });
    }

    if (b.action === "delete") {
      const { error } = await db.from("buildings").delete().eq("id", b.id);
      return error ? json({ ok: false, error: error.message }, 400) : json({ ok: true });
    }

    return json({ ok: false, error: "Unknown action" }, 400);
  } catch (err: any) {
    return json({ ok: false, error: String(err?.message || err) }, 500);
  }
};
