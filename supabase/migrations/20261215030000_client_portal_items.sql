-- client-portal-v2: things the agent puts in one client's portal (files, showing photos, recommendations),
-- and the site's "trusted pros" list every client sees. Files live in a private storage bucket; the portal
-- shows them through short-lived signed links, only to that signed-in client.
create table if not exists public.trusted_pros (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites(id) on delete cascade,
  category text not null,
  name text not null,
  company text,
  phone text,
  email text,
  url text,
  note text,
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists trusted_pros_site on public.trusted_pros (site_id, category, sort_order);

create table if not exists public.portal_items (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites(id) on delete cascade,
  email text not null,                 -- the client (lowercase)
  kind text not null,                  -- file | photo | rec
  title text,
  note text,
  address text,                        -- the home it's about, if any
  storage_path text,                   -- client-files bucket (file / photo)
  file_name text,
  mime text,
  size_bytes int,
  pro_id uuid references public.trusted_pros(id) on delete set null,
  rec_name text, rec_company text, rec_phone text, rec_email text, rec_url text,
  emailed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists portal_items_client on public.portal_items (site_id, email, created_at desc);

alter table public.trusted_pros enable row level security;
alter table public.portal_items enable row level security;

insert into storage.buckets (id, name, public) values ('client-files', 'client-files', false) on conflict (id) do nothing;
