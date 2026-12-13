-- buildings-admin-v1: one row per strata building/complex page at /{city}/buildings/{slug}.
-- Facts are filled from MLS records by the admin builder; intro and "my take" come from the agent's answers.
create table if not exists public.buildings (
  id uuid primary key default gen_random_uuid(),
  city text not null,
  slug text not null,
  name text not null,
  city_label text,
  street_number text not null,
  street_word text not null,
  address text not null,
  cma_prefix text,
  kind text not null default 'condo',
  units int,
  building_count int,
  building_names text[] not null default '{}',
  storeys int,
  year_built int,
  strata_plan text,
  size_range text,
  nightly_rentals text not null default 'unknown',   -- allowed | restricted | not-allowed | unknown
  rental_note text,
  intro text,
  my_take text,
  amenities text[] not null default '{}',
  fee_covers text[] not null default '{}',
  fee_note text,
  unit_mix jsonb not null default '[]',               -- [{type, size}]
  location jsonb not null default '[]',               -- [{value, label}]
  photo text,
  photo_credit text,
  answers jsonb not null default '{}',                -- the agent's raw answers to the prompts
  status text not null default 'draft',               -- draft | published
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (city, slug)
);
create index if not exists buildings_city_status_idx on public.buildings (city, status);
alter table public.buildings enable row level security; -- service role only
