-- portal-code-v1: 6-digit sign-in codes next to the email link
alter table public.client_login_tokens add column if not exists code_hash text;
alter table public.client_login_tokens add column if not exists attempts integer not null default 0;
