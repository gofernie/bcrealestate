-- demo-chat-v1: live chat between agents on their demo sites and Chris (when he's online in /admin/chat)
create table if not exists public.demo_chat_messages (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  host text not null,
  visitor_id text not null,
  sender text not null check (sender in ('agent','chris')),
  body text not null,
  page text
);
create index if not exists demo_chat_thread_idx on public.demo_chat_messages (host, visitor_id, id);
create index if not exists demo_chat_recent_idx on public.demo_chat_messages (created_at desc);
alter table public.demo_chat_messages enable row level security; -- service role only

create table if not exists public.demo_chat_presence (
  id int primary key default 1,
  last_seen timestamptz,
  away boolean not null default false
);
insert into public.demo_chat_presence (id) values (1) on conflict (id) do nothing;
alter table public.demo_chat_presence enable row level security; -- service role only
