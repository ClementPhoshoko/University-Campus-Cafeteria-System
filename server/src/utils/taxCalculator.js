import { supabaseAdmin } from '../config/supabase.js';

export function selectApplicableTaxRate(rates, { siteId, vendorId, now = new Date() } = {}) {
  const applicable = (rates || []).filter((rate) => {
    if (new Date(rate.active_from) > now) return false;
    if (rate.active_until && new Date(rate.active_until) <= now) return false;
    return (vendorId != null && rate.vendor_id === vendorId)
      || (rate.vendor_id == null && (rate.site_id === siteId || rate.site_id == null));
  });
  applicable.sort((a, b) => Number(b.vendor_id != null) - Number(a.vendor_id != null)
    || Number(b.site_id != null) - Number(a.site_id != null)
    || (new Date(b.active_from) - new Date(a.active_from))
    || String(b.id).localeCompare(String(a.id)));
  return applicable[0] || null;
}

export function calculateTaxAmount(subtotal, rate) {
  const amount = Number(subtotal) || 0;
  const percentage = Number(rate?.rate) || 0;
  if (amount <= 0 || percentage <= 0) return 0;
  return Math.round((amount * percentage / 100 + Number.EPSILON) * 100) / 100;
}

export async function calculateTax(subtotal, { siteId, vendorId } = {}) {
  const now = new Date();
  const { data: rates, error } = await supabaseAdmin
    .from('tax_rates')
    .select('id, vendor_id, site_id, rate, active_from, active_until')
    .eq('is_active', true)
    .lte('active_from', now.toISOString());
  if (error) throw error;
  const rate = selectApplicableTaxRate(rates, { siteId, vendorId, now });
  return { rate: Number(rate?.rate || 0), tax: calculateTaxAmount(subtotal, rate) };
}
