# Vendor Portal Roadmap

## Product and data rules

- The reusable `menu_items` catalogue is the source of truth for item details and global ordering status. `available` and `limited` can be ordered; `sold_out` and `unavailable` cannot.
- Daily menus remain stored as legacy/planning data. Do not require a published daily menu for customer browsing, vendor availability changes, or cart validation. Keep the existing `/vendor/menus` alias and migrations 019–025; do not delete or roll them back.
- Catalogue status is vendor-wide. Physical stock and collection capacity are location-specific. Customer menu, cart, checkout, stock, and pickup selection must resolve to the same authorized vendor location.
- Managers may manage catalogue configuration and their own vendor's staff. Staff may process orders and update item availability. Only admins may assign, change, or remove manager access.
- Use the existing `menu_categories`, dietary/allergen registries and joins, `option_groups`, `options`, and `menu_item_option_groups` where their current constraints fit. Never let vendor input assign records belonging to another vendor.

## Current foundation

- The role-aware vendor workspace is implemented. Staff and managers have the Overview; managers also have Menu & categories and Team access.
- The vendor order queue, catalogue item list, categories, staff roster, and invitations are server-paginated.
- Managers can create/edit/archive catalogue items and categories, invite staff, and remove staff. Staff can update catalogue status. Mutations are vendor-scoped and audited.
- Customer menu detail already reads dietary tags, allergens, and configured option groups. The item page supports option selection; cart validation and `cart_item_options` persist selections.
- Vendor managers now have scoped APIs and UI for assigning dietary tags/allergens, notices, and reusable vendor option groups. Checkout snapshots dietary/allergen details alongside existing option snapshots; migration 026 adds transactional, audited write functions and has been applied and verified in the target environment.
- Customer menu browsing and item detail now carry an explicit active vendor location, resolved from the employee's preferred site/building only when it identifies one location or chosen directly. Cart creation validates and stores that location; slot listing and checkout use the cart's same location.
- `menu_item_inventory` is currently keyed by `menu_id`; there is no live inventory reservation or release logic. It cannot serve as the new location-based stock model without a deliberate migration.
- Admin tools and vendor managers can pause/resume generated collection slots through separate scoped surfaces. Live vendor reporting and the corporate catering request/approval foundation are implemented and verified; vendor reports use real order data, while admin mock report sources remain a separate cleanup item.

## Implementation roadmap

### 0. Vendor workspace and operations — complete

- [x] Keep navigation role-aware and restrict manager views server-side.
- [x] Provide paginated order, catalogue, category, staff, and invitation lists.
- [x] Support manager catalogue/category maintenance and team access management.
- [x] Use catalogue status for customer visibility, cart validation, and vendor availability.
- [x] Preserve existing daily-menu tables and add migration 025 to carry current availability into the catalogue before deployment.

### 1. Catalogue details and order snapshots — complete and verified

**Backend and authorization**

- [x] Add manager-only, vendor-scoped read/write handlers for item dietary-tag assignments, allergen assignments/notices, and option-group assignments.
- [x] Provide list endpoints for shared dietary/allergen registries. Vendors assign existing entries; registry creation/renaming stays centrally controlled.
- [x] Add vendor-scoped option-group and option management with server-side ownership and selection validation.
- [x] Apply relationship updates transactionally and write actor-attributed audit records for metadata, group, option, and item-assignment changes.

**Manager UI**

- [x] Add a separate item-details editor for dietary/allergen metadata and option-group assignment, keeping the basic item form compact.
- [x] Let managers configure reusable option groups with required/optional and min/max selection rules.
- [x] Show save, validation, loading, and error states. Keep staff out of configuration controls.

**Customer and order data**

