// copy-facts-v1: names and numbers an AI edit added or dropped, so the agent can check them before saving.
const strip = (s: string) => String(s || "").replace(/\*\*/g, "").replace(/[’]/g, "'");
const norm = (s: string) => strip(s).toLowerCase().replace(/[^a-z0-9$%.' ]+/g, " ").replace(/\s+/g, " ").trim();
const COMMON = new Set("a an and are as at bc be but by can do don't for from has have he her here i i'd i'll i'm i've if in is it it's its my no not of on or our she so some that the their there there's they this those to too was we we're what when where which while who with you you'd you'll you're your most many expect look ask buyers homes home area guide realtor canada british columbia".split(" "));

/** Proper names (runs of capitalised words, not a lone sentence opener) and numbers. */
export function specifics(text: string): string[] {
  const out = new Map<string, string>();
  for (const sentence of strip(text).split(/(?<=[.!?:])\s+|\n+/)) {
    const words = sentence.trim().split(/\s+/);
    for (let i = 0; i < words.length; i++) {
      const cap = (w: string) => /^[("']*[A-Z][A-Za-z'’-]+/.test(w || "");
      if (!cap(words[i])) continue;
      let j = i; while (cap(words[j + 1]) && !/[,;:.)]$/.test(words[j])) j++;
      let run = words.slice(i, j + 1).map((w) => w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "").replace(/'s$/, ""));
      while (run.length && COMMON.has(run[0].toLowerCase())) run = run.slice(1);
      if (run.length && !(i === 0 && j === i)) out.set(norm(run.join(" ")), run.join(" "));
      i = j;
    }
    for (const n of sentence.match(/\$?\d[\d,.]*(?:\s?%|K|M)?/g) || []) { const v = n.replace(/[.,]+$/, ""); out.set(norm(v), v); }
  }
  return [...out.values()].filter((v) => norm(v));
}
const has = (hay: string, needle: string) => (` ${norm(hay).replace(/[.']/g, "")} `).includes(` ${norm(needle).replace(/[.']/g, "")} `);
export const addedSpecifics = (before: string, after: string) => specifics(after).filter((s) => !has(before, s)).slice(0, 8);
export const droppedSpecifics = (before: string, after: string) => specifics(before).filter((s) => !has(after, s)).slice(0, 8);
