import { apiRequest } from './api.js';
import { invalidateCachePattern } from './cache.js';

export const IMAGE_REFRESH_SIZES = new Set(['icon', 'thumb', 'card', 'hero']);

// ─── Images ─────────────────────────────────────────────────────────

/** Re-sign one failed image instead of re-signing a whole feed. */
export function refreshAssetImage({ url, size, token, signal } = {}) {
  return apiRequest('/assets/refresh-image', {
    method: 'POST',
    body: { url, size },
    token,
    signal,
    cache: 'no-store',
  });
}

// ─── Vendor Browsing ────────────────────────────────────────────────

export function listVendors({ page, limit, site_id, search, filter, category, token, signal, cache } = {}) {
  return apiRequest('/vendors', { query: { page, limit, site_id, search, filter, category }, token, signal, cache });
}

export function getVendor(vendorId, { token, signal, cache } = {}) {
  return apiRequest(`/vendors/${vendorId}`, { token, signal, cache });
}

export function getVendorHours(vendorId, { token, signal } = {}) {
  return apiRequest(`/vendors/${vendorId}/hours`, { token, signal });
}

export function getPopularMenuItems({ token, signal, cache } = {}) {
  return apiRequest('/popular-menu-items', { token, signal, cache });
}

export function listVendorCategoryCatalog({ token, signal, cache } = {}) {
  return apiRequest('/vendor-categories', { token, signal, cache });
}

// ─── Menu ───────────────────────────────────────────────────────────

export function listVendorMenu(vendorId, { token, signal, cache, locationId, page, limit, search, category, categoryId } = {}) {
  return apiRequest(`/vendors/${vendorId}/menu`, { query: { location_id: locationId, page, limit, search, category, category_id: categoryId }, token, signal, cache });
}

export function getMenuItem(vendorId, itemId, { token, signal, cache, locationId } = {}) {
  return apiRequest(`/vendors/${vendorId}/menu/${itemId}`, {
    query: { location_id: locationId },
    token,
    signal,
    cache,
  });
}

// ─── Cart ───────────────────────────────────────────────────────────

export function getCart({ token, signal, cache = 'no-cache' } = {}) {
  return apiRequest('/cart', { token, signal, cache });
}

export async function addToCart({ menuItemId, vendorLocationId, quantity, options, specialInstructions }, { token, signal } = {}) {
  const response = await apiRequest('/cart/items', {
    method: 'POST',
    body: { menuItemId, vendorLocationId, quantity, options, specialInstructions },
    token,
    signal,
  });
  invalidateCachePattern('employee:cart:');
  return response;
}

export function updateCartItem(itemId, { quantity, specialInstructions }, { token, signal } = {}) {
  return apiRequest(`/cart/items/${itemId}`, {
    method: 'PATCH',
    body: { quantity, specialInstructions },
    token,
    signal,
  });
}

export function removeCartItem(itemId, { token, signal } = {}) {
  return apiRequest(`/cart/items/${itemId}`, { method: 'DELETE', token, signal });
}

export function clearCart({ token, signal } = {}) {
  return apiRequest('/cart', { method: 'DELETE', token, signal });
}

// ─── Collection Slots ───────────────────────────────────────────────

export function listCollectionSlots(vendorLocationId, { token, signal } = {}) {
  return apiRequest(`/vendor-locations/${vendorLocationId}/collection-slots`, { token, signal });
}

// ─── Orders ─────────────────────────────────────────────────────────

export function createOrder({ cartId, vendorId, vendorLocationId, collectionSlotId, notes }, { token, signal } = {}) {
  return apiRequest('/orders', {
    method: 'POST',
    body: { cartId, vendorId, vendorLocationId, collectionSlotId, notes },
    token,
    signal,
  }).then((response) => {
    invalidateCachePattern('employee:cart:');
    invalidateCachePattern('employee:orders:');
    return response;
  });
}

export function processMockPayment(orderId, outcome, { token, signal } = {}) {
  return apiRequest(`/orders/${orderId}/mock-payment`, {
    method: 'POST', body: { outcome }, token, signal,
  }).then((response) => {
    invalidateCachePattern('employee:orders:');
    invalidateCachePattern('employee:order:');
    return response;
  });
}

export function listMyOrders({ page, limit, status, token, signal } = {}) {
  return apiRequest('/orders', { query: { page, limit, status }, token, signal });
}

export function getMyOrder(orderId, { token, signal } = {}) {
  return apiRequest(`/orders/${orderId}`, { token, signal });
}

export function cancelMyOrder(orderId, { reason }, { token, signal } = {}) {
  return apiRequest(`/orders/${orderId}/cancel`, {
    method: 'POST',
    body: { reason },
    token,
    signal,
  });
}

export function reorderOrder(orderId, { token, signal } = {}) {
  return apiRequest(`/orders/${orderId}/reorder`, { method: 'POST', token, signal });
}

export function rateOrder(orderId, { ratings, comments }, { token, signal } = {}) {
  return apiRequest(`/orders/${orderId}/rate`, {
    method: 'POST',
    body: { ratings, comments },
    token,
    signal,
  });
}

export function listComplaintCategories({ token, signal } = {}) {
  return apiRequest('/complaint-categories', { token, signal, cache: 'no-cache' });
}

export function createComplaint(payload, { token, signal } = {}) {
  return apiRequest('/complaints', { method: 'POST', body: payload, token, signal });
}

export function listMyComplaints({ page, limit, status, token, signal } = {}) {
  return apiRequest('/complaints', { query: { page, limit, status }, token, signal, cache: 'no-cache' });
}

export function getMyComplaint(caseId, { token, signal } = {}) {
  return apiRequest(`/complaints/${caseId}`, { token, signal, cache: 'no-cache' });
}

export function replyToMyComplaint(caseId, body, { token, signal } = {}) {
  return apiRequest(`/complaints/${caseId}/replies`, { method: 'POST', body: { body }, token, signal });
}

// ─── Favorites ──────────────────────────────────────────────────────

export function getFavoriteState({ token, signal } = {}) {
  return apiRequest('/favorites/state', {
    token,
    signal,
    cache: 'no-cache',
  });
}

export function listFavoriteVendors({ token, signal, page, limit } = {}) {
  return apiRequest('/favorites/vendors', {
    token,
    signal,
    query: { page, limit },
    cache: 'no-cache',
  });
}

export function toggleFavoriteVendor(vendorId, { token, signal } = {}) {
  return apiRequest(`/favorites/vendors/${vendorId}`, { method: 'POST', token, signal })
    .then((response) => {
      invalidateCachePattern('employee:favorites:');
      return response;
    });
}

export function listFavoriteMenuItems({ token, signal, page, limit } = {}) {
  return apiRequest('/favorites/menu-items', {
    token,
    signal,
    query: { page, limit },
    cache: 'no-cache',
  });
}

export function toggleFavoriteMenuItem(menuItemId, { token, signal } = {}) {
  return apiRequest(`/favorites/menu-items/${menuItemId}`, { method: 'POST', token, signal })
    .then((response) => {
      invalidateCachePattern('employee:favorites:');
      return response;
    });
}
