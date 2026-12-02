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

### Incomplete or still demo-driven

- **Admin dashboard:** `AdminDashboardPage.jsx` reads KPI, chart, activity, vendor, cafeteria, approval, and failed-payment data from `adminMockData.js`. Several dashboard actions are display-only. The documented `GET /admin/dashboard` endpoint is not implemented in the server routes.
- **Standard reports:** the corporate report is live, but sales, vendor-performance, demand, and peak-time reports in `AdminReportsPage.jsx` use static mock data. The documented general `GET /admin/reports` endpoint is not implemented.
- **Complaints and support cases:** complaint list/detail pages use `adminMockData.js`. There is no support-case API/controller in the server route inventory. `/support` currently renders a placeholder inside the admin route tree, so it is not a usable support-role workspace. `support_cases` is named in the project data plan but is not an implemented flow.
- **Announcements:** list/detail pages use static demo data. A database table is present in the base schema, but there is no admin announcement API/controller connecting the page to stored announcements or delivery outcomes.
- **Settings/configuration:** `AdminSettingsPage.jsx` reads static settings, fee rules, tax rates, feature flags, and other sections from `adminMockData.js`. There are configuration tables and admin database policies, but no matching admin configuration API/controller. The documented `PATCH /admin/configuration` endpoint is not implemented.
- **Auditor role:** `auditor` can be assigned, but `/audit` is another placeholder and the live audit page is admin-guarded. There is no dedicated read-only auditor route/workspace or explicitly defined audit-only API access.
- **Platform-role onboarding:** Admin → Users & Roles now supports time-limited, single-use Support/Auditor invitations, account creation or sign-in, acceptance, and revocation. Finance/admin invitation remains on the separately controlled provisioning process. The role-specific support/auditor workspaces are not built yet, and the acceptance page says so.
- **API documentation:** `README.md` still describes some dashboard, report, and configuration APIs as planned and should be updated as these phases ship. It also lists support endpoints without corresponding server routes.

### Access policy baseline

- **Admin:** full administration workspace and admin APIs.
- **Finance:** corporate approvals and corporate report; no user, vendor, campus, settings, or general admin access.
- **Support:** future case queue and case-scoped order context/actions only; no admin configuration or finance actions.
- **Auditor:** future read-only audit views only; no operational mutations.
- **Identity onboarding:** authenticate through the approved identity provider, then grant platform roles to the existing profile in Admin → Users & Roles. A dedicated invite flow is still an open requirement; role assignment alone does not create an identity account.
- **Vendor staff/manager:** remain membership-derived and vendor-scoped. **Catering requester/employee:** remain in employee routes and corporate requester APIs.

The admin and finance role sets are now expressed in `client/src/components/auth/roleAccessPolicy.js`; support and auditor policy entries are isolated but have no mounted workspace routes yet. Placeholder `/support` and `/audit` routes have been removed. The existing live audit tool remains at `/admin/audit` for admins until read-only auditor API access is implemented.

## Delivery plan

### 1. Define role boundaries and account onboarding

- [x] Specify the allowed surfaces and API permissions for `admin`, `finance`, `support`, and `auditor`; keep vendor roles membership-scoped and employee/catering requester access unchanged.
- [x] Define how support and auditor identities are invited, activated, and revoked. Reuse the vendor-invitation experience with a separate platform invitation record and role grant; do not add password handling outside the existing secure invitation flow.
- [x] Build admin create/list/revoke APIs and the single-use email acceptance flow, restricted to Support and Auditor roles with audit records.
- [x] Apply migration `041_platform_staff_invitations.sql` to the target Supabase project.
- [ ] Verify new/existing account acceptance, wrong-email rejection, expiry, reuse, revocation, and role access end to end against the target Supabase project.
- [ ] Add dedicated route guards/workspace shells for support and auditor. Placeholder `/support` and `/audit` routes are removed until the workspaces exist.
- [ ] Ensure support can access only assigned/authorized cases and necessary order context; ensure auditors have read-only access and cannot invoke admin mutations.
- [ ] Verify direct URL access and API authorization for each role, including denied write requests.

