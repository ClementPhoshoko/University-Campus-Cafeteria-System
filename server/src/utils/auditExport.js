import { supabaseAdmin } from '../config/supabase.js';

export async function recordAuditExport(req, { tableName, recordKey, reason } = {}) {
  if (!supabaseAdmin) throw new Error('Audit export logging is unavailable.');

  const { error } = await supabaseAdmin.from('audit_logs').insert({
    actor_user_id: req.user?.id || null,
    action: 'EXPORT',
    table_name: tableName,
    record_key: recordKey == null ? null : String(recordKey),
    reason: reason || null,
    category: 'data',
    ip_address: req.ip || null,
    user_agent: (req.get && req.get('user-agent')) || null,
  });
  if (error) throw error;
}
