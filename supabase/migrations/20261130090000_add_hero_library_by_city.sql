alter table public.sites
  add column if not exists hero_library_by_city jsonb not null default '{}'::jsonb;