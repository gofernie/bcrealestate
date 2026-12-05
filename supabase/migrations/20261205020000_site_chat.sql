-- site-chat-v1: live chat on every site, answered by that site's agent (demo sites and Chris's own sites by Chris)
alter table public.demo_chat_messages add column if not exists site_id uuid;
create index if not exists demo_chat_site_idx on public.demo_chat_messages (site_id, id);

create table if not exists public.chat_presence (
  user_id uuid primary key,
  last_seen timestamptz,
  away boolean not null default false
);
alter table public.chat_presence enable row level security; -- service role only
