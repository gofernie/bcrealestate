-- home-order-v1: the order of the home page sections, chosen at /admin/home-layout. e.g. ["areas","listings","collections"]
-- Null = the standard order. Unknown names are ignored and missing ones are added back, so an old saved order can't break the page.
alter table public.sites add column if not exists home_order jsonb;
