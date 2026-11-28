-- sold-photos-v1: keep the listing photos on cached sales, so CMA comps that never passed through the active feed still have pictures.
alter table public.sold_listings add column if not exists image_url text;
alter table public.sold_listings add column if not exists images jsonb;
