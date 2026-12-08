import { sendEmail } from '../services/email/sendEmail.js';
import adminReportEmail from '../services/email/templates/adminReport.js';
import { recordAuditExport } from '../utils/auditExport.js';
import { ApiError, sendError, sendInternalError } from '../utils/errors.js';
import { respond } from '../utils/http.js';

const REPORTS = {
  sales: { title: 'Sales', ranges: true },
  vendors: { title: 'Vendor performance', ranges: true },
  peak: { title: 'Peak Times', ranges: true },
  corporate: { title: 'Corporate catering', ranges: false },
};

const RANGE_LABELS = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  ytd: 'Year to date',
};

const MAX_PDF_BYTES = 5 * 1024 * 1024;
const MAX_PDF_BASE64_LENGTH = Math.floor(MAX_PDF_BYTES / 3) * 4
  + (MAX_PDF_BYTES % 3 ? MAX_PDF_BYTES % 3 + 1 : 0);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateAdminReportEmailPayload(body = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Enter a valid report email request.');
  }

  const recipient = typeof body.recipient === 'string' ? body.recipient.trim() : '';
  if (recipient.length > 254 || !EMAIL_PATTERN.test(recipient)) {
    throw new ApiError(400, 'INVALID_RECIPIENT', 'Enter a valid recipient email address.');
  }

  const reportType = body.type;
  if (typeof reportType !== 'string' || !Object.prototype.hasOwnProperty.call(REPORTS, reportType)) {
    throw new ApiError(400, 'INVALID_REPORT_TYPE', 'Choose a supported report.');
  }
  const report = REPORTS[reportType];

  const range = body.range;
  if ((report.ranges && (typeof range !== 'string'
    || !Object.prototype.hasOwnProperty.call(RANGE_LABELS, range)))
    || (!report.ranges && range !== undefined && range !== null && range !== '')) {
    throw new ApiError(400, 'INVALID_REPORT_RANGE', 'Choose a valid report date range.');
  }

  const pdfBase64 = body.pdfBase64;
  if (typeof pdfBase64 !== 'string'
    || pdfBase64.length === 0
    || pdfBase64.length > MAX_PDF_BASE64_LENGTH) {
    throw new ApiError(400, 'INVALID_REPORT_ATTACHMENT', 'The report PDF is invalid or too large.');
  }

  const pdf = Buffer.from(pdfBase64, 'base64');
  if (pdf.length === 0
    || pdf.length > MAX_PDF_BYTES
    || pdf.toString('base64') !== pdfBase64
    || pdf.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new ApiError(400, 'INVALID_REPORT_ATTACHMENT', 'The report PDF is invalid or too large.');
  }

  return { recipient, reportType, range, pdf };
}

export async function emailAdminReport(req, res) {
  try {
    const { recipient, reportType, range, pdf } = validateAdminReportEmailPayload(req.body);
    const report = REPORTS[reportType];
    const period = report.ranges ? RANGE_LABELS[range] : 'all available corporate data';
    const today = new Date().toISOString().slice(0, 10);
    const fileName = `merchant-munchies-${reportType}-report-${today}.pdf`;

    await recordAuditExport(req, {
      tableName: 'public.admin_reports',
      recordKey: `${reportType}:${range || 'all'}`,
      reason: `Admin report emailed to ${recipient}`,
    });

    await sendEmail({
      to: recipient,
      subject: `Merchant Munchies ${report.title} report - ${period}`,
      html: adminReportEmail({ type: reportType, range }),
      attachments: [{ filename: fileName, content: pdf }],
    });

    return respond(req, res, { success: true, message: 'Report emailed successfully.' });
  } catch (error) {
    if (error instanceof ApiError) return sendError(res, error.status, error.code, error.message);
    return sendInternalError(res, error);
  }
}
