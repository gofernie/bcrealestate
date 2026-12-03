-- cma-ticker-v3: adds the Oceanside town mapping to v2 below, then rebuilds the feed months.
-- cma-ticker-v2: Matrix-export history (market_months.method = 'matrix') is fuller than the Repliers sold feed,
-- so the nightly rebuild must not overwrite those rows. Same function as before plus two guards (marked).
create or replace function public.build_market_months(p_from date default '2024-10-01'::date)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare n int;
begin
  with months as (
    select generate_series(date_trunc('month', p_from)::date,
                           date_trunc('month', current_date)::date,
                           interval '1 month')::date as m
  ),
  s as (
    -- cma-ticker-v3: the feed files Oceanside towns under their own names; count them in Parksville unless a town has its own ticker
    select case
             when lower(coalesce(market_city, city)) in ('errington', 'coombs', 'hilliers', 'french creek', 'bowser', 'deep bay', 'bowser/deep bay',
                    'qualicum north', 'fairwinds', 'little qualicum river village', 'whiskey creek', 'nanoose bay', 'qualicum beach', 'qualicum bay')
              and not exists (select 1 from market_indexes c where c.parent_ticker is null and c.prop_type is null and c.area_slug is null
                                and lower(c.city) = lower(coalesce(sold_listings.market_city, sold_listings.city)))
             then 'parksville'
             when lower(coalesce(market_city, city)) = 'lantzville'
              and not exists (select 1 from market_indexes c where c.parent_ticker is null and c.prop_type is null and c.area_slug is null
                                and lower(c.city) = 'lantzville')
             then 'nanaimo'   -- Lantzville counts in Nanaimo, same as the Matrix "Na" area and the CMA
             else coalesce(market_city, city)
           end as city,
           district, normalized_type, normalized_area, sold_price, list_price, sqft, dom, sold_date
    from sold_listings
    where sold_price > 0
      and sold_date is not null
      and coalesce(normalized_type, '') not in ('', 'sale', 'other', 'commercial', 'business')
      and coalesce(description, '') !~* '(quarter[ -]?share|1/4 share|1/8 share|fractional|timeshare|interval ownership|weeks of use)'
  )
  insert into market_months (ticker, month, sold_index, sold_count, sale_to_list, sold_dom, thin)
  select
    i.ticker, mo.m,
    case when i.ref_sqft is null
      then percentile_cont(0.5) within group (order by s.sold_price)
      else percentile_cont(0.5) within group (order by s.sold_price / s.sqft)
             filter (where s.sqft between 300 and 10000) * i.ref_sqft
    end,
    count(*) filter (where s.sold_date >= mo.m),
    percentile_cont(0.5) within group (order by s.sold_price / s.list_price) filter (where s.list_price > 0),
    percentile_cont(0.5) within group (order by s.dom) filter (where s.dom is not null),
    count(*) < i.min_sales
  from market_indexes i
  cross join months mo
  join s
    on (s.city = i.city or (s.city = i.source_city and s.district = i.city))
   and (i.prop_type is null or s.normalized_type = i.prop_type)
   and (i.area_slug is null or s.normalized_area = i.area_slug)
   and s.sold_date >= (mo.m - interval '2 months')::date
   and s.sold_date <  (mo.m + interval '1 month')::date
  group by i.ticker, i.ref_sqft, i.min_sales, mo.m
  on conflict (ticker, month) do update set
    sold_index = excluded.sold_index, sold_count = excluded.sold_count,
    sale_to_list = excluded.sale_to_list, sold_dom = excluded.sold_dom, thin = excluded.thin
  where market_months.method is distinct from 'matrix';   -- cma-ticker-v2 guard

  get diagnostics n = row_count;

  update market_months t
  set sold_index = x.v
  from (
    select p.ticker, cm.month, sum(cm.sold_index * c.weight) / nullif(sum(c.weight), 0) as v
    from market_indexes p
    join market_indexes c  on c.parent_ticker = p.ticker and c.prop_type is not null and c.area_slug is null
    join market_months  cm on cm.ticker = c.ticker and cm.sold_index is not null and not cm.thin
    where p.prop_type is null and p.area_slug is null
    group by p.ticker, cm.month
  ) x
  where t.ticker = x.ticker and t.month = x.month
    and t.method is distinct from 'matrix';                 -- cma-ticker-v2 guard

  return n;
end;
$function$;

-- rebuild the feed months with the town mapping (Matrix rows are left alone)
select public.build_market_months('2024-10-01');
