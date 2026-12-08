import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Admin vendors list uses three tab-specific table skeleton rows', async () => {
  const source = await readFile(
    new URL('./AdminVendorList.jsx', import.meta.url),
    'utf8',
  );

  assert.match(source, /function VendorListSkeleton\(\{ tab \}\)/);
  assert.match(source, /aria-busy="true"/);
  assert.match(source, /Array\.from\(\{ length: 3 \}/);
  assert.match(source, /vendorsLoading \? <VendorListSkeleton tab="active" \/>/);
  assert.match(source, /approvalsLoading \? <VendorListSkeleton tab="approvals" \/>/);
  assert.match(source, /'Revenue \(30d\)', 'Rating'/);
  assert.match(source, /'Categories', 'Location', 'Submitted'/);
  assert.match(source, /vendorsLoading \? <Skeleton className="admin-vendors__kpi-skeleton-value" \/>/);
});
