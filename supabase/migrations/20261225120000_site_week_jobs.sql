-- week-post-v1: remembers each site's weekly job (what was suggested, and whether it was done, skipped or swapped)
create table if not exists public.site_week_jobs (
  site_id uuid not null references public.sites(id) on delete cascade,
  week_start date not null,
  job text not null default 'post',
  item_key text not null,
  status text not null default 'open' check (status in ('open', 'done', 'skipped')),
  swapped text[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (site_id, week_start, job)
);
create index if not exists site_week_jobs_week_idx on public.site_week_jobs (job, week_start);
alter table public.site_week_jobs enable row level security;
