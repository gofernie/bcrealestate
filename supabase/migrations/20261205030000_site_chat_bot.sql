-- site-chat-bot-v1: the automated assistant's replies are stored in the same thread
alter table public.demo_chat_messages drop constraint if exists demo_chat_messages_sender_check;
alter table public.demo_chat_messages add constraint demo_chat_messages_sender_check check (sender in ('agent','chris','bot'));
