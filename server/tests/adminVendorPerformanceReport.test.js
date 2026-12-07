import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import adminRoutes from '../src/routes/adminRoutes.js';
import {
  handleAdminVendorPerformanceReportError,
  resolveAdminVendorPerformancePagination,
} from '../src/controllers/adminVendorPerformanceReportController.js';

test('vendor performance endpoint is registered under the Admin-only router', async () => {
  const routes = adminRoutes.stack
    .filter((layer) => layer.route)
    .map((layer) => ({ path: layer.route.path, methods: layer.route.methods }));
  const route = routes.find((entry) => entry.path === '/admin/reports/vendors' && entry.methods.get);
  const source = await readFile(new URL('../src/routes/adminRoutes.js', import.meta.url), 'utf8');

  assert.ok(route);
  assert.match(source, /adminRouter\.use\('\/admin', authenticate, requireRole\('admin'\)\)/);
});

test('vendor pagination validates positive integer bounds without silently clamping', () => {
  assert.deepEqual(resolveAdminVendorPerformancePagination({}), { page: 1, limit: 10 });
  assert.deepEqual(resolveAdminVendorPerformancePagination({ page: '3', limit: '25' }), { page: 3, limit: 25 });

  for (const query of [
    { page: '0' },
    { page: '-1' },
    { page: '1.5' },
    { page: '100001' },
    { limit: '51' },
    { limit: ['10'] },
  ]) {
    assert.throws(
      () => resolveAdminVendorPerformancePagination(query),
      (error) => error.status === 400 && error.code === 'INVALID_REPORT_PAGINATION',
    );
  }
});

test('vendor report SQL uses scoped operational data and service-role execution only', async () => {
  const migration = await readFile(
    new URL('../src/docs/migrations/052_admin_vendor_performance_report.sql', import.meta.url),
    'utf8',
  );

  assert.match(migration, /order_type = 'personal'/);
  assert.match(migration, /status <> 'payment_pending'/);
  assert.match(migration, /entered\.new_status in \([\s\S]*?'submitted'::public\.order_status/);
  assert.match(migration, /bool_or\(history\.new_status = 'cancelled'::public\.order_status\)/);
  assert.match(migration, /bool_or\(history\.new_status = 'rejected'::public\.order_status\)/);
  assert.match(migration, /p_from_date::timestamp at time zone 'Africa\/Johannesburg'/i);
  assert.match(migration, /'preparing'::public\.order_status/);
  assert.match(migration, /'ready_for_collection'::public\.order_status/);
  assert.match(migration, /'succeeded'::public\.refund_status/);
  assert.match(migration, /item_name_snapshot/);
  assert.match(migration, /'completionRate'/);
  assert.match(migration, /'cancellationRate'/);
  assert.match(migration, /'rejectionRate'/);
  assert.match(migration, /offset \(\(p_page - 1\)::bigint \* p_limit\)/);
  assert.doesNotMatch(migration, /revenueLost|auditor/i);
  assert.match(
    migration,
    /revoke all on function public\.get_admin_vendor_performance_report\(date, date, integer, integer\)\s+from public, anon, authenticated/i,
  );
  assert.match(
    migration,
    /grant execute on function public\.get_admin_vendor_performance_report\(date, date, integer, integer\)\s+to service_role/i,
  );
});

test('vendor performance failures return explicit range and pagination errors', () => {
  const recorder = { statusCode: null, body: null };
  const res = {
    status(code) { recorder.statusCode = code; return this; },
    json(body) { recorder.body = body; return recorder; },
  };

  handleAdminVendorPerformanceReportError(res, new Error('INVALID_ADMIN_VENDOR_PERFORMANCE_RANGE'));
  assert.equal(recorder.statusCode, 400);
  assert.equal(recorder.body.error.code, 'INVALID_REPORT_RANGE');

  handleAdminVendorPerformanceReportError(res, new Error('INVALID_ADMIN_VENDOR_PERFORMANCE_PAGINATION'));
  assert.equal(recorder.statusCode, 400);
  assert.equal(recorder.body.error.code, 'INVALID_REPORT_PAGINATION');
});

test('OpenAPI documents operational vendor performance separately from Sales and Corporate', async () => {
  const openapi = await readFile(new URL('../src/docs/openapi.yaml', import.meta.url), 'utf8');
  assert.match(openapi, /'\/admin\/reports\/vendors':[\s\S]*?Admin-only operational report[\s\S]*?checkouts cancelled before submission are excluded/i);
  assert.match(openapi, /'\/admin\/reports\/sales':/);
  assert.match(openapi, /'\/corporate\/report':/);
});
