import test from 'node:test';
import assert from 'node:assert/strict';
import { getAdminSalesReport } from './adminReportsApi.js';

test('Admin sales report wrapper sends its range, bearer token, and no-store policy', async () => {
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

  assert.equal(response.success, true);
  assert.equal(calls[0].url, 'http://localhost:5173/api/v1/admin/reports/sales?range=7d');
  assert.equal(calls[0].options.cache, 'no-store');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer admin-token');
});
