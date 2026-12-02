import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as invitationController from '../src/controllers/platformInvitationController.js';
import * as publicRoutes from '../src/routes/platformInvitationRoutes.js';
import * as adminRoutes from '../src/routes/adminPlatformInvitationRoutes.js';

test('platform invitation input accepts only support and auditor and normalizes email', () => {
  assert.deepEqual(invitationController.normalizePlatformInvitationInput({
    email: '  Staff.Example@Example.com ', role: 'support',
  }), { value: { email: 'staff.example@example.com', role: 'support' } });
  assert.deepEqual(invitationController.normalizePlatformInvitationInput({
    email: 'auditor@example.com', role: 'auditor',
  }), { value: { email: 'auditor@example.com', role: 'auditor' } });
  assert.deepEqual(invitationController.normalizePlatformInvitationInput({
    email: 'not-an-email', role: 'admin',
  }), { errors: ['Enter a valid email address', 'Choose Support or Auditor'] });
});

test('registration ignores client-supplied identity and role fields', () => {
  assert.deepEqual(invitationController.normalizePlatformInvitationRegistrationInput({
    full_name: '  Staff Example ', password: 'a-secure-password', email: 'other@example.com', role: 'admin',
  }), { value: { fullName: 'Staff Example', password: 'a-secure-password' } });
  assert.deepEqual(invitationController.normalizePlatformInvitationRegistrationInput({ full_name: '', password: 'short' }), {
    errors: ['Enter your name (up to 120 characters)', 'Password must be between 8 and 128 characters'],
  });
});

test('public acceptance routes and admin invitation routes are registered separately', () => {
  const publicStack = publicRoutes.default.stack.filter((layer) => layer.route).map((layer) => layer.route);
  assert.ok(publicStack.some((route) => route.path === '/platform-invitations/:token' && route.methods.get));
  assert.ok(publicStack.some((route) => route.path === '/platform-invitations/:token/register' && route.methods.post));
  assert.ok(publicStack.some((route) => route.path === '/platform-invitations/:token/accept' && route.methods.post));

  const adminStack = adminRoutes.default.stack.filter((layer) => layer.route).map((layer) => layer.route);
  assert.ok(adminStack.some((route) => route.path === '/admin/platform-invitations' && route.methods.get));
  assert.ok(adminStack.some((route) => route.path === '/admin/platform-invitations' && route.methods.post));
  assert.ok(adminStack.some((route) => route.path === '/admin/platform-invitations/:invitationId' && route.methods.delete));
});

test('invitation schema stores only support/auditor roles and redemption audits the role grant', async () => {
  const migration = await readFile(new URL('../src/docs/migrations/041_platform_staff_invitations.sql', import.meta.url), 'utf8');
  const enumCastFix = await readFile(new URL('../src/docs/migrations/042_platform_invitation_role_enum_cast.sql', import.meta.url), 'utf8');
  assert.match(migration, /check \(role in \('support', 'auditor'\)\)/);
  assert.match(migration, /create or replace function public\.redeem_platform_invitation/);
  assert.match(migration, /insert into public\.user_roles/);
  assert.match(migration, /insert into public\.audit_logs/);
  assert.match(migration, /grant execute on function public\.redeem_platform_invitation[\s\S]*?to service_role/);
  assert.match(enumCastFix, /role\s*=\s*p_role::public\.app_role/);
  assert.match(enumCastFix, /grant execute on function public\.create_platform_invitation[\s\S]*?to service_role/);
});

test('public invite preview is mounted before authenticated application routers', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const inviteIndex = app.indexOf("app.use('/api/v1', platformInvitationRoutes);");
  assert.ok(inviteIndex >= 0);
  for (const routerName of ['profileRoutes', 'siteRoutes', 'vendorRoutes', 'cartRoutes']) {
    assert.ok(inviteIndex < app.indexOf(`app.use('/api/v1', ${routerName});`));
  }
});
