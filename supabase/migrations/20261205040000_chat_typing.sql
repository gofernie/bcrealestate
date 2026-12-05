-- chat-typing-v1: "Chris is typing" dots for the visitor while you type a reply in /admin/chat
create table if not exists public.chat_typing (
  host text not null,
  visitor_id text not null,
  until timestamptz not null,
  primary key (host, visitor_id)
);
alter table public.chat_typing enable row level security; -- service role only
