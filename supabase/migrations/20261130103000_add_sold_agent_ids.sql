alter table public.sold_listings add column if not exists agent_ids text[];
create index if not exists sold_listings_agent_ids_idx on public.sold_listings using gin (agent_ids);