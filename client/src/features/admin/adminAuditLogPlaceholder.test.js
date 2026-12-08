import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Audit Logs uses the shared Skeleton placeholder pattern instead of a generic table', async () => {
  const source = await readFile(
    new URL('./AdminAuditLogPage.jsx', import.meta.url),
    'utf8',
  );

  assert.match(source, /import Skeleton from '\.\.\/\.\.\/components\/ui\/Skeleton\.jsx'/);
  assert.match(source, /function AuditLogSkeleton/);
  assert.match(source, /Array\.from\(\{ length: 3 \}/);
  assert.match(source, /role="status" aria-busy="true"/);
  assert.doesNotMatch(source, /loading \? <div className="admin-vendor-detail"><SkeletonTable/);
});

test('Audit log search and all filters share one responsive filter bar', async () => {
  const source = await readFile(
    new URL('./AdminAuditLogPage.jsx', import.meta.url),
    'utf8',
  );

  assert.match(source, /className="admin-orders__filters admin-audit__filters"/);
  assert.match(source, /className="admin-audit__date-field"/);
  assert.match(source, /aria-label="From date"/);
  assert.match(source, /aria-label="To date"/);
  assert.doesNotMatch(source, /showFilters|setShowFilters|IconFilter/);
});

test('Audit log renders honest actor roles and redaction-aware change details', async () => {
  const source = await readFile(
    new URL('./AdminAuditLogPage.jsx', import.meta.url),
    'utf8',
  );

  assert.match(source, /entry\.actor_role &&/);
  assert.doesNotMatch(source, /admin-tag--default">Admin/);
  assert.match(source, /entry\.redacted_field_count/);
  assert.match(source, /value=\{actionCounts\.EXPORT \|\| 0\}/);
});
