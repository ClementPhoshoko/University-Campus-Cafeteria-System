import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import adminRoutes from '../src/routes/adminRoutes.js';
import {
  handleAdminPeakTimesReportError,
  isValidAdminPeakTimesReport,
} from '../src/controllers/adminPeakTimesReportController.js';

function createReport(orderCount = 0) {
  const byHour = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    orders: hour === 11 ? orderCount : 0,
  }));
  const byWeekday = Array.from({ length: 7 }, (_, index) => ({
    weekday: index + 1,
    orders: index === 0 ? orderCount : 0,
    days: 1,
    averageOrders: index === 0 ? orderCount : 0,
  }));
  const heatmap = Array.from({ length: 168 }, (_, index) => ({
    weekday: Math.floor(index / 24) + 1,
    hour: index % 24,
    orders: index === 11 ? orderCount : 0,
    averageOrders: index === 11 ? orderCount : 0,
  }));

  return { summary: { orders: orderCount, days: 7 }, byHour, byWeekday, heatmap };
}

test('peak-times endpoint is registered under the Admin-only router', async () => {
  const routes = adminRoutes.stack
    .filter((layer) => layer.route)
    .map((layer) => ({ path: layer.route.path, methods: layer.route.methods }));
  const route = routes.find((entry) => entry.path === '/admin/reports/peaks' && entry.methods.get);
  const source = await readFile(new URL('../src/routes/adminRoutes.js', import.meta.url), 'utf8');

  assert.ok(route);
  assert.match(source, /adminRouter\.use\('\/admin', authenticate, requireRole\('admin'\)\)/);
});

test('peak-times response validates complete zero-filled buckets and matching totals', () => {
  assert.equal(isValidAdminPeakTimesReport(createReport(6)), true);
  assert.equal(isValidAdminPeakTimesReport(createReport()), true);
  assert.equal(isValidAdminPeakTimesReport({ ...createReport(), heatmap: [] }), false);
  assert.equal(isValidAdminPeakTimesReport({ ...createReport(2), summary: { orders: 3, days: 7 } }), false);
  assert.equal(isValidAdminPeakTimesReport({ ...createReport(), byHour: [null, ...createReport().byHour.slice(1)] }), false);
});

test('peak-times SQL scopes local-date personal vendor-workflow orders and grants service role only', async () => {
  const migration = await readFile(
    new URL('../src/docs/migrations/053_admin_peak_times_report.sql', import.meta.url),
    'utf8',
  );

  assert.match(migration, /orders\.order_type = 'personal'/);
  assert.match(migration, /orders\.status <> 'payment_pending'::public\.order_status/);
  assert.match(migration, /entered\.new_status in \([\s\S]*?'submitted'::public\.order_status/);
  assert.match(migration, /orders\.created_at >= v_from[\s\S]*?orders\.created_at < v_to/);
  assert.match(migration, /created_at at time zone 'Africa\/Johannesburg'/i);
  assert.match(migration, /generate_series\(0, 23\)/);
  assert.match(migration, /generate_series\(1, 7\)/);
  assert.match(migration, /cross join hours/);
  assert.match(migration, /'heatmap'/);
  assert.match(
    migration,
    /revoke all on function public\.get_admin_peak_times_report\(date, date\)\s+from public, anon, authenticated/i,
  );
  assert.match(
    migration,
    /grant execute on function public\.get_admin_peak_times_report\(date, date\)\s+to service_role/i,
  );
});

test('peak-times range failures map to a client error', () => {
  const recorder = { statusCode: null, body: null };
  const res = {
    status(code) { recorder.statusCode = code; return this; },
    json(body) { recorder.body = body; return recorder; },
  };

  handleAdminPeakTimesReportError(res, new Error('INVALID_ADMIN_PEAK_TIMES_RANGE'));
  assert.equal(recorder.statusCode, 400);
  assert.equal(recorder.body.error.code, 'INVALID_REPORT_RANGE');
});

test('OpenAPI documents the Admin Peak Times report and its zero-filled buckets', async () => {
  const openapi = await readFile(new URL('../src/docs/openapi.yaml', import.meta.url), 'utf8');
  assert.match(openapi, /'\/admin\/reports\/peaks':[\s\S]*?Admin-only order-volume report[\s\S]*?minItems: 168/);
});
