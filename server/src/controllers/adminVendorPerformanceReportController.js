import { supabaseAdmin } from '../config/supabase.js';
import { ApiError, mapDbError, sendError, sendInternalError } from '../utils/errors.js';
import { respond } from '../utils/http.js';
import { buildPagination } from '../utils/pagination.js';
import { resolveAdminReportRange } from '../utils/adminReportRange.js';

const db = () => supabaseAdmin;

function parsePositiveInteger(value, defaultValue, maximum, field) {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    throw new ApiError(400, 'INVALID_REPORT_PAGINATION', `${field} must be a positive integer.`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed > maximum) {
    throw new ApiError(400, 'INVALID_REPORT_PAGINATION', `${field} must not exceed ${maximum}.`);
  }
  return parsed;
}

export function resolveAdminVendorPerformancePagination(query = {}) {
  const page = parsePositiveInteger(query.page, 1, 100000, 'page');
  const limit = parsePositiveInteger(query.limit, 10, 50, 'limit');
  return { page, limit };
}

export function handleAdminVendorPerformanceReportError(res, error) {
  if (error instanceof ApiError) return sendError(res, error.status, error.code, error.message);
  const message = String(error?.message || '');
  if (message.includes('INVALID_ADMIN_VENDOR_PERFORMANCE_RANGE')) {
    return sendError(res, 400, 'INVALID_REPORT_RANGE', 'Choose a valid vendor performance report date range.');
  }
  if (message.includes('INVALID_ADMIN_VENDOR_PERFORMANCE_PAGINATION')) {
    return sendError(res, 400, 'INVALID_REPORT_PAGINATION', 'Choose a valid vendor report page and page size.');
  }
  if (error?.code) {
    const mapped = mapDbError(error);
    if (mapped) return sendError(res, mapped.status, mapped.code, mapped.message);
  }
  return sendInternalError(res, error);
}

export async function getAdminVendorPerformanceReport(req, res) {
  try {
    const range = resolveAdminReportRange(req.query || {});
    const { page, limit } = resolveAdminVendorPerformancePagination(req.query || {});
    const { data, error } = await db().rpc('get_admin_vendor_performance_report', {
      p_from_date: range.from,
      p_to_date: range.to,
      p_page: page,
      p_limit: limit,
    });
    if (error) throw error;
    if (!data || typeof data !== 'object' || Array.isArray(data)
      || !data.summary || typeof data.summary !== 'object' || Array.isArray(data.summary)
      || !Array.isArray(data.vendors) || !Array.isArray(data.topItems)
      || !Number.isInteger(data.totalVendors)) {
      throw new Error('Admin vendor performance report returned an invalid response.');
    }

    return respond(req, res, {
      success: true,
      report: { ...data, range },
      pagination: buildPagination(data.totalVendors, page, limit),
    }, { cacheControl: 'private, no-store' });
  } catch (error) {
    return handleAdminVendorPerformanceReportError(res, error);
  }
}
