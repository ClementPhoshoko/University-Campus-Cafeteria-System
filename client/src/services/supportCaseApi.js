import { apiRequest } from './api.js';

export function listSupportCases({ page, limit, status, token, signal } = {}) {
  return apiRequest('/support/cases', { query: { page, limit, status }, token, signal, cache: 'no-cache' });
}

export function getSupportCase(caseId, { token, signal } = {}) {
  return apiRequest(`/support/cases/${caseId}`, { token, signal, cache: 'no-cache' });
}

export function claimSupportCase(caseId, { token, signal } = {}) {
  return apiRequest(`/support/cases/${caseId}/claim`, { method: 'POST', token, signal });
}

export function addSupportCaseEvent(caseId, event, { token, signal } = {}) {
  return apiRequest(`/support/cases/${caseId}/events`, { method: 'POST', body: event, token, signal });
}

export function updateSupportCaseStatus(caseId, status, { token, signal } = {}) {
  return apiRequest(`/support/cases/${caseId}/status`, { method: 'PATCH', body: { status }, token, signal });
}
