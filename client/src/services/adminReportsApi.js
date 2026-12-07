import { apiRequest } from './api.js';

export function getAdminSalesReport({ token, range = '30d', signal } = {}) {
  return apiRequest('/admin/reports/sales', {
    token,
    signal,
    query: { range },
    cache: 'no-store',
  });
}
