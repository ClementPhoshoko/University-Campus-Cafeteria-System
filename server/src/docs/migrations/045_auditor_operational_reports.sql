create or replace function public.get_auditor_operational_report(
  p_from timestamptz,
  p_to timestamptz
)
returns jsonb
language sql
stable
set search_path = ''
as $function$
  with scoped_orders as materialized (
    select
      o.id,
      o.vendor_id,
      o.status::text as status,
      o.created_at,
      o.accepted_at,
      o.ready_at
    from public.orders o
    where o.order_type::text = 'personal'
      and o.created_at >= p_from
      and o.created_at < p_to
  ),
  rating_totals as (
    select
      r.vendor_id,
      count(*) as rating_count,
      round(avg(r.overall_rating)::numeric, 1) as average_rating
    from public.ratings r
    join scoped_orders o on o.id = r.order_id
    group by r.vendor_id
  ),
  vendor_totals as (
    select
      v.name as vendor,
      count(o.id) as orders,
      count(o.id) filter (where o.status in ('collected', 'completed', 'delivered')) as completed,
      count(o.id) filter (where o.status = 'cancelled') as cancelled,
      count(o.id) filter (where o.status = 'rejected') as rejected,
      coalesce(
        round(
          count(o.id) filter (where o.status in ('collected', 'completed', 'delivered'))::numeric
          * 100 / nullif(count(o.id), 0),
          1
        ),
        0
      ) as completion_rate,
      round(
        (
          avg(extract(epoch from (o.ready_at - o.accepted_at)) / 60)
          filter (where o.ready_at is not null and o.accepted_at is not null and o.ready_at >= o.accepted_at)
        )::numeric,
        1
      ) as average_prep_minutes,
      coalesce(rt.rating_count, 0) as rating_count,
      rt.average_rating
    from public.vendors v
    join scoped_orders o on o.vendor_id = v.id
    left join rating_totals rt on rt.vendor_id = v.id
    group by v.id, v.name, rt.rating_count, rt.average_rating
  ),
  wastage_totals as (
    select
      coalesce(mi.name, 'Deleted menu item') as item,
      sum(w.planned_quantity) as planned,
      sum(w.ordered_quantity) as ordered,
      sum(w.produced_quantity) as produced,
      sum(w.unsold_quantity) as unsold,
      sum(w.wasted_quantity) as wasted,
      coalesce(
        round(sum(w.wasted_quantity)::numeric * 100 / nullif(sum(w.produced_quantity), 0), 1),
        0
      ) as waste_rate
    from public.wastage_records w
    left join public.menu_items mi on mi.id = w.menu_item_id
    where w.business_date >= (p_from at time zone 'Africa/Johannesburg')::date
      and w.business_date < (p_to at time zone 'Africa/Johannesburg')::date
    group by coalesce(mi.name, 'Deleted menu item')
  ),
  daily_orders as (
    select
      (o.created_at at time zone 'Africa/Johannesburg')::date as report_date,
      count(*) as orders
    from scoped_orders o
    group by (o.created_at at time zone 'Africa/Johannesburg')::date
  ),
  hourly_orders as (
    select
      extract(hour from o.created_at at time zone 'Africa/Johannesburg')::integer as hour,
      count(*) as orders
    from scoped_orders o
    group by extract(hour from o.created_at at time zone 'Africa/Johannesburg')::integer
  ),
  weekday_orders as (
    select
      extract(isodow from o.created_at at time zone 'Africa/Johannesburg')::integer as weekday,
      count(*) as orders
    from scoped_orders o
    group by extract(isodow from o.created_at at time zone 'Africa/Johannesburg')::integer
  )
  select jsonb_build_object(
    'orderSummary', (
      select jsonb_build_object(
        'total', count(*),
        'completed', count(*) filter (where status in ('collected', 'completed', 'delivered')),
        'cancelled', count(*) filter (where status = 'cancelled'),
        'rejected', count(*) filter (where status = 'rejected'),
        'completionRate', coalesce(
          round(
            count(*) filter (where status in ('collected', 'completed', 'delivered'))::numeric
            * 100 / nullif(count(*), 0),
            1
          ),
          0
        )
      )
      from scoped_orders
    ),
    'orderStatuses', coalesce((
      select jsonb_agg(jsonb_build_object('status', status, 'count', count) order by count desc, status)
      from (select status, count(*) as count from scoped_orders group by status) s
    ), '[]'::jsonb),
    'ordersByDay', coalesce((
      select jsonb_agg(jsonb_build_object('date', report_date, 'orders', orders) order by report_date)
      from daily_orders
    ), '[]'::jsonb),
    'vendorPerformance', coalesce((
      select jsonb_agg(jsonb_build_object(
        'vendor', vendor,
        'orders', orders,
        'completed', completed,
        'cancelled', cancelled,
        'rejected', rejected,
        'completionRate', completion_rate,
        'averagePrepMinutes', average_prep_minutes,
        'averageRating', average_rating,
        'ratingCount', rating_count
      ) order by orders desc, vendor)
      from vendor_totals
    ), '[]'::jsonb),
    'demandWastage', coalesce((
      select jsonb_agg(jsonb_build_object(
        'item', item,
        'planned', planned,
        'ordered', ordered,
        'produced', produced,
        'unsold', unsold,
        'wasted', wasted,
        'wasteRate', waste_rate
      ) order by wasted desc, item)
      from wastage_totals
    ), '[]'::jsonb),
    'peakByHour', coalesce((
      select jsonb_agg(jsonb_build_object('hour', hour, 'orders', orders) order by hour)
      from hourly_orders
    ), '[]'::jsonb),
    'peakByWeekday', coalesce((
      select jsonb_agg(jsonb_build_object('weekday', weekday, 'orders', orders) order by weekday)
      from weekday_orders
    ), '[]'::jsonb)
  );
$function$;

revoke all on function public.get_auditor_operational_report(timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function public.get_auditor_operational_report(timestamptz, timestamptz)
  to service_role;
