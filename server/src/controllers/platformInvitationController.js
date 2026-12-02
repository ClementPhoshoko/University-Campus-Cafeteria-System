import crypto from 'node:crypto';
import { supabaseAdmin } from '../config/supabase.js';
import { sendEmail } from '../services/email/sendEmail.js';
import platformInvitationEmail from '../services/email/templates/platformInvitation.js';
import { addSouthAfricanBusinessDays } from '../utils/businessDays.js';
import { ApiError, sendError, sendInternalError } from '../utils/errors.js';
import { respond } from '../utils/http.js';
import { parsePagination, buildPagination } from '../utils/pagination.js';
import { isUuid } from '../validators/vendorValidators.js';

const db = () => supabaseAdmin;
const INVITABLE_ROLES = ['support', 'auditor'];

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function errorResponse(res, error) {
  if (error instanceof ApiError) return sendError(res, error.status, error.code, error.message);
  if (error?.code === 'P0001' && error.message === 'INVALID_PLATFORM_INVITATION') {
    return sendError(res, 400, 'INVALID_INVITATION', 'Enter a valid email address and platform role.');
  }
  return sendInternalError(res, error);
}

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function normalizePlatformInvitationInput(input = {}) {
  const email = normalizeEmail(input.email);
  const role = typeof input.role === 'string' ? input.role.trim() : '';
  const errors = [];
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Enter a valid email address');
  if (!INVITABLE_ROLES.includes(role)) errors.push('Choose Support or Auditor');
  return errors.length ? { errors } : { value: { email, role } };
}

export function normalizePlatformInvitationRegistrationInput(input = {}) {
  const fullName = typeof input.full_name === 'string' ? input.full_name.trim() : '';
  const password = typeof input.password === 'string' ? input.password : '';
  const errors = [];
  if (!fullName || fullName.length > 120) errors.push('Enter your name (up to 120 characters)');
  if (password.length < 8 || password.length > 128) errors.push('Password must be between 8 and 128 characters');
  return errors.length ? { errors } : { value: { fullName, password } };
}

function requireToken(req, res) {
  const token = req.params.token;
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    sendError(res, 404, 'INVITATION_NOT_FOUND', 'Invitation not found');
    return null;
  }
  return token;
}

function invitationError(code) {
  const responses = {
    NOT_FOUND: [404, 'INVITATION_NOT_FOUND', 'Invitation not found'],
    EXPIRED: [410, 'INVITATION_EXPIRED', 'This invitation has expired'],
    REVOKED: [410, 'INVITATION_REVOKED', 'This invitation has been revoked'],
    ACCEPTED: [410, 'INVITATION_ALREADY_USED', 'This invitation has already been used'],
    EMAIL_MISMATCH: [403, 'INVITATION_EMAIL_MISMATCH', 'This invitation is for another email address'],
    NOT_PENDING: [409, 'INVITATION_NOT_PENDING', 'This invitation is no longer pending'],
  };
  const [status, key, message] = responses[code] || [409, 'INVITATION_UNAVAILABLE', 'This invitation is no longer available'];
  return new ApiError(status, key, message);
}

async function findInvitation(token) {
  const { data, error } = await db().from('platform_invitations')
    .select('id, email, role, status, expires_at')
    .eq('token_hash', hashToken(token))
    .maybeSingle();
  if (error) throw error;
  return data;
}

function assertInvitationActive(invitation) {
  if (!invitation) throw invitationError('NOT_FOUND');
  if (invitation.status !== 'pending') throw invitationError(invitation.status.toUpperCase());
}

async function redeemInvitation(token, userId, email) {
  const { data, error } = await db().rpc('redeem_platform_invitation', {
    p_token_hash: hashToken(token), p_user_id: userId, p_email: normalizeEmail(email),
  });
  if (error) throw error;
  if (!data?.success) throw invitationError(data?.code);
  return data;
}

export async function listPlatformInvitations(req, res) {
  try {
    const { pageNum, limitNum, from, to } = parsePagination(req.query, { maxLimit: 50, defaultLimit: 20 });
    const { data, count, error } = await db().from('platform_invitations')
      .select('id, email, role, status, expires_at, created_at, accepted_at, profiles!platform_invitations_created_by_fkey(full_name)', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);
    if (error) throw error;
    return respond(req, res, {
      success: true,
      invitations: (data || []).map(({ profiles, ...invitation }) => ({ ...invitation, created_by_name: profiles?.full_name || null })),
      pagination: buildPagination(count, pageNum, limitNum),
    }, { cacheControl: 'private, no-store' });
  } catch (error) { return errorResponse(res, error); }
}

