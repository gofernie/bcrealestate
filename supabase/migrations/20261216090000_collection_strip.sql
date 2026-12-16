-- collections-strip-v1: which collections show in the "Explore more collections" strip above the footer, and in what order.
-- Blank = not picked. If a site picks none, the strip falls back to its automatic mix.
alter table public.intent_pages add column if not exists strip_rank integer;
