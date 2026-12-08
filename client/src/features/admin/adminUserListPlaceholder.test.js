import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Users and Roles list uses matching three-row loading placeholders', async () => {
  const source = await readFile(
    new URL('./AdminUserList.jsx', import.meta.url),
    'utf8',
  );

  assert.match(source, /import Skeleton from '\.\.\/\.\.\/components\/ui\/Skeleton\.jsx'/);
  assert.match(source, /function UsersListSkeleton/);
  assert.match(source, /Array\.from\(\{ length: 3 \}/);
  assert.match(source, /role="status"/);
  assert.match(source, /aria-busy="true"/);
  assert.match(source, /loading \? <UsersListSkeleton \/>/);
  assert.doesNotMatch(source, /loading \? <div className="admin-vendor-detail"><SkeletonTable/);
});

test('User role detail uses its hero and assigned-role card while loading', async () => {
  const source = await readFile(
    new URL('./AdminUserDetail.jsx', import.meta.url),
    'utf8',
  );

  assert.match(source, /import Skeleton from '\.\.\/\.\.\/components\/ui\/Skeleton\.jsx'/);
  assert.match(source, /function UserDetailSkeleton/);
  assert.match(source, /Assigned roles/);
  assert.match(source, /Array\.from\(\{ length: 3 \}/);
  assert.doesNotMatch(source, /<SkeletonTable/);
});
