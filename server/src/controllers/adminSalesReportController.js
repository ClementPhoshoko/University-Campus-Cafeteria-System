import { supabaseAdmin } from '../config/supabase.js';
import { ApiError, mapDbError, sendError, sendInternalError } from '../utils/errors.js';
import { respond } from '../utils/http.js';
import { resolveAdminReportRange } from '../utils/adminReportRange.js';

const db = () => supabaseAdmin;
export const resolveAdminSalesRange = resolveAdminReportRange;

export function handleAdminSalesReportError(res, error) {
  if (error instanceof ApiError) return sendError(res, error.status, error.code, error.message);
  const message = String(error?.message || '');
  if (message.includes('INVALID_ADMIN_SALES_RANGE')) {
    return sendError(res, 400, 'INVALID_REPORT_RANGE', 'Choose a valid sales report date range.');
  }
  if (message.includes('UNSUPPORTED_ADMIN_SALES_CURRENCY')) {
    return sendError(res, 409, 'UNSUPPORTED_REPORT_CURRENCY', 'Sales reporting currently supports ZAR orders only.');
  }
  if (message.includes('ADMIN_SALES_CURRENCY_MISMATCH')) {
    return sendError(res, 409, 'REPORT_CURRENCY_MISMATCH', 'Some payment currencies do not match their orders. Reconcile those records before reporting.');
  }
  if (error?.code) {
    const mapped = mapDbError(error);
    if (mapped) return sendError(res, mapped.status, mapped.code, mapped.message);
  }
  return sendInternalError(res, error);
}

export async function getAdminSalesReport(req, res) {
  try {
    const range = resolveAdminReportRange(req.query || {});
    const { data, error } = await db().rpc('get_admin_sales_report', {
      p_from_date: range.from,
      p_to_date: range.to,
    });
    if (error) throw error;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('Admin sales report returned an invalid response.');
    }

    return respond(req, res, {
      success: true,
      report: { ...data, range, currency: 'ZAR' },
    }, { cacheControl: 'private, no-store' });
  } catch (error) {
    return handleAdminSalesReportError(res, error);
  }
}
