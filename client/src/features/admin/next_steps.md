# Admin dashboard and reports: next steps

## Goal and scope

Replace fabricated data in the Admin dashboard and the Sales, Vendor Performance, Demand & Wastage, and Peak Times report tabs with useful, traceable data. Keep the existing Corporate report as its separate live report; do not duplicate its finance totals or change its current behavior in this work.

Do not preserve a chart, KPI, tip, or action simply because it is already in the mock UI. Keep it only when the schema and runtime data can support it accurately. If a data source is absent or not reliably populated, remove or clearly mark that component as unavailable rather than showing a plausible-looking estimate.

## Current findings

- `AdminDashboardPage.jsx` imports dashboard values from `adminMockData.js`. Its date selector changes the label but not the data; "Load more" uses `setTimeout` over mock arrays; approval and failed-payment actions have no handlers.
- Sales, Vendor Performance, and Peak Times use live Admin report APIs. Demand & Wastage is visibly unavailable until reliable wastage capture is in place; it does not display demonstration figures.
- Corporate is already fetched through `getCorporateReport`; its range is intentionally separate and its export is the only live report export. The Schedule email and Print PDF buttons are not implemented.
- Admin report endpoints exist for Sales, Vendor Performance, and Peak Times. There is still no Admin dashboard endpoint. The Auditor operational report remains auditor-only and is not the Admin report API.
- The schema has useful sources: `orders` and `order_items` snapshots; `payments` and `refunds`; `order_status_history`; `ratings`; `vendors` and `vendor_locations`; and `wastage_records`.
- `order_items` preserves item name, quantity, price, and line total, but not the item's category at order time. Joining old orders to the current menu category can misclassify history.
- `wastage_records` stores planned, ordered, produced, unsold, wasted quantities, reason, location, and business date. A missing row means "not recorded", not necessarily "zero waste".
- `vendor_settlements` has gross sales, fees, refunds, and net amount fields. Verify that a reliable writer populates it before treating it as the financial source of truth.

## Definitions to agree before implementation

1. **Sales scope:** Keep Corporate separate by default so Sales does not double-count the Corporate report. If Corporate orders should be included, add an explicit order-type filter and label totals accordingly.
2. **Financial labels:** Agree whether the report shows menu subtotal, paid order total, settled sales, or another measure. Orders contain subtotal, service fee, tax, delivery fee, discount, and total; payments and refunds have their own statuses. Do not label `orders.total` as vendor revenue without finance approval. A defensible interim measure may be "successful payments less succeeded refunds", with its exact inclusion rules documented.
3. **Order counts and status:** Define whether cancelled, rejected, payment-pending, and refunded orders count in each KPI. Keep order count and paid-order count distinguishable.
4. **Date handling:** Use `Africa/Johannesburg` for displayed dates and business days, with inclusive `from` and exclusive `to` boundaries. Define 7 days, 30 days, last 90 days, and year-to-date consistently. The current mock label "Quarter" maps to 90 days; rename it or implement a true calendar quarter.
5. **Prep time:** Choose whether prep duration means `preparing` to `ready_for_collection` from status history, or another interval. Do not mix vendor acceptance/queue time into kitchen prep time.
6. **Wastage coverage:** Confirm which vendors/locations record waste and how often. Show coverage and missing data distinctly; do not infer a 0% waste rate from absent records.
7. **Comparisons:** Define prior-period comparison windows before displaying percentage deltas. If a comparison cannot be calculated, omit the delta rather than invent one.

## Recommended API and UI approach

- Add Admin-guarded endpoints under the existing admin router. A practical shape is `GET /admin/reports?type=sales|vendors|demand|peak&range=...` and `GET /admin/dashboard?range=...`; map the current UI tab id `vendors` to the server's `vendors` report type.
- Validate allowed report types, date ranges, UUID filters, and pagination on the server. Return the resolved range/timezone and a typed, report-specific response. Aggregate in SQL or a bounded server-side query; do not download all orders into React and aggregate them in the browser.
- Keep report access Admin-only. Do not expose financial report data through the Auditor endpoint or relax existing auditor restrictions.
- Load the selected non-Corporate tab on demand and cache successful results. Changing the date or scope reloads only that report. Cancel or ignore stale requests when the user changes filters quickly. Corporate continues using its existing API.
- Reuse `ReportKpiSkeleton`, `Skeleton`, `SkeletonTable`, and the shared `Pagination` where appropriate. Add fixed-height chart/heatmap skeletons so loading does not shift the layout. Use three to five row placeholders for tables and a 7-by-24 cell placeholder for the heatmap.
- Keep loading, error, and empty states distinct. Provide retry for errors, announce loading accessibly, and never fall back to mock values or present an API failure as a valid zero.
- Use server-side pagination only for expandable row sets (vendor rankings, demand/wastage item rows, and any added transaction/activity lists). Return `items`, `page`, `limit`, `total`, and stable sort order; cap `limit` and reset to page 1 when filters change. Do not paginate fixed-size chart buckets or the heatmap.
- Keep CSV export disabled for these tabs until it can export the same server-filtered definition and follow the existing audited export pattern. Remove or disable Schedule email and Print PDF until those workflows exist.

## Delivery order

### 1. Establish report contracts and data checks

- [ ] Confirm the financial, order-status, date-range, and comparison definitions above with the appropriate product/finance owner.
- [ ] Check target data coverage for successful payments, completed refunds, ratings, order status history, and wastage entries across representative dates and locations.
- [ ] Verify whether the vendor settlement table is populated by a trusted workflow; do not assume the schema alone guarantees data.
- [ ] Define response shapes and pagination/filter bounds before building the report UI.

### 2. Build the shared Admin report backend foundation

