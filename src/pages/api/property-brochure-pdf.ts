import type { APIRoute } from "astro";
import { PDFDocument, StandardFonts, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } from "pdf-lib";
import sharp from "sharp";
import QRCode from "qrcode";
import { createClient } from "@supabase/supabase-js";
import { getAgentForSite } from "../../lib/getAgentForSite";

export const prerender = false;

const clean = (value: unknown, fallback = "") =>
  String(value ?? fallback).trim();

const printable = (value: unknown, fallback = "") =>
  clean(value, fallback)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const first = (row: Record<string, any> | null, names: string[], fallback = "") => {
  for (const name of names) {
    const value = printable(row?.[name]);
    if (value) return value;
  }
  return fallback;
};

const safeUrl = (value: unknown) => {
  try {
    const raw = clean(value); const url = new URL(raw.startsWith("/") && (globalThis as any).__brochureOrigin ? (globalThis as any).__brochureOrigin + raw : raw); // brochure-branding-v1: relative paths work
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : "";
  } catch {
    return "";
  }
};

const uniqueUrls = (value: unknown) =>
  Array.from(
    new Set((Array.isArray(value) ? value : []).map(safeUrl).filter(Boolean))
  ) as string[];

const fetchBytes = async (url: string) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(18000) });
  if (!response.ok) throw new Error(`Could not retrieve image (${response.status}).`);
  const contentType = clean(response.headers.get("content-type")).toLowerCase();
  return { bytes: new Uint8Array(await response.arrayBuffer()), contentType };
};

const embedRaster = async (pdf: PDFDocument, url: string) => {
  const { bytes, contentType } = await fetchBytes(url);
  if (contentType.includes("png") || /\.png(?:\?|$)/i.test(url)) {
    return pdf.embedPng(bytes);
  }
  if (contentType.includes("jpeg") || contentType.includes("jpg") || /\.jpe?g(?:\?|$)/i.test(url)) return pdf.embedJpg(bytes);
  return pdf.embedPng(await sharp(bytes).png().toBuffer()); // brochure-branding-v1: WebP/AVIF/SVG/GIF headshots and logos
};

const fit = (width: number, height: number, maxWidth: number, maxHeight: number) => {
  const scale = Math.min(maxWidth / width, maxHeight / height);
  return { width: width * scale, height: height * scale };
};

const cover = (width: number, height: number, boxWidth: number, boxHeight: number) => {
  const scale = Math.max(boxWidth / width, boxHeight / height);
  return { width: width * scale, height: height * scale };
};

