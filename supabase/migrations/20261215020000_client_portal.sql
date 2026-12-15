-- client-portal-v1: buyers sign in to an agent's site with an emailed one-time link.
-- client_login_tokens: one row per link sent (only a hash of the token is stored; used once; expires in 30 minutes).
-- client_sessions: browsers (intent_session_id) a buyer has signed in on, so their Love/Like reactions follow them.
create table if not exists public.client_login_tokens (
  token_hash text primary key,
  site_id uuid not null references public.sites(id) on delete cascade,
  email text not null,
  session_id text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create index if not exists client_login_tokens_site_email on public.client_login_tokens (site_id, email, created_at desc);

create table if not exists public.client_sessions (
  site_id uuid not null references public.sites(id) on delete cascade,
  email text not null,
  session_id text not null,
  created_at timestamptz not null default now(),
  primary key (site_id, email, session_id)
);
create index if not exists client_sessions_session on public.client_sessions (session_id);

alter table public.client_login_tokens enable row level security;
alter table public.client_sessions enable row level security;
