import { apiRequest } from './api.js';

export function getAdminSalesReport({ token, range = '30d', signal } = {}) {
  return apiRequest('/admin/reports/sales', {
    token,
    signal,
    query: { range },
    cache: 'no-store',
  });
}

export function getAdminVendorPerformanceReport({
  token,
  range = '30d',
  page = 1,
  limit = 10,
  signal,
} = {}) {
  return apiRequest('/admin/reports/vendors', {
    token,
    signal,
    query: { range, page, limit },
    cache: 'no-store',
  });
}

export function getAdminPeakTimesReport({ token, range = '30d', signal } = {}) {
  return apiRequest('/admin/reports/peaks', {
    token,
    signal,
    query: { range },
    cache: 'no-store',
  });
}

export function emailAdminReport({ token, recipient, type, range, pdfBase64, signal } = {}) {
  return apiRequest('/admin/reports/email', {
    method: 'POST',
    token,
    signal,
    body: { recipient, type, range, pdfBase64 },
  });
}
