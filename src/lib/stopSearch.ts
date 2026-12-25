// stop-search-v1: signed "Stop this alert" links for saved-search emails (used by Astro pages and Netlify functions)
import { createHmac } from "node:crypto";
const env = (k: string) => String((import.meta as any).env?.[k] || (globalThis as any).process?.env?.[k] || "").trim();
const token = (id: string) => createHmac("sha256", env("DRIP_SECRET") || env("SUPABASE_SERVICE_ROLE_KEY")).update(`stop-search|${id}`).digest("hex").slice(0, 32);
export const stopSearchOk = (id: string, t: string) => /^[0-9a-f-]{8,40}$/i.test(id) && !!t && t === token(id);
export const stopSearchUrl = (id: string) => `https://bc.realestate/api/stop-search?id=${encodeURIComponent(id)}&t=${token(id)}`;
