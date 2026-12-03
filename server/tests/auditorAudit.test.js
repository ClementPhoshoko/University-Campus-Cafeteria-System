import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { toAuditorAuditLog } from '../src/controllers/auditController.js';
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
    changed_field_count: 2,
  });
  assert.equal('old_data' in result, false);
  assert.equal('new_data' in result, false);
  assert.equal('ip_address' in result, false);
  assert.equal('user_agent' in result, false);
});

test('auditor audit feed is a separate GET route guarded by auditor role', async () => {
  const routes = await readFile(new URL('../src/routes/adminAuditRoutes.js', import.meta.url), 'utf8');
  assert.match(routes, /router\.get\('\/auditor\/audit-logs', authenticate, requireRole\('auditor'\), listAuditorAuditLogs\)/);
  assert.match(routes, /router\.get\('\/admin\/audit-logs', listAuditLogs\)/);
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
