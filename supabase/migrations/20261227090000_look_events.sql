-- look-events v1: is "Search this look" / "Find this" being used? Anonymous counts only: no names, emails or IP addresses.
create table if not exists public.look_events (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  event text not null check (event in ('shown', 'opened', 'searched', 'clicked')),
  host text not null,            -- the site it happened on, e.g. fernie.homes
  visit text not null,           -- random id for one browser visit, forgotten when the tab closes
  device text,                   -- phone | desktop
  listing_id text,
  item text,                     -- what the photo search said it was
  target text,                   -- clicked: store | original | homes
  detail text                    -- clicked: the search phrase; searched: ok | nothing
);
create index if not exists look_events_created_idx on public.look_events (created_at desc);
alter table public.look_events enable row level security;  -- service role only
