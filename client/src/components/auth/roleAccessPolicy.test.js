import test from 'node:test';
import assert from 'node:assert/strict';
import { hasAnyRole, ROLE_ROUTE_ACCESS } from './roleAccessPolicy.js';

test('admin and finance route policies grant only their intended roles', () => {
  assert.deepEqual(ROLE_ROUTE_ACCESS.admin, ['admin']);
  assert.deepEqual(ROLE_ROUTE_ACCESS.finance, ['admin', 'finance']);
  assert.equal(hasAnyRole(['finance'], ROLE_ROUTE_ACCESS.admin), false);
  assert.equal(hasAnyRole(['support'], ROLE_ROUTE_ACCESS.finance), false);
  assert.equal(hasAnyRole(['auditor'], ROLE_ROUTE_ACCESS.finance), false);
  assert.equal(hasAnyRole(['finance'], ROLE_ROUTE_ACCESS.finance), true);
  assert.equal(hasAnyRole(['admin'], ROLE_ROUTE_ACCESS.finance), true);
});

test('future support and auditor route policies remain isolated', () => {
  assert.equal(hasAnyRole(['support'], ROLE_ROUTE_ACCESS.support), true);
  assert.equal(hasAnyRole(['auditor'], ROLE_ROUTE_ACCESS.auditor), true);
  assert.equal(hasAnyRole(['support'], ROLE_ROUTE_ACCESS.auditor), false);
  assert.equal(hasAnyRole(['auditor'], ROLE_ROUTE_ACCESS.support), false);
  assert.equal(hasAnyRole(['admin'], ROLE_ROUTE_ACCESS.support), false);
  assert.equal(hasAnyRole(['admin'], ROLE_ROUTE_ACCESS.auditor), false);
  assert.equal(hasAnyRole(['finance'], ROLE_ROUTE_ACCESS.support), false);
  assert.equal(hasAnyRole(['finance'], ROLE_ROUTE_ACCESS.auditor), false);
});
