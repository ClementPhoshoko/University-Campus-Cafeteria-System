# Admin placeholder design rules

Use these rules for every Admin page and tab that fetches data.

## Layout matching

1. Preserve the final page structure while loading.
2. Render the same card, grid, KPI count, table/stream, and action layout that the loaded state will use.
3. Do not replace a structured page with a full-page spinner or an unrelated generic table.
4. Keep loading dimensions stable so the page does not shift when data arrives.
5. Keep filters and page controls available, unless a filter or control is itself blocked by the fetch.

## Placeholder counts

1. Use exactly three placeholders for regular tabular or list items unless the loaded view is a fixed chart or table with a documented different bucket count.
2. Use four KPI placeholders for a four-KPI summary.
3. Use three audit/activity placeholders for an audit stream.
4. Use three matching row placeholders for user and role tables.
5. Use three matching row placeholders for order tables.
6. Use three matching row placeholders for menu-label or catalogue lists.
7. Use three matching vendor rows for both active-vendor and pending-approval tables; retain their respective column headings.
8. Keep user-detail titles and card headings visible; skeleton only the profile and assigned-role values.
9. Use fixed-height chart placeholders only for chart cards whose loaded height is known.
10. Do not use pagination while the current fetch is loading.

## Components

1. Reuse `Skeleton`, `SkeletonTable`, and `ReportKpiSkeleton` or a page-local equivalent.
2. For settings tables, use `ConfigTableSkeleton` with three body rows.
3. For settings audit/change history, use `ConfigAuditSkeleton` with three timeline entries.
4. For report KPIs, use one placeholder card per real KPI with the same icon slot and text widths.
5. For stream pages such as audit logs, recreate the loaded rail and row spacing with three body placeholders.
6. Use semantic classes, not arbitrary inline placeholder markup.

## Accessibility

1. Put `role="status"`, `aria-busy="true"`, and a small visible-to-screen-reader loading label on the full loading group.
2. Mark decorative placeholder content `aria-hidden="true"` when the status label already describes the operation.
3. Do not announce every skeleton element separately.
4. Keep an existing retryable error state separate from loading and empty states.

## Fetch behavior

1. Fetch only the active tab, report, or page section.
2. Reset stale result data on filter/range changes, but keep the matching layout and placeholders visible.
3. Abort or ignore stale requests when a filter, tab, range, or page changes.
4. A successful empty response uses the real empty state, not a zero-skeleton or fake content.
5. A failed fetch uses a retryable error state, never mock or cached placeholder data.

## Motion

1. Use the shared shimmer treatment and existing CSS variables.
2. Respect `prefers-reduced-motion: reduce` by removing skeleton animation.
3. Keep no delayed timers or artificial loading duration; loading ends only when the request ends.

## Review checklist

- [ ] The placeholder shape matches the real layout.
- [ ] KPI, table, chart, and stream placeholders use the same spacing and dimensions.
- [ ] List/table placeholders use three items.
- [ ] Loading, error, empty, and success states are visually and programmatically distinct.
- [ ] Filters remain stable and stale responses are ignored.
- [ ] No mock values or sample rows remain visible during loading.
