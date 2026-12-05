import { supabaseAdmin } from '../config/supabase.js';
import { respond, sendError } from '../utils/http.js';

const FEE_SELECT = 'id, name, scope, site_id, vendor_location_id, fee_type, calculation_type, amount, currency, active_from, active_until, priority, is_active, updated_at';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function listAdminServiceFeeRules(req, res) {
  try {
    const [{ data: rules, error: rulesError }, { data: sites, error: sitesError }, { data: locations, error: locationsError }] = await Promise.all([
      supabaseAdmin.from('fee_rules').select(FEE_SELECT).eq('fee_type', 'service_fee').order('scope').order('priority', { ascending: false }).order('active_from', { ascending: false }),
      supabaseAdmin.from('sites').select('id, name, code').eq('is_active', true).order('name'),
      supabaseAdmin.from('vendor_locations').select('id, name, site_id, vendor_id, vendors(name)').eq('is_active', true).order('name'),
    ]);
    if (rulesError) throw rulesError;
    if (sitesError) throw sitesError;
    if (locationsError) throw locationsError;
    return respond(req, res, {
      success: true,
      rules: rules || [],
      sites: sites || [],
      vendorLocations: (locations || []).map((item) => ({
        id: item.id,
        name: item.name,
        site_id: item.site_id,
        vendor_id: item.vendor_id,
        vendor_name: item.vendors?.name || 'Vendor',
      })),
    }, { cacheControl: 'private, no-store' });
  } catch (error) {
    console.error('listAdminServiceFeeRules error:', error);
    return sendError(res, 500, 'CONFIGURATION_READ_FAILED', 'Could not load service fee rules');
  }
}

export async function saveAdminServiceFeeRule(req, res) {
  const body = req.body || {};
  const id = req.params.ruleId || null;
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (reason.length < 8 || reason.length > 500) {
    return sendError(res, 400, 'INVALID_REASON', 'Enter a change reason between 8 and 500 characters');
  }
  if (id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return sendError(res, 400, 'INVALID_RULE_ID', 'The fee rule ID is invalid');
  }

  const payload = {
    name: typeof body.name === 'string' ? body.name.trim() : '',
    scope: body.scope,
    site_id: body.scope === 'site' ? body.site_id : null,
    vendor_location_id: body.scope === 'vendor_location' ? body.vendor_location_id : null,
    calculation_type: body.calculation_type,
    amount: body.amount,
    currency: 'ZAR',
    active_from: body.active_from,
    active_until: body.active_until || null,
    priority: body.priority,
    is_active: body.is_active,
  };
  if (payload.name.length < 3 || payload.name.length > 100) return sendError(res, 400, 'INVALID_NAME', 'Name must be between 3 and 100 characters');
  if (!['platform', 'site', 'vendor_location'].includes(payload.scope)) return sendError(res, 400, 'INVALID_SCOPE', 'Choose a valid rule scope');
  if (!['fixed', 'percentage'].includes(payload.calculation_type)) return sendError(res, 400, 'INVALID_CALCULATION_TYPE', 'Choose fixed amount or percentage');
  if (typeof payload.amount !== 'number' || !Number.isFinite(payload.amount) || payload.amount < 0 || payload.amount > (payload.calculation_type === 'percentage' ? 100 : 100000)) {
    return sendError(res, 400, 'INVALID_AMOUNT', payload.calculation_type === 'percentage' ? 'Percentage must be between 0 and 100' : 'Fixed fee must be between R0 and R100,000');
  }
  if (typeof payload.priority !== 'number' || !Number.isInteger(payload.priority) || payload.priority < -1000 || payload.priority > 1000) return sendError(res, 400, 'INVALID_PRIORITY', 'Priority must be a whole number from -1,000 to 1,000');
  if (typeof payload.is_active !== 'boolean') return sendError(res, 400, 'INVALID_STATUS', 'Choose whether this rule is active');
  if (typeof payload.active_from !== 'string' || !Number.isFinite(Date.parse(payload.active_from))) return sendError(res, 400, 'INVALID_ACTIVE_FROM', 'Choose a valid start date and time');
  if (payload.active_until && (!Number.isFinite(Date.parse(payload.active_until)) || Date.parse(payload.active_until) <= Date.parse(payload.active_from))) return sendError(res, 400, 'INVALID_ACTIVE_UNTIL', 'End date must be later than the start date');
  if (payload.scope === 'site' && !payload.site_id) return sendError(res, 400, 'SITE_REQUIRED', 'Choose a campus for this rule');
  if (payload.scope === 'vendor_location' && !payload.vendor_location_id) return sendError(res, 400, 'LOCATION_REQUIRED', 'Choose a vendor location for this rule');
  if ((payload.site_id && !UUID_PATTERN.test(payload.site_id)) || (payload.vendor_location_id && !UUID_PATTERN.test(payload.vendor_location_id))) return sendError(res, 400, 'INVALID_SCOPE_TARGET', 'Choose a valid campus or vendor location');
  if (id && typeof body.expected_updated_at !== 'string') return sendError(res, 400, 'VERSION_REQUIRED', 'Reload the rule before saving this change');

  try {
    const { data, error } = await supabaseAdmin.rpc('save_admin_service_fee_rule', {
      p_rule_id: id,
      p_rule: payload,
      p_actor_id: req.user.id,
      p_reason: reason,
      p_expected_updated_at: body.expected_updated_at || null,
      p_ip_address: req.ip || null,
      p_user_agent: req.get('user-agent') || null,
    });
    if (error) {
      const message = String(error.message || '');
      if (message.includes('FEE_RULE_CONFLICT')) return sendError(res, 409, 'CONFIGURATION_CONFLICT', 'This rule changed since you opened it. Reload the latest version and review before saving.');
      if (message.includes('FEE_RULE_NOT_FOUND')) return sendError(res, 404, 'RULE_NOT_FOUND', 'This fee rule no longer exists');
      if (error.code === '23503') return sendError(res, 409, 'SCOPE_TARGET_CHANGED', 'The selected campus or vendor location is no longer available. Reload the configuration and choose another target.');
      if (message.includes('INVALID_FEE_RULE')) return sendError(res, 400, 'VALIDATION_ERROR', 'The fee rule values are invalid');
      throw error;
    }
    return respond(req, res, { success: true, rule: data?.rule }, { cacheControl: 'private, no-store' });
  } catch (error) {
    console.error('saveAdminServiceFeeRule error:', error);
    return sendError(res, 500, 'CONFIGURATION_SAVE_FAILED', 'Could not save the service fee rule');
  }
}
