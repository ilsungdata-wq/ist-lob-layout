-- Retain all actual Plan dates when a mixed-price start day is followed by the same price.
create or replace view public.st_erp_periods with (security_invoker=true) as
with daily as (
 select d.*,count(*) over(partition by parent_code,rd_date)>1 mixed,
 lag(net_price) over(partition by parent_code order by rd_date,net_price) prev
 from public.st_erp_daily_prices d
), tagged as (
 select *,sum(case when prev is distinct from net_price or mixed then 1 else 0 end)
 over(partition by parent_code order by rd_date,net_price) grp from daily
), grouped as (
 select parent_code,grp,net_price,min(rd_date) start_date,max(rd_date) last_plan,
 sum(plan_qty) plan_qty,count(distinct rd_date) plan_days,bool_or(mixed) mixed
 from tagged group by parent_code,grp,net_price
), periods as (
 select *,lead(start_date) over(partition by parent_code order by start_date,net_price) next_date,
 lag(net_price) over(partition by parent_code order by start_date,net_price) old_price,
 lag(mixed) over(partition by parent_code order by start_date,net_price) old_mixed from grouped
)
select p.*,coalesce(c.model_name,'Chưa đối chiếu Model') model_name,c.product_type,c.labor_cost,
 greatest(last_plan,case when mixed then start_date else coalesce(next_date-1,(now() at time zone 'Asia/Bangkok')::date) end) end_date,
 case when mixed then null else p.net_price/nullif(c.labor_cost,0) end new_st,
 case when mixed or old_mixed then null else (p.net_price-old_price)*plan_qty end gap_value,
 n.reason,n.voc_code,n.voc_url
from periods p left join public.st_products c on c.product_code=p.parent_code
left join public.st_erp_price_notes n on n.parent_code=p.parent_code and n.change_date=p.start_date and n.net_price=p.net_price;
