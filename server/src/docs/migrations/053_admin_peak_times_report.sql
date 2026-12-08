-- Admin peak-times report for personal orders that entered vendor workflow.
-- The Admin API authenticates and authorizes callers before invoking this
-- service-role-only function.
create or replace function public.get_admin_peak_times_report(
  p_from_date date,
  p_to_date date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_from timestamptz;
  v_to timestamptz;
  v_report jsonb;
begin
  if p_from_date is null
     or p_to_date is null
     or p_to_date <= p_from_date
     or p_to_date - p_from_date > 366 then
    raise exception using errcode = '22023', message = 'INVALID_ADMIN_PEAK_TIMES_RANGE';
  end if;

  v_from := p_from_date::timestamp at time zone 'Africa/Johannesburg';
  v_to := p_to_date::timestamp at time zone 'Africa/Johannesburg';

  with scoped_orders as materialized (
    select orders.id, orders.created_at
    from public.orders orders
    where orders.order_type = 'personal'::public.order_type
      and orders.status <> 'payment_pending'::public.order_status
      and orders.created_at >= v_from
      and orders.created_at < v_to
      and exists (
        select 1
        from public.order_status_history entered
        where entered.order_id = orders.id
          and entered.new_status in (
            'submitted'::public.order_status,
            'payment_confirmed'::public.order_status,
            'received_by_vendor'::public.order_status,
            'accepted'::public.order_status,
            'preparing'::public.order_status,
            'ready_for_collection'::public.order_status,
            'collected'::public.order_status,
            'completed'::public.order_status,
            'collection_not_completed'::public.order_status,
            'delivery_in_progress'::public.order_status,
            'delivered'::public.order_status
          )
      )
  ),
  dates as (
    select generated::date as report_date
    from generate_series(
      p_from_date::timestamp,
      (p_to_date - 1)::timestamp,
      interval '1 day'
    ) as calendar(generated)
  ),
  hours as (
    select value::integer as hour
    from generate_series(0, 23) as bucket(value)
  ),
  weekdays as (
    select value::integer as weekday
    from generate_series(1, 7) as bucket(value)
  ),
  weekday_occurrences as (
    select
      extract(isodow from report_date)::integer as weekday,
      count(*)::integer as days
    from dates
    group by extract(isodow from report_date)::integer
  ),
  hour_counts as (
    select
      extract(hour from orders.created_at at time zone 'Africa/Johannesburg')::integer as hour,
      count(*)::integer as orders
    from scoped_orders orders
    group by extract(hour from orders.created_at at time zone 'Africa/Johannesburg')::integer
  ),
  weekday_counts as (
    select
      extract(isodow from orders.created_at at time zone 'Africa/Johannesburg')::integer as weekday,
      count(*)::integer as orders
    from scoped_orders orders
    group by extract(isodow from orders.created_at at time zone 'Africa/Johannesburg')::integer
  ),
  weekday_hour_counts as (
    select
      extract(isodow from orders.created_at at time zone 'Africa/Johannesburg')::integer as weekday,
      extract(hour from orders.created_at at time zone 'Africa/Johannesburg')::integer as hour,
      count(*)::integer as orders
    from scoped_orders orders
    group by
      extract(isodow from orders.created_at at time zone 'Africa/Johannesburg')::integer,
      extract(hour from orders.created_at at time zone 'Africa/Johannesburg')::integer
  ),
  hourly_totals as (
    select
      hours.hour,
      coalesce(counts.orders, 0)::integer as orders
    from hours
    left join hour_counts counts on counts.hour = hours.hour
  ),
  weekday_totals as (
    select
      weekdays.weekday,
      coalesce(counts.orders, 0)::integer as orders,
      occurrences.days,
      coalesce(round(coalesce(counts.orders, 0)::numeric / nullif(occurrences.days, 0), 2), 0) as average_orders
    from weekdays
    join weekday_occurrences occurrences on occurrences.weekday = weekdays.weekday
    left join weekday_counts counts on counts.weekday = weekdays.weekday
  ),
  heatmap_totals as (
    select
      weekdays.weekday,
      hours.hour,
      coalesce(counts.orders, 0)::integer as orders,
      coalesce(round(coalesce(counts.orders, 0)::numeric / nullif(occurrences.days, 0), 2), 0) as average_orders
    from weekdays
    cross join hours
    join weekday_occurrences occurrences on occurrences.weekday = weekdays.weekday
    left join weekday_hour_counts counts
      on counts.weekday = weekdays.weekday
      and counts.hour = hours.hour
  )
  select jsonb_build_object(
    'summary', jsonb_build_object(
      'orders', (select count(*)::integer from scoped_orders),
      'days', p_to_date - p_from_date
    ),
    'byHour', coalesce((
      select jsonb_agg(jsonb_build_object('hour', hour, 'orders', orders) order by hour)
      from hourly_totals
    ), '[]'::jsonb),
    'byWeekday', coalesce((
      select jsonb_agg(jsonb_build_object(
        'weekday', weekday,
        'orders', orders,
        'days', days,
        'averageOrders', average_orders
      ) order by weekday)
      from weekday_totals
    ), '[]'::jsonb),
    'heatmap', coalesce((
      select jsonb_agg(jsonb_build_object(
        'weekday', weekday,
        'hour', hour,
        'orders', orders,
        'averageOrders', average_orders
      ) order by weekday, hour)
      from heatmap_totals
    ), '[]'::jsonb)
  )
  into v_report;

  return v_report;
end;
$function$;

revoke all on function public.get_admin_peak_times_report(date, date)
  from public, anon, authenticated;
grant execute on function public.get_admin_peak_times_report(date, date)
  to service_role;
