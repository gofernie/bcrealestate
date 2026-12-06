-- crm-deals v1: one row per transaction with its key dates; dates feed the People "Do today" panel
create table if not exists crm_deals (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null,
  person_key text not null,
  side text not null default 'buyer' check (side in ('buyer','seller')),
  address text,
  mls text,
  price numeric,
  status text not null default 'active' check (status in ('active','completed','collapsed')),
  offer_on date,
  subjects_on date,
  completion_on date,
  possession_on date,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_deals_site_status_idx on crm_deals(site_id, status);
create index if not exists crm_deals_person_idx on crm_deals(site_id, person_key);
alter table crm_deals enable row level security;
