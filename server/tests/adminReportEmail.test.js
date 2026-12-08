import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import adminRoutes from '../src/routes/adminRoutes.js';
import { validateAdminReportEmailPayload } from '../src/controllers/adminReportEmailController.js';
import adminReportEmail from '../src/services/email/templates/adminReport.js';

const pdfBase64 = Buffer.from('%PDF-1.7\n%%EOF').toString('base64');

test('report email endpoint is registered under the Admin-only router with rate limiting', async () => {
  const routes = adminRoutes.stack
    .filter((layer) => layer.route)
    .map((layer) => ({ path: layer.route.path, methods: layer.route.methods }));
  const routeSource = await readFile(new URL('../src/routes/adminRoutes.js', import.meta.url), 'utf8');

  assert.ok(routes.some((route) => route.path === '/admin/reports/email' && route.methods.post));
  assert.match(routeSource, /adminRouter\.use\('\/admin', authenticate, requireRole\('admin'\)\)/);
  assert.match(routeSource, /keyPrefix: 'admin-report-email:'/);
});

test('report email payload accepts supported report, range and PDF attachment', () => {
  const validated = validateAdminReportEmailPayload({
    recipient: '  reports@example.com  ',
    type: 'sales',
    range: '30d',
    pdfBase64,
  });

  assert.equal(validated.recipient, 'reports@example.com');
  assert.equal(validated.reportType, 'sales');
  assert.equal(validated.range, '30d');
  assert.equal(validated.pdf.subarray(0, 5).toString('ascii'), '%PDF-');

  const corporate = validateAdminReportEmailPayload({
    recipient: 'reports@example.com',
    type: 'corporate',
    pdfBase64,
  });
  assert.equal(corporate.range, undefined);
});

test('Admin report email reuses the branded email shell and system slogan', () => {
  const html = adminReportEmail({ type: 'sales', range: '30d' });

  assert.match(html, /main_logo\.png/);
  assert.match(html, /merchant<span style="color:#0A8CFF;">munchies<\/span>/);
  assert.match(html, /Good food &bull; Less queue &bull; More you/);
  assert.match(html, /Sales report/);
  assert.match(html, /Last 30 days/);
});

test('report email validation rejects unsupported tabs, ranges, recipients and attachments', () => {
  const valid = { recipient: 'reports@example.com', type: 'sales', range: '30d', pdfBase64 };
  const invalidPayloads = [
    { ...valid, recipient: 'not-an-email' },
    { ...valid, type: 'demand' },
    { ...valid, type: '__proto__' },
    { ...valid, range: ['30d'] },
    { ...valid, range: 'all' },
    { ...valid, pdfBase64: 'not-base64' },
    { ...valid, pdfBase64: Buffer.from('not a pdf').toString('base64') },
    { ...valid, pdfBase64: Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64') },
    { ...valid, type: 'corporate', range: '30d' },
  ];

  for (const payload of invalidPayloads) {
    assert.throws(
      () => validateAdminReportEmailPayload(payload),
      (error) => error.status === 400,
    );
  }
});

test('OpenAPI documents the Admin report email attachment endpoint', async () => {
  const openapi = await readFile(new URL('../src/docs/openapi.yaml', import.meta.url), 'utf8');
  assert.match(openapi, /'\/admin\/reports\/email':[\s\S]*?pdfBase64:[\s\S]*?maximum decoded size is 5 MiB/i);
});
