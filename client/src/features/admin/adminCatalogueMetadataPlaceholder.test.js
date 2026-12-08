import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Menu labels use matching three-row loading placeholders', async () => {
  const source = await readFile(
    new URL('./AdminCatalogueMetadataPage.jsx', import.meta.url),
    'utf8',
  );

  assert.match(source, /import Skeleton from '\.\.\/\.\.\/components\/ui\/Skeleton\.jsx'/);
  assert.match(source, /function CatalogueMetadataSkeleton/);
  assert.match(source, /Array\.from\(\{ length: 3 \}/);
  assert.match(source, /role="status"/);
  assert.match(source, /aria-busy="true"/);
  assert.match(source, /loading \? <CatalogueMetadataSkeleton \/>/);
  assert.doesNotMatch(source, /Loading shared labels/);
});
