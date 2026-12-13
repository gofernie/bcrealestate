-- buildings-site-v1: each building page belongs to one site and only shows there (nav, /buildings index, page).
alter table public.buildings add column if not exists site_id uuid references public.sites(id) on delete cascade;
-- the first three were made for fernie.homes
update public.buildings b
   set site_id = (select s.id from public.sites s where s.domain = 'fernie.homes' order by (s.city = 'fernie') desc limit 1)
 where b.site_id is null;
alter table public.buildings drop constraint if exists buildings_city_slug_key;
create unique index if not exists buildings_site_city_slug_idx on public.buildings (site_id, city, slug);
create index if not exists buildings_site_status_idx on public.buildings (site_id, city, status);
