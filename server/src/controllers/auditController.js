import { supabaseAdmin } from '../config/supabase.js';
import { sendError, sendInternalError } from '../utils/errors.js';
import { buildPagination, parsePagination } from '../utils/pagination.js';
import { respond, CACHE } from '../utils/http.js';
import { recordAuditExport } from '../utils/auditExport.js';

const ACTION_TYPES = { INSERT: 'create', UPDATE: 'update', DELETE: 'delete', EXPORT: 'export' };
const MAX_AUDIT_EXPORT_ROWS = 5000;
const AUDIT_EXPORT_BATCH_SIZE = 1000;
const SENSITIVE_AUDIT_FIELD = /(password|secret|token|credential|private.?key|authorization|access.?key|card.?number|cvv|cvc)/i;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACTOR_ROLE_PRIORITY = ['admin', 'auditor', 'finance', 'support', 'catering_requester', 'employee'];

function resourceName(tableName) {
  return String(tableName || '').replace(/^public\./, '').replaceAll('_', ' ');
}

export function auditActorRoleLabel(roles = []) {
  const role = ACTOR_ROLE_PRIORITY.find((candidate) => roles.includes(candidate)) || roles[0];
  return role ? role.replace(/(^|_)([a-z])/g, (_, separator, letter) => `${separator ? ' ' : ''}${letter.toUpperCase()}`) : null;
}

async function loadActorRoles(userIds) {
  const uniqueIds = [...new Set(userIds.filter(Boolean))];
  const rolesByUser = new Map();
  if (!uniqueIds.length) return rolesByUser;

  const { data: roleRows, error } = await supabaseAdmin
    .from('user_roles')
    .select('user_id, role')
    .in('user_id', uniqueIds)
    .or('expires_at.is.null,expires_at.gt.now()');
  if (error) throw error;

  (roleRows || []).forEach(({ user_id, role }) => {
    const roles = rolesByUser.get(user_id) || [];
    roles.push(role);
    rolesByUser.set(user_id, roles);
  });
  return rolesByUser;
}

function changedFields(row) {
  const oldData = row.old_data && typeof row.old_data === 'object' && !Array.isArray(row.old_data) ? row.old_data : {};
  const newData = row.new_data && typeof row.new_data === 'object' && !Array.isArray(row.new_data) ? row.new_data : {};
  const changed = [...new Set([...Object.keys(oldData), ...Object.keys(newData)])]
    .filter((key) => JSON.stringify(oldData[key]) !== JSON.stringify(newData[key]));
  const visible = changed.filter((key) => !SENSITIVE_AUDIT_FIELD.test(key));
  return {
    fields: visible.slice(0, 8),
    visibleCount: visible.length,
    redactedCount: changed.length - visible.length,
    count: changed.length,
  };
}

export function redactAuditData(value) {
  if (Array.isArray(value)) return value.map(redactAuditData);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, fieldValue]) => [
    key,
    SENSITIVE_AUDIT_FIELD.test(key) ? '[REDACTED]' : redactAuditData(fieldValue),
  ]));
}

function roleTargetId(row) {
  if (row.table_name !== 'public.user_roles' || !row.record_key) return null;
  const id = String(row.record_key).split(':', 1)[0];
  return UUID_PATTERN.test(id) ? id : null;
}

function auditResourceName(row, targetProfile) {
  const targetId = roleTargetId(row);
  if (!targetId) return row.record_key || '—';
  const targetName = targetProfile?.full_name || 'User';
  return `${targetName} · ${targetId.slice(0, 8)}`;
}

