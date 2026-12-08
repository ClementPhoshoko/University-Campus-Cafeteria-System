import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Admin dashboard uses live independent resources instead of mocked records', async () => {
  const source = await readFile(new URL('./AdminDashboardPage.jsx', import.meta.url), 'utf8');

  assert.doesNotMatch(source, /adminMockData|setTimeout\s*\(/);
  assert.match(source, /getAdminSalesReport/);
  assert.match(source, /getAdminVendorPerformanceReport/);
  assert.match(source, /getAdminDashboardOrderStatus/);
  assert.match(source, /getAdminDashboardFailedPayments/);
  assert.match(source, /listVendorApprovals/);
  assert.match(source, /listAuditLogs/);
  assert.match(source, /useDashboardResource/);
});

test('dashboard range controls match supported report ranges and expose panel retry states', async () => {
  const source = await readFile(new URL('./AdminDashboardPage.jsx', import.meta.url), 'utf8');

  for (const range of ['7d', '30d', '90d', 'ytd']) {
    assert.match(source, new RegExp(`value: '${range}'`));
  }
  assert.match(source, /admin-dashboard__chart-skeleton/);
  assert.match(source, /admin-dashboard__message/);
  assert.match(source, /controller\.signal/);
});
