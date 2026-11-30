alter table public.sites
  add column if not exists agent_photo_style text not null default 'cutout';