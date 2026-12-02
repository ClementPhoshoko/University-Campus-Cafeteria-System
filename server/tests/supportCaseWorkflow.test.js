import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = new URL('../src/docs/migrations/044_support_case_timeline.sql', import.meta.url);
const routes = new URL('../src/routes/complaintRoutes.js', import.meta.url);
const supportRoutes = new URL('../src/routes/supportCaseRoutes.js', import.meta.url);
const adminRoutes = new URL('../src/routes/adminRoutes.js', import.meta.url);
const controller = new URL('../src/controllers/complaintController.js', import.meta.url);

test('support case timeline stores public replies and internal-only team activity with scoped reads', async () => {
  const sql = await readFile(migration, 'utf8');
  assert.match(sql, /create table if not exists public\.complaint_events/);
  assert.match(sql, /event_type in \('case_created', 'reply', 'internal_note', 'assignment', 'status_change'\)/);
  assert.match(sql, /visibility = 'public'/);
  assert.match(sql, /c\.user_id = \(select auth\.uid\(\)\) and visibility = 'public'/);
  assert.match(sql, /c\.assigned_to = \(select auth\.uid\(\)\) and \(select private\.is_support\(\)\)/);
  assert.match(sql, /\(select private\.is_admin\(\)\)/);
  assert.match(sql, /revoke all on public\.complaint_events from public, anon, authenticated/);
});

test('complaint, Support, and Admin case routes are mounted with role-scoped APIs', async () => {
  const [employee, support, admin, handlers] = await Promise.all([
    readFile(routes, 'utf8'), readFile(supportRoutes, 'utf8'), readFile(adminRoutes, 'utf8'), readFile(controller, 'utf8'),
  ]);
  assert.match(employee, /router\.use\('\/complaints', authenticate\)/);
  assert.match(employee, /router\.post\('\/complaints', createComplaint\)/);
  assert.match(support, /requireRole\('support'\)/);
  assert.match(support, /router\.post\('\/support\/cases\/:caseId\/claim', claimSupportCase\)/);
  assert.match(admin, /requireRole\('admin'\)/);
  assert.match(admin, /adminRouter\.get\('\/admin\/support-agents', listSupportAgents\)/);
  assert.match(handlers, /assigned_to\.eq\.\$\{req\.user\.id\},and\(assigned_to\.is\.null,status\.eq\.open\)/);
  assert.match(handlers, /visibility: eventType === 'internal_note' \? 'internal' : 'public'/);
  assert.match(handlers, /Employee replied to a support case/);
});
