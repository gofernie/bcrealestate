-- asking-oceanside-v1: compute_board_asking matched board_listings.city = 'parksville' only (~160 listings), while the
-- nightly compute_market_ticks and the sold side (cma-ticker-v3) count the Oceanside towns in Parksville (~400).
-- Same town mapping as build_market_months, so the asking history is one consistent basket. Only change is in "base".
create or replace function public.compute_board_asking(p_day date, p_backfill boolean default true)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare n int;
begin
  with base as (
    select
           -- asking-oceanside-v1: Oceanside towns count in Parksville unless the town has its own ticker
           case when lower(b.city) in ('errington', 'coombs', 'hilliers', 'french creek', 'bowser', 'deep bay', 'bowser/deep bay',
                    'qualicum north', 'fairwinds', 'little qualicum river village', 'whiskey creek', 'nanoose bay', 'qualicum beach', 'qualicum bay')
                 and not exists (select 1 from market_indexes c where c.parent_ticker is null and c.prop_type is null and c.area_slug is null
                                   and lower(c.city) = lower(b.city))
                then 'parksville' else b.city end as city,
           b.district, b.normalized_type, b.normalized_area, b.sqft, b.list_date, b.off_date,
           b.list_price, b.original_price,
           case when b.last_price_change is not null and p_day < b.last_price_change
                then coalesce(b.original_price, b.list_price)
                else b.list_price end as price,
           (b.off_date is null or b.off_date > p_day) as active,
           -- launch-batch-v2: building = same map point (~100 m)
           case when b.lat is not null and b.lng is not null
                then round(b.lat::numeric, 3)::text || ',' || round(b.lng::numeric, 3)::text end as bld
    from board_listings b
    where not b.excluded
      and b.list_price > 0
      and b.list_date is not null
      and b.list_date <= p_day
      and (b.off_date is null or b.off_date > p_day - 7)
  ),
  -- launch-batch-v2: 10+ listings at one building listed within 7 days either side = developer launch,
  -- left out of the asking median (still counted in actives / new / off-market).
  based as (
    select b.*,
           coalesce(b.bld is not null and
             count(*) over (partition by b.city, b.bld order by b.list_date
                            range between interval '7 days' preceding and interval '7 days' following) >= 10, false) as bulk
    from base b
  )
  insert into market_ticks (ticker, day, ask_index, actives, new_listings, price_cuts, median_dom, off_market_7d, backfilled)
  select
    i.ticker, p_day,
    case when i.ref_sqft is null
      then percentile_cont(0.5) within group (order by r.price) filter (where r.active and not r.bulk)
      else percentile_cont(0.5) within group (order by r.price / r.sqft)
             filter (where r.active and not r.bulk and r.sqft between 300 and 10000) * i.ref_sqft
    end,
    count(*) filter (where r.active),
    count(*) filter (where r.list_date > p_day - 7),
    case when p_backfill then null
         else count(*) filter (where r.active and r.original_price > r.list_price) end,
    percentile_cont(0.5) within group (order by (p_day - r.list_date)) filter (where r.active),
    count(*) filter (where r.off_date > p_day - 7 and r.off_date <= p_day),
    p_backfill
  from market_indexes i
  join based r
    on (r.city = i.city or (r.city = i.source_city and r.district = i.city))
   and (i.prop_type is null or r.normalized_type = i.prop_type)
   and (i.area_slug is null or r.normalized_area = i.area_slug)
  group by i.ticker, i.ref_sqft
  on conflict (ticker, day) do update set
    ask_index = excluded.ask_index, actives = excluded.actives,
    new_listings = excluded.new_listings, price_cuts = excluded.price_cuts,
    median_dom = excluded.median_dom, off_market_7d = excluded.off_market_7d,
    backfilled = excluded.backfilled
  where market_ticks.backfilled or not p_backfill;

  get diagnostics n = row_count;

  update market_ticks t
  set ask_index = s.v
  from (
    select p.ticker, sum(ct.ask_index * c.weight) / nullif(sum(c.weight), 0) as v
    from market_indexes p
    join market_indexes c  on c.parent_ticker = p.ticker and c.prop_type is not null and c.area_slug is null and c.weight is not null
    join market_ticks   ct on ct.ticker = c.ticker and ct.day = p_day and ct.ask_index is not null and ct.actives >= 5
    where p.prop_type is null and p.area_slug is null
    group by p.ticker
  ) s
  where t.ticker = s.ticker and t.day = p_day and t.backfilled = p_backfill;

  return n;
end;
$function$;