- [x] Keep customer menu detail as the read path and verify it filters inactive groups/options and inactive items consistently.
- [x] Keep the existing cart option selection and server validation; revalidate saved selections against active groups/options and current required/max rules during checkout, so changes cannot leave a stale cart line silently orderable.
- [x] At order creation, snapshot the dietary tags and allergen names/notices that applied at purchase time into the existing `order_items.dietary_snapshot` JSON. Preserve option labels and prices in the existing customization/order-option snapshots.
- [x] Return snapshots through order history/vendor order details so later catalogue edits do not rewrite what was purchased.
- Avoid a schema migration for these fields unless implementation shows the current JSON contract cannot represent the required stable snapshot.

### 2. Location-aware inventory — complete and verified

Migration 029, service-role RPCs, inventory APIs, the manager sidebar **Location stock** page, and customer stock feedback are implemented and verified in the target environment.

**Resolve location first**

- [x] Replace implicit “first active vendor location” assumptions in customer menu/cart with an explicit, validated location derived from the user's preferred campus/site/building when unambiguous or selected pickup location.
- [x] Ensure menu display, cart ownership, collection slots, and checkout all use the same `vendor_location_id`. Reject mismatches server-side.

**Schema and transactional service**

- [x] Add a new location-scoped stock table, for example `vendor_location_item_inventory`, keyed uniquely by `(vendor_location_id, menu_item_id)`, with non-negative on-hand and reserved quantities, an update timestamp, and a check that reserved quantity never exceeds on-hand quantity. Derive orderable quantity as on-hand minus reserved.
- [x] Add explicit per-order-item reservation rows with quantity, state (`reserved`, `consumed`, or `released`), expiry, and unique order-item linkage. Use them for idempotency and safe recovery.
- [x] Add an append-only inventory movement ledger for receipts, adjustments, reservations, releases, and consumption. Record quantity delta, actor/reason where applicable, linked reservation/order, and an idempotency key so stock can be reconciled without relying on mutable totals alone.
- [x] Leave the old menu-scoped `menu_item_inventory` table and rows untouched as legacy data. Do not backfill it blindly: menu-linked quantities may be duplicated across dates. Inspect production data and define a reviewed conversion only if meaningful live stock exists.
- [x] Implement service-role-only database RPCs for atomic stock adjustment, reservation, consumption, expiry, and release. Lock rows and validate quantities within the same transaction as checkout/order state changes. Add request idempotency so retries cannot reserve twice.
- [x] On payment failure/expiry or cancellation/rejection, release the hold exactly once. On confirmed fulfilment, consume it exactly once. Define expiry/reconciliation behavior before shipping the UI.
- [x] Audit manager adjustments with actor, location, item, quantity delta, and reason. Restrict managers to their own vendor locations.

**Vendor/customer UI**

- [x] Add manager-only stock controls through the sidebar **Location stock** page with server-paginated item rows and a clear distinction between on-hand, reserved, and currently orderable quantities.
- [x] Keep catalogue status as a global sale gate; calculate customer orderability from both the global status and selected-location stock. Do not overload `menu_items.status` with per-location quantity state.
- [x] Show useful sold-out/low-stock feedback on customer menu and cart, and revalidate at checkout to handle races.

### 3. Vendor collection-slot controls — complete and verified

Migration 030 (applied), manager-only vendor-scoped slot APIs, the sidebar **Collection slots** page, and customer paused/full enforcement are implemented and verified in the target environment.

- [x] Reuse the existing generated-slot schedule and admin pause/resume logic; add manager-only vendor-scoped read and pause/resume controls first.
- [x] Do not expose interval, preparation capacity, or capacity editing until product rules and reserved-slot behavior are defined.
- [x] Implement slot changes transactionally. Prevent unsafe changes to started/reserved slots, and ensure customer slot selection and checkout immediately enforce paused/full state.
- [x] Audit each manager action and validate slot ownership through the slot's vendor location.

### 4. Catering and reporting — complete end-to-end workflow implemented

Live vendor reporting is implemented and verified: manager-only `/vendor/reports` and `/vendor/reports/export`, plus the manager **Reports** sidebar page. It reads real orders, retained item snapshots, status history, and refunds. No migration was needed.

