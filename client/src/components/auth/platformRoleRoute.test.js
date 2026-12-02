import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = (relativePath) => readFile(new URL(relativePath, import.meta.url), 'utf8');

test('support and auditor workspaces are mounted behind their own role guards', async () => {
  const [app, guard] = await Promise.all([
    source('../../App.jsx'),
    source('./PlatformRoleRoute.jsx'),
  ]);

  assert.match(app, /<PlatformRoleRoute role="support"\s*\/>[\s\S]*?path="\/support"/);
  assert.match(app, /<PlatformRoleRoute role="auditor"\s*\/>[\s\S]*?path="\/audit"/);
  assert.match(guard, /hasAnyRole\(roles, ROLE_ROUTE_ACCESS\[role\] \|\| \[\]\)/);
});

test('accepted platform invitations link to the workspace granted by the invitation', async () => {
  const page = await source('../../features/admin/PlatformInvitationPage.jsx');
  assert.match(page, /accepted\?\.role === 'auditor' \? '\/audit' : '\/support'/);
  assert.match(page, /to=\{workspaceLink\}/);
});
