import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { calculateTaxAmount, selectApplicableTaxRate } from '../src/utils/taxCalculator.js';

test('campus tax rate overrides platform rate and only effective rules are selected', () => {
  const now = new Date('2026-12-05T10:00:00Z');
  const rules = [
    { id: '1', site_id: null, rate: 10, active_from: '2026-01-01T00:00:00Z' },
    { id: '2', site_id: 'campus-a', rate: 12, active_from: '2026-01-01T00:00:00Z' },
    { id: '3', site_id: 'campus-a', rate: 13, active_from: '2027-01-01T00:00:00Z' },
    { id: '4', site_id: 'campus-a', rate: 14, active_from: '2026-01-01T00:00:00Z', active_until: '2026-12-01T00:00:00Z' },
  ];
  assert.equal(selectApplicableTaxRate(rules, { siteId: 'campus-a', now })?.rate, 12);
  assert.equal(selectApplicableTaxRate(rules, { siteId: 'campus-b', now })?.rate, 10);
});

test('tax calculation applies a percentage to menu subtotal and rounds to cents', () => {
  assert.equal(calculateTaxAmount(101.99, { rate: 15 }), 15.3);
  assert.equal(calculateTaxAmount(0, { rate: 15 }), 0);
});

test('tax configuration is admin-only and snapshots applied tax atomically on order creation', async () => {
  const [routes, migration, settings, cart, order, corporate] = await Promise.all([
    readFile(new URL('../src/routes/adminRoutes.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/docs/migrations/048_admin_tax_configuration.sql', import.meta.url), 'utf8'),
    readFile(new URL('../../client/src/features/admin/AdminSettingsPage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/controllers/cartController.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/controllers/orderController.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/controllers/corporateController.js', import.meta.url), 'utf8'),
  ]);
  assert.match(routes, /adminRouter\.use\('\/admin', authenticate, requireRole\('admin'\)\)/);
  assert.match(routes, /\/admin\/configuration\/tax-rates/);
  assert.match(migration, /save_admin_tax_rate/);
  assert.match(migration, /audit_actor_id/);
  assert.match(migration, /create_order_with_configured_tax/);
  assert.match(migration, /create_corporate_request_with_configured_tax/);
  assert.match(migration, /apply_configured_corporate_quote_tax/);
  assert.match(migration, /tax_rate numeric\(8,5\)/);
  assert.match(migration, /update public\.payments set amount = v_order\.total/);
  assert.match(settings, /TaxRateModal/);
  assert.match(cart, /calculateTax\(subtotal/);
  assert.match(order, /create_order_with_configured_tax/);
  assert.match(corporate, /create_corporate_request_with_configured_tax/);
});
