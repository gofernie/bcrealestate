// story-memory-v1: the "share your Cedar Bowl memory" form on a story page. Emails the memory and photos to Chris.
// Nothing is stored or published. The browser shrinks photos first (a request can only be about 6 MB); JSON body, photos as base64.
import type { APIRoute } from "astro";
import sharp from "sharp";
import { STORIES } from "../../lib/stories";
export const prerender = false;

const TO = "chris@crump.ca";
const MAX_PHOTOS = 3;
const env = (k: string) => String((import.meta.env as any)[k] || (globalThis as any).process?.env?.[k] || "").trim();
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const line = (v: any, max: number) => String(v || "").replace(/[\r\n\t]+/g, " ").trim().slice(0, max);

export const POST: APIRoute = async ({ request, url }) => {
  const b: any = await request.json().catch(() => null);
  if (!b) return json({ error: "Couldn't read that. Please try again." }, 400);
  const story = STORIES.find((s) => s.slug === b.story);
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  const local = host === "localhost" || host === "127.0.0.1" || host.endsWith("bc-realestate.netlify.app");
  if (!story || (!local && host !== story.domain)) return json({ error: "Not available here" }, 404);
  if (b.website) return json({ ok: true }); // hidden field only bots fill in

  const name = line(b.name, 100);
  const email = line(b.email, 200);
  const message = String(b.message || "").trim().slice(0, 4000);
  const photos: any[] = Array.isArray(b.photos) ? b.photos : [];
  if (!name) return json({ error: "Please add your name." }, 400);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "That email address doesn't look right." }, 400);
  if (!message && !photos.length) return json({ error: "Add a memory or a photo first." }, 400);
  if (photos.length > MAX_PHOTOS) return json({ error: `Up to ${MAX_PHOTOS} photos, please.` }, 400);

  // Re-save every photo as a fresh JPEG: proves it really is a picture and drops hidden data such as GPS location
  const attachments: { filename: string; content: string }[] = [];
  try {
    for (const p of photos) {
      const out = await sharp(Buffer.from(String(p), "base64"), { limitInputPixels: 50_000_000 }).rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 86 }).toBuffer();
      attachments.push({ filename: `${story.slug}-${attachments.length + 1}.jpg`, content: out.toString("base64") });
    }
  } catch {
    return json({ error: "One of those photos couldn't be read. Try a JPG or PNG." }, 400);
  }

  const share = b.share === true ? "Yes, OK to share it" : "No, not ticked. Ask before sharing";
  const n = attachments.length;
  const facts = [`From: ${name}`, `Email: ${email || "not given"}`, `Photos: ${n || "none"}`, `OK to share on the site or Facebook: ${share}`];
  const rkey = env("RESEND_API_KEY");
  if (!rkey) { console.error("story-memory: RESEND_API_KEY missing"); return json({ error: "Couldn't send. Please try again later." }, 500); }
  const senderDomain = (env("SENDER_ADDRESS") || "notify@bc.realestate").split("@")[1] || "bc.realestate";
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${rkey}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: `Fernie Homes stories <stories@${senderDomain}>`,
      to: [TO],
      subject: `${story.title}: a memory from ${name}${n ? ` (${n} photo${n > 1 ? "s" : ""})` : ""}`,
      text: `${facts.join("\n")}\n\n${message || "(No message, just photos)"}`,
      html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1a1a1a;max-width:560px"><div style="white-space:pre-wrap;margin:0 0 16px">${esc(message || "(No message, just photos)")}</div><p style="margin:0;color:#555;font-size:13px">${facts.map(esc).join("<br>")}</p></div>`,
      ...(email ? { reply_to: email } : {}),
      ...(n ? { attachments } : {}),
    }),
  }).catch(() => null);
  if (!r?.ok) { console.error("story-memory email", r?.status, await r?.text().catch(() => "")); return json({ error: "Couldn't send. Please try again in a minute." }, 502); }
  return json({ ok: true });
};
