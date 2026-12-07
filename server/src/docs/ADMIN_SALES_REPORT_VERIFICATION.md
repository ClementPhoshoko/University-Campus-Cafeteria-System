# Admin Sales report: deployment and verification

Apply `migrations/051_admin_sales_report.sql` to the target Supabase database before deploying the server build. The endpoint calls the function created by this migration through the server-only service role; direct execution is revoked from `public`, `anon`, and `authenticated`.

## Authorization and ranges

| Request | Expected |
|---|---|
| Admin: `GET /api/v1/admin/reports/sales?range=7d` | `200`, live report for personal orders |
| Finance or Auditor on the same path | `403` |
| Missing/invalid bearer token | `401` |
| `range=custom` or an unknown range | `400 INVALID_REPORT_RANGE` |

Supported ranges are `7d`, `30d`, `90d`, and `ytd`. They use `Africa/Johannesburg` calendar dates. `report.range.from` is inclusive and `report.range.to` is the exclusive next-day boundary. Corporate orders are excluded because the Corporate report is separate.

The current personal checkout writes ZAR orders. The report refuses non-ZAR personal orders or payment/order currency mismatches instead of combining unlike currencies.

## Financial definition

- `captured`: amounts from paid payment rows whose status is `succeeded`, `partially_refunded`, or `refunded`.
- `refunded`: refunds with status `succeeded`, matched to both their payment and order. Pending and processing refunds do not reduce collected totals.
- `netCollected`: captured minus succeeded refunds for personal orders created in the selected date range. Refunds are attributed to the order's creation range, not the later refund-processing date.
- `orders`: all personal orders created in range, including unpaid, cancelled, and rejected orders.
- `paidOrders`: distinct selected orders with a paid payment.
- `avgPaidOrder`: net collected divided by paid orders.
- `byPaymentMethod` shows gross captured amounts and their share of captures; `bySite` shows net collected amounts and share.

## Known-order cross-check

Choose a personal ZAR order with a known successful capture and use its order creation date in the requested range. Compare the report with:

```sql
with scoped_orders as (
  select id, created_at
  from public.orders
  where order_type = 'personal'
    and currency = 'ZAR'
    and created_at >= ('2026-06-01'::date::timestamp at time zone 'Africa/Johannesburg')
    and created_at < ('2026-06-08'::date::timestamp at time zone 'Africa/Johannesburg')
),
paid as (
  select
    p.order_id,
    p.amount,
    coalesce((
      select sum(r.amount)
      from public.refunds r
      where r.payment_id = p.id
        and r.order_id = p.order_id
        and r.status = 'succeeded'
    ), 0) as refunded
  from public.payments p
  join scoped_orders o on o.id = p.order_id
  where p.status in ('succeeded', 'partially_refunded', 'refunded')
    and p.paid_at is not null
)
select
  (select count(*) from scoped_orders) as orders,
  count(distinct order_id) as paid_orders,
  coalesce(sum(amount), 0) as captured,
  coalesce(sum(refunded), 0) as refunded,
  coalesce(sum(amount - refunded), 0) as net_collected
from paid;
```

Replace the sample date boundaries with the `from` and exclusive `to` dates from the API response. Include a known cancelled order with a **pending** refund: it must remain in captured/net collected until the refund succeeds. After the refund status becomes `succeeded`, `refunded` must increase and `netCollected` must decrease by that amount. A corporate order in the same date range must not affect any Sales metric.

Verify that trend rows include every local calendar date in the range, including zero-order dates, and that site/payment totals reconcile with the summary. Payment-method totals are gross captures; site totals are net collected.

## UI checks

- Selecting each range refetches only the Sales report and changes the resolved `from`/exclusive `to` dates.
- Loading shows the report-shaped skeleton; API failures show a retryable error and never fall back to mock figures.
- Empty ranges show zero KPIs and explicit empty states for the trend, payment mix, and site list.
- The report identifies net collection/refund semantics and does not show historical sales-by-category or fabricated new-customer values.
