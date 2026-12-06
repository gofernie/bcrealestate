// home-worth-v1: public "What's my home worth?" estimate. Same engine as /admin/cma (runCma), no AI calls.
// Condition comes from (1) a photo read already saved for the home's last sale (re-used, never run here),
// otherwise (2) a keyword read of the last-sale listing copy, plus (3) what the seller says they've updated since.
import { createClient } from "@supabase/supabase-js";
import { findSubject, runCma, familyOf, projectTerms, projectKind, FIXER_AUTO_CONDITION, type Subject } from "./cma";

const db = () => createClient(import.meta.env.PUBLIC_SUPABASE_URL, import.meta.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const str = (v: any) => String(v ?? "").trim();
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const r5 = (v: number) => Math.round(v / 5000) * 5000;

/** What the seller can tick. pct = value lift for a house; condos/townhouses get 60% of it. */
export const UPDATES: Record<string, { label: string; pct: number }> = {
  kitchen: { label: "Kitchen", pct: 4 },
  bath: { label: "Bathroom(s)", pct: 2.5 },
  floor: { label: "Flooring", pct: 1.5 },
  roof: { label: "Roof", pct: 1 },
  windows: { label: "Windows", pct: 1 },
  heat: { label: "Heat pump / furnace", pct: 1 },
  paint: { label: "Interior paint", pct: 0.5 },
  exterior: { label: "Deck / exterior / landscaping", pct: 0.5 },
  suite: { label: "Added a suite", pct: 3 },
};
// home-worth-v6: seller's own read vs similar homes nearby (slider -2..+2). Gentle on the upside: sellers rate high.
export const FEEL: Record<string, { label: string; pct: number }> = {
  "-2": { label: "Well below average", pct: -8 },
  "-1": { label: "Below average", pct: -4 },
  "0": { label: "About average", pct: 0 },
  "1": { label: "Above average", pct: 3 },
  "2": { label: "Well above average", pct: 6 },
};
export const RATINGS: Record<string, { label: string; pct: number }> = {
  great: { label: "Move-in ready", pct: 0 },
  wear: { label: "Some wear and tear", pct: -2 },
  work: { label: "Needs work", pct: -6 },
};

// Keyword read of the listing copy from when it last sold. Age-relative and gentle on purpose (Chris: the photo read grades too hard).
const POS: [RegExp, number, string, string?][] = [
  [/\b(fully|completely|totally|extensively|tastefully|beautifully)\s+(renovated|updated|remodell?ed|restored)\b|\bdown to the studs\b|\btop to bottom\b/i, 6, "Renovated throughout"],
  [/\b(new|newer|updated|renovated|remodell?ed)\s+(\w+\s){0,2}kitchen\b|\bkitchen\s+(was\s+)?(\w+\s)?(renovated|updated|remodell?ed)\b/i, 2.5, "Updated kitchen", "kitchen"],
  [/\b(new|newer|updated|renovated)\s+(\w+\s){0,2}(bath(room)?s?|ensuite)\b|\b(bath(room)?s?|ensuite)\s+(\w+\s)?(renovated|updated)\b/i, 1.5, "Updated bathroom(s)", "bath"],
  [/\bnew(er)?\s+(\w+\s)?(flooring|floors|laminate|hardwood|vinyl plank)\b/i, 1, "Newer flooring", "floor"],
  [/\bnew(er)?\s+roof\b|\broof\s+(was\s+)?(replaced|redone)\b/i, 1, "Newer roof", "roof"],
  [/\bnew(er)?\s+(\w+\s)?windows\b/i, 1, "Newer windows", "windows"],
  [/\bheat pump\b/i, 0.75, "Heat pump", "heat"],
];
const NEG: [RegExp, number, string][] = [
  [/\boriginal\s+(\w+\s)?(kitchen|bath(room)?s?|cabinets|condition|finishes)\b/i, -3, "Original finishes"],
  [/\b(needs|could use|requires|ready for)\s+(some\s+)?(updating|updates|tlc|cosmetic\w*|work|love|your (personal )?touch)\b|\bdated\b|\bpriced (to reflect|accordingly)\b/i, -5, "Needed updating"],
];

export function copyRead(desc: any, year: number | null | undefined) {
  const d = str(desc);
  if (!d) return { pct: 0, pos: 0, neg: 0, notes: [] as string[], done: [] as string[], source: "none" };
  const notes: string[] = [], done: string[] = [];
  const terms = projectTerms(d);
  if (projectKind(terms) === "fixer") return { pct: FIXER_AUTO_CONDITION, pos: 0, neg: FIXER_AUTO_CONDITION, notes: ["Sold as a fixer / project"], done, source: "copy" };
  let pos = 0, neg = 0;
  for (const [re, p, label, key] of POS) if (re.test(d)) { pos += p; notes.push(label); if (key) done.push(key); }
  for (const [re, p, label] of NEG) if (re.test(d)) { neg += p; notes.push(label); }
  // A newer home in builder condition is average for its age: "new kitchen" in a 6-year-old home isn't an upgrade
  if (year && year >= new Date().getFullYear() - 10) pos *= 0.5;
  pos = Math.min(pos, 8); neg = Math.max(neg, -8);
  return { pct: pos + neg, pos, neg, notes, done, source: "copy" };
}

async function lastSale(s: Subject) {
  const sb = db();
  const h: any = (s.history || [])[0];
  let mls = str(h?.mls), date = str(h?.date) || str(s.lastSold?.date), desc = "";
  if (mls) { const { data } = await sb.from("cma_sales").select("public_remarks").eq("mls_no", mls).limit(1); desc = str(data?.[0]?.public_remarks); }
  if (!desc && s.address) {
    const { data } = await sb.from("sold_listings").select("mls_number, description, sold_date").ilike("address", String(s.address)).order("sold_date", { ascending: false }).limit(1);
    if (data?.[0]) { desc = str(data[0].description); mls = mls || str(data[0].mls_number); date = date || str(data[0].sold_date).slice(0, 10); }
  }
  if (!desc && s.mls) { const { data } = await sb.from("listing_rows").select("description").eq("mls_number", s.mls).limit(1); desc = str(data?.[0]?.description); }
  // A photo read saved earlier (pitch / shared reports) for that sale: re-use it, never run a new one here
  let photoRead: any = null;
  if (mls) {
    const { data } = await sb.from("cma_reports").select("data").eq("mls", mls).not("data->photoRead", "is", null).order("created_at", { ascending: false }).limit(1);
    const pr = data?.[0]?.data?.photoRead;
    if (pr && !pr.error && Number.isFinite(Number(pr.suggested_pct))) photoRead = pr;
  }
  return { mls: mls || null, date: date || null, desc, photoRead };
}

/** Step 1: find the home and what we already know about it, for the seller to confirm. */
export async function lookupHome(city: string, q: { mls?: string; address?: string }) {
  const found: any = await findSubject(city, q);
  if (found.matches?.length) return { matches: found.matches.slice(0, 6) };
  const s: Subject | null = found.subject || null;
  if (!s) return { notFound: true, nearby: !!found.nearby };
  const h: any = (s.history || [])[0];
  return { home: {
    mls: s.mls || null, address: s.address || q.address || null, type: s.type || s.family, family: s.family, area: s.area || null,
    beds: s.beds || null, baths: s.baths || null, sqft: s.sqft || null, year: s.year || null, lot: s.lot || null,
    lastSoldMonth: (str(h?.date) || str(s.lastSold?.date)).slice(0, 7) || null,
  } };
}

export type Answers = { boughtYear?: number | null; updates?: string[]; rating?: string; feel?: number | null; notes?: string };
export type Edits = { type?: string; sqft?: number; beds?: number; baths?: number; year?: number };

/** Step 2: the number. */
export async function estimateHome(city: string, q: { mls?: string; address?: string }, edits: Edits, ans: Answers, opts: { raw?: boolean } = {}) {
  const found: any = await findSubject(city, q);
  let s: Subject | null = found.subject || null;
  if (!s && found.nearby) s = { family: familyOf(edits.type || "house"), address: q.address || null, lat: found.nearby.lat, lng: found.nearby.lng, area: found.nearby.area } as Subject;
  if (!s) s = { family: familyOf(edits.type || "house"), address: q.address || null } as Subject;
  s = { ...s, ...(edits.type ? { type: edits.type, family: familyOf(edits.type) } : {}), ...(edits.sqft ? { sqft: edits.sqft } : {}), ...(edits.beds ? { beds: edits.beds } : {}), ...(edits.baths ? { baths: edits.baths } : {}), ...(edits.year ? { year: edits.year } : {}) } as Subject;
  if (!["house", "condo", "townhouse", "mobile", "multi"].includes(s.family)) return { error: "We can only estimate homes here (not land or commercial)." };
  if (!s.sqft) return { error: "needSqft" };

  const cma: any = await runCma(city, s);
  const comps: any[] = cma.comps || [];
  if (comps.length < 3) return { error: "fewComps" };
  // Same trimmed weighted middle as the admin page
  const sorted = comps.map((c) => ({ v: Number(c.adjusted), w: Math.max(Number(c.weight), 0.1) })).sort((a, b) => a.v - b.v);
  const tot = sorted.reduce((t, x) => t + x.w, 0); let acc = 0, sum = 0, ws = 0;
  for (const x of sorted) { const a = acc, b = acc + x.w; acc = b; const k = Math.max(0, Math.min(b, 0.9 * tot) - Math.max(a, 0.1 * tot)); sum += x.v * k; ws += k; }
  const compsOnly = ws ? sum / ws : sorted[sorted.length >> 1].v;

  // Condition
  const small = s.family === "condo" || s.family === "townhouse";
  const scale = small ? 0.6 : 1;
  const ls = await lastSale(s);
  const soldYear = ls.date ? Number(ls.date.slice(0, 4)) : ans.boughtYear || null;
  const yearsSince = soldYear ? Math.max(0, new Date().getFullYear() - soldYear) : 0;
  let base: number, baseNotes: string[], baseFrom: string, done: string[] = [];
  if (ls.photoRead) { base = Number(ls.photoRead.suggested_pct); baseNotes = [String(ls.photoRead.overall || "")].filter(Boolean); baseFrom = "photos"; }
  else { const cr = copyRead(ls.desc, s.year); base = cr.pos * Math.max(0, 1 - yearsSince / 15) + cr.neg; baseNotes = cr.notes; done = cr.done; baseFrom = cr.source; } // updates at the last sale fade over ~15 years
  base *= scale;
  const picked = (ans.updates || []).filter((k) => UPDATES[k]);
  let upd = picked.reduce((t, k) => t + UPDATES[k].pct * (done.includes(k) ? 0.5 : 1), 0) * scale; // already updated when bought = a refresh, half credit
  upd = Math.min(upd, small ? 6 : 10);
  const feel = ans.feel != null ? FEEL[String(clamp(Math.round(Number(ans.feel)) || 0, -2, 2))] : null;
  let rate = (feel ? feel.pct : RATINGS[ans.rating || ""]?.pct || 0) * scale;
  if (feel && rate > 0 && picked.length) rate *= 0.5; // ticked updates already explain most of an "above average" feel
  // home-worth-v2: raw = the first, plain number (comps + own sale, no condition); the seller's answers refine it later
  const condNow = opts.raw ? 0 : clamp(base + upd + rate, small ? -10 : -15, small ? 8 : 12);
  const sinceSale = opts.raw ? 0 : upd + rate; // the home's own sale already reflects how it was then

  const os = cma.ownSale;
  const a = os ? Number(os.blend) || 0 : 0;
  const ownNow = os ? os.adjusted * (1 + sinceSale / 100) : 0;
  const compsPart = compsOnly * (1 + condNow / 100);
  const likely = a ? compsPart * (1 - a) + ownNow * a : compsPart;
  const core: number[] = cma.confidence?.core || [0.94, 1.07];

  // Best three to show: highest weight, no heavy-adjustment / different-type flags if we can help it
  const clean = comps.filter((c) => !(c.flags || []).some((f: string) => /Heavy|Different type|Waterfront|water view/i.test(f)));
  const top = (clean.length >= 3 ? clean : comps).slice().sort((x, y) => y.weight - x.weight).slice(0, 3);

  return {
    subject: s, cma, compsOnly, compsPart, ownSale: os ? { ...os, adjustedNow: Math.round(ownNow), weight: a } : null,
    value: r5(likely), lo: r5(likely * core[0]), hi: r5(likely * core[1]),
    condition: { pct: Math.round(condNow * 10) / 10, base: Math.round(base * 10) / 10, baseFrom, baseNotes, updates: picked.map((k) => UPDATES[k].label), rating: feel ? feel.label : RATINGS[ans.rating || ""]?.label || null, sinceSale: Math.round(sinceSale * 10) / 10, lastSaleMls: ls.mls, lastSaleDate: ls.date },
    top, confidence: cma.confidence?.level || "medium",
  };
}
