import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { calculateTaxAmount, selectApplicableTaxRate } from '../src/utils/taxCalculator.js';

test('vendor tax rate overrides legacy campus and platform rates and only effective rules are selected', () => {
  const now = new Date('2026-12-05T10:00:00Z');
  const rules = [
    { id: '1', site_id: null, rate: 10, active_from: '2026-01-01T00:00:00Z' },
    { id: '2', site_id: 'campus-a', rate: 12, active_from: '2026-01-01T00:00:00Z' },
    { id: '3', site_id: null, vendor_id: 'vendor-a', rate: 15, active_from: '2026-01-01T00:00:00Z' },
    { id: '4', site_id: 'campus-a', rate: 13, active_from: '2027-01-01T00:00:00Z' },
    { id: '5', site_id: 'campus-a', rate: 14, active_from: '2026-01-01T00:00:00Z', active_until: '2026-12-01T00:00:00Z' },
  ];
  assert.equal(selectApplicableTaxRate(rules, { siteId: 'campus-a', vendorId: 'vendor-a', now })?.rate, 15);
  assert.equal(selectApplicableTaxRate(rules, { siteId: 'campus-a', vendorId: 'vendor-b', now })?.rate, 12);
  assert.equal(selectApplicableTaxRate(rules, { siteId: 'campus-a', now })?.rate, 12);
  assert.equal(selectApplicableTaxRate(rules, { siteId: 'campus-b', vendorId: 'vendor-b', now })?.rate, 10);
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

test('vendor-wide configuration overrides legacy campus fallback in checkout and quote flows', async () => {
  const [migration, tax, fee, settings, cart, order, corporate] = await Promise.all([
    readFile(new URL('../src/docs/migrations/050_vendor_configuration_scope.sql', import.meta.url), 'utf8'),
    readFile(new URL('../src/utils/taxCalculator.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/utils/feeCalculator.js', import.meta.url), 'utf8'),
    readFile(new URL('../../client/src/features/admin/AdminSettingsPage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/controllers/cartController.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/controllers/orderController.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/controllers/corporateController.js', import.meta.url), 'utf8'),
  ]);
  assert.match(migration, /add column if not exists vendor_id uuid references public\.vendors/);
  assert.match(migration, /order by \(vendor_id is not null\) desc, \(site_id is not null\) desc/);
  assert.match(migration, /p_rule_id is null and v_scope in \('site', 'vendor_location'\)/);
  assert.match(tax, /rate\.vendor_id === vendorId/);
  assert.match(fee, /rule\.scope === 'vendor'/);
  assert.match(settings, /One vendor · all locations/);
  assert.match(cart, /vendorId: cart\.vendor_id/);
  assert.match(order, /calculateTax\(subtotal, \{ siteId: location\.site_id, vendorId \}\)/);
  assert.match(corporate, /vendorId: value\.vendorId/);
});
