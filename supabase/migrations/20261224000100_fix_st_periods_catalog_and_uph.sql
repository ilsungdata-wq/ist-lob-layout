-- Fix four verified S/T and LOB production defects:
-- 1. st_erp_periods: clean single-price days following a mixed-price day no longer inherit mixed=true.
-- 2. get_st_erp_catalog: enforce is_admin() (matching get_st_erp_periods) and resolve labor_cost via
--    st_labor_cost_at() so ERP-only changed codes no longer return NULL for latest_gap_st.
-- 3. get_st_all_model_report_metrics: compute UPH from active published stations first (matching LOB),
--    falling back to saved lobSummary.uph only when neck_time is unavailable.
-- 4. apply_st_labor_cost: compare effective date against Asia/Bangkok local date instead of UTC.

create or replace view public.st_erp_periods with (security_invoker=true) as
with daily as (
  select
    d.rd_date,
    d.parent_code,
    d.net_price,
    d.plan_qty,
    count(*) over (partition by d.parent_code, d.rd_date) > 1 as mixed
  from public.st_erp_daily_prices d
), sequenced as (
  select
    daily.*,
    lag(daily.net_price) over (partition by daily.parent_code order by daily.rd_date, daily.net_price) as prev_price,
    lag(daily.mixed) over (partition by daily.parent_code order by daily.rd_date, daily.net_price) as prev_mixed
  from daily
), tagged as (
  select
    sequenced.*,
    sum(
      case
        when sequenced.prev_price is distinct from sequenced.net_price
          or sequenced.mixed
          or coalesce(sequenced.prev_mixed, false)
        then 1 else 0
      end
    ) over (partition by sequenced.parent_code order by sequenced.rd_date, sequenced.net_price) as grp
  from sequenced
), grouped as (
  select
    tagged.parent_code,
    tagged.grp,
    tagged.net_price,
    min(tagged.rd_date) as start_date,
    max(tagged.rd_date) as last_plan,
    sum(tagged.plan_qty) as plan_qty,
    count(distinct tagged.rd_date) as plan_days,
    bool_or(tagged.mixed) as mixed
  from tagged
  group by tagged.parent_code, tagged.grp, tagged.net_price
), periods as (
  select
    grouped.*,
    lead(grouped.start_date) over (partition by grouped.parent_code order by grouped.start_date, grouped.net_price) as next_date,
    lag(grouped.net_price) over (partition by grouped.parent_code order by grouped.start_date, grouped.net_price) as old_price,
    lag(grouped.mixed) over (partition by grouped.parent_code order by grouped.start_date, grouped.net_price) as old_mixed
  from grouped
), enriched as (
  select
    p.*,
    coalesce(m.model_name, c.model_name, 'Chưa đối chiếu Model'::text) as model_name,
    coalesce(m.product_type, c.product_type) as product_type,
    coalesce(
      c.labor_cost,
      case
        when coalesce(m.product_type, c.product_type) is not null
        then public.st_labor_cost_at(coalesce(m.product_type, c.product_type), p.start_date)
      end
    )::numeric(14,3) as labor_cost,
    n.reason,
    n.voc_code,
    n.voc_url
  from periods p
  left join public.st_erp_model_catalog m on m.parent_code = p.parent_code
  left join public.st_products c on c.product_code = p.parent_code
  left join public.st_erp_price_notes n
    on n.parent_code = p.parent_code
    and n.change_date = p.start_date
    and n.net_price = p.net_price
)
select
  e.parent_code,
  e.grp,
  e.net_price,
  e.start_date,
  e.last_plan,
  e.plan_qty,
  e.plan_days,
  e.mixed,
  e.next_date,
  e.old_price,
  e.old_mixed,
  e.model_name,
  e.product_type,
  e.labor_cost,
  greatest(
    e.last_plan,
    case
      when e.mixed then e.start_date
      else coalesce(e.next_date - 1, (now() at time zone 'Asia/Bangkok'::text)::date)
    end
  ) as end_date,
  case
    when e.mixed then null::numeric
    else e.net_price / nullif(e.labor_cost, 0::numeric)
  end as new_st,
  case
    when e.mixed or e.old_mixed then null::numeric
    else (e.net_price - e.old_price) * e.plan_qty
  end as gap_value,
  e.reason,
  e.voc_code,
  e.voc_url
