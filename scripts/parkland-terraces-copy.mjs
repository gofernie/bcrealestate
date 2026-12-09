// parkland-terraces-copy-v1: first real copy for the new Parkland Terraces area page (Fernie).
//   node scripts/parkland-terraces-copy.mjs          -> show what is saved now (no writes)
//   node scripts/parkland-terraces-copy.mjs --write  -> save the copy below
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')]; }));
const sb = createClient(env.PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const COPY = {
  seo_heading: "Parkland Terraces Area Guide",
  short_description: 'Quiet family neighbourhood above town, with larger lots and custom homes',
  intro_copy: "Parkland Terraces is a quiet residential pocket on higher ground above town, a few minutes' drive from downtown Fernie. It's known for larger lots and roomy family homes, set away from the highway and the rail line.",
  meta_description: "Parkland Terraces homes for sale in Fernie, BC. A quiet neighbourhood of larger lots and family homes above town, minutes from downtown. Current listings and prices.",
  neighbourhood_copy: [
    "Parkland Terraces sits on higher ground at the edge of town, next to Alpine Trails. Its streets, including Parkland Drive and Aspen Crescent, are lined with family homes on generous lots, many with mountain views. Being up off the valley floor keeps it away from the highway, the rail line and the river's flood plain.",
    "The housing here is almost all detached homes. The older ones date from the early 1980s, mostly ranchers and split-levels set back on wide lots. Newer custom builds from the 2000s and 2010s sit alongside them, often larger, with vaulted ceilings, big windows to take in the views, and oversized garages for vehicles and gear. Some newer homes include a separate suite. Condos and townhomes are rare, so buying here usually means buying a house and its land.",
    "Lot size is the big draw. Lots of a fifth to over a quarter of an acre are common, which is hard to find this close to downtown Fernie. That leaves room for gardens, decks, sheds and parking for trailers and toys, and the spacing between homes gives the streets a quiet, private feel.",
    "Day to day, downtown Fernie is a few minutes' drive away, and Fernie Secondary is roughly a kilometre and a bit from the neighbourhood. The trail networks on the Mount Fernie side are right next door, so it's easy to walk, run or ride from home, and Fernie Alpine Resort is a short drive across the valley.",
  ].join("\n\n"),
  // the Area Guide section only shows when seo_long has text; it prints neighbourhood_copy paragraphs 2+ and then these
  seo_long: [
    "This is a full-time residential neighbourhood more than a vacation-rental one. It suits families who want a yard and space for gear, people who work in town or remotely and want quiet, and anyone moving up from a smaller home or condo who still wants to be close to downtown.",
    "What to check when buying: with the older homes, look at the age of the roof, windows and heating, since many 1980s builds have had updates and some have not. If a home has a suite, confirm with the City of Fernie that it is authorized before counting on it for income. And as with any hillside lot, walk the property and ask about drainage and how the driveway handles winter.",
  ].join('\n\n'),
};

const { data: rows, error } = await sb.from('area_boundaries').select("id, area_slug, area_name, seo_heading, short_description, intro_copy, meta_description, neighbourhood_copy, seo_long").eq('city', 'fernie').eq('area_slug', 'parkland-terraces');
if (error) { console.error(error.message); process.exit(1); }
if (!rows?.length) { console.error('No parkland-terraces row for fernie'); process.exit(1); }
const r = rows[0];
console.log('NOW SAVED:\n', JSON.stringify({ short_description: r.short_description, intro_copy: r.intro_copy, meta_description: r.meta_description, neighbourhood_copy: r.neighbourhood_copy }, null, 2));
if (process.argv.includes('--write')) {
  const { error: e } = await sb.from('area_boundaries').update(COPY).eq('id', r.id);
  console.log(e ? `FAILED: ${e.message}` : '\nSaved the new Parkland Terraces copy.');
}
