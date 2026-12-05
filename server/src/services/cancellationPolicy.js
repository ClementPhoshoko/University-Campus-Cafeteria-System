import { supabaseAdmin } from '../config/supabase.js';
import { ApiError } from '../utils/errors.js';

const BUSINESS_ERRORS = {
  ORDER_NOT_FOUND: [404, 'ORDER_NOT_FOUND', 'Order not found.'],
  ORDER_NOT_OWNED: [403, 'FORBIDDEN', 'You can only cancel your own order.'],
  ORDER_NOT_CANCELLABLE: [409, 'INVALID_STATUS', 'This order can no longer be cancelled.'],
  CANCELLATION_CUTOFF_PASSED: [409, 'CANCELLATION_CUTOFF_PASSED', 'The cancellation cutoff for this collection time has passed.'],
  PAID_CANCELLATION_DISABLED: [409, 'PAID_CANCELLATION_DISABLED', 'This location does not allow customer cancellations after payment. Contact support for help.'],
  PAID_PAYMENT_NOT_FOUND: [409, 'PAID_PAYMENT_NOT_FOUND', 'The paid transaction could not be matched to a payment record. Contact support before retrying.'],
};

export async function cancelOrderWithPolicy(req, { orderId, isAdmin = false, reason = '' }) {
  const { data, error } = await supabaseAdmin.rpc('cancel_order_with_policy', {
    p_order_id: orderId,
    p_actor_id: req.user.id,
    p_is_admin: isAdmin,
    p_reason: reason,
    p_ip_address: req.ip || null,
    p_user_agent: req.get('user-agent') || null,
  });
  if (error) {
    const marker = Object.keys(BUSINESS_ERRORS).find((key) => String(error.message || '').includes(key));
    if (marker) {
      const [status, code, message] = BUSINESS_ERRORS[marker];
      throw new ApiError(status, code, message);
    }
    throw error;
  }
  return data;
}
