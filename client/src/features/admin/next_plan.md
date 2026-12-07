# Admin and platform-role plan

This plan covers unfinished admin pages and platform roles after the current vendor-management work. It is based on the routes in `client/src/App.jsx`, the live API usage in `client/src/features/admin`, the server route/controller inventory, and the Administration API section of `README.md`.

## Current implementation audit

### Integrated and available

- **Admin access and shell:** `/admin/*` is guarded by `AdminRoute`; the workspace has a responsive admin shell and live server-health status.
- **Users and roles:** user lists and role assignments use the admin API. Vendor roles are derived from vendor memberships. This manages roles for existing profiles; it is not an identity invitation flow.
- **Vendors and campus operations:** vendor approvals/details, cafeteria/site hierarchy, locations, vendor categories, and catalogue metadata are connected to admin APIs.
- **Orders:** order list/detail and admin interventions use the API.
- **Corporate catering:** approvals and the corporate finance report are integrated; finance has a separate approvals/report workspace.
- **Audit logs:** `/admin/audit` uses the audit API with filtering and pagination.
- **Support/Auditor workspaces:** `/support` and `/audit` have isolated platform-role guards and responsive navigation. Support uses the scoped case workspace; Auditor has a read-only audit-log feed and approved operational aggregate reports with audited CSV exports. The user applied migration `045_auditor_operational_reports.sql` and confirmed the report loads successfully.

### Incomplete or still demo-driven

- **Admin dashboard:** `AdminDashboardPage.jsx` reads KPI, chart, activity, vendor, cafeteria, approval, and failed-payment data from `adminMockData.js`. Several dashboard actions are display-only. The documented `GET /admin/dashboard` endpoint is not implemented in the server routes.
- **Standard reports:** the corporate report is live, but sales, vendor-performance, demand, and peak-time reports in `AdminReportsPage.jsx` use static mock data. The documented general `GET /admin/reports` endpoint is not implemented.
- **Complaints and support cases:** cases extend the existing `complaints` table with priority, response timestamps and a public/internal `complaint_events` timeline. Employee create/list/detail/reply APIs, the assigned Support queue and admin triage APIs are implemented. Employee order detail and “My support cases”, Support desk, and Admin case list/detail now use live API data. Apply migrations 043 and 044 in order and verify role boundaries against the target database.
- **Announcements:** list/detail pages use static demo data. A database table is present in the base schema, but there is no admin announcement API/controller connecting the page to stored announcements or delivery outcomes.
- **Settings/configuration:** service-fee, tax-rate, location-scoped cancellation, and notification text settings use admin APIs and runtime consumers. The user confirmed migrations 046–049 are applied and the access, validation/conflict, audit, effective-date, runtime, checkout-total, cancellation, and refund checks passed. Vendor-wide fee/tax scopes are being added in migration 050; that migration still needs target-database application and verification.
- **Auditor role:** the `/audit` workspace reads audit-log summaries and operational aggregates through auditor-only endpoints. The user applied migration `045_auditor_operational_reports.sql` and verified report generation in Supabase; broader cross-role access checks remain.
- **Platform-role onboarding:** Admin → Users & Roles supports time-limited, single-use Support/Auditor invitations, account creation or sign-in, acceptance, and revocation. The acceptance page routes accepted users to their role workspace. Finance/admin invitation remains on the separately controlled provisioning process.
- **API documentation:** dashboard and standard-report APIs remain documented as planned, and the README still lists support endpoints without corresponding server routes. Configuration API documentation now includes vendor-wide scopes and the legacy fallback behavior.

### Access policy baseline

- **Admin:** full administration workspace and admin APIs.
- **Finance:** corporate approvals and corporate report; no user, vendor, campus, settings, or general admin access.
- **Support:** assigned case queue and case-scoped order context/actions only; no admin configuration or finance actions.
- **Auditor:** read-only audit-log summaries and approved operational aggregates; no customer/payment details, individual orders, revenue totals, corporate finance details, or operational mutations.
- **Identity onboarding:** Support and Auditor identities use the dedicated single-use invitation flow; Finance/Admin provisioning remains separately controlled. Vendor roles remain membership-derived.
- **Vendor staff/manager:** remain membership-derived and vendor-scoped. **Catering requester/employee:** remain in employee routes and corporate requester APIs.

