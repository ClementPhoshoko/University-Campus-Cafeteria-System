# Admin Vendor Performance report verification

## Deployment

1. Apply `migrations/052_admin_vendor_performance_report.sql` after migration 051.
2. Verify the migration creates `get_admin_vendor_performance_report(date, date, integer, integer)` and grants execution only to `service_role`.
3. Restart/redeploy the API so the new Admin route is available.

## Access and range checks

- An Admin can request `/api/v1/admin/reports/vendors?range=30d&page=1&limit=10`.
- A non-Admin cannot access the endpoint.
- Invalid ranges, non-positive pages, page values over 100000, and limits over 50 return 400 errors.
- The range is based on `Africa/Johannesburg` local dates with an exclusive end date.

## Data definition checks

- Only personal orders created in the range with a submitted or later workflow transition count; Corporate orders and checkouts cancelled before submission do not.
- Cancellation and rejection counts use their status-history transitions so a later refund status cannot erase the original outcome.
- Completed orders include retained `collected_at`/`completed_at` evidence as well as current `collected`/`completed` status.
- Completion, cancellation, and rejection rates use all scoped vendor-workflow orders as the denominator.
- Prep averages use only positive intervals from the first `preparing` history event to a subsequent `ready_for_collection` event. Confirm the sample count and average against representative status-history rows.
- Average rating is calculated from `ratings.overall_rating` for the scoped order cohort (not by rating creation date); null values indicate no rating samples, not a zero score.
- Refunded order counts include distinct scoped orders with at least one succeeded refund. No refund amount or estimated revenue loss is presented.
- Top items aggregate `order_items.item_name_snapshot` and quantity; no historical category or item revenue is inferred.

## Pagination and known-record checks

- Create or identify enough vendors in a test range to cross the page-size boundary. Confirm ordering remains by order count descending, then vendor name and ID, with no duplicates across pages.
- Compare summary totals, vendor status counts, successful-refund order counts, rating sample counts, prep samples, and item units against known rows in the database.
- Confirm an empty range returns zero-valued summary counts, null averages, empty rankings/items, and valid pagination rather than an API error.

Database runtime checks must be completed in the target Supabase environment after migration deployment; the source-level tests do not execute the SQL function.
