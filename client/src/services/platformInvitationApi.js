import { apiRequest } from './api.js';

export function getPlatformInvitation(token, { signal } = {}) {
  return apiRequest(`/platform-invitations/${encodeURIComponent(token)}`, { signal, cache: 'no-store' });
}

export function acceptPlatformInvitation(invitationToken, { token, signal } = {}) {
  return apiRequest(`/platform-invitations/${encodeURIComponent(invitationToken)}/accept`, {
    method: 'POST', token, signal, body: {},
  });
}

export function registerAndAcceptPlatformInvitation(invitationToken, { fullName, password, signal } = {}) {
  return apiRequest(`/platform-invitations/${encodeURIComponent(invitationToken)}/register`, {
    method: 'POST', signal, body: { full_name: fullName, password },
  });
}