The admin, finance, support, and auditor route policies are expressed in `client/src/components/auth/roleAccessPolicy.js`. Support and auditor have isolated frontend route guards and workspace shells. Migration `043_platform_staff_data_scope.sql` narrows direct Supabase reads to assigned support cases/order context and auditor audit/security events; apply and verify it before relying on those database boundaries. The auditor feed uses a dedicated auditor-guarded API and omits change values and network identifiers from its response. Operational report data is served through a service-role-only aggregate function and auditor-guarded routes. Admins continue to use `/admin/audit` for the full audit log.

## Delivery plan

### 1. Define role boundaries and account onboarding

- [x] Specify the allowed surfaces and API permissions for `admin`, `finance`, `support`, and `auditor`; keep vendor roles membership-scoped and employee/catering requester access unchanged.
- [x] Define how support and auditor identities are invited, activated, and revoked. Reuse the vendor-invitation experience with a separate platform invitation record and role grant; do not add password handling outside the existing secure invitation flow.
- [x] Build admin create/list/revoke APIs and the single-use email acceptance flow, restricted to Support and Auditor roles with audit records.
- [x] Apply migrations `041_platform_staff_invitations.sql` and `042_platform_invitation_role_enum_cast.sql` to the target Supabase project.
- [x] Verify invitation creation and successful acceptance with an existing invited account (confirmed by the user).
- [ ] Verify new-account registration, wrong-email rejection, expiry, reuse, revocation, direct URL access, and API role access end to end against the target Supabase project.
- [x] Add dedicated route guards/workspace shells for support and auditor; route accepted invitees to the matching workspace.
- [x] Apply migration `043_platform_staff_data_scope.sql` (confirmed by the user).
- [ ] Verify Support can read only assigned/authorized case context.
- [x] Verify an invited Auditor can open the audit-log feed (confirmed by the user).
- [x] Verify Auditor cannot read operational data (confirmed by the user).
- [x] Verify Auditor cannot perform administrative mutations (confirmed by the user).
- [ ] Verify direct URL access and API authorization for each role, including denied write requests.

### 2. Build support cases and connect complaints

MVP case design: extend `complaints` as the single case record; do not create a second `support_cases` store. Keep one support assignee per case. Use the existing lifecycle (`open` → `assigned` → `in_review` → `resolved` → `closed`), with a customer reply reopening a resolved/closed case to `in_review` when assigned or `open` when unassigned. Keep `rejected` as an admin-only terminal outcome. Store replies, internal notes, assignment changes, and status changes in an append-only `complaint_events` timeline; employees can read public replies only. Use low/normal/high/urgent priority, but do not promise SLA targets until rules are configured. Defer attachments until the upload flow has private storage and per-case authorization.

- [x] Decide the support case lifecycle, assignment model, priority/SLA rules, internal notes, employee replies, attachments, and closure/reopen behavior.
- [x] Implement the support-case schema/migrations and audited API with role-aware list/detail/update operations.
- [x] Connect employee complaint/contact entry points to real case creation and status updates.
- [x] Replace mock complaint list/detail data with API-backed loading, skeletons, empty/error states, search, filters, and pagination.
- [x] Build the support workspace around the real queue and case detail, with only actions allowed by the case policy.
- [x] Keep admin visibility appropriate for oversight and use the same audited case records rather than a second complaint store.
- [ ] Verify employee, support, and admin flows end to end and test cross-user/cross-role access boundaries.

### 3. Connect announcements

- [ ] Define draft, scheduled, active, paused, and archived transitions; audience targeting; supported channels; delivery retry/deduplication; and who can publish.
- [ ] Add admin APIs for announcement list/detail/create/update/schedule/archive and delivery metrics using the existing announcement data model where it fits.
- [ ] Connect the admin list/detail/editor to the API and remove hard-coded reach/activity figures.
- [ ] Connect in-app delivery and existing notification/email channels only where supported; show delivery state honestly for unsupported channels.
- [ ] Add audit records, permission checks, and scheduled-delivery behavior.
- [ ] Verify targeting, scheduling, cancellation, duplicate prevention, and delivery reporting.

### 4. Connect platform configuration

