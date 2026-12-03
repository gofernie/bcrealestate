-- cma-pq-v1: cma_sales now holds Nanaimo ("Na ..." sub areas) and Parksville-Qualicum ("PQ ...").
-- cma_market_index mixes them, so the CMA reads this per-region version instead. Same method: median $/sq ft, 5-month centred window.
create index if not exists cma_sales_region_type_date
  on public.cma_sales (lower(split_part(sub_area, ' ', 1)), property_sub_type, date_sold);

create or replace view public.cma_market_index_region as
with m as (
  select lower(split_part(sub_area, ' ', 1)) as region, property_sub_type,
         date_trunc('month', date_sold)::date as month
  from public.cma_sales
  where date_sold is not null and sub_area is not null
  group by 1, 2, 3
)
select m.region, m.property_sub_type, m.month,
  (select percentile_cont(0.5) within group (order by s.price_per_sqft::double precision)
     from public.cma_sales s
    where lower(split_part(s.sub_area, ' ', 1)) = m.region and s.property_sub_type = m.property_sub_type
      and s.price_per_sqft between 50 and 3000
      and s.date_sold >= m.month - interval '2 mons' and s.date_sold < m.month + interval '3 mons') as median_ppsf,
  (select count(*)
     from public.cma_sales s
    where lower(split_part(s.sub_area, ' ', 1)) = m.region and s.property_sub_type = m.property_sub_type
      and s.price_per_sqft between 50 and 3000
      and s.date_sold >= m.month - interval '2 mons' and s.date_sold < m.month + interval '3 mons') as sample_size
from m;
