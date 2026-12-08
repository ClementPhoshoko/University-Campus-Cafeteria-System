create or replace function public.get_admin_dashboard_order_status(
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
    raise exception using errcode = '22023', message = 'INVALID_ADMIN_DASHBOARD_STATUS_RANGE';
  end if;

  v_from := p_from_date::timestamp at time zone 'Africa/Johannesburg';
  v_to := p_to_date::timestamp at time zone 'Africa/Johannesburg';

  with scoped_orders as materialized (
    select orders.id, orders.status
    from public.orders orders
    where orders.order_type = 'personal'::public.order_type
      and orders.currency = 'ZAR'
      and orders.created_at >= v_from
      and orders.created_at < v_to
  ),
  status_buckets as (
    select
      buckets.position,
      buckets.key,
      buckets.label,
      count(orders.id)::integer as value
    from (values
      (1, 'completed', 'Completed'),
      (2, 'in_progress', 'In progress'),
      (3, 'awaiting_payment', 'Awaiting payment'),
      (4, 'needs_attention', 'Cancelled / refund')
    ) as buckets(position, key, label)
    left join scoped_orders orders on
      (buckets.key = 'completed' and orders.status in (
        'collected'::public.order_status,
        'completed'::public.order_status,
        'delivered'::public.order_status
      ))
      or (buckets.key = 'in_progress' and orders.status in (
        'submitted'::public.order_status,
        'payment_confirmed'::public.order_status,
        'received_by_vendor'::public.order_status,
        'accepted'::public.order_status,
        'preparing'::public.order_status,
        'ready_for_collection'::public.order_status,
        'delivery_in_progress'::public.order_status
      ))
      or (buckets.key = 'awaiting_payment'
        and orders.status = 'payment_pending'::public.order_status)
      or (buckets.key = 'needs_attention' and orders.status in (
        'cancelled'::public.order_status,
        'rejected'::public.order_status,
        'refund_pending'::public.order_status,
        'refunded'::public.order_status,
        'collection_not_completed'::public.order_status
      ))
    group by buckets.position, buckets.key, buckets.label
  )
  select jsonb_build_object(
    'totalOrders', (select count(*)::integer from scoped_orders),
    'buckets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'key', status_buckets.key,
        'label', status_buckets.label,
        'value', status_buckets.value
      ) order by status_buckets.position)
      from status_buckets
    ), '[]'::jsonb)
  )
  into v_report;

  return v_report;
end;
$function$;

revoke all on function public.get_admin_dashboard_order_status(date, date)
  from public, anon, authenticated;
grant execute on function public.get_admin_dashboard_order_status(date, date)
  to service_role;
