import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (...parts) => fs.readFileSync(path.join(here, ...parts), 'utf8');
const app = read('../../client/src/App.jsx');

test('admin management routes remain behind the admin role guard', () => {
  const adminRoute = read('../../client/src/components/auth/AdminRoute.jsx');
  const policy = read('../../client/src/components/auth/roleAccessPolicy.js');
  assert.match(app, /<Route element=\{<AdminRoute \/>\}>[\s\S]*?<\/Route>/);
  assert.match(policy, /admin:\s*Object\.freeze\(\['admin'\]\)/);
  for (const routeFile of [
    'adminRoutes.js', 'adminAuditRoutes.js', 'adminSiteRoutes.js', 'adminVendorRoutes.js', 'adminAssetRoutes.js',
  ]) {
    const source = read('../src/routes', routeFile);
    assert.match(source, /authenticate, requireRole\('admin'\)/, `${routeFile} must be admin-only`);
  }
  assert.match(adminRoute, /hasAnyRole\(roles, ROLE_ROUTE_ACCESS\.admin\)/);
});

test('finance approvals allow finance and admin, while corporate requests use requester roles', () => {
  const policy = read('../../client/src/components/auth/roleAccessPolicy.js');
  const approvalRoute = read('../../client/src/components/auth/ApprovalRoute.jsx');
  const corporateRoutes = read('../src/routes/corporateRoutes.js');
  assert.match(policy, /finance:\s*Object\.freeze\(\['admin', 'finance'\]\)/);
  assert.match(approvalRoute, /hasAnyRole\(roles, ROLE_ROUTE_ACCESS\.finance\)/);
  assert.match(corporateRoutes, /const canApprove = requireRole\('admin', 'finance'\)/);
  assert.match(corporateRoutes, /const canRequest = requireRole\(\.\.\.CORPORATE_REQUEST_ROLES\)/);
});

test('support and auditor workspaces stay role-guarded while admin audit remains admin-only', () => {
  assert.match(app, /<Route element=\{<PlatformRoleRoute role="support" \/>\}>[\s\S]*?path="\/support"/);
  assert.match(app, /<Route element=\{<PlatformRoleRoute role="auditor" \/>\}>[\s\S]*?path="\/audit"/);
  assert.match(app, /path="\/admin\/audit" element=\{<AdminAuditLogPage \/>\}/);
});