- [x] Add an Admin-only Sales route/controller and server-side range validation.
- [x] Add an Africa/Johannesburg Sales range resolver with exclusive end boundaries and tests.
- [x] Extract the range resolver for reuse by Admin reports without changing Sales range behavior.
- [x] Build a service-role-only Sales aggregation RPC that returns report aggregates without exposing order/customer rows.
- [x] Add range and successful-refund lookup indexes for the Sales aggregation.
- [x] Add route-boundary, range, error, and migration contract tests for Sales.
- [ ] Check the deployed database query plan and representative report latency after applying migration 051.

### 3. Connect Sales

- [x] Replace mock KPIs and the daily sales/orders trend with the live personal-order Sales endpoint.
- [x] Use successful payments and succeeded refunds for net-collected totals; keep payment-method captures and site net totals distinct.
- [x] Remove unsupported "New customers" and historical "Sales by category" components.
- [x] Keep Corporate out of Sales and report a currency conflict rather than combining unlike currencies.
- [ ] Apply migration 051 and cross-check a known checkout, a pending-refund cancellation, and a succeeded refund in the target database.

### 4. Connect Vendor Performance

- [x] Implement an Admin-only vendor ranking endpoint with order counts and defined completion/cancellation/rejection rates.
- [x] Use ratings with their rating count, and show "No ratings" rather than a synthetic score.
- [x] Calculate prep duration from `preparing` to `ready_for_collection` status history; exclude invalid/incomplete intervals and disclose sample counts.
- [x] Add stable server-side pagination for vendor rankings.
- [x] Keep revenue ranking hidden; do not reuse the Auditor report as the Admin data source.
- [x] Remove fabricated best-seller values and cancellation "revenue lost"; show successful-refund order counts and item-name snapshots instead.
- [ ] Apply migration 052 and verify authorization, known records, pagination boundaries, and query latency using `ADMIN_VENDOR_PERFORMANCE_REPORT_VERIFICATION.md`.
- [ ] Add vendor/site filters if product needs scoped comparisons; current report keeps the existing global date-range UX.

### 5. Connect Peak Times

- [x] Aggregate personal orders that entered vendor workflow by created time in the selected range and Africa/Johannesburg timezone.
- [x] Fill missing day/hour buckets with zero so the chart is stable and comparable.
- [x] Drive the 7-by-24 heatmap, hourly distribution, and peak summaries from the same response.
- [x] Replace random mock data with range-normalized hourly and weekday averages.
- [x] No pagination is needed for the fixed heatmap or weekday/hour charts.
- [ ] Apply migration 053 and verify known order buckets, role access, and query latency in the target database.

### 6. Connect Demand & Wastage only where records support it

- [ ] Keep the tab muted and unavailable until a reliable vendor wastage recording workflow exists.
- [ ] Aggregate `wastage_records` by business date, item, location, and reason; use `order_items` snapshots for ordered-item demand only where the order-status inclusion rule is defined.
- [ ] Show planned, ordered, produced, unsold, and wasted quantities only for the records actually available. Indicate the number of reporting locations/days with submitted records.
- [ ] Add a paginated item/location table for large result sets and a bounded trend chart for the selected range.
- [ ] Replace the fabricated "Waste reduction tips" with a data-backed reason breakdown or remove the panel. Do not present prescriptive advice until a validated rule and sufficient coverage exist.
- [ ] If the required production/waste coverage is not reliable, ship an honest "insufficient recorded data" state and defer this tab rather than displaying zeroes.

### 7. Replace the Admin Dashboard mocks

- [ ] Use the shared definitions/aggregation helpers for period KPIs, orders/revenue trend, order status mix, and vendor performance.
- [ ] Source pending approvals from real pending vendors and route actions to the existing approval workflow; do not keep display-only Approve/Reject buttons.
- [ ] Source failed payments from payment records with safe failure fields only; do not expose provider payloads. Link to a real order/payment workflow or remove the nonfunctional Resolve action.
- [ ] Choose a real activity source (for example order status history and audited admin events) and label event types accurately; do not imply audit logs are a complete operational activity feed.
- [ ] Replace mock "Load more" timers with bounded API pagination for lists, or remove load-more controls where a short summary with a real "View all" link is more useful.
- [ ] Add dashboard-specific KPI/chart/table skeletons, retryable error states, and honest empty states. Make the period selector actually change query boundaries and data.

### 8. Closeout and acceptance

- [x] Remove imports of the non-Corporate report mock constants from the production reports page; keep dashboard mocks as a separate task.
- [ ] Verify each range/filter changes the API response, and totals match known database records for statuses, payments, refunds, ratings, and wastage.
- [ ] Verify Admin-only access, Finance access remains limited to the Corporate workflow, and Auditor APIs remain read-only and privacy-limited.
- [ ] Verify pagination on large datasets, stable page ordering, responsive charts/tables, keyboard-accessible filters/tabs, and skeleton/error/empty states.
- [ ] Recheck dashboard and reports against realistic data volume before adding indexes or more complex caching.

## Components to keep, replace, or defer

- **Keep and connect:** existing KPI cards, revenue/order trend, status mix, vendor ranking, demand trend/table, and peak heatmap only when each has a verified data source and agreed definition.
- **Reuse:** Corporate report patterns for API loading/error/empty handling and the existing shared KPI/table skeletons; use the shared `Pagination` for server-paged tables.
- **Replace:** hard-coded "waste tips", random heatmap values, mock date deltas, artificial load-more timers, and any action button without a live workflow.
- **Defer or remove unless data is added/approved:** historical sales by category, new-customer deltas, vendor revenue rankings, PDF/email scheduling, and any recommendation that cannot be derived and validated from persisted records.
