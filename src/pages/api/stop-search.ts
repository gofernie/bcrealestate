// stop-search-v1: GET shows a button (so mail scanners can't turn alerts off), POST turns the alert off.
import type { APIRoute } from "astro";
import { sbAdmin } from "../../lib/crm";
import { stopSearchOk } from "../../lib/stopSearch";
export const prerender = false;
const page = (inner: string, status = 200) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Listing alerts</title></head><body style="margin:0;padding:48px 16px;background:#f3f1ec;font-family:Arial,Helvetica,sans-serif;color:#1a1a1a"><div style="max-width:460px;margin:0 auto;background:#fff;border-radius:10px;padding:28px;line-height:1.55">${inner}</div></body></html>`, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
const bad = () => page(`<h2 style="margin-top:0">That link didn't work</h2><p>Reply to the alert email and ask to be taken off.</p>`, 400);
export const GET: APIRoute = async ({ url }) => {
  const id = String(url.searchParams.get("id") || ""), t = String(url.searchParams.get("t") || "");
  if (!stopSearchOk(id, t)) return bad();
  return page(`<h2 style="margin-top:0">Stop this alert?</h2><p>You won't get any more emails for this saved search.</p><form method="post"><input type="hidden" name="id" value="${id}"><input type="hidden" name="t" value="${t}"><button type="submit" style="background:#1a1a1a;color:#fff;border:0;border-radius:6px;padding:12px 20px;font-size:15px;cursor:pointer">Stop this alert</button></form>`);
};
export const POST: APIRoute = async ({ request }) => {
  const f = await request.formData().catch(() => null);
  const id = String(f?.get("id") || ""), t = String(f?.get("t") || "");
  if (!stopSearchOk(id, t)) return bad();
  const { error } = await sbAdmin().from("saved_searches").update({ active: false }).eq("id", id);
  if (error) { console.error("stop-search", error.message); return page(`<h2 style="margin-top:0">That didn't save</h2><p>Please try again in a minute.</p>`, 500); }
  return page(`<h2 style="margin-top:0">Alert stopped</h2><p>You won't get any more emails for this search.</p>`);
};
