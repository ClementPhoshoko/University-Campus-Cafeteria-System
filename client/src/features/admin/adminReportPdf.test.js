import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createAdminReportPdf } from './adminReportPdf.js';

const RANGE = { label: 'Last 7 days' };
const LOGO_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWPg6vn/H4QZYAwAVj4KUa+94VwAAAAASUVORK5CYII=';

const REPORTS = [
  {
    type: 'sales',
    report: {
      range: RANGE,
      summary: { orders: 2, paidOrders: 2, netCollected: 100, captured: 110, refunded: 10, avgPaidOrder: 50 },
      dailyTrend: [{ date: '2026-12-01', netCollected: 100, orders: 2, paidOrders: 2 }],
      byPaymentMethod: [{ method: 'bank_card', captured: 110, orders: 2, percent: 100 }],
      bySite: [{ name: 'Main site', netCollected: 100, orders: 2, share: 100 }],
    },
  },
  {
    type: 'vendors',
    report: {
      range: RANGE,
      summary: { orders: 2, vendorCount: 1, completedOrders: 1, completionRate: 50, averagePrepMinutes: 12, averageRating: 4.5 },
      vendors: [{
        rank: 1, name: 'Cafe', orders: 2, completedOrders: 1, completionRate: 50,
        cancelledOrders: 0, cancellationRate: 0, rejectedOrders: 1, rejectionRate: 50,
        refundedOrders: 0, averagePrepMinutes: 12, averageRating: 4.5,
      }],
      topItems: [{ name: 'Coffee', vendor: 'Cafe', orders: 2, units: 3 }],
    },
  },
  {
    type: 'peak',
    report: {
      range: RANGE,
      summary: { orders: 1, days: 7 },
      byHour: Array.from({ length: 24 }, (_, hour) => ({ hour, orders: hour === 9 ? 1 : 0 })),
      byWeekday: Array.from({ length: 7 }, (_, index) => ({
        weekday: index + 1,
        orders: index === 0 ? 1 : 0,
        averageOrders: index === 0 ? 1 : 0,
      })),
      heatmap: Array.from({ length: 168 }, (_, index) => ({
        weekday: Math.floor(index / 24) + 1,
        hour: index % 24,
        orders: index === 9 ? 1 : 0,
        averageOrders: index === 9 ? 1 : 0,
      })),
    },
  },
  {
    type: 'corporate',
    report: {
      summary: { orders: 1, revenue: 80, avgOrder: 80, growth: 'new' },
      byCostCentre: [{ code: 'CC01', name: 'Facilities', orders: 1, revenue: 80 }],
      byVendor: [{ vendor: 'Cafe', orders: 1, revenue: 80 }],
      upcoming: [{ event: 'Meeting', when: '2026-12-10T09:00:00Z', attendees: 8, vendor: 'Cafe', costCentre: 'CC01' }],
    },
  },
];

test('live Admin report types generate valid downloadable PDF attachments', () => {
  for (const { type, report } of REPORTS) {
    const pdf = createAdminReportPdf({ type, range: '7d', report, logoDataUrl: LOGO_DATA_URL });
    const decoded = Buffer.from(pdf.base64, 'base64');
    const pdfText = decoded.toString('latin1');

    assert.equal(pdf.blob.type, 'application/pdf');
    assert.match(pdf.fileName, new RegExp(`-${type}-report-\\d{4}-\\d{2}-\\d{2}\\.pdf$`));
    assert.equal(decoded.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(decoded.length > 1000);
    assert.ok(pdfText.includes('Merchant Munchies'));
    assert.ok(pdfText.includes('INTERNAL ADMIN REPORT'));
    if (type === 'peak') {
      assert.ok((pdfText.match(/INTERNAL ADMIN REPORT/g) || []).length > 1);
    }
  }
});

test('unavailable or malformed report data cannot produce a PDF', () => {
  assert.throws(() => createAdminReportPdf({ type: 'demand', report: {} }), /not available/);
  assert.throws(() => createAdminReportPdf({ type: 'sales', report: null }), /valid report/);
  assert.throws(() => createAdminReportPdf({ type: 'sales', report: REPORTS[0].report }), /logo could not be prepared/);
});

test('Admin Reports connects PDF download and send-now email actions for available tabs', async () => {
  const source = await readFile(new URL('./AdminReportsPage.jsx', import.meta.url), 'utf8');
  const pdfSource = await readFile(new URL('./adminReportPdf.js', import.meta.url), 'utf8');

  assert.match(source, /onClick=\{exportActiveReportPdf\}/);
  assert.match(source, /onClick=\{openEmailDialog\}/);
  assert.match(source, /onSubmit=\{emailActiveReport\}/);
  assert.match(source, /emailAdminReport\(\{/);
  assert.match(source, /disabled=\{tab === 'demand' \|\| !session\?\.access_token/);
  assert.match(source, /Download PDF/);
  assert.match(source, /Email report/);
  assert.match(source, /loadAdminReportLogo\(\)/);
  assert.match(pdfSource, /Good Food • Less Queue • More You/);
  assert.match(pdfSource, /INTERNAL ADMIN REPORT/);
  assert.match(pdfSource, /doc\.addImage\(logoDataUrl, 'PNG'/);
});
