import { supabaseAdmin } from '../config/supabase.js';
import { writeAudit } from '../utils/audit.js';
import { ApiError, mapDbError, sendError, sendInternalError } from '../utils/errors.js';
import { respond } from '../utils/http.js';
import { buildPagination, parsePagination } from '../utils/pagination.js';
import { isUuid } from '../validators/vendorValidators.js';
import { dispatchNotification } from '../services/notificationService.js';

const db = () => supabaseAdmin;
const CASE_STATUSES = ['open', 'assigned', 'in_review', 'resolved', 'closed', 'rejected'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const MAX_BODY_LENGTH = 4000;
const SUMMARY_SELECT = 'id, user_id, order_id, vendor_id, category_id, assigned_to, status, priority, subject, created_at, updated_at, first_response_at, resolved_at, complaint_categories(name)';

function handleError(res, error) {
  if (error instanceof ApiError) return sendError(res, error.status, error.code, error.message);
  const mapped = mapDbError(error);
  if (mapped) return sendError(res, mapped.status, mapped.code, mapped.message);
  return sendInternalError(res, error);
}

function requireUuid(value, label) {
  if (!isUuid(value)) throw new ApiError(400, 'INVALID_UUID', `Invalid ${label}`);
  return value;
}

function requiredText(value, label, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new ApiError(400, 'VALIDATION_ERROR', `${label} is required and must be no longer than ${max} characters`);
  }
  return value.trim();
}

function optionalStatus(value) {
  if (!value) return null;
  if (!CASE_STATUSES.includes(value)) throw new ApiError(400, 'INVALID_CASE_STATUS', 'Choose a valid case status');
  return value;
}

