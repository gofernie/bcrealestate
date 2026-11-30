alter table public.sites
  add column if not exists team_members jsonb not null default '[]'::jsonb;