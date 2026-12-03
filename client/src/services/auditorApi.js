import { apiRequest } from './api.js';

export function listAuditorAuditLogs({ token, signal, ...query } = {}) {
  return apiRequest('/auditor/audit-logs', { token, query, signal });
}
