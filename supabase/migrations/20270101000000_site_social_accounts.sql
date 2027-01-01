-- social-connect-v1: Facebook Pages and Instagram accounts an agent has connected, so their posts come in by themselves (/admin/social-feed).
create table if not exists public.site_social_accounts (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites(id) on delete cascade,
  platform text not null,                    -- facebook | instagram
  account_id text not null,                  -- the network's id for the Page or Instagram account
  page_id text not null,                     -- the Facebook Page it came through
  name text not null default '',
  token text not null,                       -- encrypted; only the server can read it
  status text not null default 'choose',     -- choose (waiting for the agent to pick a Page) | on
  last_sync timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique (site_id, platform, account_id)
);
create index if not exists site_social_accounts_sync_idx on public.site_social_accounts (status, last_sync);
alter table public.site_social_accounts enable row level security; -- service role only
-- disconnecting an account takes its posts off the site; held = why a post came in hidden (listing, personal...)
alter table public.site_social_posts add column if not exists account_ref uuid references public.site_social_accounts(id) on delete cascade;
alter table public.site_social_posts add column if not exists held text;
-- the daily check adds posts with "insert, skip if we have it", which needs a plain unique rule
drop index if exists public.site_social_posts_external_idx;
create unique index if not exists site_social_posts_ext_uq on public.site_social_posts (site_id, platform, external_id);
