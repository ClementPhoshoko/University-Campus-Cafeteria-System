-- Admin operational vendor performance report.
-- The Express admin router authenticates and authorizes callers before this
-- service-role-only function is invoked.
create index if not exists idx_ratings_order_vendor_report
  on public.ratings(order_id, vendor_id);

create or replace function public.get_admin_vendor_performance_report(
  p_from_date date,
  p_to_date date,
  p_page integer,
  p_limit integer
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
    raise exception using errcode = '22023', message = 'INVALID_ADMIN_VENDOR_PERFORMANCE_RANGE';
  end if;

  if p_page is null or p_page < 1 or p_page > 100000
     or p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception using errcode = '22023', message = 'INVALID_ADMIN_VENDOR_PERFORMANCE_PAGINATION';
  end if;

  v_from := p_from_date::timestamp at time zone 'Africa/Johannesburg';
  v_to := p_to_date::timestamp at time zone 'Africa/Johannesburg';

  with scoped_orders as materialized (
    select
      o.id,
      o.vendor_id,
      o.status,
      o.collected_at,
      o.completed_at
    from public.orders o
    where o.order_type = 'personal'::public.order_type
      and o.status <> 'payment_pending'::public.order_status
      and o.created_at >= v_from
      and o.created_at < v_to
      and exists (
        select 1
        from public.order_status_history entered
        where entered.order_id = o.id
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
  order_outcomes as (
    select
      history.order_id,
      bool_or(history.new_status = 'cancelled'::public.order_status) as was_cancelled,
      bool_or(history.new_status = 'rejected'::public.order_status) as was_rejected
    from public.order_status_history history
    join scoped_orders orders on orders.id = history.order_id
    group by history.order_id
  ),
  prep_samples as (
    select
      orders.vendor_id,
      extract(epoch from (ready.ready_at - starts.started_at)) / 60.0 as minutes
    from scoped_orders orders
    cross join lateral (
      select min(history.changed_at) as started_at
      from public.order_status_history history
      where history.order_id = orders.id
        and history.new_status = 'preparing'::public.order_status
    ) starts
    cross join lateral (
      select min(history.changed_at) as ready_at
      from public.order_status_history history
      where history.order_id = orders.id
        and history.new_status = 'ready_for_collection'::public.order_status
        and history.changed_at >= starts.started_at
    ) ready
    where starts.started_at is not null
      and ready.ready_at > starts.started_at
  ),
  prep_stats as (
    select
      vendor_id,
      round(avg(minutes), 1) as average_prep_minutes,
      count(*)::integer as prep_sample_count
    from prep_samples
    group by vendor_id
  ),
  rating_stats as (
    select
      ratings.vendor_id,
      round(avg(ratings.overall_rating::numeric), 1) as average_rating,
      count(*)::integer as rating_count
    from public.ratings ratings
    join scoped_orders orders
      on orders.id = ratings.order_id
     and orders.vendor_id = ratings.vendor_id
    group by ratings.vendor_id
  ),
  refund_stats as (
    select
      orders.vendor_id,
      count(distinct refunds.order_id)::integer as refunded_orders
    from public.refunds refunds
    join scoped_orders orders on orders.id = refunds.order_id
    where refunds.status = 'succeeded'::public.refund_status
    group by orders.vendor_id
  ),
  vendor_totals as (
    select
      vendors.id,
      vendors.name,
      count(orders.id)::integer as orders,
      count(orders.id) filter (
        where orders.collected_at is not null
           or orders.completed_at is not null
           or orders.status in (
             'collected'::public.order_status,
             'completed'::public.order_status
           )
      )::integer as completed_orders,
      count(orders.id) filter (
        where coalesce(outcomes.was_cancelled, false)
      )::integer as cancelled_orders,
      count(orders.id) filter (
        where coalesce(outcomes.was_rejected, false)
      )::integer as rejected_orders,
      coalesce(refunds.refunded_orders, 0)::integer as refunded_orders,
      prep.average_prep_minutes,
      coalesce(prep.prep_sample_count, 0)::integer as prep_sample_count,
      ratings.average_rating,
      coalesce(ratings.rating_count, 0)::integer as rating_count
    from scoped_orders orders
    join public.vendors vendors on vendors.id = orders.vendor_id
    left join order_outcomes outcomes on outcomes.order_id = orders.id
    left join prep_stats prep on prep.vendor_id = vendors.id
    left join rating_stats ratings on ratings.vendor_id = vendors.id
    left join refund_stats refunds on refunds.vendor_id = vendors.id
    group by
      vendors.id,
      vendors.name,
      refunds.refunded_orders,
      prep.average_prep_minutes,
      prep.prep_sample_count,
      ratings.average_rating,
      ratings.rating_count
  ),
  ranked_vendors as (
    select
      row_number() over (order by orders desc, name asc, id asc)::integer as rank,
      totals.*,
      round(totals.completed_orders * 100.0 / nullif(totals.orders, 0), 1) as completion_rate,
      round(totals.cancelled_orders * 100.0 / nullif(totals.orders, 0), 1) as cancellation_rate,
      round(totals.rejected_orders * 100.0 / nullif(totals.orders, 0), 1) as rejection_rate
    from vendor_totals totals
  ),
  summary as (
    select
      count(*)::integer as orders,
      count(*) filter (
        where scoped_orders.collected_at is not null
           or scoped_orders.completed_at is not null
           or scoped_orders.status in (
             'collected'::public.order_status,
             'completed'::public.order_status
           )
      )::integer as completed_orders,
      count(*) filter (where coalesce(outcomes.was_cancelled, false))::integer as cancelled_orders,
      count(*) filter (where coalesce(outcomes.was_rejected, false))::integer as rejected_orders
    from scoped_orders
    left join order_outcomes outcomes on outcomes.order_id = scoped_orders.id
  ),
  item_totals as (
    select
      items.item_name_snapshot as name,
      vendors.name as vendor,
      vendors.id as vendor_id,
      sum(items.quantity)::bigint as units,
      count(distinct orders.id)::integer as orders
    from scoped_orders orders
    join public.order_items items on items.order_id = orders.id
    join public.vendors vendors on vendors.id = orders.vendor_id
    group by items.item_name_snapshot, vendors.name, vendors.id
  ),
  overall_ratings as (
    select
      round(avg(ratings.overall_rating::numeric), 1) as average_rating,
      count(*)::integer as rating_count
    from public.ratings ratings
    join scoped_orders orders
      on orders.id = ratings.order_id
     and orders.vendor_id = ratings.vendor_id
  ),
  overall_prep as (
    select round(avg(minutes), 1) as average_prep_minutes, count(*)::integer as sample_count
    from prep_samples
  )
  select jsonb_build_object(
    'summary', jsonb_build_object(
      'orders', summary.orders,
      'completedOrders', summary.completed_orders,
      'completionRate', case
        when summary.orders > 0 then round(summary.completed_orders * 100.0 / summary.orders, 1)
        else 0
      end,
      'cancelledOrders', summary.cancelled_orders,
      'cancellationRate', case
        when summary.orders > 0 then round(summary.cancelled_orders * 100.0 / summary.orders, 1)
        else 0
      end,
      'rejectedOrders', summary.rejected_orders,
      'rejectionRate', case
        when summary.orders > 0 then round(summary.rejected_orders * 100.0 / summary.orders, 1)
        else 0
      end,
      'vendorCount', (select count(*)::integer from vendor_totals),
      'refundedOrders', coalesce((select sum(refunded_orders)::integer from vendor_totals), 0),
      'averagePrepMinutes', overall_prep.average_prep_minutes,
      'prepSampleCount', overall_prep.sample_count,
      'averageRating', overall_ratings.average_rating,
      'ratingCount', overall_ratings.rating_count,
      'topVendor', (
        select jsonb_build_object('id', ranked.id, 'name', ranked.name, 'orders', ranked.orders)
        from ranked_vendors ranked
        where ranked.rank = 1
      )
    ),
    'vendors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', ranked.id,
        'rank', ranked.rank,
        'name', ranked.name,
        'orders', ranked.orders,
        'completedOrders', ranked.completed_orders,
        'completionRate', coalesce(ranked.completion_rate, 0),
        'cancelledOrders', ranked.cancelled_orders,
        'cancellationRate', coalesce(ranked.cancellation_rate, 0),
        'rejectedOrders', ranked.rejected_orders,
        'rejectionRate', coalesce(ranked.rejection_rate, 0),
        'refundedOrders', ranked.refunded_orders,
        'averagePrepMinutes', ranked.average_prep_minutes,
        'prepSampleCount', ranked.prep_sample_count,
        'averageRating', ranked.average_rating,
        'ratingCount', ranked.rating_count
      ) order by ranked.rank)
      from (
        select *
        from ranked_vendors
        order by rank
        limit p_limit
        offset ((p_page - 1)::bigint * p_limit)
      ) ranked
    ), '[]'::jsonb),
    'topItems', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', items.name,
        'vendor', items.vendor,
        'vendor_id', items.vendor_id,
        'units', items.units,
        'orders', items.orders,
        'logo_url', vendors.logo_url
      ) order by items.units desc, items.name asc, items.vendor asc, items.vendor_id asc)
      from (
        select *
        from item_totals
        order by units desc, name asc, vendor asc, vendor_id asc
        limit 5
      ) items
      join public.vendors vendors on vendors.id = items.vendor_id
    ), '[]'::jsonb),
    'totalVendors', (select count(*)::integer from vendor_totals)
  )
  into v_report
  from summary
  cross join overall_ratings
  cross join overall_prep;

  return v_report;
end;
$function$;

revoke all on function public.get_admin_vendor_performance_report(date, date, integer, integer)
  from public, anon, authenticated;
grant execute on function public.get_admin_vendor_performance_report(date, date, integer, integer)
  to service_role;
