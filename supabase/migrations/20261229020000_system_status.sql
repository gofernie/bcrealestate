-- system-status-v1: heartbeats from the scheduled jobs, and which problems have been emailed (/admin/system)
create table if not exists public.system_jobs (
  job text primary key,
  created_at timestamptz not null default now(),
  last_started_at timestamptz,
  last_ok_at timestamptz,
  last_fail_at timestamptz,
  fail_count int not null default 0,
  last_message text
);
create table if not exists public.system_alerts (
  check_key text primary key,
  since timestamptz not null default now(),
  emailed_at timestamptz,
  detail text
);
alter table public.system_jobs enable row level security;
alter table public.system_alerts enable row level security;

create or replace function public.system_job_beat(p_job text, p_event text, p_message text default null)
returns void language sql set search_path = public as $$
  insert into public.system_jobs as j (job, last_started_at, last_ok_at, last_fail_at, fail_count, last_message)
  values (p_job,
    case when p_event = 'started' then now() end,
    case when p_event = 'ok' then now() end,
    case when p_event = 'fail' then now() end,
    case when p_event = 'fail' then 1 else 0 end,
    p_message)
  on conflict (job) do update set
    last_started_at = coalesce(excluded.last_started_at, j.last_started_at),
    last_ok_at = coalesce(excluded.last_ok_at, j.last_ok_at),
    last_fail_at = coalesce(excluded.last_fail_at, j.last_fail_at),
    fail_count = case when p_event = 'ok' then 0 when p_event = 'fail' then j.fail_count + 1 else j.fail_count end,
    last_message = case when p_event in ('ok', 'fail') then p_message else j.last_message end;
$$;
revoke execute on function public.system_job_beat(text, text, text) from public, anon, authenticated;
grant execute on function public.system_job_beat(text, text, text) to service_role;
notify pgrst, 'reload schema';
