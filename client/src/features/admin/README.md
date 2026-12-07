# Admin configuration settings

The Admin → Settings page is implemented in `AdminSettingsPage.jsx`. It exposes only configuration that has a server-side runtime consumer; it is not a generic editor for every settings table.

## Live sections

| Section | Scope and effect |
| --- | --- |
| Fees | Platform service-fee rules and restaurant/vendor rules that apply across all of that vendor's locations. Legacy location and campus rules remain fallbacks. If no fee rule matches, checkout keeps the existing 5% service-fee fallback. |
| Tax | Platform tax rates and vendor-wide rates. A vendor rate applies at all of that restaurant's locations and overrides a legacy campus rate, which overrides the platform rate. Tax is calculated on menu subtotal, excludes service fees, and is snapshotted for new orders and corporate quotes. |
| Cancellations | Policy per vendor location, including cutoff, post-payment eligibility, refund percentage, and admin override. Paid cancellations create a pending refund for manual processing; this policy does not issue provider refunds. |
| Notifications | Editable title/body text for events in the server-owned notification catalog. Registered variables can be used; channel support and activation remain controlled by the event catalog. |

Every write is admin-only, requires a reason, uses optimistic concurrency for updates, and records the actor and before/after values in the audit log. Checkout and cancellation changes show an impact preview and require confirmation. Existing orders and quotes keep their stored totals and decisions.

## Vendor and legacy scope behavior

New fee and tax rules can be platform-wide or vendor-wide. A vendor means the restaurant entity, so one vendor rule applies to all of its locations. Existing site-scoped rules are retained as fallbacks rather than automatically copied to vendors. Existing location-specific service-fee overrides remain more specific than vendor-wide rules.

Service-fee precedence is:

1. Existing vendor-location override
2. Vendor-wide rule
3. Existing campus fallback
4. Platform rule
5. The existing 5% fallback when no rule matches

Tax precedence is vendor-wide rule, existing campus fallback, then platform rule. Existing campus/location rules can be edited in place for compatibility, but new rules cannot target those legacy scopes.

## Database rollout

Apply migrations in order:

1. `server/src/docs/migrations/046_admin_service_fee_configuration.sql`
2. `server/src/docs/migrations/047_admin_cancellation_configuration.sql`
3. `server/src/docs/migrations/048_admin_tax_configuration.sql`
4. `server/src/docs/migrations/049_admin_notification_templates.sql`
5. `server/src/docs/migrations/050_vendor_configuration_scope.sql`

Migration 050 adds vendor scope to fee and tax rules and updates checkout, corporate-request, and quote tax resolution. Apply it before deploying code that reads or writes the new `vendor_id` columns. Confirm the migration has run in the target database; applying migrations 046–049 alone is not sufficient for the vendor-wide configuration UI/API.

## UI conventions

Settings dropdowns use the shared `AdminDropdown` component so option menus, keyboard interaction, focus state, and option-list scrollbars match other admin pages. Settings tables and modal panels use the thin themed scrollbar styles in `admin.css`.

Each Settings tab loads its own configuration and matching audit log when first opened. Successful tab data is cached while the page remains mounted; refreshing or saving a setting reloads only the active tab.
