-- directory-v1: lists an agent adds to a site (mobile home parks, beaches, marinas...), each entry with its own page.
-- Made at /admin/directory. Public pages: /{city}/directory/{list}/{entry}. The Nanaimo parks list keeps its old addresses.
create table if not exists public.directories (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites(id) on delete cascade,
  city text not null,
  slug text not null,
  title text not null,                       -- "Mobile home parks"
  singular text not null default 'place',    -- "park"
  intro text,
  kind text not null default 'places',       -- places | parks (Nanaimo mobile home parks: age and pet rules drive the listing filters)
  status text not null default 'draft',      -- draft | published
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (site_id, city, slug)
);
create table if not exists public.directory_entries (
  id uuid primary key default gen_random_uuid(),
  directory_id uuid not null references public.directories(id) on delete cascade,
  slug text not null,
  name text not null,
  address text,
  lat double precision,
  lng double precision,
  summary text,
  my_take text,
  highlights text[] not null default '{}',
  facts jsonb not null default '[]',         -- [{label, value}]
  match_addresses text[] not null default '{}', -- homes at these addresses show as for sale here
  photo text,
  photo_credit text,
  extra jsonb not null default '{}',         -- parks: {age, category, pets, petType}
  answers jsonb not null default '{}',
  status text not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (directory_id, slug)
);
create index if not exists directories_site_idx on public.directories (site_id, city, status);
create index if not exists directory_entries_dir_idx on public.directory_entries (directory_id, status);
alter table public.directories enable row level security;       -- service role only
alter table public.directory_entries enable row level security; -- service role only