function csvCell(value) {
  let text = value == null ? '' : String(value);
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function buildAuditLogsCsv(rows, { truncated = false } = {}) {
  const headers = [
    'Created at',
    'Actor',
    'Action',
    'Resource',
    'Record key',
    'Category',
    'Reason',
    'Changed fields',
    'Changed field count',
    'Redacted field count',
    'IP address',
    'Export note',
  ];
  const dataRows = rows.map((row) => {
    const changes = changedFields(row);
    return [
      row.created_at,
      row.actor_name,
      row.action,
      resourceName(row.table_name),
      row.record_key,
      row.category,
      row.reason,
      changes.fields.join('; '),
      changes.visibleCount,
      changes.redactedCount,
      row.ip_address,
      '',
    ];
  });
  if (truncated) {
    dataRows.push([
      '', '', '', '', '', '', '', '', '', '', '',
      `Limited to the ${MAX_AUDIT_EXPORT_ROWS} most recent matching audit events; narrow filters for a complete export.`,
    ]);
  }
  return `\uFEFF${[headers, ...dataRows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export function toAuditorAuditLog(row, actorName = 'Unattributed service action', targetProfile = null, actorRole = null) {
  const changes = changedFields(row);
  return {
    id: row.id,
    actor_name: actorName,
    ...(actorRole ? { actor_role: actorRole } : {}),
    action: row.action,
    table_name: row.table_name,
    tableName: resourceName(row.table_name),
    resource_name: auditResourceName(row, targetProfile),
    reason: row.reason || null,
    category: row.category || null,
    created_at: row.created_at,
    changed_fields: changes.fields,
    changed_field_count: changes.visibleCount,
    redacted_field_count: changes.redactedCount,
  };
}

export async function listAuditLogs(req, res) {
  try {
    const { pageNum, limitNum, from, to } = parsePagination(req.query);
    const search = String(req.query.search || '').trim().slice(0, 100);
    let query = supabaseAdmin
      .from('audit_logs')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (search) query = query.or(`action.ilike.%${search}%,table_name.ilike.%${search}%,record_key.ilike.%${search}%,reason.ilike.%${search}%`);
    if (req.query.action) query = query.eq('action', String(req.query.action).toUpperCase());
    if (req.query.table_name) query = query.eq('table_name', req.query.table_name);
    if (req.query.category) query = query.eq('category', req.query.category);
    if (req.query.actor_user_id) query = query.eq('actor_user_id', req.query.actor_user_id);
    if (req.query.from) query = query.gte('created_at', req.query.from);
    if (req.query.to) query = query.lte('created_at', req.query.to);

    const { data, error, count } = await query;
    if (error) throw error;

    // Server-side action counts (lightweight head-only queries per action)
    const baseFilters = (q) => {
      if (search) q = q.or(`action.ilike.%${search}%,table_name.ilike.%${search}%,record_key.ilike.%${search}%,reason.ilike.%${search}%`);
      if (req.query.table_name) q = q.eq('table_name', req.query.table_name);
      if (req.query.category) q = q.eq('category', req.query.category);
      if (req.query.actor_user_id) q = q.eq('actor_user_id', req.query.actor_user_id);
      if (req.query.from) q = q.gte('created_at', req.query.from);
      if (req.query.to) q = q.lte('created_at', req.query.to);
      return q;
    };

    const countResults = await Promise.all([
      baseFilters(supabaseAdmin.from('audit_logs').select('*', { count: 'exact', head: true }).eq('action', 'INSERT')),
      baseFilters(supabaseAdmin.from('audit_logs').select('*', { count: 'exact', head: true }).eq('action', 'UPDATE')),
      baseFilters(supabaseAdmin.from('audit_logs').select('*', { count: 'exact', head: true }).eq('action', 'DELETE')),
      baseFilters(supabaseAdmin.from('audit_logs').select('*', { count: 'exact', head: true }).eq('action', 'EXPORT')),
    ]);
    const countError = countResults.find((result) => result.error)?.error;
    if (countError) throw countError;
    const [insertCount, updateCount, deleteCount, exportCount] = countResults;
    const action_counts = {
      INSERT: insertCount.count || 0,
      UPDATE: updateCount.count || 0,
      DELETE: deleteCount.count || 0,
      EXPORT: exportCount.count || 0,
    };

    const targetIds = (data || []).map(roleTargetId).filter(Boolean);
    const profileIds = [...new Set([
      ...(data || []).map((row) => row.actor_user_id).filter(Boolean),
      ...targetIds,
    ])];
    const profilesById = new Map();
    if (profileIds.length) {
      const { data: profiles, error: profileError } = await supabaseAdmin
        .from('profiles')
        .select('id, full_name, email')
        .in('id', profileIds);
      if (profileError) throw profileError;
      (profiles || []).forEach((profile) => profilesById.set(profile.id, profile));
    }
    const rolesByUser = await loadActorRoles((data || []).map((row) => row.actor_user_id));

    const logs = (data || []).map((row) => {
      const actor = profilesById.get(row.actor_user_id);
      const changes = changedFields(row);
      return {
        id: row.id,
        actor_user_id: row.actor_user_id,
        actor_name: actor?.full_name || actor?.email || (row.actor_user_id ? 'Unknown actor' : 'Unattributed'),
        actor_role: row.actor_user_id
          ? auditActorRoleLabel(rolesByUser.get(row.actor_user_id)) || 'User'
          : 'Service',
        action: row.action,
        action_type: ACTION_TYPES[row.action] || String(row.action || '').toLowerCase(),
        table_name: row.table_name,
        tableName: resourceName(row.table_name),
        resource_name: auditResourceName(row, profilesById.get(roleTargetId(row))),
        record_key: row.record_key,
        old_data: redactAuditData(row.old_data),
        new_data: redactAuditData(row.new_data),
        changed_fields: changes.fields,
        changed_field_count: changes.visibleCount,
        redacted_field_count: changes.redactedCount,
        created_at: row.created_at,
        createdAt: row.created_at,
        ip_address: row.ip_address,
        ipAddress: row.ip_address || '—',
        user_agent: row.user_agent,
        userAgent: row.user_agent || '—',
        reason: row.reason || null,
        category: row.category || null,
      };
    });

    return respond(req, res, { success: true, logs, action_counts, pagination: buildPagination(count, pageNum, limitNum) }, { cacheControl: CACHE.adminOps });
  } catch (err) {
    return sendInternalError(res, err);
  }
}

export async function exportAdminAuditLogs(req, res) {
  try {
    const search = String(req.query.search || '').trim().slice(0, 100);
    const filters = req.query;
    const applyFilters = (query) => {
      if (search) query = query.or(`action.ilike.%${search}%,table_name.ilike.%${search}%,record_key.ilike.%${search}%,reason.ilike.%${search}%`);
      if (filters.action) query = query.eq('action', String(filters.action).toUpperCase());
      if (filters.table_name) query = query.eq('table_name', filters.table_name);
      if (filters.category) query = query.eq('category', filters.category);
      if (filters.actor_user_id) query = query.eq('actor_user_id', filters.actor_user_id);
      if (filters.from) query = query.gte('created_at', filters.from);
      if (filters.to) query = query.lte('created_at', filters.to);
      return query;
    };
    const selectRows = (withCount = false) => {
      let query = supabaseAdmin.from('audit_logs');
      query = withCount
        ? query.select('id, actor_user_id, action, table_name, record_key, old_data, new_data, reason, category, created_at, ip_address', { count: 'exact' })
        : query.select('id, actor_user_id, action, table_name, record_key, old_data, new_data, reason, category, created_at, ip_address');
      return applyFilters(query).order('created_at', { ascending: false });
    };

    const { data: firstBatch, error, count } = await selectRows(true).range(0, AUDIT_EXPORT_BATCH_SIZE - 1);
    if (error) throw error;

    const totalMatching = count ?? (firstBatch || []).length;
    const exportCount = Math.min(totalMatching, MAX_AUDIT_EXPORT_ROWS);
    const rows = [...(firstBatch || []).slice(0, exportCount)];
    for (let offset = AUDIT_EXPORT_BATCH_SIZE; offset < exportCount; offset += AUDIT_EXPORT_BATCH_SIZE) {
      const end = Math.min(offset + AUDIT_EXPORT_BATCH_SIZE - 1, exportCount - 1);
      const { data: batch, error: batchError } = await selectRows().range(offset, end);
      if (batchError) throw batchError;
      rows.push(...(batch || []));
    }

    const actorIds = [...new Set(rows.map((row) => row.actor_user_id).filter(Boolean))];
    const actors = new Map();
    for (let offset = 0; offset < actorIds.length; offset += 500) {
      const { data: profiles, error: profileError } = await supabaseAdmin
        .from('profiles')
        .select('id, full_name, email')
        .in('id', actorIds.slice(offset, offset + 500));
      if (profileError) throw profileError;
      (profiles || []).forEach((profile) => {
        actors.set(profile.id, profile.full_name || profile.email || 'System');
      });
    }

    const logs = rows.map((row) => ({
      ...row,
      actor_name: actors.get(row.actor_user_id)
        || (row.actor_user_id ? 'Unknown actor' : 'Unattributed service action'),
    }));
    const truncated = totalMatching > MAX_AUDIT_EXPORT_ROWS;
    const csv = buildAuditLogsCsv(logs, { truncated });
    await recordAuditExport(req, {
      tableName: 'public.audit_logs',
      recordKey: 'filtered-audit-log',
      reason: `Admin audit log export (${rows.length} events${truncated ? ', truncated' : ''})`,
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="admin-audit-log-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).send(csv);
  } catch (err) {
    return sendInternalError(res, err);
  }
}

export async function listAuditorAuditLogs(req, res) {
  try {
    const { pageNum, limitNum, from, to } = parsePagination(req.query, { maxLimit: 50, defaultLimit: 25 });
    const rawSearch = String(req.query.search || '').trim().slice(0, 100);
    const search = rawSearch.replace(/[^a-zA-Z0-9 _-]/g, '').trim();
    const requestedAction = String(req.query.action || '').trim().toUpperCase();
    const category = String(req.query.category || '').trim().toLowerCase();
    const requestedFrom = String(req.query.from || '').trim();
    const requestedTo = String(req.query.to || '').trim();
    const allowedActions = ['INSERT', 'UPDATE', 'DELETE', 'EXPORT'];
    const allowedCategories = ['data', 'access', 'config', 'lifecycle', 'support'];

    if (requestedAction && !allowedActions.includes(requestedAction)) {
      return sendError(res, 400, 'INVALID_ACTION', 'Unsupported audit action filter.');
    }
    if (category && !allowedCategories.includes(category)) {
      return sendError(res, 400, 'INVALID_CATEGORY', 'Unsupported audit category filter.');
    }

    const applyFilters = (query) => {
      if (search) query = query.or(`action.ilike.%${search}%,table_name.ilike.%${search}%,record_key.ilike.%${search}%,reason.ilike.%${search}%`);
      if (category) query = query.eq('category', category);
      if (requestedFrom) query = query.gte('created_at', requestedFrom);
      if (requestedTo) query = query.lte('created_at', requestedTo);
      return query;
    };

    let query = applyFilters(supabaseAdmin
      .from('audit_logs')
      .select('id, actor_user_id, action, table_name, record_key, old_data, new_data, reason, category, created_at', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to));
    if (requestedAction) query = query.eq('action', requestedAction);

    const { data, error, count } = await query;
    if (error) throw error;

    const countResults = await Promise.all(
      allowedActions.map((action) => applyFilters(
        supabaseAdmin.from('audit_logs').select('id', { count: 'exact', head: true }),
      ).eq('action', action)),
    );
    const countError = countResults.find((result) => result.error)?.error;
    if (countError) throw countError;
    const [insertCount, updateCount, deleteCount, exportCount] = countResults;

    const profileIds = [...new Set([
      ...(data || []).map((row) => row.actor_user_id).filter(Boolean),
      ...(data || []).map(roleTargetId).filter(Boolean),
    ])];
    const profilesById = new Map();
    if (profileIds.length) {
      const { data: profiles, error: profileError } = await supabaseAdmin
        .from('profiles')
        .select('id, full_name')
        .in('id', profileIds);
      if (profileError) throw profileError;
      (profiles || []).forEach((profile) => profilesById.set(profile.id, profile));
    }
    const rolesByUser = await loadActorRoles((data || []).map((row) => row.actor_user_id));

    const logs = (data || []).map((row) => toAuditorAuditLog(
      row,
      profilesById.get(row.actor_user_id)?.full_name || (row.actor_user_id ? 'Unknown actor' : 'Unattributed service action'),
      profilesById.get(roleTargetId(row)),
      auditActorRoleLabel(rolesByUser.get(row.actor_user_id)) || (row.actor_user_id ? 'User' : 'Service'),
    ));
    const action_counts = {
      INSERT: insertCount.count || 0,
      UPDATE: updateCount.count || 0,
      DELETE: deleteCount.count || 0,
      EXPORT: exportCount.count || 0,
    };

    return respond(req, res, {
      success: true,
      logs,
      action_counts,
      pagination: buildPagination(count, pageNum, limitNum),
    }, { cacheControl: CACHE.adminOps });
  } catch (err) {
    return sendInternalError(res, err);
  }
}
