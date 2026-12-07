-- Admin sales report aggregates only personal cafeteria orders.
-- The Express admin router performs user authentication and the Admin role
-- check before calling this service-role-only function.
create index if not exists idx_orders_personal_created_currency
  on public.orders(created_at, currency)
  where order_type = 'personal'::public.order_type;

create index if not exists idx_refunds_succeeded_payment_order
  on public.refunds(payment_id, order_id)
  where status = 'succeeded'::public.refund_status;

create or replace function public.get_admin_sales_report(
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
    raise exception using errcode = '22023', message = 'INVALID_ADMIN_SALES_RANGE';
  end if;

  v_from := p_from_date::timestamp at time zone 'Africa/Johannesburg';
  v_to := p_to_date::timestamp at time zone 'Africa/Johannesburg';

  if exists (
    select 1
      from public.orders o
     where o.order_type = 'personal'::public.order_type
       and o.created_at >= v_from
       and o.created_at < v_to
       and o.currency <> 'ZAR'
  ) then
    raise exception using errcode = '22023', message = 'UNSUPPORTED_ADMIN_SALES_CURRENCY';
  end if;

  if exists (
    select 1
      from public.orders o
      join public.payments p on p.order_id = o.id
     where o.order_type = 'personal'::public.order_type
       and o.created_at >= v_from
       and o.created_at < v_to
       and p.status in (
         'succeeded'::public.payment_status,
         'partially_refunded'::public.payment_status,
         'refunded'::public.payment_status
       )
       and p.paid_at is not null
       and p.currency <> o.currency
  ) then
    raise exception using errcode = '22023', message = 'ADMIN_SALES_CURRENCY_MISMATCH';
  end if;

  with scoped_orders as materialized (
    select o.id, o.site_id, o.created_at
      from public.orders o
     where o.order_type = 'personal'::public.order_type
       and o.created_at >= v_from
       and o.created_at < v_to
       and o.currency = 'ZAR'
  ),
  paid_rows as (
    select
      p.id as payment_id,
      p.order_id,
      p.method::text as method,
      p.amount,
      coalesce(r.refunded, 0::numeric) as refunded
    from public.payments p
    join scoped_orders o on o.id = p.order_id
    left join lateral (
      select sum(refund.amount) as refunded
        from public.refunds refund
       where refund.payment_id = p.id
         and refund.order_id = p.order_id
         and refund.status = 'succeeded'::public.refund_status
    ) r on true
    where p.status in (
      'succeeded'::public.payment_status,
      'partially_refunded'::public.payment_status,
      'refunded'::public.payment_status
    )
      and p.paid_at is not null
  ),
  order_payments as (
    select
      order_id,
      sum(amount) as captured,
      sum(refunded) as refunded,
      sum(amount - refunded) as net_collected
    from paid_rows
    group by order_id
  ),
  totals as (
    select
      count(*)::integer as orders,
      count(*) filter (where coalesce(op.captured, 0) > 0)::integer as paid_orders,
      round(coalesce(sum(op.captured), 0), 2) as captured,
      round(coalesce(sum(op.refunded), 0), 2) as refunded,
      round(coalesce(sum(op.net_collected), 0), 2) as net_collected
    from scoped_orders o
    left join order_payments op on op.order_id = o.id
  ),
  daily_totals as (
    select
      (o.created_at at time zone 'Africa/Johannesburg')::date as report_date,
      count(*)::integer as orders,
      count(*) filter (where coalesce(op.captured, 0) > 0)::integer as paid_orders,
      round(coalesce(sum(op.net_collected), 0), 2) as net_collected
    from scoped_orders o
    left join order_payments op on op.order_id = o.id
    group by (o.created_at at time zone 'Africa/Johannesburg')::date
  ),
  date_series as (
    select generated::date as report_date
      from generate_series(
        p_from_date::timestamp,
        (p_to_date - 1)::timestamp,
        interval '1 day'
      ) as dates(generated)
  ),
  payment_method_totals as (
    select
      method,
      round(sum(amount), 2) as captured,
      count(distinct order_id)::integer as orders
    from paid_rows
    group by method
  ),
  site_totals as (
    select
      s.id,
      s.name,
      count(*)::integer as orders,
      round(coalesce(sum(op.net_collected), 0), 2) as net_collected
    from scoped_orders o
    join public.sites s on s.id = o.site_id
    left join order_payments op on op.order_id = o.id
    group by s.id, s.name
  )
  select jsonb_build_object(
    'summary', jsonb_build_object(
      'netCollected', totals.net_collected,
      'captured', totals.captured,
      'refunded', totals.refunded,
      'orders', totals.orders,
      'paidOrders', totals.paid_orders,
      'avgPaidOrder', case
        when totals.paid_orders > 0 then round(totals.net_collected / totals.paid_orders, 2)
        else 0
      end
    ),
    'dailyTrend', coalesce((
      select jsonb_agg(jsonb_build_object(
        'date', dates.report_date,
        'netCollected', coalesce(daily.net_collected, 0),
        'orders', coalesce(daily.orders, 0),
        'paidOrders', coalesce(daily.paid_orders, 0)
      ) order by dates.report_date)
      from date_series dates
      left join daily_totals daily using (report_date)
    ), '[]'::jsonb),
    'byPaymentMethod', coalesce((
      select jsonb_agg(jsonb_build_object(
        'method', methods.method,
        'captured', methods.captured,
        'orders', methods.orders,
        'percent', case
          when totals.captured > 0 then round(methods.captured * 100 / totals.captured, 1)
          else 0
        end
      ) order by methods.captured desc, methods.method)
      from payment_method_totals methods
    ), '[]'::jsonb),
    'bySite', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sites.id,
        'name', sites.name,
        'orders', sites.orders,
        'netCollected', sites.net_collected,
        'share', case
          when totals.net_collected > 0 then round(sites.net_collected * 100 / totals.net_collected, 1)
          else 0
        end
      ) order by sites.net_collected desc, sites.name
      )
      from (select * from site_totals order by net_collected desc, name limit 5) sites
    ), '[]'::jsonb)
  )
  into v_report
  from totals;

  return v_report;
end;
$function$;

revoke all on function public.get_admin_sales_report(date, date) from public, anon, authenticated;
grant execute on function public.get_admin_sales_report(date, date) to service_role;
