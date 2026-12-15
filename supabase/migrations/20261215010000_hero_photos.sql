-- hero-peek-v1: up to 6 photos per banner per site. page_key: page:about|areas|buildings|guides|market, area:<slug>, type:<slug>
create table if not exists public.hero_photos (
  site_id uuid not null references public.sites(id) on delete cascade,
  page_key text not null,
  photos jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (site_id, page_key)
);
alter table public.hero_photos enable row level security;
