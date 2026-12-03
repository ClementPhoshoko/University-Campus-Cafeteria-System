import { apiRequest } from './api.js';

export function getAuditorOperationalReport({ token, signal, range = '30d' } = {}) {
  return apiRequest('/auditor/operational-reports', {
    token,
    signal,
    query: { range },
    cache: 'no-store',
  });
}

export function exportAuditorOperationalReport({ token, signal, range = '30d', report } = {}) {
  return apiRequest('/auditor/operational-reports/export', {
    token,
    signal,
    query: { range, report },
    cache: 'no-store',
  });
}
