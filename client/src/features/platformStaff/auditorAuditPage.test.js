import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('auditor audit feed exposes category, action and date filters with export counts', async () => {
  const source = await readFile(new URL('./AuditorWorkspacePage.jsx', import.meta.url), 'utf8');
  const styles = await readFile(new URL('./platform-staff-workspace.css', import.meta.url), 'utf8');

  assert.match(source, /value: 'EXPORT', label: 'Exported'/);
  assert.match(source, /value: 'lifecycle', label: 'Lifecycle'/);
  assert.match(source, /value: 'support', label: 'Support'/);
  assert.match(source, /event\.actor_role/);
  assert.match(source, /aria-label="From date"/);
  assert.match(source, /aria-label="To date"/);
  assert.match(source, /redacted_field_count/);
  assert.match(styles, /\.auditor-audit__summary \{[^}]*repeat\(5/);
  assert.match(styles, /\.auditor-audit__date-field input/);
});
