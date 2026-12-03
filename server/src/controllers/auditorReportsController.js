import { supabaseAdmin } from '../config/supabase.js';
import { ApiError, sendError, sendInternalError } from '../utils/errors.js';
import { respond, CACHE } from '../utils/http.js';
import { recordAuditExport } from '../utils/auditExport.js';
import { resolveReportRange } from './vendorReportsController.js';

export const AUDITOR_REPORT_TYPES = ['orders', 'vendors', 'demand', 'peaks'];

function csvCell(value) {
  let text = value == null ? '' : String(value);
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function csvDocument(headers, rows) {
  return `\uFEFF${[headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export function buildAuditorReportCsv(type, report) {
  if (type === 'orders') {
    const summary = report.orderSummary || {};
    const summaryMetrics = ['total', 'completed', 'cancelled', 'rejected', 'completionRate'];
    const rows = [
      ...summaryMetrics
        .filter((metric) => Object.hasOwn(summary, metric))
        .map((metric) => ['Summary', metric, summary[metric]]),
      ...(report.orderStatuses || []).map((row) => ['Status', row.status, row.count]),
      ...(report.ordersByDay || []).map((row) => ['Daily orders', row.date, row.orders]),
    ];
    return csvDocument(['Section', 'Metric', 'Value'], rows);
  }
  if (type === 'vendors') {
    return csvDocument(
      ['Vendor', 'Orders', 'Completed', 'Cancelled', 'Rejected', 'Completion rate (%)', 'Average prep (minutes)', 'Average rating', 'Rating count'],
      (report.vendorPerformance || []).map((row) => [
        row.vendor, row.orders, row.completed, row.cancelled, row.rejected, row.completionRate,
        row.averagePrepMinutes, row.averageRating, row.ratingCount,
      ]),
    );
  }
  if (type === 'demand') {
    return csvDocument(
      ['Menu item', 'Planned', 'Ordered', 'Produced', 'Unsold', 'Wasted', 'Waste rate (%)'],
      (report.demandWastage || []).map((row) => [
        row.item, row.planned, row.ordered, row.produced, row.unsold, row.wasted, row.wasteRate,
      ]),
    );
  }
  if (type === 'peaks') {
    return csvDocument(
      ['Period', 'Hour / weekday', 'Orders'],
      [
        ...(report.peakByHour || []).map((row) => ['Hour', `${String(row.hour).padStart(2, '0')}:00`, row.orders]),
        ...(report.peakByWeekday || []).map((row) => ['Weekday', row.weekday, row.orders]),
      ],
    );
  }
  throw new ApiError(400, 'INVALID_REPORT_TYPE', 'Choose a supported operational report.');
}

function sendReportError(res, error) {
  if (error instanceof ApiError) return sendError(res, error.status, error.code, error.message);
  return sendInternalError(res, error);
}

async function loadReport(query) {
  const range = resolveReportRange(query);
  if (!supabaseAdmin) throw new Error('Report data service is unavailable.');
  const { data, error } = await supabaseAdmin.rpc('get_auditor_operational_report', {
    p_from: range.from,
    p_to: range.to,
  });
  if (error) throw error;
  if (!data || typeof data !== 'object') throw new Error('The operational report returned an invalid response.');
  return { range, report: data };
}

export async function getAuditorOperationalReport(req, res) {
  try {
    const result = await loadReport(req.query);
    return respond(req, res, { success: true, ...result }, { cacheControl: CACHE.adminOps });
  } catch (error) {
    return sendReportError(res, error);
  }
}

export async function exportAuditorOperationalReport(req, res) {
  try {
    const type = String(req.query.report || '');
    if (!AUDITOR_REPORT_TYPES.includes(type)) {
      return sendError(res, 400, 'INVALID_REPORT_TYPE', 'Choose a supported operational report.');
    }

    const { range, report } = await loadReport(req.query);
    const csv = buildAuditorReportCsv(type, report);
    await recordAuditExport(req, {
      tableName: 'public.auditor_reports',
      recordKey: type,
      reason: `Auditor operational report export (${range.key})`,
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="auditor-${type}-${range.key}-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).send(csv);
  } catch (error) {
    return sendReportError(res, error);
  }
}
