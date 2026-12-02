import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migrationUrl = new URL('../src/docs/migrations/043_platform_staff_data_scope.sql', import.meta.url);
const schemaUrl = new URL('../src/docs/merchant_munchies_supabase.sql', import.meta.url);

test('platform staff data scope limits support order context to assigned cases', async () => {
  const migration = await readFile(migrationUrl, 'utf8');
  assert.match(migration, /private\.is_support\(\)[\s\S]*?from public\.complaints c[\s\S]*?c\.order_id = o\.id and c\.assigned_to = \(select auth\.uid\(\)\)/);
  assert.match(migration, /create policy complaint_owner_or_authorized[\s\S]*?assigned_to = \(select auth\.uid\(\)\) and \(select private\.is_support\(\)\)/);
  assert.doesNotMatch(migration, /private\.is_auditor\(\)/);
});

test('auditor audit access remains select-only and platform staff lose broad operational reads', async () => {
  const [migration, schema] = await Promise.all([
    readFile(migrationUrl, 'utf8'),
    readFile(schemaUrl, 'utf8'),
  ]);
  assert.match(migration, /drop policy if exists user_roles_self_or_admin/);
  assert.match(migration, /drop policy if exists payments_authorized/);
  assert.match(migration, /drop policy if exists refunds_authorized/);
  assert.match(schema, /create policy audit_admin_auditor on public\.audit_logs\s+for select to authenticated/);
  assert.match(schema, /create policy security_events_admin_auditor on public\.security_events\s+for select to authenticated/);
});
