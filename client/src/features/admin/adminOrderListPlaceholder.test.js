import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Admin orders list uses matching three-row loading placeholders', async () => {
  const source = await readFile(
    new URL('./AdminOrderList.jsx', import.meta.url),
    'utf8',
  );

  assert.match(source, /import Skeleton from '\.\.\/\.\.\/components\/ui\/Skeleton\.jsx'/);
  assert.match(source, /function OrdersListSkeleton/);
  assert.match(source, /Array\.from\(\{ length: 3 \}/);
  assert.match(source, /role="status"/);
  assert.match(source, /aria-busy="true"/);
  assert.match(source, /loading \? <OrdersListSkeleton \/>/);
  assert.doesNotMatch(source, /loading \? <div className="admin-vendor-detail"><SkeletonTable/);
});
