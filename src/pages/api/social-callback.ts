// social-connect-v1: Facebook sends the agent back here (one address for every site). Hand them straight on to the admin they started from,
// where their own login is checked before anything is saved.
import type { APIRoute } from "astro";
import { readState, socialDb } from "../../lib/socialSync";
export const prerender = false;
export const GET: APIRoute = async ({ url }) => {
  const head = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
  const st = readState(url.searchParams.get("state"));
  const stop = (t: string) => new Response(t, { status: 400, headers: { ...head, "content-type": "text/plain; charset=utf-8" } });
  if (!st) return stop("That took a bit too long. Go back to Your posts in your admin and press Connect again.");
  const o = new URL(st.o), host = o.hostname.replace(/^www\./, "");
  if (import.meta.env.DEV ? o.hostname !== "localhost" : host !== "bc.realestate") {
    const { data } = await socialDb().from("sites").select("id").eq("domain", host).limit(1);
    if (import.meta.env.DEV || !data?.length || o.protocol !== "https:") return stop("Unknown site.");
  }
  const to = new URL("/admin/api/social-connect", o.origin);
  for (const k of ["code", "state", "error"]) if (url.searchParams.get(k)) to.searchParams.set(k, url.searchParams.get(k)!);
  return new Response(null, { status: 302, headers: { ...head, Location: to.toString() } });
};
