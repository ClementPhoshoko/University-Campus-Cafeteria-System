import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Admin report skeletons keep KPI and card titles visible', async () => {
  const source = await readFile(
    new URL('./AdminReportsPage.jsx', import.meta.url),
    'utf8',
  );

  assert.match(source, /function ReportKpiSkeleton\(\{ label, sub \}\)/);
  assert.match(source, /<span className="admin-kpi__label">\{label\}<\/span>/);
  assert.match(source, /title="Net collected &amp; orders placed"|title="Net collected & orders placed"/);
  assert.match(source, /title="Vendor rankings by order volume"/);
  assert.match(source, /title="Most ordered item snapshots"/);
});

test('Corporate report skeleton preserves the live cost-centre table headings', async () => {
  const source = await readFile(
    new URL('./AdminReportsPage.jsx', import.meta.url),
    'utf8',
  );
  const skeleton = source.match(/function CorporateReportSkeleton\(\) \{([\s\S]*?)\n\}/)?.[1];

  assert.ok(skeleton, 'Corporate report loading skeleton should exist');
  for (const heading of ['Code', 'Department', 'Orders', 'Revenue', 'Share']) {
    assert.match(skeleton, new RegExp(`<th>${heading}<\\/th>`));
  }
  assert.match(skeleton, /<table className="admin-table">/);
  assert.match(skeleton, /Array\.from\(\{ length: 4 \}/);
  assert.doesNotMatch(skeleton, /<SkeletonTable/);
});

test('Corporate report waits for auth and does not replace failed data with an empty report', async () => {
  const source = await readFile(
    new URL('./AdminReportsPage.jsx', import.meta.url),
    'utf8',
  );
  const corporateStart = source.indexOf('export function CorporateReport(');
  const corporateEnd = source.indexOf('/* ── MAIN ── */', corporateStart);
  const corporateReport = source.slice(corporateStart, corporateEnd);

  assert.ok(corporateStart >= 0 && corporateEnd > corporateStart, 'Corporate report component should exist');
  assert.match(corporateReport, /const \{ session, initialized \} = useAuth\(\)/);
  assert.match(corporateReport, /if \(!initialized\) return undefined/);
  assert.match(corporateReport, /Your session is unavailable\. Sign in again to view this report\./);
  assert.match(corporateReport, /The corporate report response was incomplete\. Please retry\./);
  assert.match(corporateReport, /<CorporateReportSkeleton \/>/);
  assert.doesNotMatch(corporateReport, /response\?\.report \|\| null/);
});