- [x] Inventory configuration tables, current UI, API routes, and server consumers. Current findings:
  - `fee_rules` is the only general settings area found with a live runtime consumer. `calculateServiceFee` reads active service-fee rules during cart, order, and corporate-order calculations. Vendor-wide rules apply across all locations for a restaurant; legacy location rules and campus rules remain fallbacks. Selection prefers location, vendor, campus, then platform scope, then the **higher** priority number and newest `active_from`. Delivery and processing fee types exist in the table but have no consumers found in the server search.
  - `tax_rates` supports platform and legacy campus rules plus vendor-wide rules after migration 050. The contract is that menu prices exclude tax, tax is rounded to cents on menu subtotal, and service fees are excluded. Vendor rates override legacy campus fallbacks, which override platform rates. New personal/corporate requests and corporate quotes snapshot the applied tax amount/rate. Existing orders retain their stored tax.
  - `cancellation_rules` is one row per vendor location and stores cutoff, post-payment eligibility, refund percentage, and admin override. Migration 047 adds admin APIs and applies the policy to customer and administrator cancellation. Paid cancellations create a pending refund record for manual processing; payment remains marked as paid until that refund is completed.
  - `platform_settings` is generic JSON with no key registry or runtime consumer found. Mock keys such as ordering lead time, basket limit, MFA requirement, support contacts, and timezone must each be registered with a type, validation, scope, default, and named consumer before they can be edited.
  - `feature_flags` supports global/site/vendor scope and rollout percentage; no runtime consumer was found. Define flag evaluation and stable user/vendor bucketing before exposing rollout controls.
  - `notification_templates` uses the server-owned notification catalog as its allowlist. Registered keys map to the existing in-app and email senders; push and SMS are not supported by those event definitions. Migration 049 adds atomic, audited text overrides. Admins can edit title/body text using only the event's registered variables; channel and activation behavior remain server controlled.
  - `maintenance_windows` stores an active time range and has an authenticated read policy; no enforcement or user-facing status consumer was found. Define which service behavior and status surfaces a window controls before scheduling is enabled.
  - The Admin Settings screen uses live admin APIs for service fees, tax rates, cancellation rules, and notification templates. New fee and tax rules can be platform-wide or vendor-wide; legacy campus/location rows remain identifiable fallback rules. Deferred/non-runtime sections are not exposed as editable settings.
- [x] Define the runtime contract for each implemented setting: validation limits, platform/vendor/legacy fallback precedence, effective-time semantics (Africa/Johannesburg in the editor), and immutable order/quote snapshots. Do not add a generic unrestricted JSON write endpoint.
- [x] Document fee-rule selection: legacy vendor-location override, vendor-wide rule, legacy campus fallback, then platform default; within a scope higher priority and newer start time win. New vendor-wide rules apply to every location belonging to that restaurant. Preserve the current 5% fallback until an explicit migration/product decision replaces it.
- [ ] Implement configuration as staged slices, each with admin-only read/write APIs, input validation, audit records containing actor/reason/old/new values, optimistic concurrency (`updated_at` or version), and no partial writes on failure:
  1. **Service-fee rules:** admin-only read/create/update APIs are implemented for `service_fee`; migrations 046 and 050 add versioned, audited writes and vendor-wide scope. Migrations 046–049 and the prior settings checks are confirmed complete by the user. Apply migration 050 and verify vendor selection, vendor-over-campus fallback, and unchanged amounts across a vendor's locations. Delivery/processing fee types remain deferred until their calculation and payment ownership are defined.
  2. **Cancellation rules:** admin APIs, per-location settings UI, cutoff/post-payment enforcement, admin override handling, and pending-refund recording are implemented in migration 047. The user confirmed cutoff, roles, override, refund, and audit checks passed. Any pending refund still requires manual processing; no provider refund is issued by these rules.
  3. **Tax rates:** migration 048 and migration 050, admin CRUD, effective-rate resolution, cart display, personal checkout, corporate request, and corporate quote calculation are implemented. Migrations 048–049 and the prior audit/conflict/effective-date/checkout total checks are confirmed complete by the user. Apply migration 050 and verify vendor-wide rates override campus fallbacks across all locations for the vendor.
  4. **Notification templates:** migration 049, admin read/update API, event-variable validation, preview, audit history, and runtime rendering of persisted text overrides are implemented. The user confirmed migration application and the configuration validation, audit, and runtime checks.
  5. **Feature flags, maintenance windows, and platform settings:** remain deferred until each has a named runtime consumer, bounded setting registry, scope/evaluation behavior, and safe fallback.