const hexColor = (value: string) => {
  const match = value.match(/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
  return match
    ? rgb(
        parseInt(match[1], 16) / 255,
        parseInt(match[2], 16) / 255,
        parseInt(match[3], 16) / 255
      )
    : rgb(0.086, 0.49, 0.31);
};

const wrapLines = (text: string, font: any, size: number, maxWidth: number) => {
  const words = printable(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (!line || font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
};

// editorial-brochure-v2
const drawFitImage = (
  page: any,
  image: any,
  x: number,
  y: number,
  width: number,
  height: number,
  background = rgb(0.95, 0.96, 0.95)
) => {
  page.drawRectangle({ x, y, width, height, color: background });
  if (!image) return;
  const size = fit(image.width, image.height, width, height);
  page.drawImage(image, {
    x: x + (width - size.width) / 2,
    y: y + (height - size.height) / 2,
    width: size.width,
    height: size.height,
  });
};

// property-brochure-v3
const drawCoverImage = (
  page: any,
  image: any,
  x: number,
  y: number,
  width: number,
  height: number,
  background = rgb(0.95, 0.96, 0.95)
) => {
  page.drawRectangle({ x, y, width, height, color: background });
  if (!image) return;
  const size = cover(image.width, image.height, width, height);
  // brochure-v4: clip to the box, so a photo never spills over headings or off the page edge
  page.pushOperators(pushGraphicsState(), rectangle(x, y, width, height), clip(), endPath());
  page.drawImage(image, {
    x: x + (width - size.width) / 2,
    y: y + (height - size.height) / 2,
    width: size.width,
    height: size.height,
  });
  page.pushOperators(popGraphicsState());
};

// brochure-v4: is this image really a floor plan? Plans are mostly white paper with thin dark lines and little colour;
// a listing photo (aerial, exterior) is neither. Checked on a small copy so it's quick.
const looksLikeFloorplan = async (bytes: Uint8Array) => {
  try {
    const { data, info } = await sharp(bytes).resize(96, 96, { fit: "inside" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let light = 0, colourful = 0;
    const n = info.width * info.height;
    for (let i = 0; i < data.length; i += info.channels) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      if (min > 215) light++;
      if (max - min > 60) colourful++;
    }
    return light / n > 0.45 && colourful / n < 0.25;
  } catch { return true; }
};

// Room helpers shared by the rooms page and the floor plan page
const LEVEL_RANK = (l: string) => { const t = l.toLowerCase(); return /main|ground|first|entry/.test(t) ? 0 : /second|upper|top|third|loft/.test(t) ? 1 : /lower|below/.test(t) ? 2 : /basement/.test(t) ? 3 : 4; };
const ROOM_RANK = (n: string) => /primary|master/i.test(n) ? 1 : /bed/i.test(n) ? 2 : /bath|ensuite|powder|\dpc/i.test(n) ? 3 : /kitchen|dining|living|great|family|rec|media/i.test(n) ? 0 : 5;
const ROOM_TINT = (n: string) => /bed|primary|master/i.test(n) ? [0.94, 0.92, 0.97] : /bath|ensuite|powder|\dpc/i.test(n) ? [0.9, 0.95, 0.97] : /kitchen|dining|pantry/i.test(n) ? [0.98, 0.93, 0.89] : /living|family|rec|great|media/i.test(n) ? [0.91, 0.95, 0.92] : [0.94, 0.95, 0.95];
const sqftOfDims = (a: string, b: string) => {
  const ft = (t: string) => { const m = String(t).match(/(\d+(?:\.\d+)?)'\s*(?:(\d+)"?)?/); return m ? +m[1] + (+m[2] || 0) / 12 : 0; };
  const v = ft(a) * ft(b); return v > 4 && v < 3000 ? Math.round(v) : 0;
};
const levelSummary = (list: any[]) => {
  const beds = list.filter((r) => /bed/i.test(r.label)).length;
  const baths = list.filter((r) => /bath|ensuite|powder|\dpc/i.test(r.label)).reduce((t, r) => t + (/partial|half|powder|2.?pc|2.?piece/i.test(r.label) ? 0.5 : 1), 0);
  return [beds ? `${beds} bed` : "", baths ? `${baths} bath` : ""].filter(Boolean).join(" | ");
};

const titleCase = (value: unknown) =>
  printable(value)
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const haversineKm = (lat1: number, lng1: number, lat2: number, lng2: number) => {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(lat2 - lat1);
  const dLng = radians(lng2 - lng1);
  const value =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) *
    Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
};

const formatRoomDimension = (value: unknown) => {
  const text = printable(value);
  if (!text) return "";
  const spaced = text.match(/^(\d+)\s+(\d+)$/);
  if (spaced) return `${spaced[1]}' ${spaced[2]}\"`;
  if (/^\d+$/.test(text)) return `${text}'`;
  return text
    .replace(/\s*ft\s*/gi, "' ")
    .replace(/\s*in\s*/gi, '\"')
    .trim();
};

export const POST: APIRoute = async ({ request }) => {
  (globalThis as any).__brochureOrigin = new URL(request.url).origin;
  try {
    const body = await request.json();
    const floorplans = uniqueUrls(body?.floorplans).slice(0, 4);
    const floorplanUrls = new Set(floorplans.map((url) => url.split("?")[0]));
    const images = uniqueUrls(body?.images)
      .filter((url) => !floorplanUrls.has(url.split("?")[0]))
      .slice(0, 14);
    const rooms = Array.isArray(body?.rooms) ? body.rooms.slice(0, 18) : [];

    if (!images.length) {
      return new Response(JSON.stringify({ error: "No listing photos were supplied." }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const siteId = clean(body?.siteId);
    const city = printable(body?.city, "BC");
    const hostname = clean(body?.hostname)
      .toLowerCase()
      .replace(/^www\./, "");
    let siteRow: Record<string, any> | null = null;

    if (import.meta.env.PUBLIC_SUPABASE_URL && import.meta.env.SUPABASE_SERVICE_ROLE_KEY) {
      const supabase = createClient(
        import.meta.env.PUBLIC_SUPABASE_URL,
        import.meta.env.SUPABASE_SERVICE_ROLE_KEY
      );

      if (siteId) {
        const { data } = await supabase
          .from("sites")
          .select("*")
          .eq("id", siteId)
          .limit(1)
          .maybeSingle();
        siteRow = data || null;
      }

      if (!siteRow && hostname) {
        const { data } = await supabase
          .from("sites")
          .select("*")
          .eq("domain", hostname)
          .limit(1)
          .maybeSingle();
        siteRow = data || null;
      }

      if (!siteRow && city) {
        const { data } = await supabase
          .from("sites")
          .select("*")
          .eq("city", city.toLowerCase())
          .limit(1)
          .maybeSingle();
        siteRow = data || null;
      }
    }


    const ink = rgb(0.055, 0.13, 0.19);
    const muted = rgb(0.31, 0.36, 0.39);
    const pale = rgb(0.955, 0.965, 0.96);
    const white = rgb(1, 1, 1);
    const agent = await getAgentForSite(siteRow);
    const realAgent = agent && !/bc\.realestate/i.test(String((agent as any).name || "")) ? agent : null;
    const requestedAccent = printable(body?.accentColor);
    const accent = hexColor(
      /^#[0-9a-f]{6}$/i.test(requestedAccent)
        ? requestedAccent
        : first(
            agent,
            ["accent_color", "brand_color", "accentColor", "brandColor"],
            first(
              siteRow,
              ["accent_color", "brand_color", "accentColor", "brandColor"],
              "#167d4f"
            )
          )
    );

    const agentName = first(
      agent,
      ["name", "agent_name", "realtor_name", "owner_name"],
      first(realAgent, ["name"], first(siteRow, ["agent_name", "realtor_name", "owner_name"], "Chris Crump"))
    );
    const brokerage = first(
      agent,
      ["brokerage"],
      first(siteRow, ["brokerage", "brokerage_name", "company_name"])
    );
    const phone = first(
      agent,
      ["phone", "agent_phone", "contact_phone"],
      first(realAgent, ["phone"], first(siteRow, ["agent_phone", "phone", "contact_phone"], "250-619-0390"))
    );
    const email = first(
      agent,
      ["email", "agent_email", "contact_email"],
      first(realAgent, ["email"], first(siteRow, ["agent_email", "email", "contact_email"], "chris@crump.ca"))
    );
    const siteName = siteId ? first(siteRow, ["site_name"], `${titleCase(city)} Homes`) : `${titleCase(city)} Homes`;
    const agentPhotoUrl = safeUrl(
      first(
        agent,
        [
          "photo",
          "photo_url",
          "agent_photo",
          "agent_photo_url",
          "headshot",
          "headshot_url",
          "headshot_cutout_url",
          "cutout_url"
        ],
        first(realAgent, ["photo_url"], first(siteRow, ["agent_photo", "agent_photo_url", "headshot", "headshot_url"]))
      )
    );
    const logoUrl = safeUrl(first(siteRow, ["brand_logo", "brand_logo_url", "logo", "logo_url"]));

    const address = printable(body?.address, "Featured property");
    const price = printable(body?.price);
    const beds = printable(body?.beds);
    const baths = printable(body?.baths);
    const sqft = printable(body?.sqft);
    const year = printable(body?.year);
    const propertyType = printable(body?.propertyType, "Home");
    // brochure-friendly-labels-v1
    const propertyTypeKey = propertyType.toLowerCase().replace(/[_-]+/g, " ").trim();
    const propertyTypeLabel =
      propertyTypeKey === "house" ||
      propertyTypeKey === "home" ||
      propertyTypeKey === "single family residence" ||
      propertyTypeKey === "single family"
        ? "Single Family Home"
        : propertyTypeKey === "condo" ||
            propertyTypeKey === "apartment" ||
            propertyTypeKey === "condominium"
          ? "Condo"
          : propertyTypeKey === "townhouse" || propertyTypeKey === "townhome"
            ? "Townhome"
            : propertyTypeKey === "mobile" ||
                propertyTypeKey === "mobile home" ||
                propertyTypeKey === "manufactured" ||
                propertyTypeKey === "manufactured home"
              ? "Mobile Home"
              : propertyTypeKey === "land" || propertyTypeKey === "lot"
                ? "Land"
                : propertyTypeKey === "multi family" || propertyTypeKey === "multifamily"
                  ? "Multi-Family Home"
                  : titleCase(propertyType);
    const area = titleCase(body?.area);
    const mls = printable(body?.mls, "30166546");
    const description = printable(
      body?.description,
      "Contact us for full property details."
    ).replace(/\s*\(id:\s*\d+\)\s*$/i, "");
    const listingUrl = safeUrl(body?.listingUrl) || request.headers.get("origin") || "https://bc.realestate";
    const latitude = Number(body?.lat);
    const longitude = Number(body?.lng);
    let censusRow: Record<string, any> | null = null;
    let nearbyAmenities: Array<Record<string, any> & { distanceKm: number }> = [];

    if (import.meta.env.PUBLIC_SUPABASE_URL && import.meta.env.SUPABASE_SERVICE_ROLE_KEY) {
      const dataClient = createClient(
        import.meta.env.PUBLIC_SUPABASE_URL,
        import.meta.env.SUPABASE_SERVICE_ROLE_KEY
      );

      try {
        const { data } = await dataClient
          .from("neighbourhood_census_data")
          .select("*")
          .ilike("city", city)
          .limit(100);
        const normalizedArea = clean(area).toLowerCase();
        censusRow = (data || []).find((row: any) => {
          const candidate = clean(
            row.neighbourhood || row.area || row.name || row.normalized_area
          ).toLowerCase();
          return normalizedArea && candidate === normalizedArea;
        }) || null;
      } catch (error) {
        console.warn("Brochure census lookup failed:", error);
      }

      if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
        try {
          const latitudeDelta = 0.025;
          const longitudeDelta = 0.035;
          const { data } = await dataClient
            .from("osm_amenities")
            .select("name,category,lat,lng")
            .gte("lat", latitude - latitudeDelta)
            .lte("lat", latitude + latitudeDelta)
            .gte("lng", longitude - longitudeDelta)
            .lte("lng", longitude + longitudeDelta)
            .limit(1000);

          nearbyAmenities = (data || [])
            .map((row: any) => ({
              ...row,
              distanceKm: haversineKm(latitude, longitude, Number(row.lat), Number(row.lng)),
            }))
            .filter((row: any) => Number.isFinite(row.distanceKm) && row.distanceKm <= 3)
            .sort((a: any, b: any) => a.distanceKm - b.distanceKm);
        } catch (error) {
          console.warn("Brochure OSM lookup failed:", error);
        }
      }
    }

    // enriched-map-area-story-v1
    let areaListingRows: Array<Record<string, any>> = [];
    if (
      import.meta.env.PUBLIC_SUPABASE_URL &&
      import.meta.env.SUPABASE_SERVICE_ROLE_KEY &&
      clean(area)
    ) {
      try {
        const listingClient = createClient(
          import.meta.env.PUBLIC_SUPABASE_URL,
          import.meta.env.SUPABASE_SERVICE_ROLE_KEY
        );
        const { data, error } = await listingClient
          .from("listing_rows")
          .select("price,normalized_type")
          .eq("city", clean(city).toLowerCase())
          .eq("normalized_area", clean(area).toLowerCase())
          .in("status", ["I", "A"])
          .limit(1000);
        if (error) throw error;
        areaListingRows = data || [];
      } catch (error) {
        console.warn("Brochure neighbourhood listing stats failed:", error);
      }
    }

    // brochure-neighbourhood-map-v1
    const mapCategoryDefinitions = [
      { label: "School", keys: ["school"], color: "0xC62838" },
      { label: "Park or trail", keys: ["park", "trail", "playground"], color: "0xC62838" },
      { label: "Food or coffee", keys: ["restaurant", "cafe", "coffee"], color: "0xC62838" },
      { label: "Groceries or shops", keys: ["grocery", "supermarket", "shop"], color: "0xC62838" },
      { label: "Health or pharmacy", keys: ["medical", "doctor", "clinic", "pharmacy"], color: "0xC62838" },
    ];

    const usedNames = new Set<string>();
    const mapAmenities = mapCategoryDefinitions
      .map((definition) => {
        // brochure-v4: a real name only, and never the same place twice (Save-On-Foods was grocery and pharmacy)
        const amenity = nearbyAmenities.find((item: any) => {
          const category = clean(item.category).toLowerCase();
          const name = clean(item.name).toLowerCase();
          return name && !usedNames.has(name) && definition.keys.some((key) => category.includes(key));
        });
        if (amenity) usedNames.add(clean(amenity.name).toLowerCase());
        return amenity ? { ...definition, amenity } : null;
      })
      .filter(Boolean) as Array<{
        label: string;
        color: string;
        amenity: Record<string, any> & { distanceKm: number };
      }>;

    const pdf = await PDFDocument.create();
    const regular = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const serif = await pdf.embedFont(StandardFonts.TimesRoman);
    const serifBold = await pdf.embedFont(StandardFonts.TimesRomanBold);
    const hero = await embedRaster(pdf, images[0]);

    const qrDataUrl = await QRCode.toDataURL(listingUrl, {
      width: 420,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#102333", light: "#FFFFFF" },
    });
    const qr = await pdf.embedPng(qrDataUrl);

    let agentPhoto: any = null;
    let logo: any = null;
    try { if (agentPhotoUrl) agentPhoto = await embedRaster(pdf, agentPhotoUrl); } catch {}
    try { if (logoUrl) logo = await embedRaster(pdf, logoUrl); } catch {}

    const embeddedImages: any[] = [];
    for (const url of images) {
      try { embeddedImages.push(await embedRaster(pdf, url)); } catch { embeddedImages.push(null); }
    }
    const galleryImages = embeddedImages
      .slice(1)
      .filter(Boolean)
      .sort((a: any, b: any) => {
        const aLandscape = a.width / a.height >= 1.18 ? 1 : 0;
        const bLandscape = b.width / b.height >= 1.18 ? 1 : 0;
        return bLandscape - aLandscape || (b.width / b.height) - (a.width / a.height);
      });

    const embeddedFloorplans: any[] = [];
    for (const url of floorplans) {
      try {
        const { bytes, contentType } = await fetchBytes(url);
        if (!(await looksLikeFloorplan(bytes))) { console.warn("Brochure: skipped a 'floorplan' that looks like a photo:", url); continue; }
        embeddedFloorplans.push(contentType.includes("png") || /\.png(?:\?|$)/i.test(url) ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes));
      } catch {}
    }

    // Rooms grouped by floor (main first), each floor sorted living -> bedrooms -> baths -> the rest
    const roomRows = rooms.map((room: any) => {
      const label = printable(room?.label || room?.room_label || room?.room_type, "Room");
      const length = formatRoomDimension(room?.length), widthValue = formatRoomDimension(room?.width);
      return { label, level: titleCase(printable(room?.level, "Other")) || "Other", dims: [length, widthValue].filter(Boolean).join(" x "), area: sqftOfDims(length, widthValue) };
    });
    const levels = [...new Set(roomRows.map((r: any) => r.level))].sort((a: any, b: any) => LEVEL_RANK(a) - LEVEL_RANK(b))
      .map((level: any) => ({ level, rooms: roomRows.filter((r: any) => r.level === level).sort((a: any, b: any) => ROOM_RANK(a.label) - ROOM_RANK(b.label)) }));

    // Light tint of the accent for labels on dark panels (the plain accent disappears on navy)
    const lift = (c: any, t: number) => rgb(c.red + (1 - c.red) * t, c.green + (1 - c.green) * t, c.blue + (1 - c.blue) * t);
    const accentLight = lift(accent, 0.62);

    // Description, split into whole sentences (used for "what stands out" and highlights)
    const sentences = (description.match(/[^.!?]+[.!?]+/g) || [description]).map((t) => t.trim()).filter((t) => t.length > 25);
    const STANDOUT = /view|deck|patio|suite|separate entrance|garage|updated|renovat|kitchen|fireplace|yard|lot|zoning|walk|trail|ski|lake|river|ocean|private|quiet|workshop|shop|basement|character|light/i;
    const standout = sentences.filter((t) => !/^welcome/i.test(t)).sort((a, b) => (STANDOUT.test(b) ? 1 : 0) - (STANDOUT.test(a) ? 1 : 0)).slice(0, 3);
    const zoning = (description.match(/\b([A-Z]{1,3}-?[A-Z0-9]{1,4})\s+zon/) || [])[1];
    const featureHits = [
      /separate entrance|in-law|suite|mortgage helper/i.test(description) && "Suite potential with a separate entrance",
      /garage/i.test(description) && (/heated[^.]{0,30}garage/i.test(description) ? "Heated garage" : "Garage"),
      /deck|patio/i.test(description) && (/view/i.test(description) ? "Deck with views" : "Outdoor deck or patio"),
      /fireplace|wood stove/i.test(description) && "Fireplace or wood stove",
      /shed|workshop|\bshop\b/i.test(description) && "Extra storage: shed or workshop",
      /renovat|updated|new roof|new windows/i.test(description) && "Updated over the years",
      zoning && `Zoned ${zoning}`,
    ].filter(Boolean) as string[];

    let neighbourhoodMap: any = null;
    const staticMapsKey =
      import.meta.env.GOOGLE_MAPS_API_KEY ||
      import.meta.env.PUBLIC_GOOGLE_MAPS_API_KEY ||
      "";

    if (
      staticMapsKey &&
      Number.isFinite(latitude) &&
      Number.isFinite(longitude)
    ) {
      try {
        const params = new URLSearchParams({
          size: "640x315",
          scale: "2",
          maptype: "roadmap",
          key: staticMapsKey,
        });
        params.append("markers", `color:0x102333|label:H|${latitude},${longitude}`);
        // unified-map-markers-v1
        params.append("style", "feature:poi|visibility:off");
        params.append("style", "feature:transit|visibility:off");
        mapAmenities.forEach((item, index) => {
          params.append(
            "markers",
            `color:${item.color}|label:${index + 1}|${item.amenity.lat},${item.amenity.lng}`
          );
        });
        neighbourhoodMap = await embedRaster(
          pdf,
          `https://maps.googleapis.com/maps/api/staticmap?${params.toString()}`
        );
      } catch (error) {
        console.warn("Brochure neighbourhood map failed:", error);
      }
    }

    const addPageNumber = (page: any, number: number) => {
      page.drawText(`${number}  |  ${printable(siteName).toUpperCase()}`, {
        x: 42,
        y: 24,
        size: 7.5,
        font: bold,
        color: muted,
      });
    };

    // 1. Cover
    {
      const page = pdf.addPage([612, 792]);
      const size = cover(hero.width, hero.height, 612, 792);
      page.drawImage(hero, {
        x: (612 - size.width) / 2,
        y: (792 - size.height) / 2,
        width: size.width,
        height: size.height,
      });
      const addressLines = wrapLines(address, bold, 31, 510).slice(0, 3); // cover-overlay-fit-v1: panel sized to the text
      const coverTop = 96 + (addressLines.length - 1) * 37 + 40;
      page.drawRectangle({ x: 0, y: 0, width: 612, height: coverTop + 26, color: rgb(0.02, 0.07, 0.1), opacity: 0.78 });
      page.drawRectangle({ x: 0, y: 0, width: 10, height: 792, color: accent });
      page.drawText(printable(siteName).toUpperCase(), { x: 44, y: coverTop, size: 9, font: bold, color: white });
      addressLines.forEach((line, index) => page.drawText(line, { x: 44, y: 96 + (addressLines.length - 1 - index) * 37, size: 31, font: bold, color: white }));
      page.drawText(price, { x: 44, y: 54, size: 23, font: bold, color: white });
      const details = [beds && `${beds} bed`, baths && `${baths} bath`, sqft && `${sqft} sq ft`, mls && `MLS ${mls}`].filter(Boolean).join("  |  ");
      page.drawText(details, { x: 44, y: 30, size: 10.5, font: regular, color: white });
    }

    // 2. Overview
    {
      const page = pdf.addPage([612, 792]);
      page.drawRectangle({ x: 0, y: 0, width: 612, height: 792, color: white });
      page.drawRectangle({ x: 0, y: 752, width: 612, height: 40, color: accent });
      page.drawText("PROPERTY OVERVIEW", { x: 42, y: 718, size: 10, font: bold, color: accent });
      page.drawText(address, { x: 42, y: 682, size: 24, font: bold, color: ink });

      const facts = [
        ["PRICE", price], ["TYPE", propertyTypeLabel], ["BEDROOMS", beds],
        ["BATHROOMS", baths], ["INTERIOR", sqft && `${sqft} sq ft`],
        ["YEAR BUILT", year], ["AREA", area || city], ["MLS", mls],
      ].filter(([, value]) => value);
      facts.forEach(([label, value], index) => {
        const column = index % 2;
        const row = Math.floor(index / 2);
        const x = 42 + column * 268;
        const y = 625 - row * 54;
        page.drawText(label, { x, y, size: 7.5, font: bold, color: muted });
        page.drawText(printable(value), { x, y: y - 20, size: 13, font: bold, color: ink });
      });

      page.drawLine({ start: { x: 42, y: 398 }, end: { x: 570, y: 398 }, thickness: 0.8, color: rgb(0.82, 0.85, 0.86) });
      page.drawText("THE PROPERTY", { x: 42, y: 370, size: 9, font: bold, color: accent });
      const lines = wrapLines(description, regular, 10.4, 528).slice(0, 14);
      lines.forEach((line, index) => page.drawText(line, { x: 42, y: 342 - index * 15, size: 10.4, font: regular, color: ink }));
      addPageNumber(page, 2);
    }

    // 3. Architecture and setting.
    {
      const page = pdf.addPage([612, 792]);
      page.drawRectangle({ x: 0, y: 0, width: 612, height: 792, color: white });
      page.drawText("THE SETTING", { x: 52, y: 724, size: 7.5, font: bold, color: accent });
      page.drawText(`${propertyTypeLabel} in ${titleCase(area || city)}`.slice(0, 44), { x: 52, y: 684, size: 24, font: bold, color: ink });
      page.drawText([year && `Built ${year}`, sqft && `${sqft} sq ft`, [area, city].filter(Boolean).map(titleCase).join(", ")].filter(Boolean).join("  |  "), { x: 52, y: 660, size: 9.5, font: regular, color: muted });

      drawCoverImage(page, galleryImages[0] || embeddedImages[1], 52, 378, 508, 250, pale);
      drawCoverImage(page, galleryImages[1] || galleryImages[0], 52, 116, 238, 232, pale);

      page.drawRectangle({ x: 310, y: 116, width: 250, height: 232, color: ink });
      page.drawRectangle({ x: 310, y: 116, width: 6, height: 232, color: accent });
      page.drawText("WHAT STANDS OUT", { x: 332, y: 322, size: 7.5, font: bold, color: accentLight });
      // Whole sentences only, as many as fit: never cut mid-thought
      let sy = 300;
      for (const sentence of standout) {
        const lines = wrapLines(sentence, regular, 9.2, 210);
        if (sy - lines.length * 13 < 150) break;
        page.drawRectangle({ x: 332, y: sy - 1, width: 3, height: 9, color: accentLight });
        lines.forEach((line, i) => page.drawText(line, { x: 342, y: sy - i * 13, size: 9.2, font: regular, color: white }));
        sy -= lines.length * 13 + 10;
      }

      const locationLine = [area, city].filter(Boolean).map(titleCase).join("  |  ").toUpperCase();
      if (locationLine) {
        page.drawText(locationLine, { x: 332, y: 138, size: 6.5, font: bold, color: rgb(0.7, 0.76, 0.78) });
      }
      addPageNumber(page, 3);
    }

    // 4. Lifestyle editorial spread.
    {
      const page = pdf.addPage([612, 792]);
      page.drawRectangle({ x: 0, y: 0, width: 612, height: 792, color: pale });
      page.drawRectangle({ x: 0, y: 0, width: 12, height: 792, color: accent });
      page.drawText("LIFE AT HOME", { x: 52, y: 724, size: 7.5, font: bold, color: accent });
      page.drawText("Space to gather. Room to retreat.", { x: 52, y: 678, size: 22, font: bold, color: ink });

      drawCoverImage(page, galleryImages[2] || galleryImages[0], 52, 380, 508, 240, white);
      drawCoverImage(page, galleryImages[3] || galleryImages[1], 52, 194, 238, 160, white);
      drawCoverImage(page, galleryImages[4] || galleryImages[2], 322, 194, 238, 160, white);

      page.drawRectangle({ x: 52, y: 52, width: 508, height: 118, color: ink });
      page.drawText("PROPERTY HIGHLIGHTS", { x: 66, y: 148, size: 8, font: bold, color: accentLight });
      const largest = [...roomRows].sort((a: any, b: any) => b.area - a.area)[0];
      const split = levels.filter((l: any) => l.rooms.some((r: any) => /bed/i.test(r.label)))
        .map((l: any) => `${l.rooms.filter((r: any) => /bed/i.test(r.label)).length} on the ${l.level.toLowerCase().replace(/ level$/, "")}`);
      const highlights = [
        beds && `${beds} bedrooms${split.length > 1 ? ` (${split.join(", ")})` : ""}, ${baths} bath${String(baths) === "1" ? "" : "s"}`,
        ...featureHits,
        largest?.area && `Largest room: ${largest.label.toLowerCase()}, about ${largest.area} sq ft`,
        sqft && price && Number(String(price).replace(/[^\d]/g, "")) && `${sqft} sq ft, about $${Math.round(Number(String(price).replace(/[^\d]/g, "")) / Number(String(sqft).replace(/[^\d]/g, ""))).toLocaleString("en-US")} per sq ft`,
      ].filter(Boolean).slice(0, 6) as string[];
      highlights.forEach((line, index) => {
        const col = index % 2, row = Math.floor(index / 2);
        const x = 66 + col * 246, y = 124 - row * 22;
        page.drawRectangle({ x, y: y + 1, width: 5, height: 5, color: accentLight });
        page.drawText(printable(line).slice(0, 52), { x: x + 13, y, size: 9.2, font: regular, color: white });
      });
      addPageNumber(page, 4);
    }
    const floorplanCount = embeddedFloorplans.length;

    const drawRoomMeasurements = (page: any) => {
      // Floors flow down two columns: a floor heading with its bed/bath count, then its rooms with size and sq ft.
      const colW = 250, top = 652, bottom = 190;
      let col = 0, y = top;
      const nextCol = () => { col++; y = top; };
      for (const lvl of levels) {
        if (y - 28 - 24 < bottom) nextCol();
        if (col > 1) break;
        const x = 42 + col * 278;
        page.drawText(lvl.level, { x, y, size: 11, font: bold, color: ink });
        const sum = levelSummary(lvl.rooms);
        if (sum) page.drawText(sum, { x: x + colW - regular.widthOfTextAtSize(sum, 8), y, size: 8, font: regular, color: muted });
        page.drawLine({ start: { x, y: y - 7 }, end: { x: x + colW, y: y - 7 }, thickness: 1.4, color: ink });
        y -= 26;
        for (const r of lvl.rooms) {
          if (y < bottom) { nextCol(); if (col > 1) break; }
          const cx = 42 + col * 278;
          const tint = ROOM_TINT(r.label);
          page.drawRectangle({ x: cx, y: y - 4, width: 4, height: 14, color: rgb(tint[0] - 0.25, tint[1] - 0.2, tint[2] - 0.15) });
          page.drawText(r.label.slice(0, 30), { x: cx + 12, y, size: 9, font: bold, color: ink });
          if (r.dims) page.drawText(r.dims, { x: cx + colW - regular.widthOfTextAtSize(r.dims, 8.4), y: y + 1, size: 8.4, font: regular, color: ink });
          if (r.area) { const t = `${r.area} sq ft`; page.drawText(t, { x: cx + colW - regular.widthOfTextAtSize(t, 7), y: y - 10, size: 7, font: regular, color: muted }); }
          page.drawLine({ start: { x: cx, y: y - 15 }, end: { x: cx + colW, y: y - 15 }, thickness: 0.45, color: rgb(0.85, 0.87, 0.86) });
          y -= 30;
        }
        y -= 12;
      }
    };

    // 5. Room measurements always receive a dedicated page.
    {
      const page = pdf.addPage([612, 792]);

      page.drawRectangle({
        x: 0,
        y: 0,
        width: 612,
        height: 792,
        color: pale,
      });

      page.drawText("ROOM MEASUREMENTS", {
        x: 42,
        y: 744,
        size: 9,
        font: bold,
        color: accent,
      });

      page.drawText("Room by room, floor by floor", {
        x: 42,
        y: 710,
        size: 22,
        font: bold,
        color: ink,
      });

      drawRoomMeasurements(page);

      page.drawRectangle({
        x: 42,
        y: 72,
        width: 528,
        height: 88,
        color: ink,
      });

      page.drawText("Dimensions are approximate.", {
        x: 66,
        y: 124,
        size: 11,
        font: bold,
        color: white,
      });

      page.drawText(
        "Open the complete listing using the QR code for full property details.",
        {
          x: 66,
          y: 100,
          size: 8.5,
          font: regular,
          color: white,
        }
      );

      addPageNumber(page, 5);
    }

    // Floor plans: each real plan gets its own page, shaped to the plan, with a per-floor summary underneath.
    // No real plan (or only photos were tagged as plans): a room-size diagram per floor, drawn from the measurements.
    const summaryLine = levels.map((l: any) => [l.level, levelSummary(l.rooms)].filter(Boolean).join(": ")).join("     ");
    embeddedFloorplans.forEach((plan: any, index: number) => {
      const landscape = plan.width / plan.height > 1.15;
      const W = landscape ? 792 : 612, H = landscape ? 612 : 792;
      const page = pdf.addPage([W, H]);
      page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: white });
      page.drawText(floorplanCount > 1 ? `FLOOR PLAN ${index + 1} OF ${floorplanCount}` : "FLOOR PLAN", { x: 42, y: H - 46, size: 9, font: bold, color: accent });
      page.drawText("How the home is laid out", { x: 42, y: H - 78, size: 22, font: bold, color: ink });
      page.drawLine({ start: { x: 42, y: H - 96 }, end: { x: W - 42, y: H - 96 }, thickness: 0.6, color: rgb(0.82, 0.85, 0.86) });
      drawFitImage(page, plan, 42, 86, W - 84, H - 196, white);
      if (summaryLine) page.drawText(printable(summaryLine).slice(0, 110), { x: 42, y: 62, size: 8.5, font: bold, color: muted });
      addPageNumber(page, 6 + index);
    });

    let extraPages = embeddedFloorplans.length;
    const sizedLevels = levels.map((l: any) => ({ ...l, rooms: l.rooms.map((r: any) => ({ ...r, a: r.area || (/bath|ensuite|powder|\dpc/i.test(r.label) ? 45 : 60) })) }))
      .filter((l: any) => l.rooms.some((r: any) => r.area));
    if (!embeddedFloorplans.length && sizedLevels.length) {
      extraPages = 1;
      const page = pdf.addPage([612, 792]);
      page.drawRectangle({ x: 0, y: 0, width: 612, height: 792, color: white });
      page.drawText("ROOM SIZES", { x: 42, y: 744, size: 9, font: bold, color: accent });
      page.drawText("How the space is shared out", { x: 42, y: 710, size: 22, font: bold, color: ink });
      page.drawText("Each block is a room, drawn to its size. A guide to proportions, not a floor plan.", { x: 42, y: 690, size: 9, font: regular, color: muted });
      // Squarified layout: rows of blocks whose areas match the rooms', inside each floor's panel
      const panelTop = 664, panelBottom = 90, gap = 18;
      const total = sizedLevels.reduce((t: number, l: any) => t + l.rooms.reduce((s: number, r: any) => s + r.a, 0), 0);
      const avail = panelTop - panelBottom - gap * (sizedLevels.length - 1) - 24 * sizedLevels.length;
      let top = panelTop;
      for (const lvl of sizedLevels) {
        const sum = lvl.rooms.reduce((s: number, r: any) => s + r.a, 0);
        const h = Math.max(90, avail * sum / total);
        page.drawText(lvl.level, { x: 42, y: top - 12, size: 11, font: bold, color: ink });
        const ls = [levelSummary(lvl.rooms), `about ${sum.toLocaleString("en-US")} sq ft of rooms`].filter(Boolean).join("  |  ");
        page.drawText(ls, { x: 570 - regular.widthOfTextAtSize(ls, 8), y: top - 12, size: 8, font: regular, color: muted });
        let bx = 42, by = top - 24 - h, bw = 528, bh = h;
        const items = [...lvl.rooms].sort((a: any, b: any) => b.a - a.a);
        const scale = (bw * bh) / sum;
        let rest = items.map((r: any) => ({ ...r, px: r.a * scale }));
        const worst = (row: any[], side: number) => { const s = row.reduce((t, r) => t + r.px, 0); const mx = Math.max(...row.map((r) => r.px)), mn = Math.min(...row.map((r) => r.px)); return Math.max(side * side * mx / (s * s), (s * s) / (side * side * mn)); };
        while (rest.length) {
          const side = Math.min(bw, bh); let row = [rest[0]]; let i = 1;
          while (i < rest.length && worst([...row, rest[i]], side) <= worst(row, side)) { row.push(rest[i]); i++; }
          const rs = row.reduce((t: number, r: any) => t + r.px, 0);
          const horizontal = bw >= bh; const thick = rs / (horizontal ? bh : bw);
          let off = 0;
          for (const r of row) {
            const len = r.px / thick;
            const x = horizontal ? bx : bx + off, yb = horizontal ? by + bh - off - len : by + bh - thick;
            const w = horizontal ? thick : len, hh = horizontal ? len : thick;
            const t = ROOM_TINT(r.label);
            page.drawRectangle({ x: x + 1.5, y: yb + 1.5, width: Math.max(0, w - 3), height: Math.max(0, hh - 3), color: rgb(t[0], t[1], t[2]), borderColor: rgb(0.78, 0.81, 0.8), borderWidth: 0.6 });
            const name = r.label.length > 18 ? r.label.slice(0, 17) + "." : r.label;
            if (w > 46 && hh > 22) {
              const fs = Math.min(9, (w - 10) / Math.max(1, bold.widthOfTextAtSize(name, 1)));
              page.drawText(name, { x: x + 7, y: yb + hh - 14, size: Math.max(6, fs), font: bold, color: ink });
              if (hh > 34 && r.area) page.drawText(`${r.area} sq ft`, { x: x + 7, y: yb + hh - 26, size: 7, font: regular, color: muted });
            }
            off += len;
          }
          if (horizontal) { bx += thick; bw -= thick; } else { bh -= thick; }
          rest = rest.slice(i);
        }
        top = top - 24 - h - gap;
      }
      addPageNumber(page, 6);
    }
    // 6. Neighbourhood map and local market context.
    {
      const page = pdf.addPage([612, 792]);
      const areaLabel = titleCase(area || city);
      const ownership = Number(censusRow?.pct_owned);
      const medianAge = Number(censusRow?.median_age);

      const areaPrices = areaListingRows
        .map((row: any) => Number(row.price))
        .filter((value: number) => Number.isFinite(value) && value > 0)
        .sort((a: number, b: number) => a - b);

      const activeCount = areaListingRows.length;
      const medianAsking = areaPrices.length
        ? areaPrices[Math.floor(areaPrices.length / 2)]
        : 0;
      const lowestAsking = areaPrices[0] || 0;
      const highestAsking = areaPrices[areaPrices.length - 1] || 0;

      const formatMarketPrice = (value: number) =>
        value >= 1000000
          ? `${(value / 1000000).toFixed(value % 1000000 === 0 ? 0 : 1)}M`
          : `${Math.round(value / 1000)}k`;

      const typeCounts: Record<string, number> = {};
      areaListingRows.forEach((row: any) => {
        const key = clean(row.normalized_type).toLowerCase();
        if (key) typeCounts[key] = (typeCounts[key] || 0) + 1;
      });

      const dominantTypes = Object.entries(typeCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([key]) =>
          key === "house" ? "single-family homes" :
          key === "condo" ? "condos" :
          key === "townhouse" ? "townhomes" :
          key === "mobile" ? "mobile homes" :
          key === "land" ? "land" : titleCase(key)
        );

      const nearestSchool = mapAmenities.find(
        (item) => item.label === "School"
      );
      const nearestGreen = mapAmenities.find(
        (item) => item.label === "Park or trail"
      );
      const nearestFood = mapAmenities.find(
        (item) => item.label === "Food or coffee"
      );
      const nearestShop = mapAmenities.find(
        (item) => item.label === "Groceries or shops"
      );

      page.drawRectangle({
        x: 0,
        y: 0,
        width: 612,
        height: 792,
        color: white,
      });

      page.drawRectangle({
        x: 0,
        y: 752,
        width: 612,
        height: 40,
        color: accent,
      });

      page.drawText("LIFE IN THE NEIGHBOURHOOD", {
        x: 42,
        y: 718,
        size: 9,
        font: bold,
        color: accent,
      });

      page.drawText(`Life around ${areaLabel}`, {
        x: 42,
        y: 681,
        size: 26,
        font: bold,
        color: ink,
      });

      const nearbyNames = mapAmenities
        .slice(0, 3)
        .map((item) => printable(item.amenity.name, item.label));

      const opening = nearbyNames.length
        ? `A residential setting with everyday stops nearby, including ${nearbyNames.join(", ")}.`
        : `A residential setting with green space and everyday services within reach.`;

      wrapLines(opening, regular, 10, 528)
        .slice(0, 2)
        .forEach((line, index) => {
          page.drawText(line, {
            x: 42,
            y: 650 - index * 14,
            size: 10,
            font: regular,
            color: muted,
          });
        });

      const mapX = 42;
      const mapY = 348;
      const mapWidth = 528;
      const mapHeight = 254;

      page.drawRectangle({
        x: mapX,
        y: mapY,
        width: mapWidth,
        height: mapHeight,
        color: pale,
      });

      if (neighbourhoodMap) {
        drawFitImage(
          page,
          neighbourhoodMap,
          mapX,
          mapY,
          mapWidth,
          mapHeight,
          pale
        );
      }

      page.drawText("CLOSE TO HOME", {
        x: 42,
        y: 324,
        size: 7.5,
        font: bold,
        color: accent,
      });

      mapAmenities.slice(0, 5).forEach((item, index) => {
        const column = index < 3 ? 0 : 1;
        const row = column === 0 ? index : index - 3;
        const x = 42 + column * 276;
        const y = 300 - row * 23;

        page.drawCircle({
          x: x + 8,
          y: y + 3,
          size: 8,
          color: accent,
        });

        const number = String(index + 1);

        page.drawText(number, {
          x: x + 8 - bold.widthOfTextAtSize(number, 6.5) / 2,
          y: y + 0.5,
          size: 6.5,
          font: bold,
          color: white,
        });

        const place =
          `${printable(item.amenity.name, item.label)}  ` +
          `${item.amenity.distanceKm.toFixed(1)} km`;

        page.drawText(place, {
          x: x + 23,
          y,
          size: 8.2,
          font: regular,
          color: ink,
        });
      });

      page.drawRectangle({
        x: 42,
        y: 170,
        width: 528,
        height: 60,
        color: ink,
      });

      const marketFacts = [
        activeCount ? [String(activeCount), "ACTIVE LISTINGS"] : null,
        medianAsking ? [formatMarketPrice(medianAsking), "MEDIAN ASKING"] : null,
        Number.isFinite(ownership) && ownership > 0
          ? [`${Math.round(ownership)}%`, "OWNER OCCUPIED"]
          : null,
        Number.isFinite(medianAge) && medianAge > 0
          ? [String(Math.round(medianAge)), "MEDIAN AGE"]
          : null,
      ].filter(Boolean) as string[][];

      marketFacts.slice(0, 4).forEach((fact, index) => {
        const x = 62 + index * 128;

        page.drawText(fact[0], {
          x,
          y: 199,
          size: 17,
          font: bold,
          color: white,
        });

        page.drawText(fact[1], {
          x,
          y: 182,
          size: 6.2,
          font: bold,
          color: rgb(0.72, 0.78, 0.8),
        });
      });

      page.drawText("MARKET SNAPSHOT", {
        x: 42,
        y: 142,
        size: 7.8,
        font: bold,
        color: accent,
      });

      const marketStory = activeCount
        ? `${areaLabel} currently has ${activeCount} active listing${activeCount === 1 ? "" : "s"}, with asking prices from ${formatMarketPrice(lowestAsking)} to ${formatMarketPrice(highestAsking)} and a median of ${formatMarketPrice(medianAsking)}${dominantTypes.length ? `. Current options are led by ${dominantTypes.join(" and ")}` : ""}.`
        : `Neighbourhood inventory changes quickly; the live listing provides the latest comparison set for ${areaLabel}.`;

      wrapLines(marketStory, regular, 8.5, 248)
        .slice(0, 5)
        .forEach((line, index) => {
          page.drawText(line, {
            x: 42,
            y: 121 - index * 12,
            size: 8.5,
            font: regular,
            color: ink,
          });
        });

      page.drawText("LOCAL RHYTHM", {
        x: 320,
        y: 142,
        size: 7.8,
        font: bold,
        color: accent,
      });

      const dailyPieces: string[] = [];

      if (nearestGreen) {
        dailyPieces.push(
          `${printable(nearestGreen.amenity.name)} is ${nearestGreen.amenity.distanceKm.toFixed(1)} km away`
        );
      }

      if (nearestSchool) {
        dailyPieces.push(
          `${printable(nearestSchool.amenity.name)} is ${nearestSchool.amenity.distanceKm.toFixed(1)} km away`
        );
      }

      if (nearestShop) {
        dailyPieces.push(
          `${printable(nearestShop.amenity.name)} provides a nearby practical stop`
        );
      } else if (nearestFood) {
        dailyPieces.push(
          `${printable(nearestFood.amenity.name)} adds a nearby coffee or food option`
        );
      }

      const dailyStory = dailyPieces.length
        ? `${dailyPieces.join(". ")}.`
        : `${areaLabel} offers a balanced residential setting with useful amenities close by.`;

      wrapLines(dailyStory, regular, 8.5, 248)
        .slice(0, 5)
        .forEach((line, index) => {
          page.drawText(line, {
            x: 320,
            y: 121 - index * 12,
            size: 8.5,
            font: regular,
            color: ink,
          });
        });

      page.drawText(
        "Amenity distances are approximate. Listing figures are current asking prices, not recorded sales. Census figures use the closest available profile.",
        {
          x: 42,
          y: 42,
          size: 6.2,
          font: regular,
          color: muted,
        }
      );

      addPageNumber(page, 6 + extraPages);
    }
    // 7. Contact and QR
    {
      const page = pdf.addPage([612, 792]);
      page.drawRectangle({ x: 0, y: 0, width: 612, height: 792, color: ink });
      page.drawRectangle({ x: 0, y: 0, width: 12, height: 792, color: accent });
      page.drawText("YOUR NEXT MOVE", { x: 48, y: 706, size: 10, font: bold, color: accentLight });
      page.drawText("Experience this property", { x: 48, y: 650, size: 30, font: bold, color: white });
      page.drawText("in person.", { x: 48, y: 614, size: 30, font: bold, color: white });
      // brochure-contact-pro-v1: filled panel, accent stripe, labelled contact rows, cutout breaking the top edge
      page.drawRectangle({ x: 36, y: 332, width: 540, height: 218, color: rgb(0.085, 0.17, 0.235) });
      page.drawRectangle({ x: 36, y: 546, width: 540, height: 4, color: accent });

      const contactX = 64;

      if (agentPhoto) {
        const size = fit(agentPhoto.width, agentPhoto.height, 220, 240);
        const px = 556 - size.width;
        page.drawImage(agentPhoto, { x: px, y: 332, width: size.width, height: size.height });
      } else if (logo) {
        const size = fit(logo.width, logo.height, 150, 100);
        page.drawImage(logo, { x: 406, y: 392, width: size.width, height: size.height });
      }

      page.drawText("YOUR AGENT", { x: contactX, y: 514, size: 8.5, font: bold, color: accentLight });
      page.drawText(agentName, { x: contactX, y: 484, size: 25, font: bold, color: white });
      if (brokerage) page.drawText(printable(brokerage), { x: contactX, y: 463, size: 11, font: regular, color: rgb(0.78, 0.84, 0.86) });
      page.drawLine({ start: { x: contactX, y: 447 }, end: { x: contactX + 36, y: 447 }, thickness: 2, color: accent });

      const web = printable(first(siteRow, ["domain"], siteName)).replace(/^https?:\/\//, "").replace(/^www\./, "");
      const rows = [["PHONE", phone], ["EMAIL", email], ["WEB", web]].filter(([, v]) => v);
      rows.forEach(([label, value], index) => {
        const y = 417 - index * 24;
        page.drawText(label, { x: contactX, y: y + 1, size: 7.5, font: bold, color: accentLight });
        page.drawText(printable(value), { x: contactX + 48, y, size: 11.5, font: regular, color: white });
      });

      page.drawLine({
        start: { x: 36, y: 304 },
        end: { x: 576, y: 304 },
        thickness: 0.5,
        color: rgb(0.76, 0.79, 0.8),
      });

      page.drawImage(qr, { x: 48, y: 152, width: 132, height: 132 });
      page.drawText("SCAN FOR LIVE LISTING", { x: 204, y: 244, size: 10, font: bold, color: accentLight });
      page.drawText("Current status, complete photo gallery,", { x: 204, y: 218, size: 10, font: regular, color: white });
      page.drawText("property details and showing requests.", { x: 204, y: 200, size: 10, font: regular, color: white });

      const disclaimer = "Information is believed to be accurate but should not be relied upon without independent verification. Measurements are approximate. Property availability and price may change.";
      const disclaimerLines = wrapLines(disclaimer, regular, 7, 510);
      disclaimerLines.forEach((line, index) => page.drawText(line, { x: 48, y: 78 - index * 10, size: 7, font: regular, color: rgb(0.7, 0.75, 0.77) }));
    }

    pdf.setTitle(`${address} property brochure`);
    pdf.setAuthor(`${agentName} - ${brokerage}`);
    pdf.setSubject(`Property brochure for MLS ${mls}`);
    pdf.setKeywords([city, propertyTypeLabel, mls, "property brochure"]);

    const bytes = await pdf.save();
    const slug = address.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || `mls-${mls}`;

    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${slug}-property-brochure.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error: any) {
    console.error("property brochure PDF failed:", error);
    return new Response(JSON.stringify({ error: error?.message || "Could not create the property brochure." }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
};