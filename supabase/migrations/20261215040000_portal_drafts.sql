-- client-portal-v3: items start as drafts (shared_at null) and only show in the client's portal once shared.
alter table public.portal_items add column if not exists shared_at timestamptz;
-- everything added before this change was already visible, so mark it shared
update public.portal_items set shared_at = coalesce(emailed_at, created_at) where shared_at is null;
