export const ROLE_ROUTE_ACCESS = Object.freeze({
  admin: Object.freeze(['admin']),
  finance: Object.freeze(['admin', 'finance']),
  support: Object.freeze(['support']),
  auditor: Object.freeze(['auditor']),
});

export function hasAnyRole(userRoles, allowedRoles) {
  if (!Array.isArray(userRoles) || !Array.isArray(allowedRoles)) return false;
  return allowedRoles.some((role) => userRoles.includes(role));
}