### 2. Build support cases and connect complaints

- [ ] Decide the support case lifecycle, assignment model, priority/SLA rules, internal notes, employee replies, attachments, and closure/reopen behavior.
- [ ] Implement the support-case schema/migrations and audited API with role-aware list/detail/update operations.
- [ ] Connect employee complaint/contact entry points to real case creation and status updates.
- [ ] Replace mock complaint list/detail data with API-backed loading, skeletons, empty/error states, search, filters, and pagination.
- [ ] Build the support workspace around the real queue and case detail, with only actions allowed by the case policy.
- [ ] Keep admin visibility appropriate for oversight and use the same audited case records rather than a second complaint store.
- [ ] Verify employee, support, and admin flows end to end and test cross-user/cross-role access boundaries.

### 3. Connect announcements

- [ ] Define draft, scheduled, active, paused, and archived transitions; audience targeting; supported channels; delivery retry/deduplication; and who can publish.
- [ ] Add admin APIs for announcement list/detail/create/update/schedule/archive and delivery metrics using the existing announcement data model where it fits.
- [ ] Connect the admin list/detail/editor to the API and remove hard-coded reach/activity figures.
- [ ] Connect in-app delivery and existing notification/email channels only where supported; show delivery state honestly for unsupported channels.
- [ ] Add audit records, permission checks, and scheduled-delivery behavior.
- [ ] Verify targeting, scheduling, cancellation, duplicate prevention, and delivery reporting.

### 4. Connect platform configuration

- [ ] Inventory configuration tables and identify which settings are active inputs to checkout, fee calculation, tax, cancellation, notifications, and feature availability.
- [ ] Define validation, effective dates, safe defaults, and whether each setting is global, site-scoped, or vendor-scoped.
- [ ] Implement read/update APIs with server-side validation, admin-only authorization, audit records, and conflict handling.
- [ ] Connect the settings screen to persisted configuration; do not display mock settings as if they are active.
- [ ] Make changes take effect in the services that consume the settings, with clear preview/confirmation for high-impact changes.
- [ ] Verify that failed or invalid updates leave active configuration unchanged and that each successful change is auditable.

### 5. Replace demo dashboard and standard reports

- [ ] Define KPI names, time boundaries/timezone, revenue semantics, filters, and aggregation sources with product/finance stakeholders.
- [ ] Implement an authorized dashboard aggregation API for live orders, vendor approvals, operational status, and recent audit/activity records.
- [ ] Replace dashboard mock imports with API data, skeletons, refresh/error states, and links to the corresponding live queues. Remove or wire display-only actions.
- [ ] Implement standard reports for sales/orders, vendor performance, demand, and peak periods from persisted records; keep corporate finance reporting as its existing separate live report.
- [ ] Ensure report filters, pagination/aggregation, and exports use the same date boundaries and money definitions shown in the UI.
- [ ] Replace static report charts/KPIs with live data and remove sample metrics from production-facing pages.
- [ ] Verify calculations against known source records and enforce finance/admin access rules.

### 6. Finish auditor workspace and cross-role review

- [ ] Connect the auditor workspace to read-only audit events and approved operational/report views.
- [ ] Add audit filters and exports only if the audit policy permits them; record export access where required.
- [ ] Confirm auditor cannot access user/role mutation, vendor mutation, settings, announcements publishing, order intervention, or approval actions.
- [ ] Review navigation, loading/empty/error states, responsive behavior, and keyboard/accessibility behavior across admin, finance, support, and auditor workspaces.
- [ ] Update `README.md`, OpenAPI documentation, and role/access documentation so they describe only implemented endpoints and capabilities.

## Suggested execution order

1. Role boundaries and onboarding, since they determine the access model for support and auditor work.
2. Support case data/API and employee entry points, then the support workspace and complaint pages.
3. Announcement lifecycle and delivery integration.
4. Configuration API and settings persistence.
5. Live dashboard and standard reports.
6. Auditor read-only workspace, security review, and documentation closeout.

Do not mark a phase complete because its page renders. Mark it complete only after its API, role guard, persisted data, audit behavior, loading/error states, and end-to-end workflow agree.
