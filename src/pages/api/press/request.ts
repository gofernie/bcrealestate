// press-portal v1: a journalist asks for access. Saved as pending; Chris gets an email to approve in /admin/press.
import type { APIRoute } from "astro";
import { pressDb, cleanEmail, isEmail, json, sendMail, pressAlertTo, sendPressLink, siteOrigin, esc } from "../../../lib/press";
export const prerender = false;

export const POST: APIRoute = async ({ request, url }) => {
  const b: any = await request.json().catch(() => ({}));
  if (b.website) return json({ ok: true }); // honeypot
  const email = cleanEmail(b.email);
  const s = (v: any, n = 160) => String(v || "").trim().slice(0, n);
  if (!isEmail(email)) return json({ ok: false, error: "Enter a valid email." }, 400);
  if (!s(b.name) || !s(b.outlet)) return json({ ok: false, error: "Name and outlet are required." }, 400);
  const db = pressDb();
  const { data: existing } = await db.from("press_contacts").select("*").eq("email", email).maybeSingle();
  if (existing?.status === "approved") { await sendPressLink(existing, siteOrigin(url)); return json({ ok: true, approved: true }); }
  if (existing?.status === "blocked") return json({ ok: true });
  const row = { email, name: s(b.name), outlet: s(b.outlet), role: s(b.role), phone: s(b.phone, 40), note: s(b.note, 600) };
  if (existing) await db.from("press_contacts").update(row).eq("id", existing.id);
  else await db.from("press_contacts").insert(row);
  const admin = `${siteOrigin(url)}/admin/press`;
  await sendMail(pressAlertTo(), `Press room request: ${row.name} (${row.outlet})`,
    `<p><b>${esc(row.name)}</b> &middot; ${esc(row.role)} at <b>${esc(row.outlet)}</b><br>${esc(email)}${row.phone ? " &middot; " + esc(row.phone) : ""}</p>${row.note ? `<p>${esc(row.note)}</p>` : ""}<p><a href="${admin}">Approve in the admin</a></p>`,
    `${row.name} - ${row.role} at ${row.outlet}\n${email} ${row.phone}\n\n${row.note}\n\nApprove: ${admin}`);
  return json({ ok: true });
};
