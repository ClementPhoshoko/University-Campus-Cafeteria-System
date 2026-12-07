import { supabaseAdmin } from '../config/supabase.js';
import { ApiError, mapDbError, sendError, sendInternalError } from '../utils/errors.js';
import { respond } from '../utils/http.js';

const db = () => supabaseAdmin;
const TIMEZONE = 'Africa/Johannesburg';
const DAY_MS = 24 * 60 * 60 * 1000;

const REPORT_RANGES = {
  '7d': { label: 'Last 7 days', days: 7 },
  '30d': { label: 'Last 30 days', days: 30 },
  '90d': { label: 'Last 90 days', days: 90 },
  ytd: { label: 'Year to date' },
};

function localDate(value) {
  const parts = new Map(new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value).map(({ type, value: part }) => [type, part]));
  return `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}`;
}

function shiftDate(value, days) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setTime(date.getTime() + days * DAY_MS);
  return date.toISOString().slice(0, 10);
}

export function resolveAdminSalesRange(query = {}, now = new Date()) {
  const key = query.range === undefined ? '30d' : query.range;
  if (typeof key !== 'string' || !Object.prototype.hasOwnProperty.call(REPORT_RANGES, key)) {
    throw new ApiError(400, 'INVALID_REPORT_RANGE', 'Choose 7 days, 30 days, 90 days, or year to date.');
  }
  const config = REPORT_RANGES[key];

  const today = localDate(now);
  const from = key === 'ytd'
    ? `${today.slice(0, 4)}-01-01`
    : shiftDate(today, 1 - config.days);
  return {
    key,
    label: config.label,
    from,
    to: shiftDate(today, 1),
    timezone: TIMEZONE,
  };
}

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
    const range = resolveAdminSalesRange(req.query || {});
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
