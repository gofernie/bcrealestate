-- social-posts-v1: an agent's own social posts (Instagram, Facebook, TikTok, YouTube, LinkedIn), shown on their site. Added at /admin/social-feed.
create table if not exists public.site_social_posts (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites(id) on delete cascade,
  platform text not null default 'instagram',
  external_id text,                          -- the network's own post id, for when accounts are connected
  url text,
  caption text not null default '',
  image text,
  image_sm text,
  image_w int,
  image_h int,
  is_video boolean not null default false,
  posted_on date not null default current_date,
  city text not null,
  area_slug text,
  area_name text,
  status text not null default 'shown',      -- shown | hidden
  guide_id uuid,                             -- the guide made from this post
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists site_social_posts_site_idx on public.site_social_posts (site_id, status, posted_on desc);
create unique index if not exists site_social_posts_external_idx on public.site_social_posts (site_id, platform, external_id) where external_id is not null;
alter table public.site_social_posts enable row level security; -- service role only
