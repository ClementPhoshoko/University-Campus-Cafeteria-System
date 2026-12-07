import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('service-fee configuration endpoints are protected by the admin router boundary', async () => {
  const routes = await readFile(new URL('../src/routes/adminRoutes.js', import.meta.url), 'utf8');
  assert.match(routes, /adminRouter\.use\('\/admin', authenticate, requireRole\('admin'\)\)/);
  assert.match(routes, /get\('\/admin\/configuration\/service-fees', listAdminServiceFeeRules\)/);
  assert.match(routes, /post\('\/admin\/configuration\/service-fees', saveAdminServiceFeeRule\)/);
  assert.match(routes, /patch\('\/admin\/configuration\/service-fees\/:ruleId', saveAdminServiceFeeRule\)/);
  assert.match(routes, /get\('\/admin\/configuration\/cancellations', listAdminCancellationRules\)/);
  assert.match(routes, /post\('\/admin\/configuration\/cancellations', saveAdminCancellationRule\)/);
  assert.match(routes, /patch\('\/admin\/configuration\/cancellations\/:vendorLocationId', saveAdminCancellationRule\)/);
});

test('vendor location options use existing building and campus labels from the schema', async () => {
  const controller = await readFile(new URL('../src/controllers/adminConfigurationController.js', import.meta.url), 'utf8');
  assert.match(controller, /buildings\(name\), sites\(name\)/);
  assert.doesNotMatch(controller, /vendor_locations'\)\.select\('id, name/);
  assert.match(controller, /item\.buildings\?\.name, item\.sites\?\.name/);
});

test('cancellation policy is enforced by one transactional customer/admin cancellation service', async () => {
  const migration = await readFile(new URL('../src/docs/migrations/047_admin_cancellation_configuration.sql', import.meta.url), 'utf8');
  const service = await readFile(new URL('../src/services/cancellationPolicy.js', import.meta.url), 'utf8');
  const orderController = await readFile(new URL('../src/controllers/orderController.js', import.meta.url), 'utf8');
  const vendorController = await readFile(new URL('../src/controllers/vendorController.js', import.meta.url), 'utf8');
  assert.match(migration, /create or replace function public\.cancel_order_with_policy/);
  assert.match(migration, /create or replace function public\.save_admin_cancellation_rule/);
  assert.match(migration, /CANCELLATION_CUTOFF_PASSED/);
  assert.match(migration, /PAID_CANCELLATION_DISABLED/);
  assert.match(migration, /insert into public\.refunds[\s\S]*?'pending'/);
  assert.doesNotMatch(migration, /payment_status\s*=\s*'refunded'/);
  assert.match(service, /cancel_order_with_policy/);
  assert.match(orderController, /cancelOrderWithPolicy/);
  assert.match(vendorController, /cancelOrderWithPolicy/);
});

test('settings page exposes cancellation controls through the persisted admin API', async () => {
  const page = await readFile(new URL('../../client/src/features/admin/AdminSettingsPage.jsx', import.meta.url), 'utf8');
  const api = await readFile(new URL('../../client/src/services/adminApi.js', import.meta.url), 'utf8');
  assert.match(page, /Cancellation rules/);
  assert.match(page, /default_refund_percentage/);
  assert.match(page, /createAdminCancellationRule/);
  assert.match(page, /updateAdminCancellationRule/);
  assert.match(api, /\/admin\/configuration\/cancellations/);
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

test('settings UI uses persisted configuration and exposes working tabs only for implemented settings', async () => {
  const page = await readFile(new URL('../../client/src/features/admin/AdminSettingsPage.jsx', import.meta.url), 'utf8');
  const styles = await readFile(new URL('../../client/src/features/admin/admin.css', import.meta.url), 'utf8');
  assert.match(page, /listAdminServiceFeeRules/);
  assert.match(page, /createAdminServiceFeeRule/);
  assert.match(page, /IconBolt.*from '@tabler\/icons-react'/);
  assert.match(page, /updateAdminServiceFeeRule/);
  assert.match(page, /role="tablist"/);
  assert.match(page, /onClick=\{\(\) => setTab\(id\)\}/);
  assert.match(page, /id: 'tax', label: 'Tax'/);
  assert.match(page, /handleTabKeyDown/);
  assert.doesNotMatch(page, /coming soon|coming later|\bSoon\b/i);
  assert.match(page, /higher priority wins/);
  assert.doesNotMatch(page, /adminMockData/);
  assert.match(page, /import AdminDropdown/);
  assert.doesNotMatch(page, /<select\b/i);
  assert.match(styles, /admin-config-table-wrap::-webkit-scrollbar/);
  assert.match(styles, /config-modal__panel::-webkit-scrollbar/);
});