async function getCase(caseId) {
  const { data, error } = await db().from('complaints')
    .select('*, complaint_categories(name)')
    .eq('id', caseId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function getCaseEvents(caseId, { includeInternal = false } = {}) {
  let query = db().from('complaint_events')
    .select('id, complaint_id, actor_user_id, event_type, visibility, body, old_data, new_data, created_at')
    .eq('complaint_id', caseId)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });
  if (!includeInternal) query = query.eq('visibility', 'public');
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

async function getCaseContext(caseRow) {
  const [profileResult, orderResult] = await Promise.all([
    caseRow.user_id ? db().from('profiles').select('id, full_name, email, employee_number, department').eq('id', caseRow.user_id).maybeSingle() : Promise.resolve({ data: null }),
    caseRow.order_id ? db().from('orders').select('id, order_number, order_reference, status, payment_status, total, currency, created_at, vendor_id').eq('id', caseRow.order_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (profileResult.error) throw profileResult.error;
  if (orderResult.error) throw orderResult.error;
  let vendor = null;
  let items = [];
  if (orderResult.data) {
    const [vendorResult, itemResult] = await Promise.all([
      db().from('vendors').select('id, name').eq('id', orderResult.data.vendor_id).maybeSingle(),
      db().from('order_items').select('id, item_name_snapshot, quantity, line_total').eq('order_id', orderResult.data.id).order('created_at', { ascending: true }),
    ]);
    if (vendorResult.error) throw vendorResult.error;
    if (itemResult.error) throw itemResult.error;
    vendor = vendorResult.data;
    items = itemResult.data || [];
  }
  return { customer: profileResult.data, order: orderResult.data ? { ...orderResult.data, vendor, items } : null };
}

async function insertEvent({ caseId, actorId, eventType, visibility, body = '', oldData = null, newData = null }) {
  const { data, error } = await db().from('complaint_events').insert({
    complaint_id: caseId,
    actor_user_id: actorId,
    event_type: eventType,
    visibility,
    body,
    old_data: oldData,
    new_data: newData,
  }).select().single();
  if (error) throw error;
  return data;
}

async function notifyCaseOwner(complaint, eventKey, dedupeKey) {
  try {
    await dispatchNotification({
      userId: complaint.user_id,
      eventKey,
      dedupeKey,
      context: {
        caseReference: complaint.id.slice(0, 8).toUpperCase(),
        subject: complaint.subject,
      },
    });
  } catch (notificationError) {
    console.error('[Notification] Support case notification failed:', notificationError);
  }
}

export async function listComplaintCategories(req, res) {
  try {
    const { data, error } = await db().from('complaint_categories').select('id, name').eq('is_active', true).order('name', { ascending: true });
    if (error) throw error;
    return respond(req, res, { success: true, categories: data || [] }, { cacheControl: 'private, max-age=60, must-revalidate' });
  } catch (error) { return handleError(res, error); }
}

async function updateCase(caseId, patch) {
  const { data, error } = await db().from('complaints').update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', caseId).select('*').single();
  if (error) throw error;
  return data;
}

export async function createComplaint(req, res) {
  try {
    const userId = req.user.id;
    const body = req.body || {};
    const subject = requiredText(body.subject, 'Subject', 160);
    const description = requiredText(body.description, 'Description', MAX_BODY_LENGTH);
    const orderId = body.order_id || body.orderId || null;
    const categoryId = body.category_id || body.categoryId || null;
    if (orderId) requireUuid(orderId, 'order id');
    if (categoryId) requireUuid(categoryId, 'category id');

    let order = null;
    if (orderId) {
      const { data, error } = await db().from('orders').select('id, user_id, vendor_id').eq('id', orderId).maybeSingle();
      if (error) throw error;
      if (!data || data.user_id !== userId) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found');
      order = data;
    }
    if (categoryId) {
      const { data, error } = await db().from('complaint_categories').select('id').eq('id', categoryId).eq('is_active', true).maybeSingle();
      if (error) throw error;
      if (!data) throw new ApiError(400, 'INVALID_CATEGORY', 'Choose an active support category');
    }

    const { data: complaint, error } = await db().from('complaints').insert({
      user_id: userId,
      order_id: order?.id || null,
      vendor_id: order?.vendor_id || null,
      category_id: categoryId,
      status: 'open',
      priority: 'normal',
      subject,
      description,
    }).select('*').single();
    if (error) throw error;

    const event = await insertEvent({ caseId: complaint.id, actorId: userId, eventType: 'case_created', visibility: 'public', body: description });
    await writeAudit(req, {
      action: 'INSERT', tableName: 'public.complaints', recordKey: complaint.id,
      newData: { subject, order_id: complaint.order_id, status: complaint.status },
      reason: 'Employee opened a support case', category: 'support',
    });
    await notifyCaseOwner(complaint, 'support.case_submitted', event.id);
    return respond(req, res, { success: true, complaint }, { status: 201 });
  } catch (error) { return handleError(res, error); }
}

export async function listMyComplaints(req, res) {
  try {
    const { pageNum, limitNum, from, to } = parsePagination(req.query, { maxLimit: 50, defaultLimit: 20 });
    const status = optionalStatus(req.query.status);
    let query = db().from('complaints').select(SUMMARY_SELECT, { count: 'exact' })
      .eq('user_id', req.user.id).order('updated_at', { ascending: false }).range(from, to);
    if (status) query = query.eq('status', status);
    const { data, count, error } = await query;
    if (error) throw error;
    return respond(req, res, { success: true, complaints: data || [], pagination: buildPagination(count, pageNum, limitNum) }, { cacheControl: 'private, no-store' });
  } catch (error) { return handleError(res, error); }
}

export async function listSupportAgents(req, res) {
  try {
    const { data: assignments, error } = await db().from('user_roles').select('user_id').eq('role', 'support').or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);
    if (error) throw error;
    const ids = [...new Set((assignments || []).map((row) => row.user_id))];
    if (!ids.length) return respond(req, res, { success: true, agents: [] }, { cacheControl: 'private, no-store' });
    const { data: profiles, error: profileError } = await db().from('profiles').select('id, full_name, email').in('id', ids).order('full_name');
    if (profileError) throw profileError;
    return respond(req, res, { success: true, agents: profiles || [] }, { cacheControl: 'private, no-store' });
  } catch (error) { return handleError(res, error); }
}

export async function getMyComplaint(req, res) {
  try {
    const caseId = requireUuid(req.params.caseId, 'case id');
    const complaint = await getCase(caseId);
    if (!complaint || complaint.user_id !== req.user.id) throw new ApiError(404, 'CASE_NOT_FOUND', 'Support case not found');
    const events = await getCaseEvents(caseId);
    return respond(req, res, { success: true, complaint, events }, { cacheControl: 'private, no-store' });
  } catch (error) { return handleError(res, error); }
}

export async function replyToMyComplaint(req, res) {
  try {
    const caseId = requireUuid(req.params.caseId, 'case id');
    const body = requiredText(req.body?.body, 'Reply', MAX_BODY_LENGTH);
    const complaint = await getCase(caseId);
    if (!complaint || complaint.user_id !== req.user.id) throw new ApiError(404, 'CASE_NOT_FOUND', 'Support case not found');
    if (complaint.status === 'rejected') throw new ApiError(409, 'CASE_CLOSED', 'This case cannot receive another reply');
    const reopened = ['resolved', 'closed'].includes(complaint.status);
    const nextStatus = reopened ? (complaint.assigned_to ? 'in_review' : 'open') : complaint.status;
    if (reopened) await updateCase(caseId, { status: nextStatus, resolved_at: null });
    const event = await insertEvent({ caseId, actorId: req.user.id, eventType: 'reply', visibility: 'public', body });
    await writeAudit(req, {
      action: 'INSERT', tableName: 'public.complaint_events', recordKey: event.id,
      newData: { complaint_id: caseId, event_type: 'reply', status: nextStatus },
      reason: reopened ? 'Employee replied and reopened a support case' : 'Employee replied to a support case', category: 'support',
    });
    return respond(req, res, { success: true, event, status: nextStatus }, { status: 201 });
  } catch (error) { return handleError(res, error); }
}

export async function listSupportCases(req, res) {
  try {
    const { pageNum, limitNum, from, to } = parsePagination(req.query, { maxLimit: 50, defaultLimit: 20 });
    const status = optionalStatus(req.query.status);
    let query = db().from('complaints').select(SUMMARY_SELECT, { count: 'exact' })
      .or(`assigned_to.eq.${req.user.id},and(assigned_to.is.null,status.eq.open)`)
      .order('created_at', { ascending: true }).range(from, to);
    if (status) query = query.eq('status', status);
    const { data, count, error } = await query;
    if (error) throw error;
    const cases = (data || []).map((item) => ({
      ...item,
      claimable: item.status === 'open' && !item.assigned_to,
      customer: null,
      order: null,
    }));
    return respond(req, res, { success: true, cases, pagination: buildPagination(count, pageNum, limitNum) }, { cacheControl: 'private, no-store' });
  } catch (error) { return handleError(res, error); }
}

export async function claimSupportCase(req, res) {
  try {
    const caseId = requireUuid(req.params.caseId, 'case id');
    const { data: complaint, error } = await db().from('complaints').update({
      assigned_to: req.user.id,
      status: 'assigned',
      updated_at: new Date().toISOString(),
    }).eq('id', caseId).eq('status', 'open').is('assigned_to', null).select('*').maybeSingle();
    if (error) throw error;
    if (!complaint) throw new ApiError(409, 'CASE_NOT_CLAIMABLE', 'This case was claimed or updated by someone else');
    await insertEvent({ caseId, actorId: req.user.id, eventType: 'assignment', visibility: 'internal', body: 'Case claimed by support agent', oldData: { assigned_to: null, status: 'open' }, newData: { assigned_to: req.user.id, status: 'assigned' } });
    await writeAudit(req, {
      action: 'UPDATE', tableName: 'public.complaints', recordKey: caseId,
      oldData: { assigned_to: null, status: 'open' }, newData: { assigned_to: req.user.id, status: 'assigned' },
      reason: 'Support agent claimed an unassigned case', category: 'support',
    });
    return respond(req, res, { success: true, complaint });
  } catch (error) { return handleError(res, error); }
}

async function requireAssignedCase(caseId, userId) {
  const complaint = await getCase(caseId);
  if (!complaint || complaint.assigned_to !== userId) throw new ApiError(404, 'CASE_NOT_FOUND', 'Assigned support case not found');
  return complaint;
}

export async function getSupportCase(req, res) {
  try {
    const caseId = requireUuid(req.params.caseId, 'case id');
    const complaint = await requireAssignedCase(caseId, req.user.id);
    const [events, context] = await Promise.all([getCaseEvents(caseId, { includeInternal: true }), getCaseContext(complaint)]);
    return respond(req, res, { success: true, complaint: { ...complaint, ...context }, events }, { cacheControl: 'private, no-store' });
  } catch (error) { return handleError(res, error); }
}

export async function addSupportCaseEvent(req, res) {
  try {
    const caseId = requireUuid(req.params.caseId, 'case id');
    const complaint = await requireAssignedCase(caseId, req.user.id);
    if (['closed', 'rejected'].includes(complaint.status)) throw new ApiError(409, 'CASE_CLOSED', 'Reopen this case before replying');
    const eventType = req.body?.event_type;
    if (!['reply', 'internal_note'].includes(eventType)) throw new ApiError(400, 'INVALID_EVENT_TYPE', 'Choose a public reply or an internal note');
    const body = requiredText(req.body?.body, eventType === 'reply' ? 'Reply' : 'Note', MAX_BODY_LENGTH);
    const now = new Date().toISOString();
    let nextStatus = complaint.status;
    if (eventType === 'reply' && ['assigned', 'resolved'].includes(complaint.status)) nextStatus = 'in_review';
    const patch = {};
    if (nextStatus !== complaint.status) patch.status = nextStatus;
    if (eventType === 'reply' && !complaint.first_response_at) patch.first_response_at = now;
    if (eventType === 'reply' && complaint.status === 'resolved') patch.resolved_at = null;
    if (Object.keys(patch).length) await updateCase(caseId, patch);
    const event = await insertEvent({ caseId, actorId: req.user.id, eventType, visibility: eventType === 'internal_note' ? 'internal' : 'public', body });
    await writeAudit(req, {
      action: 'INSERT', tableName: 'public.complaint_events', recordKey: event.id,
      newData: { complaint_id: caseId, event_type: eventType, status: nextStatus },
      reason: eventType === 'reply' ? 'Support agent replied to a case' : 'Support agent added an internal case note', category: 'support',
    });
    if (eventType === 'reply') await notifyCaseOwner(complaint, 'support.reply', event.id);
    return respond(req, res, { success: true, event, status: nextStatus }, { status: 201 });
  } catch (error) { return handleError(res, error); }
}

export async function updateSupportCaseStatus(req, res) {
  try {
    const caseId = requireUuid(req.params.caseId, 'case id');
    const complaint = await requireAssignedCase(caseId, req.user.id);
    const status = req.body?.status;
    if (!['in_review', 'resolved'].includes(status)) throw new ApiError(400, 'INVALID_CASE_STATUS', 'Support may set a case to in review or resolved');
    if (['closed', 'rejected'].includes(complaint.status)) throw new ApiError(409, 'CASE_CLOSED', 'This case cannot be changed');
    if (complaint.status === status) return respond(req, res, { success: true, complaint });
    const oldData = { status: complaint.status };
    const updated = await updateCase(caseId, { status, resolved_at: status === 'resolved' ? new Date().toISOString() : null });
    const event = await insertEvent({ caseId, actorId: req.user.id, eventType: 'status_change', visibility: 'public', body: `Case marked ${status.replace('_', ' ')}.`, oldData, newData: { status } });
    await writeAudit(req, { action: 'UPDATE', tableName: 'public.complaints', recordKey: caseId, oldData, newData: { status }, reason: 'Support case status changed', category: 'support' });
    if (status === 'resolved') await notifyCaseOwner(complaint, 'support.resolved', event.id);
    return respond(req, res, { success: true, complaint: updated, event });
  } catch (error) { return handleError(res, error); }
}

export async function listAdminComplaints(req, res) {
  try {
    const { pageNum, limitNum, from, to } = parsePagination(req.query, { maxLimit: 100, defaultLimit: 20 });
    const status = optionalStatus(req.query.status);
    const assignment = req.query.assignment;
    let query = db().from('complaints').select(SUMMARY_SELECT, { count: 'exact' })
      .order('created_at', { ascending: false }).range(from, to);
    if (status) query = query.eq('status', status);
    if (assignment === 'unassigned') query = query.is('assigned_to', null);
    else if (assignment && isUuid(assignment)) query = query.eq('assigned_to', assignment);
    if (typeof req.query.search === 'string' && req.query.search.trim()) query = query.ilike('subject', `%${req.query.search.trim().slice(0, 100)}%`);
    const { data, count, error } = await query;
    if (error) throw error;
    const rows = data || [];
    const userIds = [...new Set(rows.map((row) => row.user_id).filter(Boolean))];
    const orderIds = [...new Set(rows.map((row) => row.order_id).filter(Boolean))];
    const [profiles, orders] = await Promise.all([
      userIds.length ? db().from('profiles').select('id, full_name, email, employee_number').in('id', userIds) : Promise.resolve({ data: [] }),
      orderIds.length ? db().from('orders').select('id, order_number, order_reference, vendor_id').in('id', orderIds) : Promise.resolve({ data: [] }),
    ]);
    if (profiles.error) throw profiles.error;
    if (orders.error) throw orders.error;
    const profileById = new Map((profiles.data || []).map((profile) => [profile.id, profile]));
    const orderById = new Map((orders.data || []).map((order) => [order.id, order]));
    return respond(req, res, { success: true, complaints: rows.map((row) => ({ ...row, customer: profileById.get(row.user_id) || null, order: orderById.get(row.order_id) || null })), pagination: buildPagination(count, pageNum, limitNum) }, { cacheControl: 'private, no-store' });
  } catch (error) { return handleError(res, error); }
}

export async function getAdminComplaint(req, res) {
  try {
    const caseId = requireUuid(req.params.caseId, 'case id');
    const complaint = await getCase(caseId);
    if (!complaint) throw new ApiError(404, 'CASE_NOT_FOUND', 'Support case not found');
    const [events, context] = await Promise.all([getCaseEvents(caseId, { includeInternal: true }), getCaseContext(complaint)]);
    return respond(req, res, { success: true, complaint: { ...complaint, ...context }, events }, { cacheControl: 'private, no-store' });
  } catch (error) { return handleError(res, error); }
}

export async function assignAdminComplaint(req, res) {
  try {
    const caseId = requireUuid(req.params.caseId, 'case id');
    const assignedTo = req.body?.assigned_to || null;
    if (assignedTo) {
      requireUuid(assignedTo, 'support user id');
      const { data, error } = await db().from('user_roles').select('user_id').eq('user_id', assignedTo).eq('role', 'support').or('expires_at.is.null,expires_at.gt.now()').maybeSingle();
      if (error) throw error;
      if (!data) throw new ApiError(400, 'INVALID_SUPPORT_ASSIGNEE', 'Choose an active Support user');
    }
    const current = await getCase(caseId);
    if (!current) throw new ApiError(404, 'CASE_NOT_FOUND', 'Support case not found');
    if (['closed', 'rejected'].includes(current.status)) throw new ApiError(409, 'CASE_CLOSED', 'Closed cases cannot be reassigned');
    const status = assignedTo ? (current.status === 'open' ? 'assigned' : current.status) : (current.status === 'assigned' ? 'open' : current.status);
    const updated = await updateCase(caseId, { assigned_to: assignedTo, status });
    const event = await insertEvent({ caseId, actorId: req.user.id, eventType: 'assignment', visibility: 'internal', body: assignedTo ? 'Case assignment updated by administrator' : 'Case unassigned by administrator', oldData: { assigned_to: current.assigned_to, status: current.status }, newData: { assigned_to: assignedTo, status } });
    await writeAudit(req, { action: 'UPDATE', tableName: 'public.complaints', recordKey: caseId, oldData: { assigned_to: current.assigned_to, status: current.status }, newData: { assigned_to: assignedTo, status }, reason: 'Administrator updated support case assignment', category: 'support' });
    return respond(req, res, { success: true, complaint: updated, event });
  } catch (error) { return handleError(res, error); }
}

export async function updateAdminComplaint(req, res) {
  try {
    const caseId = requireUuid(req.params.caseId, 'case id');
    const current = await getCase(caseId);
    if (!current) throw new ApiError(404, 'CASE_NOT_FOUND', 'Support case not found');
    const status = req.body?.status === undefined ? current.status : optionalStatus(req.body.status);
    const priority = req.body?.priority === undefined ? current.priority : req.body.priority;
    if (!PRIORITIES.includes(priority)) throw new ApiError(400, 'INVALID_PRIORITY', 'Choose low, normal, high, or urgent priority');
    const resolutionNotes = req.body?.resolution_notes === undefined ? current.resolution_notes : String(req.body.resolution_notes || '').trim().slice(0, MAX_BODY_LENGTH);
    const updated = await updateCase(caseId, {
      status,
      priority,
      resolution_notes: resolutionNotes,
      resolved_at: ['resolved', 'closed', 'rejected'].includes(status) ? (current.resolved_at || new Date().toISOString()) : null,
    });
    if (status !== current.status) {
      await insertEvent({ caseId, actorId: req.user.id, eventType: 'status_change', visibility: 'public', body: `Case status updated to ${status.replace('_', ' ')} by an administrator.`, oldData: { status: current.status }, newData: { status } });
    }
    await writeAudit(req, {
      action: 'UPDATE', tableName: 'public.complaints', recordKey: caseId,
      oldData: { status: current.status, priority: current.priority }, newData: { status, priority },
      reason: 'Administrator updated support case', category: 'support',
    });
    return respond(req, res, { success: true, complaint: updated });
  } catch (error) { return handleError(res, error); }
}
