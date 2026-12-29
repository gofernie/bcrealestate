-- public-sites-v1: opens a name.bc.realestate address to everyone (no access code). Set at /admin/live-sites. False = private demo.
alter table public.sites add column if not exists is_public boolean not null default false;
