import { supabaseAdmin } from '../config/supabase.js';
import { ApiError, mapDbError, sendError, sendInternalError } from '../utils/errors.js';
import { respond } from '../utils/http.js';
import { resolveAdminReportRange } from '../utils/adminReportRange.js';

const db = () => supabaseAdmin;

function isNonNegativeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function parseFailedPaymentLimit(query = {}) {
  const value = query.limit;
  if (value === undefined) return 4;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    throw new ApiError(400, 'INVALID_DASHBOARD_LIMIT', 'limit must be a positive integer.');
  }
  const limit = Number(value);
  if (!Number.isSafeInteger(limit) || limit > 10) {
    throw new ApiError(400, 'INVALID_DASHBOARD_LIMIT', 'limit must not exceed 10.');
  }
  return limit;
}

function handleDashboardError(res, error) {
  if (error instanceof ApiError) return sendError(res, error.status, error.code, error.message);
  const message = String(error?.message || '');
  if (message.includes('INVALID_ADMIN_DASHBOARD_STATUS_RANGE')) {
    return sendError(res, 400, 'INVALID_REPORT_RANGE', 'Choose a valid dashboard date range.');
  }
  if (error?.code) {
    const mapped = mapDbError(error);
    if (mapped) return sendError(res, mapped.status, mapped.code, mapped.message);
  }
  return sendInternalError(res, error);
}

export async function getAdminDashboardOrderStatus(req, res) {
  try {
    const range = resolveAdminReportRange(req.query || {});
    const { data, error } = await db().rpc('get_admin_dashboard_order_status', {
      p_from_date: range.from,
      p_to_date: range.to,
    });
    if (error) throw error;
    if (!data || typeof data !== 'object' || Array.isArray(data)
      || !isNonNegativeInteger(data.totalOrders)
      || !Array.isArray(data.buckets)
      || data.buckets.some((bucket) => !bucket
        || typeof bucket.key !== 'string'
        || typeof bucket.label !== 'string'
        || !isNonNegativeInteger(bucket.value))) {
      throw new Error('Admin dashboard order-status report returned an invalid response.');
    }

    return respond(req, res, {
      success: true,
      report: { ...data, range },
    }, { cacheControl: 'private, no-store' });
  } catch (error) {
    return handleDashboardError(res, error);
  }
}

export async function getAdminDashboardFailedPayments(req, res) {
  try {
    const range = resolveAdminReportRange(req.query || {});
    const limit = parseFailedPaymentLimit(req.query || {});
    const from = new Date(`${range.from}T00:00:00+02:00`).toISOString();
    const to = new Date(`${range.to}T00:00:00+02:00`).toISOString();
    const { data: paymentRows, error, count } = await db()
      .from('payments')
      .select('id, order_id, amount, currency, failure_code, failure_message, updated_at, orders!inner(id, order_type, order_number, order_reference, vendor_id)', { count: 'exact' })
      .eq('status', 'failed')
      .eq('orders.order_type', 'personal')
      .gte('updated_at', from)
      .lt('updated_at', to)
      .order('updated_at', { ascending: false })
      .range(0, limit - 1);
    if (error) throw error;

    const ordersById = new Map((paymentRows || []).map((payment) => [payment.order_id, payment.orders]));
    const vendorIds = [...new Set([...ordersById.values()].map((order) => order?.vendor_id).filter(Boolean))];
    const { data: vendorRows, error: vendorsError } = vendorIds.length
      ? await db().from('vendors').select('id, name').in('id', vendorIds)
      : { data: [], error: null };
    if (vendorsError) throw vendorsError;

    const vendorsById = new Map((vendorRows || []).map((vendor) => [vendor.id, vendor]));
    const payments = (paymentRows || []).map((payment) => {
      const order = ordersById.get(payment.order_id);
      const vendor = order ? vendorsById.get(order.vendor_id) : null;
      const failureReason = String(payment.failure_message || payment.failure_code || 'Payment failed')
        .trim()
        .slice(0, 160);
      return {
        id: payment.id,
        orderId: payment.order_id,
        orderReference: order?.order_reference || (order?.order_number ? String(order.order_number) : '—'),
        vendorName: vendor?.name || 'Unknown vendor',
        amount: payment.amount,
        currency: payment.currency,
        failureReason: failureReason || 'Payment failed',
        failedAt: payment.updated_at,
      };
    });

    return respond(req, res, {
      success: true,
      report: {
        range,
        totalFailedPayments: count || 0,
        payments,
      },
    }, { cacheControl: 'private, no-store' });
  } catch (error) {
    return handleDashboardError(res, error);
  }
}

export { parseFailedPaymentLimit };
