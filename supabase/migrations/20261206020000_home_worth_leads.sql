-- home-worth-funnel v1: every "What's my home worth" attempt (partial until they leave an email),
-- plus the opt-in for ongoing neighbourhood For Sale / Sold update emails.
create table if not exists public.home_worth_leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  site_id uuid,
  city text not null,
  origin text,                 -- site the visitor was on (links in update emails go back there)
  session_id text,
  stage text not null default 'address',   -- address | details | estimate | report
  address text,
  mls text,
  lat double precision,
  lng double precision,
  family text,
  home jsonb not null default '{}'::jsonb, -- edits + answers, so the monthly number is worked out the same way
  estimate integer,
  name text,
  email text,
  phone text,
  updates_opt_in boolean not null default false,
  updates_active boolean not null default true,
  last_update_at timestamptz,
  last_estimate integer,
  updates_sent integer not null default 0,
  sent_mls text[] not null default '{}'
);
create index if not exists home_worth_leads_site_idx on public.home_worth_leads (site_id, created_at desc);
create index if not exists home_worth_leads_due_idx on public.home_worth_leads (updates_opt_in, updates_active, last_update_at) where email is not null;
alter table public.home_worth_leads enable row level security; -- service role only
