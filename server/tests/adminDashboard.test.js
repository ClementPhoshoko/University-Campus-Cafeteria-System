import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import adminRoutes from '../src/routes/adminRoutes.js';
import { parseFailedPaymentLimit } from '../src/controllers/adminDashboardController.js';
import { resolveAdminReportRange } from '../src/utils/adminReportRange.js';

test('dashboard read endpoints are registered behind the Admin namespace guard', async () => {
  const routes = adminRoutes.stack
    .filter((layer) => layer.route)
    .map((layer) => ({ path: layer.route.path, methods: layer.route.methods }));
  const source = await readFile(new URL('../src/routes/adminRoutes.js', import.meta.url), 'utf8');

  assert.ok(routes.some((route) => route.path === '/admin/dashboard/order-status' && route.methods.get));
  assert.ok(routes.some((route) => route.path === '/admin/dashboard/failed-payments' && route.methods.get));
  assert.match(source, /adminRouter\.use\('\/admin', authenticate, requireRole\('admin'\)\)/);
});

test('dashboard report ranges reuse supported South African calendar ranges', () => {
  const now = new Date('2026-06-14T22:30:00.000Z');
  assert.equal(resolveAdminReportRange({ range: '7d' }, now).from, '2026-06-09');
  assert.equal(resolveAdminReportRange({ range: 'ytd' }, now).timezone, 'Africa/Johannesburg');
  assert.throws(
    () => resolveAdminReportRange({ range: '24h' }, now),
    (error) => error.status === 400 && error.code === 'INVALID_REPORT_RANGE',
  );
});

test('failed-payment list limit is bounded and invalid values are rejected', () => {
  assert.equal(parseFailedPaymentLimit({}), 4);
  assert.equal(parseFailedPaymentLimit({ limit: '10' }), 10);
  for (const limit of ['0', '-1', '1.5', '11', ['4'], '']) {
    assert.throws(
      () => parseFailedPaymentLimit({ limit }),
      (error) => error.status === 400 && error.code === 'INVALID_DASHBOARD_LIMIT',
    );
  }
});

test('dashboard status aggregation is personal-order scoped and covers every order status', async () => {
  const migration = await readFile(
    new URL('../src/docs/migrations/054_admin_dashboard_order_status.sql', import.meta.url),
    'utf8',
  );

  assert.match(migration, /orders\.order_type = 'personal'::public\.order_type/);
  assert.match(migration, /orders\.currency = 'ZAR'/);
  assert.match(migration, /orders\.created_at >= v_from/);
  assert.match(migration, /orders\.created_at < v_to/);
  for (const status of [
    'payment_pending',
    'submitted',
    'payment_confirmed',
    'received_by_vendor',
    'accepted',
    'preparing',
    'ready_for_collection',
    'collected',
    'completed',
    'cancelled',
    'rejected',
    'refund_pending',
    'refunded',
    'collection_not_completed',
    'delivery_in_progress',
    'delivered',
  ]) {
    assert.match(migration, new RegExp(`'${status}'::public\\.order_status`));
  }
  assert.match(
    migration,
    /revoke all on function public\.get_admin_dashboard_order_status\(date, date\)\s+from public, anon, authenticated/i,
  );
  assert.match(
    migration,
    /grant execute on function public\.get_admin_dashboard_order_status\(date, date\)\s+to service_role/i,
  );
});

test('failed-payment endpoint scopes to personal orders and never returns provider payloads', async () => {
  const controller = await readFile(
    new URL('../src/controllers/adminDashboardController.js', import.meta.url),
    'utf8',
  );

  assert.match(controller, /\.eq\('status', 'failed'\)/);
  assert.match(controller, /\.eq\('orders\.order_type', 'personal'\)/);
  assert.match(controller, /\.gte\('updated_at', from\)/);
  assert.match(controller, /\.lt\('updated_at', to\)/);
  assert.doesNotMatch(controller, /provider_payload/);
});

test('OpenAPI documents both independently loadable dashboard resources', async () => {
  const openapi = await readFile(new URL('../src/docs/openapi.yaml', import.meta.url), 'utf8');
  assert.match(openapi, /'\/admin\/dashboard\/order-status':[\s\S]*?Admin-only totals for personal ZAR orders/);
  assert.match(openapi, /'\/admin\/dashboard\/failed-payments':[\s\S]*?Provider payloads are not returned/);
});
