-- Model and model type use the same ERP Item Group mapping as Sales Order List.
create table public.st_erp_model_catalog (
 parent_code text primary key check(parent_code ~ '^GH96-[A-Z0-9]+$'),
 model_name text not null check(length(trim(model_name))>0),
 model_type text,
 product_type text generated always as (case lower(model_type) when 'smartphone' then 'Smart' when 'smart' then 'Smart' when 'tablet' then 'Tab' when 'tab' then 'Tab' when 'block' then 'Block' end) stored,
 updated_at timestamptz not null default now()
);
alter table public.st_erp_model_catalog enable row level security;
revoke all on public.st_erp_model_catalog from public,anon,authenticated;
grant select on public.st_erp_model_catalog to authenticated;
create policy st_erp_model_admin on public.st_erp_model_catalog for select to authenticated using ((select public.is_admin()));
create function public.st_erp_upsert_models(p_models jsonb)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if jsonb_typeof(p_models)<>'array' then raise exception 'invalid ERP model mapping'; end if;
 insert into public.st_erp_model_catalog(parent_code,model_name,model_type)
 select upper(trim(parent_code)),trim(model_name),nullif(trim(model_type),'')
 from jsonb_to_recordset(p_models) x(parent_code text,model_name text,model_type text)
 on conflict(parent_code) do update set model_name=excluded.model_name,model_type=excluded.model_type,updated_at=now()
 where st_erp_model_catalog.model_name is distinct from excluded.model_name or st_erp_model_catalog.model_type is distinct from excluded.model_type;
end $$;
revoke all on function public.st_erp_upsert_models(jsonb) from public,anon,authenticated;
grant execute on function public.st_erp_upsert_models(jsonb) to service_role;
grant all on public.st_erp_model_catalog to service_role;

create or replace function public.get_st_erp_catalog()
returns table(product_code text,model_name text,product_type text,labor_cost numeric,current_price numeric,current_st numeric,latest_gap_st numeric,change_count integer,last_change_at timestamptz,material_count integer)
language sql stable security definer set search_path='' as $$
 with dates as (
 select d.*, lag(net_price) over(partition by parent_code order by rd_date,net_price) previous_price,
 count(*) over(partition by parent_code,rd_date) day_prices
 from public.st_erp_daily_prices d
 ), summary as (
 select parent_code, count(*) filter(where previous_price is not null and previous_price<>net_price)::integer changes
 from dates group by parent_code
 ), latest as (
 select distinct on(parent_code) * from dates order by parent_code,rd_date desc,net_price desc
 )
 select d.parent_code,coalesce(m.model_name,p.model_name,b.model_name,'Chưa đối chiếu Model'),coalesce(m.product_type,p.product_type,b.product_type),
 coalesce(p.labor_cost,case when coalesce(m.product_type,b.product_type)='Tab' then 3566 when coalesce(m.product_type,b.product_type) in ('Smart','Block') then 3445 end)::numeric,
 case when d.day_prices=1 then d.net_price end,
 case when d.day_prices=1 then d.net_price/nullif(coalesce(p.labor_cost,case when coalesce(m.product_type,b.product_type)='Tab' then 3566 when coalesce(m.product_type,b.product_type) in ('Smart','Block') then 3445 end),0) end,
 case when d.day_prices=1 then (d.net_price-d.previous_price)/nullif(p.labor_cost,0) end,
 s.changes,d.rd_date::timestamptz,
 count(*) over(partition by coalesce(m.model_name,p.model_name,b.model_name))::integer
 from latest d join summary s on s.parent_code=d.parent_code
 left join public.st_erp_model_catalog m on m.parent_code=d.parent_code
 left join public.st_products p on p.product_code=d.parent_code
 left join public.st_bom_catalog b on b.product_code=d.parent_code;
$$;
revoke all on function public.get_st_erp_catalog() from public,anon;
grant execute on function public.get_st_erp_catalog() to authenticated;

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
select p.*,coalesce(m.model_name,c.model_name,'Chưa đối chiếu Model') model_name,coalesce(m.product_type,c.product_type) product_type,coalesce(c.labor_cost,case when m.product_type='Tab' then 3566 when m.product_type in ('Smart','Block') then 3445 end)::numeric(14,3) labor_cost,
 greatest(last_plan,case when mixed then start_date else coalesce(next_date-1,(now() at time zone 'Asia/Bangkok')::date) end) end_date,
 case when mixed then null else p.net_price/nullif(coalesce(c.labor_cost,case when m.product_type='Tab' then 3566 when m.product_type in ('Smart','Block') then 3445 end),0) end new_st,
 case when mixed or old_mixed then null else (p.net_price-old_price)*plan_qty end gap_value,
 n.reason,n.voc_code,n.voc_url
from periods p left join public.st_erp_model_catalog m on m.parent_code=p.parent_code
left join public.st_products c on c.product_code=p.parent_code
left join public.st_erp_price_notes n on n.parent_code=p.parent_code and n.change_date=p.start_date and n.net_price=p.net_price;