Corporate catering now runs end to end behind migrations `031`, `034`–`040`. A `catering_requester` submits a cost-centre request with retained item prices; admin or finance approves; a vendor manager saves, submits, withdraws, or revises quotes; the requester accepts or declines; a quote above the approved total or a manual request reopens approval sequence `2`; the manager dispatches and marks delivered; and the requester confirms receipt. All transitions are service-role-only RPCs with audit rows and server-owned notifications.

- [x] Map existing corporate order, quote, and delivery states before adding vendor actions, then implement quote/accept/reject, dispatch, delivery, and confirmation with explicit authorization and audit history.
- [x] Build the manager-only vendor Catering workspace (`/vendor/catering`) and keep it out of the staff sidebar and direct URL access.
- [x] Build live, vendor-scoped reporting from verified order, item, status-history, and settlement data. Date boundaries are UTC; displayed times use the location timezone; recent orders are server-paginated; CSV export is manager-only and audited.
- [x] Replace the admin corporate mock report with `/corporate/report`; the requester, approver, vendor, and report screens all read live rows only.

### 5. Rollout and verification — implemented scope verified

- [x] Number new database migrations from 026 onward. Add tables/indexes/RPCs without dropping legacy tables; document deployment order and rollback limits.
- [x] Apply migrations before deploying dependent API code. Deploy server support before enabling manager/customer controls; keep new inventory enforcement behind a controlled rollout until checkout, payment, and release paths are ready together.
- [x] Apply migration 026 before deploying dependent API routes.
- [x] Apply migration 029 from the Supabase migration role before deploying inventory-dependent API routes.
- [x] Apply migration 030 from the Supabase migration role before deploying collection-slot-dependent API routes.
- [x] Apply migration 031 from the Supabase migration role before deploying corporate catering APIs or enabling the Catering navigation.
- [x] Apply migrations 034–037, then `038_corporate_requester_role_consolidation.sql` alone, then `038b_corporate_requester_role_backfill.sql`, then 039–040 from the Supabase migration role. PostgreSQL requires the new enum value to commit before `038b` uses it.
- [x] Confirm item metadata and option-group writes work in the target Supabase project.
- [x] Verify manager/staff/admin boundaries, cross-vendor denial, audit coverage, option validation, stable order snapshots, and pagination.
- [x] Verify live vendor reporting date boundaries, timezone display, aggregation, server pagination, and CSV export audit against the target Supabase project.
- [x] Verify corporate catering role boundaries, schedule/validation guard rails, approval transitions, audit rows, and concurrent decisions using `CORPORATE_CATERING_VERIFICATION.md`.
- [x] Stress-check concurrent checkout, retries, payment failure/expiry, cancellation, order rejection, and duplicate release/consume attempts against real database transactions.
- [x] Verify slot pause/full behavior against the employee picker and checkout. Reconcile stock reservations and slot counts in staging before enabling production traffic.
- [x] Verify quote totals, re-approval sequence `2`, dispatch, delivery confirmation, and notification dedupe against the target Supabase project using `CORPORATE_CATERING_VERIFICATION.md`.
- Update this roadmap as each phase ships; do not mark schema, API, UI, or rollout work complete until all dependent surfaces agree.

### 6. Finance account and approval readiness

The `finance` role and `/finance` approval surface are implemented, and a finance user has been provisioned and confirmed able to sign in. Admin mock finance accounts remain demonstration data only. Admin → Users & Roles can assign roles to an existing profile; it does not create or invite identity accounts. The corporate report is available in Admin → Reports and through the finance-authorized `/finance/report` surface; other admin reports remain admin-only.

