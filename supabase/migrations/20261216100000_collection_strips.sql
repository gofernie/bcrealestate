-- collections-strip-v2: a page's own pick of collections for its "Explore more collections" strip.
-- page_key is the path after the city, e.g. "market-intelligence", "downtown-homes", "ski-conditions".
-- picks: ordered intent_pages ids. No row = the page uses the site-wide default (intent_pages.strip_rank, else the automatic mix).
create table if not exists public.collection_strips (
  site_id uuid not null references public.sites(id) on delete cascade,
  page_key text not null,
  picks jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (site_id, page_key)
);
alter table public.collection_strips enable row level security;
