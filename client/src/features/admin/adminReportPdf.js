import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

const REPORT_TITLES = {
  sales: 'Sales report',
  vendors: 'Vendor performance report',
  peak: 'Peak times report',
  corporate: 'Corporate catering report',
};

const RANGE_LABELS = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  ytd: 'Year to date',
};

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const money = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' });
const quantity = new Intl.NumberFormat('en-ZA');

function formatMoney(value) {
  return money.format(Number(value) || 0);
}

function formatNumber(value) {
  return quantity.format(Number(value) || 0);
}

function formatPercent(value) {
  return `${Number(value || 0).toFixed(1)}%`;
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('en-ZA', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Johannesburg',
  }).format(date);
}

function emptyRow(columnCount) {
  return ['No data for this period', ...Array(Math.max(0, columnCount - 1)).fill('')];
}

function reportSections(type, report) {
  switch (type) {
    case 'sales':
      return [
        {
          title: 'Summary',
          columns: ['Metric', 'Value'],
          rows: [
            ['Orders placed', formatNumber(report.summary.orders)],
            ['Paid orders', formatNumber(report.summary.paidOrders)],
            ['Net collected', formatMoney(report.summary.netCollected)],
            ['Captured', formatMoney(report.summary.captured)],
            ['Refunded', formatMoney(report.summary.refunded)],
            ['Average paid order', formatMoney(report.summary.avgPaidOrder)],
          ],
        },
        {
          title: 'Daily trend',
          columns: ['Date', 'Net collected', 'Orders', 'Paid orders'],
          rows: report.dailyTrend.map((row) => [
            formatDate(row.date),
            formatMoney(row.netCollected),
            formatNumber(row.orders),
            formatNumber(row.paidOrders),
          ]),
        },
        {
          title: 'Captured by payment method',
          columns: ['Payment method', 'Captured', 'Orders', 'Share'],
          rows: report.byPaymentMethod.map((row) => [
            String(row.method || 'Other').replaceAll('_', ' '),
            formatMoney(row.captured),
            formatNumber(row.orders),
            formatPercent(row.percent),
          ]),
        },
        {
          title: 'Net collected by site',
          columns: ['Site', 'Net collected', 'Orders', 'Share'],
          rows: report.bySite.map((row) => [
            row.name || 'Unknown site',
            formatMoney(row.netCollected),
            formatNumber(row.orders),
            formatPercent(row.share),
          ]),
        },
      ];
    case 'vendors':
      return [
        {
          title: 'Summary',
          columns: ['Metric', 'Value'],
          rows: [
            ['Orders in scope', formatNumber(report.summary.orders)],
            ['Vendors', formatNumber(report.summary.vendorCount)],
            ['Completed orders', formatNumber(report.summary.completedOrders)],
            ['Completion rate', formatPercent(report.summary.completionRate)],
            ['Average prep time', report.summary.averagePrepMinutes == null ? '—' : `${report.summary.averagePrepMinutes} min`],
            ['Average rating', report.summary.averageRating == null ? '—' : `${report.summary.averageRating} / 5`],
          ],
        },
        {
          title: 'Vendor rankings',
          columns: ['Rank', 'Vendor', 'Orders', 'Completed', 'Cancelled', 'Rejected', 'Refunded orders', 'Avg prep (min)', 'Rating'],
          rows: report.vendors.map((row) => [
            formatNumber(row.rank),
            row.name || 'Unknown vendor',
            formatNumber(row.orders),
            `${formatNumber(row.completedOrders)} (${formatPercent(row.completionRate)})`,
            `${formatNumber(row.cancelledOrders)} (${formatPercent(row.cancellationRate)})`,
            `${formatNumber(row.rejectedOrders)} (${formatPercent(row.rejectionRate)})`,
            formatNumber(row.refundedOrders),
            row.averagePrepMinutes == null ? '—' : Number(row.averagePrepMinutes).toFixed(1),
            row.averageRating == null ? '—' : `${Number(row.averageRating).toFixed(1)} / 5`,
          ]),
        },
        {
          title: 'Most ordered items',
          columns: ['Item', 'Vendor', 'Orders', 'Units'],
          rows: report.topItems.map((row) => [
            row.name || 'Unknown item',
            row.vendor || 'Unknown vendor',
            formatNumber(row.orders),
            formatNumber(row.units),
          ]),
        },
      ];
    case 'peak':
      return [
        {
          title: 'Summary',
          columns: ['Metric', 'Value'],
          rows: [
            ['Orders in range', formatNumber(report.summary.orders)],
            ['Days in range', formatNumber(report.summary.days)],
          ],
        },
        {
          title: 'Orders by weekday',
          columns: ['Weekday', 'Orders', 'Average per weekday'],
          rows: report.byWeekday.map((row) => [
            WEEKDAYS[row.weekday - 1] || `Weekday ${row.weekday}`,
            formatNumber(row.orders),
            Number(row.averageOrders || 0).toFixed(2),
          ]),
        },
        {
          title: 'Orders by hour',
          columns: ['Hour', 'Orders', 'Average per day'],
          rows: report.byHour.map((row) => [
            `${String(row.hour).padStart(2, '0')}:00`,
            formatNumber(row.orders),
            (Number(row.orders || 0) / report.summary.days).toFixed(2),
          ]),
        },
        {
          title: 'Weekday and hour heatmap',
          columns: ['Weekday', 'Hour', 'Orders', 'Average per weekday/hour'],
          rows: report.heatmap.map((row) => [
            WEEKDAYS[row.weekday - 1] || `Weekday ${row.weekday}`,
            `${String(row.hour).padStart(2, '0')}:00`,
            formatNumber(row.orders),
            Number(row.averageOrders || 0).toFixed(2),
          ]),
        },
      ];
    case 'corporate':
      return [
        {
          title: 'Summary',
          columns: ['Metric', 'Value'],
          rows: [
            ['Orders', formatNumber(report.summary.orders)],
            ['Revenue', formatMoney(report.summary.revenue)],
            ['Average order', formatMoney(report.summary.avgOrder)],
            ['Month-over-month growth', report.summary.growth || '0%'],
          ],
        },
        {
          title: 'Top business units',
          columns: ['Cost centre', 'Department', 'Orders', 'Revenue', 'Share'],
          rows: report.byCostCentre.map((row) => [
            row.code || '—',
            row.name || 'Unassigned',
            formatNumber(row.orders),
            formatMoney(row.revenue),
            formatPercent(report.summary.revenue
              ? (Number(row.revenue || 0) / Number(report.summary.revenue)) * 100
              : 0),
          ]),
        },
        {
          title: 'Revenue by vendor',
          columns: ['Vendor', 'Orders', 'Revenue'],
          rows: report.byVendor.map((row) => [
            row.vendor || 'Unknown vendor',
            formatNumber(row.orders),
            formatMoney(row.revenue),
          ]),
        },
        {
          title: 'Upcoming corporate events',
          columns: ['Event', 'Delivery', 'Attendees', 'Vendor', 'Cost centre'],
          rows: report.upcoming.map((row) => [
            row.event || 'Unnamed event',
            formatDate(row.when),
            formatNumber(row.attendees),
            row.vendor || 'Unknown vendor',
            row.costCentre || '—',
          ]),
        },
      ];
    default:
      throw new Error('PDF export is not available for this report.');
  }
}

