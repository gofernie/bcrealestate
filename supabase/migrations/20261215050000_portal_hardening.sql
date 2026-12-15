-- portal-harden-v1: server-side sign-in sessions (so "sign out" and "sign out everywhere" really end them),
-- and per-visitor limits on sign-in emails (IP stored only as a keyed hash).
create table if not exists public.client_auth_sessions (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites(id) on delete cascade,
  email text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz
);
create index if not exists client_auth_sessions_client on public.client_auth_sessions (site_id, email);
alter table public.client_auth_sessions enable row level security;

alter table public.client_login_tokens add column if not exists ip_hash text;
alter table public.client_login_tokens add column if not exists known boolean not null default true;
create index if not exists client_login_tokens_ip on public.client_login_tokens (ip_hash, created_at desc);
