-- demo-feedback-v1: questions/ideas/bug reports sent from the Feedback button on agent demo sites
create table if not exists public.demo_feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  host text not null,
  page text,
  page_title text,
  kind text not null default 'question',
  message text not null,
  reply_email text,
  user_agent text,
  emailed boolean not null default false
);
create index if not exists demo_feedback_host_idx on public.demo_feedback (host, created_at desc);
alter table public.demo_feedback enable row level security; -- service role only