- [ ] Apply migration `050_vendor_configuration_scope.sql` after migrations 046–049 and before deploying code that reads the new `vendor_id` columns. Verify a vendor-wide fee and tax rule is used for every location belonging to that restaurant, overrides any legacy campus fallback, and does not change totals for other vendors or existing orders.
- [x] Connect implemented service-fee, tax-rate, cancellation, and notification-template slices in Settings with API loading, empty/error states, validation feedback, preview, and persisted success state. Deferred/non-runtime sections are omitted until their consumers exist.
- [x] For changes affecting checkout or cancellation, show an impact preview and require explicit confirmation. Effective changes do not rewrite amounts or decisions on already-created orders; the applied values are stored on orders and quotes.
- [x] Verify invalid and stale writes leave configuration unchanged, successful changes produce attributable audit rows, non-admin callers are denied, effective dates and existing scope precedence behave as documented, and settings affect their runtime consumers. The user confirmed checkout totals and cancellation/refund outcomes against known behavior. Repeat relevant scope/consumer checks after migration 050 is applied.

### 5. Replace demo dashboard and standard reports

- [ ] Define KPI names, time boundaries/timezone, revenue semantics, filters, and aggregation sources with product/finance stakeholders.
- [ ] Implement an authorized dashboard aggregation API for live orders, vendor approvals, operational status, and recent audit/activity records.
- [ ] Replace dashboard mock imports with API data, skeletons, refresh/error states, and links to the corresponding live queues. Remove or wire display-only actions.
- [ ] Implement standard reports for sales/orders, vendor performance, demand, and peak periods from persisted records; keep corporate finance reporting as its existing separate live report.
- [ ] Ensure report filters, pagination/aggregation, and exports use the same date boundaries and money definitions shown in the UI.
- [ ] Replace static report charts/KPIs with live data and remove sample metrics from production-facing pages.
- [ ] Verify calculations against known source records and enforce finance/admin access rules.

### 6. Finish auditor workspace and cross-role review

- [x] Connect the auditor workspace to read-only audit-log summaries through a dedicated auditor-only API, with search, action filtering, and pagination.
- [x] Define approved auditor reports as operational aggregates: order volumes/statuses, vendor operational performance, demand/wastage, and peak periods. Exclude individual orders, customer/payment details, revenue totals, and corporate finance details (confirmed by the user).
- [x] Approve exports of the approved aggregate reports (confirmed by the user).
- [x] Implement auditor-only read endpoints for the approved aggregate reports.
- [x] Add CSV exports for approved reports and record each export in the audit log.
- [x] Add an audited CSV export for the live Admin → Reports → Corporate report; keep mock-data tabs non-exportable.
- [x] Add Auditor → Operational reports navigation and document auditor/corporate export endpoints.
- [x] Apply migration `045_auditor_operational_reports.sql` and verify report generation against the target Supabase database (confirmed by the user).
- [x] Confirm an invited Auditor can load the audit-log feed (confirmed by the user).
- [x] Confirm Auditor access to operational data is denied (confirmed by the user).
- [x] Confirm Auditor cannot perform administrative mutations (confirmed by the user).
- [ ] Confirm auditor cannot access user/role mutation, vendor mutation, settings, announcements publishing, order intervention, or approval actions.
- [ ] Review navigation, loading/empty/error states, responsive behavior, and keyboard/accessibility behavior across admin, finance, support, and auditor workspaces.
- [x] Update `README.md`, OpenAPI documentation, and Corporate Catering docs for auditor and corporate report exports.

## Suggested execution order

1. Role boundaries and onboarding, since they determine the access model for support and auditor work.
2. Support case data/API and employee entry points, then the support workspace and complaint pages.
3. Announcement lifecycle and delivery integration.
4. Configuration API and settings persistence.
5. Live dashboard and standard reports.
6. Auditor read-only workspace, security review, and documentation closeout.

Do not mark a phase complete because its page renders. Mark it complete only after its API, role guard, persisted data, audit behavior, loading/error states, and end-to-end workflow agree.
