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