function toBase64(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function drawReportHeader(doc, { logoDataUrl, title, rangeLabel, generatedAt }) {
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.addImage(logoDataUrl, 'PNG', 12, 8, 20, 17);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(20, 42, 64);
  doc.text('Merchant Munchies', 36, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(90, 105, 120);
  doc.text('Good Food • Less Queue • More You', 36, 22);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(10, 140, 255);
  doc.text('INTERNAL ADMIN REPORT', pageWidth - 12, 10, { align: 'right' });
  doc.setFontSize(11);
  doc.setTextColor(20, 42, 64);
  doc.text(title, pageWidth - 12, 17, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(90, 105, 120);
  doc.text(rangeLabel, pageWidth - 12, 23, { align: 'right' });
  doc.text(`Generated ${generatedAt} SAST`, pageWidth - 12, 29, { align: 'right' });
  doc.setDrawColor(220, 229, 236);
  doc.line(12, 34, pageWidth - 12, 34);
}

export function createAdminReportPdf({ type, range, report, logoDataUrl }) {
  if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(REPORT_TITLES, type)) {
    throw new Error('PDF export is not available for this report.');
  }
  if (!report || typeof report !== 'object') {
    throw new Error('A valid report is required for PDF export.');
  }
  if (typeof logoDataUrl !== 'string' || !logoDataUrl.startsWith('data:image/png;base64,')) {
    throw new Error('The report logo could not be prepared for PDF export.');
  }

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const generatedAt = new Intl.DateTimeFormat('en-ZA', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Johannesburg',
  }).format(new Date());
  const rangeLabel = type === 'corporate'
    ? 'All available corporate data'
    : report.range?.label || RANGE_LABELS[range] || 'Selected date range';

  doc.setProperties({ title: REPORT_TITLES[type], subject: rangeLabel, creator: 'Merchant Munchies Admin' });
  const header = { logoDataUrl, title: REPORT_TITLES[type], rangeLabel, generatedAt };
  drawReportHeader(doc, header);

  let startY = 42;
  const sections = reportSections(type, report);
  for (const section of sections) {
    if (startY + 18 > pageHeight - 12) {
      doc.addPage();
      startY = 42;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(20, 42, 64);
    doc.text(section.title, 12, startY);
    autoTable(doc, {
      head: [section.columns],
      body: section.rows.length ? section.rows : [emptyRow(section.columns.length)],
      startY: startY + 3,
      margin: { top: 42, left: 12, right: 12, bottom: 15 },
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 7, cellPadding: 1.8, overflow: 'linebreak' },
      headStyles: { fillColor: [18, 52, 78], textColor: [248, 250, 252], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [243, 248, 252] },
      rowPageBreak: 'avoid',
      didDrawPage: () => {
        if (doc.internal.getCurrentPageInfo().pageNumber > 1) {
          drawReportHeader(doc, header);
        }
      },
    });
    startY = doc.lastAutoTable.finalY + 8;
  }

  const pageCount = doc.internal.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(110, 120, 130);
    doc.text(`Page ${page} of ${pageCount}`, pageWidth - 12, pageHeight - 7, { align: 'right' });
  }

  const arrayBuffer = doc.output('arraybuffer');
  const fileDate = new Date().toISOString().slice(0, 10);
  return {
    blob: new Blob([arrayBuffer], { type: 'application/pdf' }),
    base64: toBase64(arrayBuffer),
    fileName: `merchant-munchies-${type}-report-${fileDate}.pdf`,
  };
}

export function downloadAdminReportPdf(pdf) {
  const objectUrl = URL.createObjectURL(pdf.blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = pdf.fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
