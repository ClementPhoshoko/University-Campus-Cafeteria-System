import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('service-fee configuration endpoints are protected by the admin router boundary', async () => {
  const routes = await readFile(new URL('../src/routes/adminRoutes.js', import.meta.url), 'utf8');
  assert.match(routes, /adminRouter\.use\('\/admin', authenticate, requireRole\('admin'\)\)/);
  assert.match(routes, /get\('\/admin\/configuration\/service-fees', listAdminServiceFeeRules\)/);
  assert.match(routes, /post\('\/admin\/configuration\/service-fees', saveAdminServiceFeeRule\)/);
  assert.match(routes, /patch\('\/admin\/configuration\/service-fees\/:ruleId', saveAdminServiceFeeRule\)/);
});

test('service-fee persistence migration versions writes and commits audit data in the same transaction', async () => {
  const migration = await readFile(new URL('../src/docs/migrations/046_admin_service_fee_configuration.sql', import.meta.url), 'utf8');
  assert.match(migration, /add column if not exists updated_at timestamptz/);
  assert.match(migration, /for update/);
  assert.match(migration, /FEE_RULE_CONFLICT/);
  assert.match(migration, /v_amount > \(case when v_calculation = 'percentage' then 100 else 100000 end\)/i);
  assert.match(migration, /set_config\('app\.audit_actor_id'[\s\S]*?set_config\('app\.audit_reason'[\s\S]*?set_config\('app\.audit_category', 'config'/);
  assert.match(migration, /create or replace function private\.audit_row_change[\s\S]*?insert into public\.audit_logs/);
  assert.match(migration, /revoke all on function[\s\S]*?from public, anon, authenticated/);
  assert.match(migration, /to service_role/);
});

test('settings UI uses the persisted fee API and visibly defers unconnected settings', async () => {
  const page = await readFile(new URL('../../client/src/features/admin/AdminSettingsPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /listAdminServiceFeeRules/);
  assert.match(page, /createAdminServiceFeeRule/);
  assert.match(page, /updateAdminServiceFeeRule/);
  assert.match(page, /Coming in a later phase/);
  assert.match(page, /higher priority wins/);
  assert.doesNotMatch(page, /adminMockData/);
});
