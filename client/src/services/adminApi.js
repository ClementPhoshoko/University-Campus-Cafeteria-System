import { invalidateEmployeeCatalogCache } from './cache.js';
import { attachAbortListener } from './abortSignal.js';

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || '/api/v1';

const DEFAULT_TIMEOUT_MS = 15000;

export class AdminApiError extends Error {
  constructor(message, { status = 0, code = 'REQUEST_FAILED', details, payload } = {}) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.payload = payload;
  }
}

function buildUrl(path, query = {}) {
  const url = new URL(`${apiBaseUrl}${path}`, window.location.origin);

  Object.entries(query || {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    if (Array.isArray(value)) {
      value.forEach((item) => {
        if (item !== undefined && item !== null && item !== '') {
          url.searchParams.append(key, String(item));
        }
      });
      return;
    }
    url.searchParams.set(key, String(value));
  });

  return url.toString();
}

async function parseResponse(response) {
  const text = await response.text();
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function getErrorMessage(payload, fallback) {
  if (payload?.error?.message) return payload.error.message;
  if (typeof payload === 'string' && payload.trim() && !/^\s*<(?:!doctype|html)\b/i.test(payload)) return payload;
  return fallback;
}

function affectsEmployeeCatalog(path, body) {
  const segments = path.split('?')[0].split('/').filter(Boolean);
  if (segments[0] !== 'admin') return false;

  if (segments[1] === 'vendors') {
    if (segments.length === 2) return true;
    if (['orders', 'approvals'].includes(segments[2])) return false;
    return segments.length === 3
      || ['approval', 'locations', 'categories', 'menu-items'].includes(segments[3]);
  }

  if (['vendor-locations', 'menu-items', 'menu-categories', 'sites', 'buildings'].includes(segments[1])) {
    return true;
  }
  if (segments[1] === 'catalogue-metadata') return true;
  if (segments[1] === 'vendor-categories') return true;

  return segments[1] === 'assets'
    && ['vendor', 'menu_item', 'site', 'building', 'vendor_category'].includes(body?.entityType);
}

export async function adminRequest(path, {
  method = 'GET',
  token,
  query,
  body,
  headers = {},
  signal,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  if (!token) {
    throw new AdminApiError('Admin session is required', {
      status: 401,
      code: 'AUTH_REQUIRED',
    });
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  const abortFromCaller = () => controller.abort();
  let detachAbortListener = () => {};

  if (signal) {
    if (signal.aborted) controller.abort();
    detachAbortListener = attachAbortListener(signal, abortFromCaller);
  }

  try {
    const response = await fetch(buildUrl(path, query), {
      method,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${token}`,
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    if (response.status === 304) {
      return { success: true, notModified: true };
    }

    const payload = await parseResponse(response);

    if (!response.ok) {
      const isHtmlNotFound = response.status === 404
        && typeof payload === 'string'
        && /^\s*<(?:!doctype|html)\b/i.test(payload);
      const message = isHtmlNotFound
        ? 'The configured API server does not have this route yet. Restart or deploy the updated server.'
        : getErrorMessage(payload, 'Admin API request failed');
      throw new AdminApiError(message, {
        status: response.status,
        code: isHtmlNotFound ? 'ROUTE_NOT_FOUND' : payload?.error?.code || 'REQUEST_FAILED',
        details: payload?.error?.details,
        payload,
      });
    }

    if (method.toUpperCase() !== 'GET' && affectsEmployeeCatalog(path, body)) {
      invalidateEmployeeCatalogCache();
    }

    return payload;
  } catch (error) {
    if (error instanceof AdminApiError) throw error;
    if (error?.name === 'AbortError') {
      throw new AdminApiError('Admin API request timed out', {
        status: 408,
        code: 'REQUEST_TIMEOUT',
      });
    }
    throw new AdminApiError(error?.message || 'Network request failed', {
      code: 'NETWORK_ERROR',
    });
  } finally {
    window.clearTimeout(timeout);
    detachAbortListener();
  }
}

export function listSites(token, params, options) {
  return adminRequest('/admin/sites', { token, query: params, ...options });
}

export function getSite(token, siteId, options) {
  return adminRequest(`/admin/sites/${siteId}`, { token, ...options });
}

export function createSite(token, payload, options) {
  return adminRequest('/admin/sites', { method: 'POST', token, body: payload, ...options });
}

export function updateSite(token, siteId, payload, options) {
  return adminRequest(`/admin/sites/${siteId}`, { method: 'PATCH', token, body: payload, ...options });
}

export function listBuildings(token, siteId, params, options) {
  return adminRequest(`/admin/sites/${siteId}/buildings`, { token, query: params, ...options });
}

export function getBuilding(token, buildingId, options) {
  return adminRequest(`/admin/buildings/${buildingId}`, { token, ...options });
}

export function createBuilding(token, siteId, payload, options) {
  return adminRequest(`/admin/sites/${siteId}/buildings`, { method: 'POST', token, body: payload, ...options });
}

export function updateBuilding(token, buildingId, payload, options) {
  return adminRequest(`/admin/buildings/${buildingId}`, { method: 'PATCH', token, body: payload, ...options });
}

export function listFloors(token, buildingId, params, options) {
  return adminRequest(`/admin/buildings/${buildingId}/floors`, { token, query: params, ...options });
}

export function createFloor(token, buildingId, payload, options) {
  return adminRequest(`/admin/buildings/${buildingId}/floors`, { method: 'POST', token, body: payload, ...options });
}

export function updateFloor(token, floorId, payload, options) {
  return adminRequest(`/admin/floors/${floorId}`, { method: 'PATCH', token, body: payload, ...options });
}

export function listCollectionPoints(token, buildingId, params, options) {
  return adminRequest(`/admin/buildings/${buildingId}/collection-points`, { token, query: params, ...options });
}

export function createCollectionPoint(token, buildingId, payload, options) {
  return adminRequest(`/admin/buildings/${buildingId}/collection-points`, {
    method: 'POST',
    token,
    body: payload,
    ...options,
  });
}

export function updateCollectionPoint(token, collectionPointId, payload, options) {
  return adminRequest(`/admin/collection-points/${collectionPointId}`, {
    method: 'PATCH',
    token,
    body: payload,
    ...options,
  });
}

export function listDeliveryLocations(token, buildingId, params, options) {
  return adminRequest(`/admin/buildings/${buildingId}/delivery-locations`, { token, query: params, ...options });
}

export function createDeliveryLocation(token, buildingId, payload, options) {
  return adminRequest(`/admin/buildings/${buildingId}/delivery-locations`, {
    method: 'POST',
    token,
    body: payload,
    ...options,
  });
}

export function updateDeliveryLocation(token, deliveryLocationId, payload, options) {
  return adminRequest(`/admin/delivery-locations/${deliveryLocationId}`, {
    method: 'PATCH',
    token,
    body: payload,
    ...options,
  });
}

export function listVendors(token, params, options) {
  return adminRequest('/admin/vendors', { token, query: params, ...options });
}

export function listVendorApprovals(token, params, options) {
  return adminRequest('/admin/vendors/approvals', { token, query: params, ...options });
}

export function getVendor(token, vendorId, options) {
  return adminRequest(`/admin/vendors/${vendorId}`, { token, ...options });
}

export function createVendor(token, payload, options) {
  return adminRequest('/admin/vendors', { method: 'POST', token, body: payload, ...options });
}

export function updateVendor(token, vendorId, payload, options) {
  return adminRequest(`/admin/vendors/${vendorId}`, { method: 'PATCH', token, body: payload, ...options });
}

export function updateVendorApproval(token, vendorId, payload, options) {
  return adminRequest(`/admin/vendors/${vendorId}/approval`, {
    method: 'PATCH',
    token,
    body: payload,
    ...options,
  });
}

export function createVendorLocation(token, vendorId, payload, options) {
  return adminRequest(`/admin/vendors/${vendorId}/locations`, {
    method: 'POST',
    token,
    body: payload,
    ...options,
  });
}

export function updateVendorLocation(token, locationId, payload, options) {
  return adminRequest(`/admin/vendor-locations/${locationId}`, {
    method: 'PATCH',
    token,
    body: payload,
    ...options,
  });
}

export function listVendorCollectionSlots(token, locationId, options) {
  return adminRequest(`/admin/vendor-locations/${locationId}/collection-slots`, {
    token,
    ...options,
  });
}

export function updateVendorCollectionSlot(token, slotId, payload, options) {
  return adminRequest(`/admin/collection-slots/${slotId}`, {
    method: 'PATCH',
    token,
    body: payload,
    ...options,
  });
}

export function addVendorUser(token, vendorId, payload, options) {
  return adminRequest(`/admin/vendors/${vendorId}/users`, {
    method: 'POST',
    token,
    body: payload,
    ...options,
  });
}

export function removeVendorUser(token, vendorId, userId, options) {
  return adminRequest(`/admin/vendors/${vendorId}/users/${userId}`, {
    method: 'DELETE',
    token,
    ...options,
  });
}

export function listVendorInvitations(token, vendorId, options) {
  return adminRequest(`/admin/vendors/${vendorId}/invitations`, { token, ...options });
}

export function listPlatformInvitations(token, params = {}, options) {
  return adminRequest('/admin/platform-invitations', { token, query: params, ...options });
}

export function createPlatformInvitation(token, payload, options) {
  return adminRequest('/admin/platform-invitations', {
    method: 'POST', token, body: payload, ...options,
  });
}

export function revokePlatformInvitation(token, invitationId, options) {
  return adminRequest(`/admin/platform-invitations/${invitationId}`, {
    method: 'DELETE', token, ...options,
  });
}

export function createVendorInvitation(token, vendorId, payload, options) {
  return adminRequest(`/admin/vendors/${vendorId}/invitations`, {
    method: 'POST',
    token,
    body: payload,
    ...options,
  });
}

export function revokeVendorInvitation(token, vendorId, invitationId, options) {
  return adminRequest(`/admin/vendors/${vendorId}/invitations/${invitationId}`, {
    method: 'DELETE',
    token,
    ...options,
  });
}

export function listVendorCategories(token, vendorId, options) {
  return adminRequest(`/admin/vendors/${vendorId}/categories`, { token, ...options });
}

export function createVendorCategory(token, vendorId, payload, options) {
  return adminRequest(`/admin/vendors/${vendorId}/categories`, { method: 'POST', token, body: payload, ...options });
}

export function updateVendorCategory(token, categoryId, payload, options) {
  return adminRequest(`/admin/menu-categories/${categoryId}`, { method: 'PATCH', token, body: payload, ...options });
}

export function deleteVendorCategory(token, categoryId, options) {
  return adminRequest(`/admin/menu-categories/${categoryId}`, { method: 'DELETE', token, ...options });
}

export function listVendorCategoryCatalog(token, options) {
  return adminRequest('/admin/vendor-categories', { token, ...options });
}

export function createVendorCategoryCatalogEntry(token, payload, options) {
  return adminRequest('/admin/vendor-categories', { method: 'POST', token, body: payload, ...options });
}

export function updateVendorCategoryCatalogEntry(token, categoryId, payload, options) {
  return adminRequest(`/admin/vendor-categories/${categoryId}`, { method: 'PATCH', token, body: payload, ...options });
}

export function listCatalogueMetadata(token, options) {
  return adminRequest('/admin/catalogue-metadata', { token, ...options });
}

export function listAdminServiceFeeRules(token, options) {
  return adminRequest('/admin/configuration/service-fees', { token, ...options });
}

export function createAdminServiceFeeRule(token, payload, options) {
  return adminRequest('/admin/configuration/service-fees', { method: 'POST', token, body: payload, ...options });
}

export function updateAdminServiceFeeRule(token, ruleId, payload, options) {
  return adminRequest(`/admin/configuration/service-fees/${ruleId}`, { method: 'PATCH', token, body: payload, ...options });
}

export function listAdminTaxRates(token, options) {
  return adminRequest('/admin/configuration/tax-rates', { token, ...options });
}

export function createAdminTaxRate(token, payload, options) {
  return adminRequest('/admin/configuration/tax-rates', { method: 'POST', token, body: payload, ...options });
}

export function updateAdminTaxRate(token, rateId, payload, options) {
  return adminRequest(`/admin/configuration/tax-rates/${rateId}`, { method: 'PATCH', token, body: payload, ...options });
}

export function listAdminNotificationTemplates(token, options) {
  return adminRequest('/admin/configuration/notifications', { token, ...options });
}

export function updateAdminNotificationTemplate(token, eventKey, payload, options) {
  return adminRequest(`/admin/configuration/notifications/${encodeURIComponent(eventKey)}`, { method: 'PUT', token, body: payload, ...options });
}

export function listAdminCancellationRules(token, options) {
  return adminRequest('/admin/configuration/cancellations', { token, ...options });
}

export function createAdminCancellationRule(token, payload, options) {
  return adminRequest('/admin/configuration/cancellations', { method: 'POST', token, body: payload, ...options });
}

export function updateAdminCancellationRule(token, locationId, payload, options) {
  return adminRequest(`/admin/configuration/cancellations/${locationId}`, { method: 'PATCH', token, body: payload, ...options });
}

export function createCatalogueMetadata(token, payload, options) {
  return adminRequest('/admin/catalogue-metadata', { method: 'POST', token, body: payload, ...options });
}

export function updateCatalogueMetadata(token, type, id, payload, options) {
  return adminRequest(`/admin/catalogue-metadata/${type}/${id}`, { method: 'PATCH', token, body: payload, ...options });
}

export function listMenuItems(token, vendorId, params, options) {
  return adminRequest(`/admin/vendors/${vendorId}/menu-items`, { token, query: params, ...options });
}

export function createMenuItem(token, vendorId, payload, options) {
  return adminRequest(`/admin/vendors/${vendorId}/menu-items`, { method: 'POST', token, body: payload, ...options });
}

export function updateMenuItem(token, itemId, payload, options) {
  return adminRequest(`/admin/menu-items/${itemId}`, { method: 'PATCH', token, body: payload, ...options });
}

export function deleteMenuItem(token, itemId, options) {
  return adminRequest(`/admin/menu-items/${itemId}`, { method: 'DELETE', token, ...options });
}

export function uploadAdminAsset(token, entityType, entityId, file, options) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\/(jpeg|png|webp|avif|tiff|gif)$/.test(file.type || '')) {
      reject(new Error('Please choose a JPEG, PNG or WebP image'));
      return;
    }
    if (file.size > 7 * 1024 * 1024) {
      reject(new Error('Images must be smaller than 7MB'));
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const dataUrl = String(reader.result || '');
        const [, data] = dataUrl.split(',');
        resolve(await adminRequest('/admin/assets', {
          method: 'POST',
          token,
          body: { entityType, entityId, contentType: file.type, data },
          ...options,
        }));
      } catch (error) { reject(error); }
    };
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.readAsDataURL(file);
  });
}

export function listAuditLogs(token, params, options) {
  return adminRequest('/admin/audit-logs', { token, query: params, ...options });
}

export function exportAuditLogs(token, params, options) {
  return adminRequest('/admin/audit-logs/export', { token, query: params, ...options });
}

export function listOrders(token, params, options) {
  return adminRequest('/admin/vendors/orders', { token, query: params, ...options });
}

export function getAdminDashboardOrderStatus(token, params, options) {
  return adminRequest('/admin/dashboard/order-status', { token, query: params, ...options });
}

export function getAdminDashboardFailedPayments(token, params, options) {
  return adminRequest('/admin/dashboard/failed-payments', { token, query: params, ...options });
}

export function createOrder(token, payload, options) {
  return adminRequest('/admin/vendors/orders', { method: 'POST', token, body: payload, ...options });
}

export function getOrder(token, orderId, options) {
  return adminRequest(`/admin/vendors/orders/${orderId}`, { token, ...options });
}

export function cancelOrder(token, orderId, payload, options) {
  return adminRequest(`/admin/vendors/orders/${orderId}/cancel`, { method: 'POST', token, body: payload, ...options });
}

export function refundOrder(token, orderId, payload, options) {
  return adminRequest(`/admin/vendors/orders/${orderId}/refund`, { method: 'POST', token, body: payload, ...options });
}

export function addOrderNote(token, orderId, payload, options) {
  return adminRequest(`/admin/vendors/orders/${orderId}/note`, { method: 'POST', token, body: payload, ...options });
}

export function listAllBuildings(token, params, options) {
  return adminRequest('/admin/all-buildings', { token, query: params, ...options });
}

export function listAllCollectionPoints(token, params, options) {
  return adminRequest('/admin/all-collection-points', { token, query: params, ...options });
}

export function listBuildingVendors(token, buildingId, params, options) {
  return adminRequest(`/admin/buildings/${buildingId}/vendors`, { token, query: params, ...options });
}

export function listUsers(token, params, options) {
  return adminRequest('/admin/users', { token, query: params, ...options });
}

export function listAdminComplaints(token, params, options) {
  return adminRequest('/admin/complaints', { token, query: params, ...options });
}

export function getAdminComplaint(token, complaintId, options) {
  return adminRequest(`/admin/complaints/${complaintId}`, { token, ...options });
}

export function updateAdminComplaint(token, complaintId, payload, options) {
  return adminRequest(`/admin/complaints/${complaintId}`, { method: 'PATCH', token, body: payload, ...options });
}

export function assignAdminComplaint(token, complaintId, assignedTo, options) {
  return adminRequest(`/admin/complaints/${complaintId}/assignment`, { method: 'PATCH', token, body: { assigned_to: assignedTo || null }, ...options });
}

export function listSupportAgents(token, options) {
  return adminRequest('/admin/support-agents', { token, ...options });
}

export function getUserRoles(token, userId, options) {
  return adminRequest(`/admin/users/${userId}/roles`, { token, ...options });
}

export function setUserRoles(token, userId, roles, options) {
  return adminRequest(`/admin/users/${userId}/roles`, { method: 'PUT', token, body: { roles }, ...options });
}

export function addUserRole(token, userId, role, options) {
  return adminRequest(`/admin/users/${userId}/roles`, { method: 'POST', token, body: { role }, ...options });
}

export function removeUserRole(token, userId, role, options) {
  return adminRequest(`/admin/users/${userId}/roles/${encodeURIComponent(role)}`, { method: 'DELETE', token, ...options });
}

// ---------------------------------------------------------------------------
// Geocoding
// ---------------------------------------------------------------------------

export function geocodeAutocomplete(token, query, sessionToken, options) {
  return adminRequest('/admin/geocode/autocomplete', {
    token,
    query: { q: query, session_token: sessionToken },
    ...options,
  });
}

export function geocodeResolve(token, payload, options) {
  return adminRequest('/admin/geocode/resolve', {
    method: 'POST',
    token,
    body: payload,
    ...options,
  });
}

export const adminLocationsApi = {
  listSites,
  getSite,
  createSite,
  updateSite,
  listBuildings,
  getBuilding,
  createBuilding,
  updateBuilding,
  listFloors,
  createFloor,
  updateFloor,
  listCollectionPoints,
  createCollectionPoint,
  updateCollectionPoint,
  listDeliveryLocations,
  createDeliveryLocation,
  updateDeliveryLocation,
  geocodeAutocomplete,
  geocodeResolve,
};

export const adminVendorsApi = {
  listVendors,
  listVendorApprovals,
  getVendor,
  createVendor,
  updateVendor,
  updateVendorApproval,
  createVendorLocation,
  updateVendorLocation,
  addVendorUser,
  removeVendorUser,
  listBuildingVendors,
  listVendorCategories,
  createVendorCategory,
  updateVendorCategory,
  deleteVendorCategory,
  listMenuItems,
  createMenuItem,
  updateMenuItem,
  deleteMenuItem,
  uploadAdminAsset,
  listOrders,
  createOrder,
  getOrder,
  cancelOrder,
  refundOrder,
  addOrderNote,
};

export const adminUsersApi = {
  listUsers,
  getUserRoles,
  setUserRoles,
  addUserRole,
  removeUserRole,
};