- [x] Provision the finance staff account through the approved identity flow and grant it the `finance` role through Admin → Users & Roles.
- [x] Confirm the finance user can sign in and load the finance approval workspace.
- [x] Add a finance workspace sidebar for approvals and the corporate report, matching the vendor workspace navigation pattern.
- [x] Wire the finance sidebar between approvals and the corporate report, and route upcoming report events back to finance approval details.
- [x] Confirm the finance account can navigate between approvals and the corporate report and return to approval details from report events.
- [x] Verify that the finance user can decide approvals, including sequence `2`, and confirm decisions are recorded in the audit log.
- [x] Expose the corporate report through an admin-or-finance authorized UI while keeping other admin reports admin-only.
- [x] Verify with the finance account that the report loads active cost centres, corporate totals, vendor totals, and upcoming events.
- [x] Confirm route-level separation: finance approvals use the approval guard and app navigation; user, vendor, and configuration pages remain inside the admin guard and workspace.
- [x] Verify the route separation with the provisioned finance account and confirm admin-only user, vendor, and configuration controls are inaccessible.
- [x] Confirm finance approvers may review all cost centres/business units; finance authorization is currently platform-wide and does not use per-cost-centre assignments.

**Admin review**

- [x] Keep corporate approvals available in the admin workspace while retaining admin-only tools behind the admin route guard.
- [x] Verify admin approval decisions and sequence `2` re-approval in the target environment, alongside admin user, vendor, and configuration workflows.

### 7. Payment and corporate finance boundaries

**Current behavior:** ordinary checkout uses a development-only mock and production checkout remains disabled until a real provider is selected and configured. Checkout charges the order total: item subtotal plus the service fee (and any future applicable taxes), not just the service fee. The checkout screen now itemizes subtotal and service fee so employees can see how the total is formed. The collection code is generated at order creation and shown to the employee after payment succeeds; it is not generated by the payment gateway.

**Corporate finance decision — complete:** cost-centre billing, invoicing, and settlement happen in the organization's existing finance process outside this app. The app's responsibility is request and cost-centre capture, approvals and quote re-approval, vendor delivery confirmation, and reporting the accepted quote/final amount for reconciliation. No corporate payment gateway, payment collection, or vendor settlement is required in this app. Finance staff use the report and existing external process to reconcile the charge.

**Existing data behavior to correct before calling the corporate slice fully shipped:** the request RPC still writes an internal `cost_centre` payment row with status `succeeded`, even though no charge occurs. Vendor cards now label corporate cost-centre orders as settled outside this app to avoid implying the provider collected money, but the database value remains misleading. Add and apply a migration that changes this representation to an external-finance state and prevents new fake succeeded payment rows; keep the approved quote and cost-centre totals in corporate reporting.

**Implementation sequence**

1. **Correct the corporate payment representation.** Add and apply the migration described above so corporate cost-centre orders do not claim an in-app payment succeeded. Keep cost centre, approval decisions, accepted quote, delivery confirmation, and final amount available to the finance report. External settlement remains out of app scope.
2. **Choose employee checkout rules before charging real money.** Select the provider and supported methods; confirm who pays the service fee and tax handling. These provider and organization decisions cannot safely be inferred from the existing code.
3. **Build the employee payment adapter.** Keep the current mock as a development adapter. Add the selected provider's server-side checkout/session creation, signed webhook verification, idempotent payment transitions, and failure/cancellation handling. Never accept a client claim as proof of payment; keep production checkout disabled until this adapter is configured.
4. **Connect employee order lifecycle.** Create paid order work only after a verified payment succeeds; preserve the existing collection-code lifecycle; handle provider timeouts, duplicate webhooks, refunds, and reversals without duplicate orders or inventory changes.

**Open business inputs for employee checkout:** provider and merchant account; accepted payment methods; service-fee payer/policy; applicable tax and receipt requirements. Production integration should start once those are confirmed.

**Collection-code behavior:** ordinary checkout generates and stores the collection code when the order is created, before payment. The customer sees it after successful payment, and order-list/detail APIs reveal it at collection-ready and later states. Therefore, a `ready_for_collection` order with no code is a data/API/UI defect or a legacy order without a stored code, not a result of the payment gateway being absent. Corporate catering is delivered to the event venue and does not use a customer pickup code.
