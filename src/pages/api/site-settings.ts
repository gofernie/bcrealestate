import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { purgeCache } from "@netlify/functions";

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });

const supabase = createClient(
  import.meta.env.PUBLIC_SUPABASE_URL,
  import.meta.env.SUPABASE_SERVICE_ROLE_KEY
);

function cleanHost(request: Request) {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
  return host.split(",")[0].trim().replace(/^www\./, "").split(":")[0];
}

async function getSiteId(request: Request, id?: string | null) {
  const cleanId = String(id || "").trim();
  if (cleanId && cleanId !== "undefined" && cleanId !== "null") return cleanId;

  const { data, error } = await supabase
    .from("sites")
    .select("id")
    .eq("domain", cleanHost(request))
    .maybeSingle();

  if (error) throw error;
  return data?.id || null;
}

function collectListingPhotoUrls(...values: unknown[]) {
  const urls = new Set<string>();

  const visit = (value: unknown) => {
    if (!value) return;

    if (typeof value === "string") {
      const text = value.trim();

      if (/^https?:\/\/\S+$/i.test(text)) {
        urls.add(text);
        return;
      }

      try {
        if (
          (text.startsWith("[") && text.endsWith("]")) ||
          (text.startsWith("{") && text.endsWith("}"))
        ) {
          visit(JSON.parse(text));
        }
      } catch {}

      return;
    }

    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }

    if (typeof value === "object") {
      Object.values(value as Record<string, unknown>).forEach(visit);
    }
  };

  values.forEach(visit);
  return [...urls].slice(0, 80);
}
export const GET: APIRoute = async ({ request, url }) => {
  try {
    const siteId = await getSiteId(request, url.searchParams.get("id"));
    if (!siteId) return json({ ok: false, error: "Site not found." }, 404);

    const requestedMls = String(
      url.searchParams.get("listing_mls") || ""
    ).trim();

    if (requestedMls) {
      // listing-photos-v2: any copy of the MLS® (two boards can share one, and the old .maybeSingle() failed on that),
      // active first; if the cache has no photos, ask Repliers directly
      const mlsClean = requestedMls.replace(/[^A-Za-z0-9]/g, "");
      const { data: rows, error: listingError } = await supabase
        .from("listing_rows")
        .select("*")
        .eq("mls_number", mlsClean)
        .limit(5);

      if (listingError) {
        return json({ ok: false, error: listingError.message }, 500);
      }

      const sorted = (rows || []).sort((a: any, b: any) => Number(b?.status === "A") - Number(a?.status === "A"));
      let images: string[] = [];
      for (const listing of sorted) {
        images = collectListingPhotoUrls(listing?.images, listing?.photos, listing?.photo_urls, listing?.image_urls, listing?.primary_image, listing?.image_url);
        if (images.length) break;
      }

      if (!images.length) {
        try {
          const key = String(import.meta.env.REPLIERS_API_KEY || "");
          const base = String(import.meta.env.REPLIERS_BASE_URL || "https://api.repliers.io");
          if (key) {
            const r = await fetch(`${base}/listings?mlsNumber=${encodeURIComponent(mlsClean)}&fields=mlsNumber,images,status`, { headers: { "REPLIERS-API-KEY": key }, signal: AbortSignal.timeout(6000) });
            if (r.ok) {
              const j: any = await r.json();
              const imgs: string[] = ((j?.listings || []).find((l: any) => Array.isArray(l?.images) && l.images.length)?.images || []);
              images = imgs.map((v) => String(v || "").trim()).filter(Boolean).map((v) => (/^https?:\/\//i.test(v) ? v : `https://cdn.repliers.io/${v.replace(/^\/+/, "")}?class=large`));
            }
          }
        } catch (e) { console.warn("listing photo lookup failed", (e as any)?.message || e); }
      }

      if (!images.length) {
        return json({ ok: false, error: sorted.length ? "That listing has no photos yet." : `MLS® ${mlsClean} wasn't found. Check the number; it needs to be an active listing.` });
      }

      return json({ ok: true, images });
    }

    const { data, error } = await supabase
      .from("sites")
      .select("*")
      .eq("id", siteId)
      .maybeSingle();

    if (error) return json({ ok: false, error: error.message }, 500);
    let agent: Record<string, any> | null = null;
    if (data?.agent_id) {
      const { data: agentData, error: agentError } = await supabase
        .from("agents")
        .select("name, title, phone, email")
        .eq("id", data.agent_id)
        .maybeSingle();

      if (agentError) {
        return json({ ok: false, error: agentError.message }, 500);
      }

      agent = agentData;
    }

    return json({
      ok: true,
      data: {
        ...data,
        ...(agent
          ? {
              agentName: agent.name || "",
              agentTitle: agent.title || "",
              phone: agent.phone || "",
              email: agent.email || "",
            }
          : {}),
        accentColor: data?.accent_color || "#2f6f73",
        savedColours: Array.isArray(data?.saved_colours)
          ? data.saved_colours
          : [],
      },
    });
  } catch (error: any) {
    return json({ ok: false, error: error?.message || "Could not load site settings." }, 500);
  }
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const data = body?.data || {};
    const siteId = await getSiteId(request, body?.id);
    if (!siteId) return json({ ok: false, error: "Site not found." }, 404);

    const accentColor = String(data.accentColor || "").trim();
    if (accentColor && !/^#[0-9a-f]{6}$/i.test(accentColor)) {
      return json({ ok: false, error: "Accent colour must be a six-digit hex colour." }, 400);
    }

    const rawSecondaryMarkets = Array.isArray(data.secondaryMarkets)
      ? data.secondaryMarkets
      : [];

    const secondaryMarkets = rawSecondaryMarkets
      .map((market: any) => ({
        city: String(market?.city || "")
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, ""),
        label: String(market?.label || "").trim().slice(0, 80),
        imageUrl: String(market?.imageUrl || "").trim().slice(0, 1000),
        featuredMls: String(market?.featuredMls || market?.featured_mls || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 20),
        images: { hero: String(market?.images?.hero || '').slice(0, 1000), card: String(market?.images?.card || '').slice(0, 1000) },
      }))
      .filter((market: any) => market.city)
      .slice(0, 3);

    const uniqueCities = new Set(
      secondaryMarkets.map((market: any) => market.city)
    );

    if (uniqueCities.size !== secondaryMarkets.length) {
      return json(
        { ok: false, error: "Each secondary market can only be selected once." },
        400
      );
    }

    if (
      data.city &&
      secondaryMarkets.some(
        (market: any) =>
          market.city === String(data.city).trim().toLowerCase()
      )
    ) {
      return json(
        {
          ok: false,
          error: "The primary market cannot also be a secondary market.",
        },
        400
      );
    }

    const savedColours = Array.from(
      new Map(
        (Array.isArray(data.savedColours) ? data.savedColours : [])
          .map((item: any) => {
            const colour = String(item?.colour || "")
              .trim()
              .toLowerCase();

            if (!/^#[0-9a-f]{6}$/.test(colour)) return null;

            return [
              colour,
              {
                colour,
                name: String(item?.name || colour.toUpperCase())
                  .trim()
                  .slice(0, 40),
              },
            ];
          })
          .filter(Boolean)
      ).values()
    ).slice(0, 20);
    const featuredListingMls = String(data.featuredListingMls || "")
      .trim()
      .replace(/\s+/g, "")
      .slice(0, 80) || null;

    let rawFeaturedListingImages: any = data.featuredListingImages;

    if (typeof rawFeaturedListingImages === "string") {
      try {
        rawFeaturedListingImages = JSON.parse(
          rawFeaturedListingImages || "{}"
        );
      } catch {
        rawFeaturedListingImages = {};
      }
    }

    const cleanFeaturedImageUrl = (value: unknown) => {
      const url = String(value || "").trim();

      if (!url || url.length > 2000) return null;

      try {
        const parsed = new URL(url);
        return /^https?:$/.test(parsed.protocol) ? parsed.href : null;
      } catch {
        return null;
      }
    };

    const featuredListingImages = {
      hero: cleanFeaturedImageUrl(
        rawFeaturedListingImages?.hero
      ),
      card: cleanFeaturedImageUrl(
        rawFeaturedListingImages?.card
      ),
    };

    const { error } = await supabase
      .from("sites")
      .update({
        site_name: data.siteName || data.site_name,
        accent_color: accentColor || null,
        saved_colours: savedColours,
        city: data.city,
        hero_eyebrow: data.heroEyebrow,
        hero_heading: data.heroHeading,
        hero_copy: data.heroIntro,
        intro_copy: data.cityIntro,
        bio: String(data.agentBio || "").trim() || null,
        contact_copy: String(data.agentContactCopy || "").trim() || null,
        about_text: String(data.aboutText || "").trim() || null,
        about_facts: String(data.aboutFacts || "").split(/\r?\n/).map((l) => { const i = l.indexOf(":"); return i > 0 ? { label: l.slice(0, i).trim(), value: l.slice(i + 1).trim() } : null; }).filter((f) => f && f.label && f.value),
        secondary_markets: secondaryMarkets,
        featured_listing_mls: featuredListingMls,
        featured_listing_images: featuredListingImages,
      })
      .eq("id", siteId);

    if (error) return json({ ok: false, error: error.message }, 500);
    /* market-hero-v1: per-market hero text, saved on its own so a missing column can't block the main save */
    try {
      let raw: any = data.heroTextByCity; if (typeof raw === "string") raw = JSON.parse(raw || "{}");
      if (raw && typeof raw === "object") {
        const clip = (v: any, n: number) => String(v || "").replace(/[<>]/g, "").trim().slice(0, n);
        const out: Record<string, any> = {};
        for (const [k, v] of Object.entries(raw).slice(0, 12)) {
          const key = String(k).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); const t: any = v || {};
          const row = { kicker: clip(t.kicker, 60), line1: clip(t.line1, 80), line2: clip(t.line2, 80) };
          if (key && (row.kicker || row.line1 || row.line2)) out[key] = row;
        }
        const { error: hErr } = await supabase.from("sites").update({ hero_text_by_city: out }).eq("id", siteId);
        if (hErr) console.error("hero_text_by_city save failed (run migration 20261208000000?)", hErr.message);
      }
    } catch (e) { console.error("hero text parse failed", e); }
    /* site-redirects-v1: old addresses → new pages, saved on its own (needs the sites.redirects column) */
    if (typeof data.redirectsText === "string") {
      const { parseRedirects, clearRedirectMemo } = await import("../../lib/siteRedirects");
      const { error: rErr } = await supabase.from("sites").update({ redirects: parseRedirects(data.redirectsText) }).eq("id", siteId);
      if (rErr) console.error("redirects save failed (add the sites.redirects column)", rErr.message); else clearRedirectMemo();
    }
    /* colour-mode-v1: banner colour mode, saved on its own so a missing column cannot block the main save */
    try {
      const cm = String(data.colourMode || "").toLowerCase();
      if (["muted", "vibrant", "original"].includes(cm)) {
        const { error: cErr } = await supabase.from("sites").update({ colour_mode: cm }).eq("id", siteId);
        if (cErr) console.error("colour_mode save failed (run migration 20261215000000?)", cErr.message);
      }
    } catch (e) { console.error("colour mode save failed", e); }
    /* banner-style-v1: banner style, saved on its own so a missing column cannot block the main save */
    try {
      if (typeof data.bannerStyle === "string") {
        const bs = String(data.bannerStyle || "").toLowerCase();
        if (["", "midcentury", "paper", "linework", "isometric", "riso"].includes(bs)) {
          const { error: bErr } = await supabase.from("sites").update({ banner_style: bs || null }).eq("id", siteId);
          if (bErr) console.error("banner_style save failed (add the sites.banner_style column)", bErr.message);
        }
      }
    } catch (e) { console.error("banner style save failed", e); }
    // settings-purge-v1: cached pages on this site's domain keep the old colour/copy until purged
    try {
      const { data: dr } = await supabase.from("sites").select("domain, city").eq("id", siteId).maybeSingle();
      const d = String(dr?.domain || "").trim().toLowerCase().replace(/^www\./, "");
      const slug = (v: any) => String(v || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      const tag = "host-" + slug(d);
      if (d && d !== "bc.realestate" && !import.meta.env.DEV) await purgeCache({ tags: [tag] });
      // settings-purge-v2: on bc.realestate clear just this city's pages (Victoria's settings also feed Greater Victoria)
      if (d === "bc.realestate" && dr?.city && !import.meta.env.DEV) {
        const c = slug(dr.city);
        await purgeCache({ tags: ["city-" + c, ...(c === "victoria" ? ["city-greater-victoria"] : [])] });
      }
    } catch (e) { console.error("settings cache purge failed", e); }
    const { data: site, error: siteLookupError } = await supabase
      .from("sites")
      .select("agent_id")
      .eq("id", siteId)
      .maybeSingle();

    if (siteLookupError) {
      return json({ ok: false, error: siteLookupError.message }, 500);
    }

    if (site?.agent_id) {
      const { error: agentError } = await supabase
        .from("agents")
        .update({
          name: String(data.agentName || "").trim() || null,
          title: String(data.agentTitle || "").trim() || null,
          phone: String(data.phone || "").trim() || null,
          email: String(data.email || "").trim() || null,
        })
        .eq("id", site.agent_id);

      if (agentError) {
        return json({ ok: false, error: agentError.message }, 500);
      }
    }

    return json({ ok: true });
  } catch (error: any) {
    return json({ ok: false, error: error?.message || "Could not save site settings." }, 500);
  }
};
