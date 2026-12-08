-- press-portal v1: private press room for journalists (approved by hand, magic-link sign-in, no passwords).
create table if not exists public.press_contacts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  email text not null unique,
  name text,
  outlet text,
  role text,
  phone text,
  note text,                                  -- what they said they're working on
  status text not null default 'pending',     -- pending | approved | blocked
  approved_at timestamptz,
  last_login_at timestamptz,
  login_count integer not null default 0
);
create table if not exists public.press_tokens (
  token_hash text primary key,
  contact_id uuid not null references public.press_contacts(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create table if not exists public.press_downloads (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  contact_id uuid references public.press_contacts(id) on delete set null,
  kind text not null,          -- csv | chart | copy-table | copy-quote | open-guide
  city text,
  detail jsonb not null default '{}'::jsonb
);
create index if not exists press_downloads_contact_idx on public.press_downloads (contact_id, created_at desc);
create table if not exists public.press_quotes (
  city text primary key,       -- '*' = default for every city
  quote text not null,
  updated_at timestamptz not null default now()
);
alter table public.press_contacts enable row level security;  -- service role only
alter table public.press_tokens enable row level security;
alter table public.press_downloads enable row level security;
alter table public.press_quotes enable row level security;
