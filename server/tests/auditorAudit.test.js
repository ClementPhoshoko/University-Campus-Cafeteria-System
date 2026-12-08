import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { auditActorRoleLabel, redactAuditData, toAuditorAuditLog } from '../src/controllers/auditController.js';
import { buildAuditorReportCsv } from '../src/controllers/auditorReportsController.js';

test('auditor audit event summaries omit change values and network identifiers', () => {
  const result = toAuditorAuditLog({
    id: 12,
    actor_user_id: 'actor-id',
    action: 'UPDATE',
    table_name: 'public.user_roles',
    record_key: 'record-id',
    old_data: { role: 'employee', access_token: 'old-token' },
    new_data: { role: 'auditor', access_token: 'new-token' },
    ip_address: '192.0.2.1',
    user_agent: 'private client detail',
    reason: 'Approved role change',
    category: 'access',
    created_at: '2025-01-01T00:00:00.000Z',
  }, 'Auditor Example');

  assert.deepEqual(result, {
    id: 12,
    actor_name: 'Auditor Example',
    action: 'UPDATE',
    table_name: 'public.user_roles',
    tableName: 'user roles',
    resource_name: 'record-id',
    reason: 'Approved role change',
    category: 'access',
    created_at: '2025-01-01T00:00:00.000Z',
    changed_fields: ['role'],
    changed_field_count: 1,
    redacted_field_count: 1,
  });
  assert.equal('old_data' in result, false);
  assert.equal('new_data' in result, false);
  assert.equal('ip_address' in result, false);
  assert.equal('user_agent' in result, false);
});

test('auditor audit summaries identify affected users without exposing sensitive values', () => {
  const result = toAuditorAuditLog({
    id: 13,
    actor_user_id: null,
    action: 'UPDATE',
    table_name: 'public.user_roles',
    record_key: '226b80a9-4b94-4105-ac70-dab077839593',
    old_data: { role: 'employee' },
    new_data: { role: 'auditor' },
    created_at: '2025-01-01T00:00:00.000Z',
  }, 'Unattributed service action', { full_name: 'Clement Phoshoko' });

  assert.equal(result.actor_name, 'Unattributed service action');
  assert.equal(result.resource_name, 'Clement Phoshoko · 226b80a9');
  assert.equal(toAuditorAuditLog({
    id: 14,
    actor_user_id: 'actor-id',
    action: 'UPDATE',
    table_name: 'public.user_roles',
    record_key: 'record-id',
    old_data: {},
    new_data: {},
  }, 'Auditor Example', null, 'Admin').actor_role, 'Admin');
  assert.deepEqual(result.changed_fields, ['role']);
});

test('audit actor role labels use current platform roles without implying admin access', () => {
  assert.equal(auditActorRoleLabel(['employee', 'auditor']), 'Auditor');
  assert.equal(auditActorRoleLabel(['employee']), 'Employee');
  assert.equal(auditActorRoleLabel([]), null);
});

test('admin audit snapshots redact sensitive fields recursively', () => {
  assert.deepEqual(redactAuditData({
    role: 'admin',
    credentials: { access_token: 'private-token', label: 'session' },
    card_number: '4111111111111111',
  }), {
    role: 'admin',
    credentials: '[REDACTED]',
    card_number: '[REDACTED]',
  });
});

test('role bootstrap and audit trigger do not record unchanged startup upserts', async () => {
  const bootstrap = await readFile(new URL('../src/services/bootstrapSuperAdmin.js', import.meta.url), 'utf8');
  const migration = await readFile(new URL('../src/docs/migrations/055_audit_noop_updates.sql', import.meta.url), 'utf8');
  const controller = await readFile(new URL('../src/controllers/adminController.js', import.meta.url), 'utf8');

  assert.match(bootstrap, /ignoreDuplicates:\s*true/);
  assert.match(migration, /tg_op = 'UPDATE' and old is not distinct from new/i);
  assert.match(controller, /unchanged:\s*true/);
  assert.match(controller, /existingRoleIsActive/);
  assert.match(controller, /if \(!deletedRoles\?\.length\)/);
  assert.match(controller, /expiredRequestedRoles/);
});

test('auditor audit feed is a separate GET route guarded by auditor role', async () => {
  const routes = await readFile(new URL('../src/routes/adminAuditRoutes.js', import.meta.url), 'utf8');
  assert.match(routes, /router\.get\('\/auditor\/audit-logs', authenticate, requireRole\('auditor'\), listAuditorAuditLogs\)/);
  assert.match(routes, /router\.get\('\/admin\/audit-logs', listAuditLogs\)/);
});

test('auditor audit API supports export events, category and date filters', async () => {
  const controller = await readFile(new URL('../src/controllers/auditController.js', import.meta.url), 'utf8');
  assert.match(controller, /allowedActions = \['INSERT', 'UPDATE', 'DELETE', 'EXPORT'\]/);
  assert.match(controller, /allowedCategories = \['data', 'access', 'config', 'lifecycle', 'support'\]/);
  assert.match(controller, /requestedFrom.*created_at/s);
  assert.match(controller, /requestedTo.*created_at/s);
});

test('auditor CSV exports contain only approved aggregate fields and escape formulas', () => {
  const csv = buildAuditorReportCsv('orders', {
    orderSummary: { total: 3, completed: 2, revenue: 900, customerDetails: 'private' },
    orderStatuses: [{ status: '=HYPERLINK("https://example.test")', count: 1 }],
    ordersByDay: [{ date: '2026-06-01', orders: 3, customerId: 'private-id' }],
  });

  assert.match(csv, /Summary,total,3/);
  assert.match(csv, /'=HYPERLINK/);
  assert.doesNotMatch(csv, /revenue|customerDetails|private-id/);
});

test('auditor operational report and CSV routes require the auditor role', async () => {
  const routes = await readFile(new URL('../src/routes/adminAuditRoutes.js', import.meta.url), 'utf8');
  assert.match(routes, /router\.get\('\/auditor\/operational-reports', authenticate, requireRole\('auditor'\), getAuditorOperationalReport\)/);
  assert.match(routes, /router\.get\('\/auditor\/operational-reports\/export', authenticate, requireRole\('auditor'\), exportAuditorOperationalReport\)/);
});
