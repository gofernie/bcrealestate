// server-timing-v1: times every outgoing request (mostly Supabase queries) made while a public page is built,
// and reports them in a Server-Timing response header (Chrome DevTools > Network > the page > Timing tab).
// Visitors see nothing. Imported first in middleware.ts so the fetch patch is in place before any client is created.
import { AsyncLocalStorage } from "node:async_hooks";
import { focusedUrl } from "./siteFocus";

type Item = { label: string; start: number; dur: number };
type Rec = { t0: number; items: Item[] };
export const timingStore = new AsyncLocalStorage<Rec>();

const clean = (s: string) => s.replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "'").slice(0, 110);

function labelFor(input: any, init?: any): string {
  try {
    const raw = typeof input === "string" ? input : input?.url || String(input);
    const u = new URL(raw);
    const method = String(init?.method || input?.method || "GET").toUpperCase();
    const m = u.pathname.match(/\/rest\/v1\/(?:rpc\/)?([^/?]+)/);
    if (m) {
      const parts: string[] = [];
      u.searchParams.forEach((v, k) => {
        if (k === "select") parts.unshift("sel:" + v.replace(/\s+/g, "").slice(0, 40));
        else if (k !== "apikey") parts.push(`${k}=${v.slice(0, 24)}`);
      });
      return clean(`${method === "GET" ? "" : method + " "}${u.pathname.includes("/rpc/") ? "rpc " : ""}${m[1]} ${parts.join(" ")}`);
    }
    if (u.pathname.includes("/auth/")) return "supabase auth";
    return clean(`${method} ${u.host}${u.pathname}`);
  } catch { return "fetch"; }
}

let patched = false;
export function patchFetchTiming() {
  if (patched || typeof globalThis.fetch !== "function") return;
  patched = true;
  const orig = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (async (input: any, init?: any) => {
    if (typeof input === "string" || input instanceof URL) input = focusedUrl(String(input), String(init?.method || "GET").toUpperCase(), init?.headers); // site-focus-v1
    const st = timingStore.getStore();
    if (!st) return orig(input, init);
    const s = performance.now();
    try { return await orig(input, init); }
    finally { st.items.push({ label: labelFor(input, init), start: s - st.t0, dur: performance.now() - s }); }
  }) as typeof fetch;
}
patchFetchTiming();

export function timingHeader(rec: Rec, all = false): string {
  const total = performance.now() - rec.t0;
  const items = rec.items;
  const sum = items.reduce((a, b) => a + b.dur, 0);
  // wall time actually spent waiting on at least one request (overlaps counted once)
  const spans = items.map((i) => [i.start, i.start + i.dur]).sort((a, b) => a[0] - b[0]);
  let wait = 0, end = -1;
  for (const [a, b] of spans) { if (b <= end) continue; wait += b - Math.max(a, end); end = b; }
  const top = all ? [...items].sort((a, b) => a.start - b.start).slice(0, 80) : [...items].sort((a, b) => b.dur - a.dur).slice(0, 12); // ?timing=all: every request, in the order they started
  const parts = [
    `total;dur=${total.toFixed(0)};desc="whole page build"`,
    `wait;dur=${wait.toFixed(0)};desc="time waiting on data (${items.length} requests, ${sum.toFixed(0)}ms if one after another)"`,
    ...top.map((i, n) => `q${n + 1};dur=${i.dur.toFixed(0)};desc="@${i.start.toFixed(0)}ms ${i.label}"`),
  ];
  return parts.join(", ");
}

export function timingLog(path: string, rec: Rec) {
  const total = performance.now() - rec.t0;
  if (total < 1500) return;
  const top = [...rec.items].sort((a, b) => b.dur - a.dur).slice(0, 15);
  console.log(`[slow build] ${path} ${total.toFixed(0)}ms, ${rec.items.length} requests\n` + top.map((i) => `  ${i.dur.toFixed(0).padStart(5)}ms @${i.start.toFixed(0).padStart(5)}  ${i.label}`).join("\n"));
}
