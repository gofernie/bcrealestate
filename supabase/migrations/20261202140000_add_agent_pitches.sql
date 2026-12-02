-- pitch-log-v1: who has been sent a Locus demo, and what they did with it
create table if not exists public.agent_pitches (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null,
  domain text,
  agent_name text,
  sent_to text,
  subject text,
  mls text,
  address text,
  report_url text,
  channel text not null default 'email',      -- email (sent from the pitch page) or manual (text, Gmail, in person)
  provider_id text,                           -- Resend email id, for opens and clicks
  sent_at timestamptz not null default now(),
  opened_at timestamptz,
  open_count int not null default 0,
  clicked_at timestamptz,
  click_count int not null default 0,
  last_demo_at timestamptz,                   -- last time they signed into their demo through a pitch link
  demo_visits int not null default 0,
  status text not null default 'sent',        -- sent, replied, call booked, trying it, signed up, not now
  notes text,
  updated_at timestamptz not null default now()
);
create index if not exists agent_pitches_site_idx on public.agent_pitches (site_id, sent_at desc);
create index if not exists agent_pitches_provider_idx on public.agent_pitches (provider_id);
alter table public.agent_pitches enable row level security; -- service role only
