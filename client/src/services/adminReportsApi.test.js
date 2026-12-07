import test from 'node:test';
import assert from 'node:assert/strict';
import { getAdminSalesReport, getAdminVendorPerformanceReport } from './adminReportsApi.js';

test('Admin report wrappers send range, pagination, bearer token, and no-store policy', async () => {
  const calls = [];
  globalThis.window = {
    location: { origin: 'http://localhost:5173' },
    setTimeout: (callback, timeout) => setTimeout(callback, timeout),
    clearTimeout,
  };
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ success: true, report: { summary: { orders: 0 } } }),
    };
  };

  const response = await getAdminSalesReport({ token: 'admin-token', range: '7d' });
  const vendorResponse = await getAdminVendorPerformanceReport({
    token: 'admin-token',
    range: '90d',
    page: 2,
    limit: 10,
  });

  assert.equal(response.success, true);
  assert.equal(calls[0].url, 'http://localhost:5173/api/v1/admin/reports/sales?range=7d');
  assert.equal(calls[0].options.cache, 'no-store');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer admin-token');
  assert.equal(vendorResponse.success, true);
  assert.equal(calls[1].url, 'http://localhost:5173/api/v1/admin/reports/vendors?range=90d&page=2&limit=10');
  assert.equal(calls[1].options.cache, 'no-store');
  assert.equal(calls[1].options.headers.Authorization, 'Bearer admin-token');
});