from enriched e;
grant execute on function public.st_labor_cost_at(text, date) to authenticated;

create or replace function public.get_st_erp_catalog()
returns table(
  product_code text,
  model_name text,
  product_type text,
  labor_cost numeric,
  current_price numeric,
  current_st numeric,
  latest_gap_st numeric,
  change_count integer,
  last_change_at timestamptz,
  material_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin_required' using errcode = '42501';
  end if;

  return query
  with dates as (
    select
      d.*,
      lag(d.net_price) over (partition by d.parent_code order by d.rd_date, d.net_price) as previous_price,
      count(*) over (partition by d.parent_code, d.rd_date) as day_prices
    from public.st_erp_daily_prices d
  ), summary as (
    select
      dates.parent_code,
      count(*) filter (where dates.previous_price is not null and dates.previous_price <> dates.net_price)::integer as changes
    from dates
    group by dates.parent_code
  ), latest as (
    select distinct on (dates.parent_code) *
    from dates
    order by dates.parent_code, dates.rd_date desc, dates.net_price desc
  ), resolved as (
    select
      d.parent_code,
      coalesce(m.model_name, p.model_name, b.model_name, 'Chưa đối chiếu Model') as model_name,
      coalesce(m.product_type, p.product_type, b.product_type) as product_type,
      coalesce(
        p.labor_cost,
        case
          when coalesce(m.product_type, p.product_type, b.product_type) is not null
          then public.st_labor_cost_at(coalesce(m.product_type, p.product_type, b.product_type), d.rd_date)
        end
      )::numeric as labor_cost,
      d.day_prices,
      d.net_price,
      d.previous_price,
      s.changes,
      d.rd_date
    from latest d
    join summary s on s.parent_code = d.parent_code
    left join public.st_erp_model_catalog m on m.parent_code = d.parent_code
    left join public.st_products p on p.product_code = d.parent_code
    left join public.st_bom_catalog b on b.product_code = d.parent_code
  )
  select
    r.parent_code,
    r.model_name,
    r.product_type,
    r.labor_cost,
    case when r.day_prices = 1 then r.net_price end,
    case when r.day_prices = 1 then r.net_price / nullif(r.labor_cost, 0) end,
    case when r.day_prices = 1 then (r.net_price - r.previous_price) / nullif(r.labor_cost, 0) end,
    r.changes,
    r.rd_date::timestamptz,
    count(*) over (partition by r.model_name)::integer
  from resolved r;
end;
$$;
revoke all on function public.get_st_erp_catalog() from public, anon;
grant execute on function public.get_st_erp_catalog() to authenticated;

create or replace function public.get_st_all_model_report_metrics()
returns table(
  model_name text,
  direct_mp numeric,
  lob numeric,
  uph numeric,
  line_value text,
  type_value text,
  version_number text,
  process_count integer
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with source as (
    select
      m.model_name,
      lv.version_number,
      coalesce(lv.published_snapshot, lv.layout_data, '{}'::jsonb) as doc
    from public.models m
    join public.layout_versions lv on lv.id = m.current_published_version_id
    where m.model_name is not null
  ), calculated as (
    select
      source.*,
      nullif(regexp_replace(coalesce(source.doc->'lobSummary'->>'lob', ''), '[^0-9.]', '', 'g'), '')::numeric as saved_lob,
      nullif(regexp_replace(coalesce(source.doc->'lobSummary'->>'uph', ''), '[^0-9.]', '', 'g'), '')::numeric as saved_uph,
      stats.*
    from source
    left join lateral (
      select
        sum(coalesce(nullif(regexp_replace(coalesce(p.value->>'mp', p.value->>'manpower', '0'), '[^0-9.]', '', 'g'), ''), '0')::numeric) as direct_mp,
        sum(coalesce(nullif(regexp_replace(coalesce(p.value->>'time', p.value->>'taktTime', p.value->>'tt', '0'), '[^0-9.]', '', 'g'), ''), '0')::numeric) as operation_time,
        max(
          coalesce(nullif(regexp_replace(coalesce(p.value->>'time', p.value->>'taktTime', p.value->>'tt', '0'), '[^0-9.]', '', 'g'), ''), '0')::numeric /
          greatest(coalesce(nullif(regexp_replace(coalesce(p.value->>'mp', p.value->>'manpower', '0'), '[^0-9.]', '', 'g'), ''), '0')::numeric, 1)
        ) as neck_time,
        count(*)::integer as process_count
      from jsonb_array_elements(coalesce(source.doc->'processes', '[]'::jsonb)) p
      where coalesce(p.value->>'isActive', 'true') <> 'false'
    ) stats on true
  )
  select
    calculated.model_name,
    coalesce(calculated.direct_mp, 0),
    case
      when coalesce(calculated.neck_time, 0) > 0 and coalesce(calculated.process_count, 0) > 0
      then round(calculated.operation_time / (calculated.process_count * calculated.neck_time) * 100, 1)
      when calculated.saved_lob is not null
      then round(case when calculated.saved_lob <= 1 then calculated.saved_lob * 100 else calculated.saved_lob end, 1)
      else 0
    end,
    case
      when coalesce(calculated.neck_time, 0) > 0 then round(3600 / calculated.neck_time, 1)
      else coalesce(calculated.saved_uph, 0)
    end,
    coalesce(calculated.doc->>'line', calculated.doc->'model'->>'line', '—'),
    coalesce(calculated.doc->>'type', calculated.doc->'model'->>'type', '—'),
    calculated.version_number,
    coalesce(calculated.process_count, 0)
  from calculated
  order by calculated.model_name;
$$;
revoke all on function public.get_st_all_model_report_metrics() from public;
grant execute on function public.get_st_all_model_report_metrics() to anon, authenticated;

create or replace function public.apply_st_labor_cost(
  p_labor_cost numeric,
  p_effective_date date,
  p_product_type text default 'ALL',
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_type text := coalesce(nullif(trim(p_product_type), ''), 'ALL');
  v_count integer := 0;
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_date date := coalesce(p_effective_date, v_today);
begin
  if not public.is_admin() then
    raise exception 'admin_required_to_update_labor_cost' using errcode = '42501';
  end if;
  if p_labor_cost is null or p_labor_cost <= 0 then
    raise exception 'labor_cost_must_be_positive' using errcode = '22023';
  end if;
  if v_type not in ('ALL', 'Smart', 'Tab', 'Block') then
    raise exception 'invalid_labor_cost_type' using errcode = '22023';
  end if;
  if v_date > v_today then
    raise exception 'labor_cost_effective_date_cannot_be_in_future' using errcode = '22023';
  end if;
  insert into public.st_labor_cost_history(product_type, labor_cost, effective_date, note, created_by)
  values (v_type, p_labor_cost, v_date, nullif(trim(p_note), ''), auth.uid())
  on conflict (product_type, effective_date) do update
    set labor_cost = excluded.labor_cost,
        note = excluded.note,
        created_at = now(),
        created_by = auth.uid();

  with changed as (
    update public.st_products p set
      labor_cost = p_labor_cost,
      current_st = round(p.current_price / p_labor_cost, 6),
      latest_gap_st = round(p.current_price / p_labor_cost, 6) - p.current_st,
      change_count = p.change_count + 1,
      last_change_at = v_date::timestamptz,
      updated_at = now()
    where (v_type = 'ALL' or p.product_type = v_type) and p.labor_cost <> p_labor_cost
    returning p.product_code, p.current_price, p.current_st, p.latest_gap_st, p.labor_cost
  )
  insert into public.st_price_history(product_code, old_price, new_price, old_st, new_st, gap_st, change_date, reason, source)
  select
    product_code, current_price, current_price,
    current_st - latest_gap_st, current_st, latest_gap_st,
    v_date, coalesce(nullif(trim(p_note), ''), 'Cập nhật Labor cost'), 'LABOR'
  from changed;
  get diagnostics v_count = row_count;
  return jsonb_build_object('updated', v_count, 'effective_date', v_date, 'product_type', v_type);
end;
$$;
revoke all on function public.apply_st_labor_cost(numeric, date, text, text) from public;
grant execute on function public.apply_st_labor_cost(numeric, date, text, text) to authenticated;