export async function createPlatformInvitation(req, res) {
  try {
    const parsed = normalizePlatformInvitationInput(req.body || {});
    if (parsed.errors) return sendError(res, 400, 'VALIDATION_ERROR', parsed.errors.join('; '));
    const token = crypto.randomBytes(32).toString('base64url');
    const expiresAt = addSouthAfricanBusinessDays(new Date(), 3).toISOString();
    const inviteUrl = new URL(`/platform-invitations/${token}`, process.env.CLIENT_ORIGIN || 'http://localhost:5173').toString();
    const { email, role } = parsed.value;
    const { data: id, error } = await db().rpc('create_platform_invitation', {
      p_email: email, p_role: role, p_created_by: req.user.id,
      p_token_hash: hashToken(token), p_expires_at: expiresAt,
    });
    if (error) throw error;

    try {
      await sendEmail({
        to: email,
        subject: `Your ${role} invitation to Merchant Munchies`,
        html: platformInvitationEmail({ role, inviteUrl, expiresAt }),
      });
    } catch (emailError) {
      const { error: revokeError } = await db().rpc('revoke_platform_invitation', {
        p_invitation_id: id, p_actor_id: req.user.id,
      });
      if (revokeError) {
        console.error('Failed to revoke an undelivered platform invitation:', revokeError);
        throw new ApiError(500, 'INVITATION_CLEANUP_FAILED', 'Email delivery failed and the invitation could not be revoked. Contact support before retrying.');
      }
      console.error('Platform invitation email delivery failed:', emailError);
      throw new ApiError(502, 'INVITATION_EMAIL_FAILED', 'The invitation could not be emailed. No active invitation was left behind; try again.');
    }

    return respond(req, res, {
      success: true,
      invitation: { id, email, role, status: 'pending', expires_at: expiresAt },
    }, { status: 201 });
  } catch (error) { return errorResponse(res, error); }
}

export async function revokePlatformInvitation(req, res) {
  try {
    const invitationId = req.params.invitationId;
    if (!isUuid(invitationId)) return sendError(res, 400, 'INVALID_UUID', 'Invalid invitation id');
    const { data, error } = await db().rpc('revoke_platform_invitation', {
      p_invitation_id: invitationId, p_actor_id: req.user.id,
    });
    if (error) throw error;
    if (!data?.success) throw invitationError(data?.code);
    return respond(req, res, { success: true, invitation: data });
  } catch (error) { return errorResponse(res, error); }
}

export async function getPublicPlatformInvitation(req, res) {
  try {
    const token = requireToken(req, res);
    if (!token) return;
    const invitation = await findInvitation(token);
    assertInvitationActive(invitation);
    if (new Date(invitation.expires_at) <= new Date()) {
      await db().from('platform_invitations').update({ status: 'expired' }).eq('id', invitation.id).eq('status', 'pending');
      return errorResponse(res, invitationError('EXPIRED'));
    }
    return respond(req, res, { success: true, invitation: { email: invitation.email, role: invitation.role, expires_at: invitation.expires_at } }, { cacheControl: 'no-store' });
  } catch (error) { return errorResponse(res, error); }
}

export async function acceptPlatformInvitation(req, res) {
  try {
    const token = requireToken(req, res);
    if (!token) return;
    const invitation = await findInvitation(token);
    assertInvitationActive(invitation);
    if (new Date(invitation.expires_at) <= new Date()) throw invitationError('EXPIRED');
    if (normalizeEmail(req.user?.email) !== invitation.email) throw invitationError('EMAIL_MISMATCH');
    if (!req.user.email_confirmed_at) {
      const { error: confirmError } = await db().auth.admin.updateUserById(req.user.id, { email_confirm: true });
      if (confirmError) throw confirmError;
    }
    const accepted = await redeemInvitation(token, req.user.id, req.user.email);
    return respond(req, res, { success: true, invitation: accepted });
  } catch (error) { return errorResponse(res, error); }
}

export async function registerAndAcceptPlatformInvitation(req, res) {
  try {
    const token = requireToken(req, res);
    if (!token) return;
    const parsed = normalizePlatformInvitationRegistrationInput(req.body || {});
    if (parsed.errors) return sendError(res, 400, 'VALIDATION_ERROR', parsed.errors.join('; '));
    const invitation = await findInvitation(token);
    assertInvitationActive(invitation);
    if (new Date(invitation.expires_at) <= new Date()) throw invitationError('EXPIRED');

    const { data: created, error: createError } = await db().auth.admin.createUser({
      email: invitation.email,
      password: parsed.value.password,
      email_confirm: true,
      user_metadata: { full_name: parsed.value.fullName },
    });
    if (createError) {
      if (createError.code === 'email_exists' || /already registered|already exists/i.test(createError.message || '')) {
        throw new ApiError(409, 'ACCOUNT_EXISTS', 'An account already uses this email. Sign in to accept the invitation.');
      }
      throw createError;
    }
    if (!created?.user?.id) throw new Error('Supabase did not return the invited platform account');

    let accepted;
    try {
      accepted = await redeemInvitation(token, created.user.id, created.user.email || invitation.email);
    } catch (error) {
      const { error: deleteError } = await db().auth.admin.deleteUser(created.user.id);
      if (deleteError) console.error('Could not clean up an unaccepted platform account:', deleteError);
      throw error;
    }
    return respond(req, res, { success: true, invitation: accepted }, { status: 201 });
  } catch (error) { return errorResponse(res, error); }
}
