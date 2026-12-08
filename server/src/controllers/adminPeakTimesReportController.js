import { supabaseAdmin } from '../config/supabase.js';
import { ApiError, mapDbError, sendError, sendInternalError } from '../utils/errors.js';
import { respond } from '../utils/http.js';
import { resolveAdminReportRange } from '../utils/adminReportRange.js';

const db = () => supabaseAdmin;

function isNonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0;
}

function isValidBucketArray(rows, length, validate) {
  return Array.isArray(rows)
    && rows.length === length
    && rows.every((row, index) => row
      && typeof row === 'object'
      && !Array.isArray(row)
      && validate(row, index));
}

export function isValidAdminPeakTimesReport(report) {
  return Boolean(
    report
    && typeof report === 'object'
    && !Array.isArray(report)
    && report.summary
    && typeof report.summary === 'object'
    && isNonNegativeInteger(report.summary.orders)
    && Number.isInteger(report.summary.days)
    && report.summary.days > 0
    && isValidBucketArray(
      report.byHour,
      24,
      (row, index) => row.hour === index && isNonNegativeInteger(row.orders),
    )
    && isValidBucketArray(
      report.byWeekday,
      7,
      (row, index) => row.weekday === index + 1
        && isNonNegativeInteger(row.orders)
        && Number.isInteger(row.days)
        && row.days > 0
        && Number.isFinite(row.averageOrders)
        && row.averageOrders >= 0,
    )
    && isValidBucketArray(
      report.heatmap,
      168,
      (row, index) => row.weekday === Math.floor(index / 24) + 1
        && row.hour === index % 24
        && isNonNegativeInteger(row.orders)
        && Number.isFinite(row.averageOrders)
        && row.averageOrders >= 0,
    )
  )
    && report.byHour.reduce((total, row) => total + row.orders, 0) === report.summary.orders
    && report.byWeekday.reduce((total, row) => total + row.orders, 0) === report.summary.orders
    && report.heatmap.reduce((total, row) => total + row.orders, 0) === report.summary.orders;
}

export function handleAdminPeakTimesReportError(res, error) {
  if (error instanceof ApiError) return sendError(res, error.status, error.code, error.message);
  const message = String(error?.message || '');
  if (message.includes('INVALID_ADMIN_PEAK_TIMES_RANGE')) {
    return sendError(res, 400, 'INVALID_REPORT_RANGE', 'Choose a valid peak-times report date range.');
  }
  if (error?.code) {
    const mapped = mapDbError(error);
    if (mapped) return sendError(res, mapped.status, mapped.code, mapped.message);
  }
  return sendInternalError(res, error);
}

export async function getAdminPeakTimesReport(req, res) {
  try {
    const range = resolveAdminReportRange(req.query || {});
    const { data, error } = await db().rpc('get_admin_peak_times_report', {
      p_from_date: range.from,
      p_to_date: range.to,
    });
    if (error) throw error;
    if (!isValidAdminPeakTimesReport(data)) {
      throw new Error('Admin peak-times report returned an invalid response.');
    }

    return respond(req, res, {
      success: true,
      report: { ...data, range },
    }, { cacheControl: 'private, no-store' });
  } catch (error) {
    return handleAdminPeakTimesReportError(res, error);
  }
}
