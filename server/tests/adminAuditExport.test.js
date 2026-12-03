import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildAuditLogsCsv } from '../src/controllers/auditController.js';

test('admin audit CSV escapes formulas and exports change summaries without before/after values', () => {
  const csv = buildAuditLogsCsv([{
    actor_name: '=2+2',
    action: 'UPDATE',
    table_name: 'public.user_roles',
    record_key: '@record',
    category: 'access',
    reason: '-Changed role',
    old_data: { access_token: 'private-token', role: 'employee' },
    new_data: { access_token: 'new-private-token', role: 'auditor' },
    created_at: '2026-12-03T10:00:00.000Z',
    ip_address: '192.0.2.1',
  }], { truncated: true });

  assert.match(csv, /'=2\+2/);
  assert.match(csv, /'@record/);
  assert.match(csv, /'-Changed role/);
  assert.match(csv, /role/);
  assert.match(csv, /Limited to the 5000 most recent matching audit events/);
  assert.doesNotMatch(csv, /private-token|employee|auditor/);
});

test('admin audit export route is mounted under the authenticated admin boundary', async () => {
  const routes = await readFile(new URL('../src/routes/adminAuditRoutes.js', import.meta.url), 'utf8');
  assert.match(routes, /router\.use\('\/admin', authenticate, requireRole\('admin'\)\)/);
  assert.match(routes, /router\.get\('\/admin\/audit-logs\/export', exportAdminAuditLogs\)/);
});
