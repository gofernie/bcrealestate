-- market-hero-v1: per-market homepage hero text (kicker + two headline lines), keyed by city slug
alter table public.sites add column if not exists hero_text_by_city jsonb not null default '{}'::jsonb;
