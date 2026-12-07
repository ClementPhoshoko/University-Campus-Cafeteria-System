import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import adminRoutes from '../src/routes/adminRoutes.js';
import {
  handleAdminSalesReportError,
  resolveAdminSalesRange,
} from '../src/controllers/adminSalesReportController.js';

test('Admin sales report route stays behind the Admin namespace and role guard', async () => {
  const routes = adminRoutes.stack
    .filter((layer) => layer.route)
    .map((layer) => ({ path: layer.route.path, methods: layer.route.methods }));
  const salesRoute = routes.find((route) => route.path === '/admin/reports/sales' && route.methods.get);
  const routeSource = await readFile(new URL('../src/routes/adminRoutes.js', import.meta.url), 'utf8');

  assert.ok(salesRoute);
  assert.match(routeSource, /adminRouter\.use\('\/admin', authenticate, requireRole\('admin'\)\)/);
});

test('sales ranges use South African local calendar days and an exclusive end date', () => {
  const now = new Date('2026-06-14T22:30:00.000Z');
  assert.deepEqual(resolveAdminSalesRange({ range: '7d' }, now), {
    key: '7d',
    label: 'Last 7 days',
    from: '2026-06-09',
    to: '2026-06-16',
    timezone: 'Africa/Johannesburg',
  });
  assert.equal(resolveAdminSalesRange({ range: '30d' }, now).from, '2026-05-17');
  assert.equal(resolveAdminSalesRange({ range: '90d' }, now).label, 'Last 90 days');
  assert.equal(resolveAdminSalesRange({ range: 'ytd' }, now).from, '2026-01-01');

  const yearBoundary = resolveAdminSalesRange(
    { range: 'ytd' },
    new Date('2026-12-31T22:30:00.000Z'),
  );
  assert.equal(yearBoundary.from, '2027-01-01');
  assert.equal(yearBoundary.to, '2027-01-02');
});

test('unsupported sales ranges return a client validation error', () => {
  assert.throws(
    () => resolveAdminSalesRange({ range: 'custom' }, new Date('2026-06-15T10:00:00.000Z')),
    (error) => error.status === 400 && error.code === 'INVALID_REPORT_RANGE',
  );
  assert.throws(
    () => resolveAdminSalesRange({ range: ['7d'] }, new Date('2026-06-15T10:00:00.000Z')),
    (error) => error.status === 400 && error.code === 'INVALID_REPORT_RANGE',
  );
  assert.throws(
    () => resolveAdminSalesRange({ range: '__proto__' }, new Date('2026-06-15T10:00:00.000Z')),
    (error) => error.status === 400 && error.code === 'INVALID_REPORT_RANGE',
  );
});

test('sales report maps unsupported currencies and invalid SQL date ranges explicitly', () => {
  const recorder = { statusCode: null, body: null };
  const res = {
    status(code) { recorder.statusCode = code; return this; },
    json(body) { recorder.body = body; return recorder; },
  };

  handleAdminSalesReportError(res, new Error('UNSUPPORTED_ADMIN_SALES_CURRENCY'));
  assert.equal(recorder.statusCode, 409);
  assert.equal(recorder.body.error.code, 'UNSUPPORTED_REPORT_CURRENCY');

  handleAdminSalesReportError(res, new Error('INVALID_ADMIN_SALES_RANGE'));
  assert.equal(recorder.statusCode, 400);
  assert.equal(recorder.body.error.code, 'INVALID_REPORT_RANGE');
});

test('sales report migration confines aggregates to personal ZAR orders and service-role execution', async () => {
  const migration = await readFile(new URL('../src/docs/migrations/051_admin_sales_report.sql', import.meta.url), 'utf8');
  assert.match(migration, /order_type = 'personal'/);
  assert.match(migration, /status = 'succeeded'::public\.refund_status/);
  assert.match(migration, /'partially_refunded'::public\.payment_status/);
  assert.match(migration, /p_from_date::timestamp at time zone 'Africa\/Johannesburg'/i);
  assert.match(migration, /'netCollected'/);
  assert.match(migration, /'byPaymentMethod'/);
  assert.match(migration, /'bySite'/);
  assert.match(migration, /revoke all on function public\.get_admin_sales_report\(date, date\) from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.get_admin_sales_report\(date, date\) to service_role/i);
});

test('OpenAPI documents the live Admin Sales report independently of Corporate reporting', async () => {
  const openapi = await readFile(new URL('../src/docs/openapi.yaml', import.meta.url), 'utf8');
  assert.match(openapi, /'\/admin\/reports\/sales':[\s\S]*?Admin-only[\s\S]*?personal cafeteria orders/i);
  assert.match(openapi, /'\/corporate\/report':/);
});
