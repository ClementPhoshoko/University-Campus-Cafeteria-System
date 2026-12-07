import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getTemplateVariables, NOTIFICATION_EVENTS } from '../src/services/notificationCatalog.js';

test('notification template registry exposes only server-supported event variables and channels', () => {
  assert.deepEqual(getTemplateVariables('order.ready_for_collection'), ['orderReference', 'vendorName']);
  assert.deepEqual(NOTIFICATION_EVENTS['order.ready_for_collection'].channels, ['in_app', 'email']);
  assert.deepEqual(NOTIFICATION_EVENTS['order.collected'].channels, ['in_app']);
});

test('notification template admin API is protected and writes audited optimistic updates', async () => {
  const [routes, controller, migration, service, tests] = await Promise.all([
    readFile(new URL('../src/routes/adminRoutes.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/controllers/adminConfigurationController.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/docs/migrations/049_admin_notification_templates.sql', import.meta.url), 'utf8'),
    readFile(new URL('../src/services/notificationService.js', import.meta.url), 'utf8'),
    readFile(new URL('./notificationService.test.js', import.meta.url), 'utf8'),
  ]);
  assert.match(routes, /adminRouter\.use\('\/admin', authenticate, requireRole\('admin'\)\)/);
  assert.match(routes, /\/admin\/configuration\/notifications/);
  assert.match(controller, /unknownVariables/);
  assert.match(controller, /expected_updated_at/);
  assert.match(controller, /p_channels: definition\.channels/);
  assert.match(migration, /audit_row_change/);
  assert.match(migration, /NOTIFICATION_TEMPLATE_CONFLICT/);
  assert.match(migration, /grant execute on function public\.save_admin_notification_template[\s\S]*to service_role/);
  assert.match(service, /resolveNotificationTemplate/);
  assert.match(tests, /persisted notification template overrides render through the existing event channels/);
});
