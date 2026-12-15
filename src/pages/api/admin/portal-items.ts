// client-portal-v2: the agent adds files, showing photos and recommendations to one client's portal (CRM person page).
import type { APIRoute } from "astro";
import { randomUUID, createHash } from "node:crypto";
import { getAdminUser, allowedSiteIds } from "../../../lib/guideAccess";
import { sbPortal, normEmail, isEmail, CLIENT_BUCKET, sendPortalNote, prettyName, revokeSessions } from "../../../lib/clientPortal";
export const prerender = false;

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const clip = (v: any, n: number) => String(v ?? "").trim().slice(0, n) || null;
const MAX_BYTES = 25 * 1024 * 1024;

export const POST: APIRoute = async ({ request, cookies, url }) => {
  try {
    const me = await getAdminUser(cookies);
    if (!me) return json({ ok: false, error: "Please sign in." }, 401);
    const db = sbPortal();
    const fd = await request.formData();
    const siteId = String(fd.get("site_id") || "");
    const allowed = await allowedSiteIds(db, me);
    if (allowed && !allowed.includes(siteId)) return json({ ok: false, error: "Not your site." }, 403);
    const { data: site } = await db.from("sites").select("*").eq("id", siteId).maybeSingle();
    if (!site) return json({ ok: false, error: "Site not found." }, 404);
    const action = String(fd.get("action") || "");

    if (action === "delete") {
      const id = String(fd.get("id") || "");
      const { data: it } = await db.from("portal_items").select("id, storage_path").eq("id", id).eq("site_id", siteId).maybeSingle();
      if (!it) return json({ ok: false, error: "Not found." }, 404);
      if (it.storage_path) await db.storage.from(CLIENT_BUCKET).remove([it.storage_path]);
      await db.from("portal_items").delete().eq("id", id);
      return json({ ok: true });
    }

    const email = normEmail(fd.get("email"));
    if (!isEmail(email)) return json({ ok: false, error: "This client needs an email address first." }, 400);
    const notify = String(fd.get("notify") || "") === "1";
    const note = clip(fd.get("note"), 1000), address = clip(fd.get("address"), 200), titleIn = clip(fd.get("title"), 160);
    const added: any[] = [];

    if (action === "revoke-sessions") { // portal-harden-v1: agent signs this client out on every device
      const { error } = await revokeSessions(db, siteId, email);
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true });
    }
    const folder = createHash("sha256").update(siteId + ":" + email).digest("hex").slice(0, 24);
    if (action === "share") {
      // client-portal-v3: drafts become visible in the client's portal; optionally one email listing them
      let ids: string[] = []; try { ids = JSON.parse(String(fd.get("ids") || "[]")).map(String); } catch {}
      const { data: pending } = await db.from("portal_items").select("id, kind, title, file_name, rec_name, address, pro_id").eq("site_id", siteId).eq("email", email).in("id", ids.slice(0, 100)).order("created_at");
      if (!pending?.length) return json({ ok: false, error: "Tick at least one item to share." }, 400);
      const nowIso = new Date().toISOString();
      const { error: shErr } = await db.from("portal_items").update({ shared_at: nowIso }).in("id", pending.map((p: any) => p.id));
      if (shErr) return json({ ok: false, error: /shared_at/.test(shErr.message) ? "Run the portal drafts migration first." : shErr.message }, 500);
      if (String(fd.get("notify") || "") !== "1") return json({ ok: true, shared: pending.length, emailed: false });
      const first = String(fd.get("client_first") || "").trim();
      const proIds = pending.map((p: any) => p.pro_id).filter(Boolean);
      const proName = new Map<string, string>();
      if (proIds.length) { const { data: pr } = await db.from("trusted_pros").select("id, name, category").in("id", proIds); for (const r of pr || []) proName.set(r.id, `${r.category}: ${r.name}`); }
      const label = (p: any) => p.kind === "rec" ? (proName.get(p.pro_id) || [p.title, p.rec_name].filter(Boolean).join(": ") || "a recommendation") : (prettyName(p.title || p.file_name) || (p.kind === "photo" ? "a photo" : "a file"));
      const photos = pending.filter((p: any) => p.kind === "photo").length;
      const others = pending.filter((p: any) => p.kind !== "photo");
      const parts = [...others.map(label), ...(photos ? [`${photos} photo${photos > 1 ? "s" : ""}`] : [])];
      const addrs = [...new Set(pending.map((p: any) => p.address).filter(Boolean))];
      const lines = [
        `Hi${first ? " " + first : ""},`,
        `I've added ${pending.length === 1 ? "something" : "a few things"} to your client portal${addrs.length === 1 ? ` for ${addrs[0]}` : ""}:`,
        ...parts.map((x) => "• " + x),
        ...(clip(fd.get("note"), 1000) ? [String(clip(fd.get("note"), 1000))] : []),
      ];
      try {
        await sendPortalNote(db, site, email, url.origin, { subject: pending.length === 1 ? `I've added ${label(pending[0])} to your portal` : `I've added ${pending.length} things to your portal`, lines });
      } catch (e: any) { return json({ ok: false, error: "Shared, but the email failed: " + String(e?.message || e) }, 502); }
      await db.from("portal_items").update({ emailed_at: nowIso }).in("id", pending.map((p: any) => p.id));
      return json({ ok: true, shared: pending.length, emailed: true });
    }
    if (action === "upload-urls") {
      // Files go straight from the browser to private storage (photos are shrunk in the browser first), so size limits on
      // this server don't apply. Here we only hand out one-time upload links for this client's folder.
      let list: any[] = []; try { list = JSON.parse(String(fd.get("files") || "[]")); } catch {}
      if (!Array.isArray(list) || !list.length || list.length > 20) return json({ ok: false, error: "Choose between 1 and 20 files." }, 400);
      const out: any[] = [];
      for (const f of list) {
        if (Number(f?.size) > MAX_BYTES) return json({ ok: false, error: `${f?.name || "A file"} is over 25 MB.` }, 400);
        const safe = String(f?.name || "file").toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "").slice(-80) || "file";
        const path = `${siteId}/${folder}/${randomUUID().slice(0, 8)}-${safe}`;
        const { data, error } = await db.storage.from(CLIENT_BUCKET).createSignedUploadUrl(path);
        if (error) return json({ ok: false, error: /bucket/i.test(error.message) ? "The client-files storage bucket is missing (run the portal migration)." : error.message }, 500);
        out.push({ path, url: data.signedUrl });
      }
      return json({ ok: true, uploads: out });
    }
    if (action === "register") {
      let list: any[] = []; try { list = JSON.parse(String(fd.get("files") || "[]")); } catch {}
      const prefix = `${siteId}/${folder}/`;
      list = (Array.isArray(list) ? list : []).filter((f) => typeof f?.path === "string" && f.path.startsWith(prefix)).slice(0, 20);
      if (!list.length) return json({ ok: false, error: "Nothing uploaded." }, 400);
      for (const f of list) {
        const mime = clip(f.mime, 100) || "application/octet-stream", name = clip(f.name, 200) || "file";
        const isImg = /^image\//.test(mime);
        const row = { site_id: siteId, email, kind: isImg ? "photo" : "file", title: list.length === 1 && titleIn ? titleIn : isImg ? titleIn : (titleIn ? `${titleIn}: ${name}` : name), note, address, storage_path: f.path, file_name: name, mime, size_bytes: Math.round(Number(f.size) || 0) };
        const { data, error } = await db.from("portal_items").insert(row).select().single();
        if (error) return json({ ok: false, error: /portal_items/.test(error.message) ? "Run the portal migration first." : error.message }, 500);
        added.push(data);
      }
    } else if (action === "rec") {
      const proId = String(fd.get("pro_id") || "");
      let row: any = { site_id: siteId, email, kind: "rec", note, address, title: titleIn };
      if (proId) {
        const { data: pro } = await db.from("trusted_pros").select("*").eq("id", proId).eq("site_id", siteId).maybeSingle();
        if (!pro) return json({ ok: false, error: "That pro isn't on your list." }, 404);
        row = { ...row, pro_id: pro.id, title: titleIn || pro.category };
      } else {
        const name = clip(fd.get("rec_name"), 120);
        if (!name) return json({ ok: false, error: "Add a name, or pick someone from your trusted pros." }, 400);
        let recEmail = clip(fd.get("rec_email"), 160), recUrl = clip(fd.get("rec_url"), 300);
        if (recEmail && !recEmail.includes("@")) { recUrl = recUrl || (/^https?:\/\//i.test(recEmail) ? recEmail : "https://" + recEmail); recEmail = null; } // "Email or website" box
        row = { ...row, rec_name: name, rec_company: clip(fd.get("rec_company"), 120), rec_phone: clip(fd.get("rec_phone"), 40), rec_email: recEmail, rec_url: recUrl };
      }
      const { data, error } = await db.from("portal_items").insert(row).select().single();
      if (error) return json({ ok: false, error: /portal_items/.test(error.message) ? "Run the portal migration first." : error.message }, 500);
      added.push(data);
    } else {
      return json({ ok: false, error: "Unknown action." }, 400);
    }

    let emailed = false, emailError = "";
    if (notify && added.length) {
      const first = String(fd.get("client_first") || "").trim();
      const what = added.length === 1
        ? (added[0].kind === "rec" ? `a recommendation (${added[0].title || added[0].rec_name || "a contact"})` : added[0].kind === "photo" ? "a photo" : `"${added[0].title || added[0].file_name}"`)
        : `${added.length} ${added.every((a) => a.kind === "photo") ? "photos" : "files"}`;
      const lines = [
        `Hi${first ? " " + first : ""},`,
        `I've added ${what}${address ? ` for ${address}` : ""} to your client portal.`,
        ...(note ? [note] : []),
      ];
      try {
        await sendPortalNote(db, site, email, url.origin, { subject: `I've added ${added.length === 1 && added[0].kind === "rec" ? "a recommendation" : what.replace(/^"|"$/g, "")} to your portal`, lines });
        emailed = true;
        await db.from("portal_items").update({ emailed_at: new Date().toISOString() }).in("id", added.map((a) => a.id));
      } catch (e: any) { emailError = String(e?.message || e); }
    }
    return json({ ok: true, added: added.length, emailed, emailError });
  } catch (e: any) {
    return json({ ok: false, error: String(e?.message || e) }, 500);
  }
};
