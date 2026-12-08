import { supabaseAdmin } from '../config/supabase.js';
import { writeAudit } from '../utils/audit.js';
import { respond, CACHE } from '../utils/http.js';
import { buildEffectiveRoleData, fetchEffectiveRoleData, filterPlatformRoles, isVendorRole, mapVendorMemberRole } from '../utils/effectiveRoles.js';

// Vendor roles are derived from active `vendor_users` memberships. They are
// intentionally absent from this writable platform-role set.
// The legacy requester labels remain readable for existing users, but new
// grants use the single `catering_requester` role.
const LEGACY_REQUESTER_ROLES = [
  'executive', 'executive_assistant', 'meeting_organiser',
  'training_coordinator', 'cost_centre_owner',
];

const ASSIGNABLE_PLATFORM_ROLES = [
  'employee', 'catering_requester', 'admin', 'finance', 'support', 'auditor',
];

const READABLE_PLATFORM_ROLES = [...ASSIGNABLE_PLATFORM_ROLES, ...LEGACY_REQUESTER_ROLES];

const VENDOR_ROLE_MESSAGE = 'Vendor roles are managed through vendor memberships and cannot be assigned here';
const LEGACY_ROLE_MESSAGE = 'Legacy requester roles cannot be assigned; use catering_requester';

function validateAssignableRole(role, { allowExistingLegacy = false, existingRoles = [] } = {}) {
  if (isVendorRole(role)) return VENDOR_ROLE_MESSAGE;
  if (ASSIGNABLE_PLATFORM_ROLES.includes(role)) return null;
  if (LEGACY_REQUESTER_ROLES.includes(role)) {
    return allowExistingLegacy && existingRoles.includes(role) ? null : LEGACY_ROLE_MESSAGE;
  }
  return `Invalid role: ${role}`;
}

function validateAssignableRoles(roles, existingRoles = []) {
  if (!Array.isArray(roles)) return 'roles must be an array';
  for (const role of roles) {
    const error = validateAssignableRole(role, { allowExistingLegacy: true, existingRoles });
    if (error) return error;
  }
  return null;
}

/**
 * GET /admin/users
 * List users with pagination, search, and role filtering.
 */
export async function listUsers(req, res) {
  try {
    const {
      page = 1,
      limit = 20,
      search = '',
      role = '',
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const from = (pageNum - 1) * limitNum;
    const to = from + limitNum - 1;

    let query = supabaseAdmin
      .from('profiles')
      .select('id, email, full_name, employee_number, department, is_active, created_at', { count: 'exact' });

    if (search) {
      query = query.or(`full_name.ilike.%${search}%,email.ilike.%${search}%,employee_number.ilike.%${search}%`);
    }

    query = query.order('created_at', { ascending: false }).range(from, to);

    const { data: users, error, count } = await query;

    if (error) {
      return res.status(500).json({
        success: false,
        error: { code: 'QUERY_ERROR', message: error.message },
      });
    }

    // Fetch roles separately — avoids PostgREST embedding ambiguity.
    // Vendor roles are derived from active memberships so the users list
    // matches the roles shown in the authenticated vendor workspace.
    const userIds = (users || []).map((u) => u.id);
    let effectiveRolesByUser = {};
    if (userIds.length > 0) {
      try {
        effectiveRolesByUser = await fetchEffectiveRoleData(userIds);
      } catch (roleError) {
        console.error('listUsers role lookup error:', roleError);
      }
    }

    let filtered = (users || []).map((u) => {
      const roleData = effectiveRolesByUser[u.id] || {};
      return {
        ...u,
        roles: roleData.roles || [],
        platformRoles: roleData.platformRoles || [],
        vendorRoles: roleData.vendorRoles || [],
      };
    });

    if (role) {
      filtered = filtered.filter((u) => u.roles.includes(role));
    }

    return respond(req, res, {
      success: true,
      users: filtered,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: count || 0,
        totalPages: Math.ceil((count || 0) / limitNum),
      },
    }, { cacheControl: CACHE.adminConfig });
  } catch (err) {
    console.error('listUsers error:', err);
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to list users' },
    });
  }
}

/**
 * GET /admin/users/:userId/roles
 * Get a specific user's roles.
 */
export async function getUserRoles(req, res) {
  try {
    const { userId } = req.params;

    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('id, email, full_name, employee_number')
      .eq('id', userId)
      .single();

    if (profileError || !profile) {
      return res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User not found' },
      });
    }

    const [rolesResult, vendorResult] = await Promise.all([
      supabaseAdmin
        .from('user_roles')
        .select('role, granted_by, granted_at, expires_at')
        .eq('user_id', userId)
        .or('expires_at.is.null,expires_at.gt.now()')
        .order('granted_at', { ascending: true }),
      supabaseAdmin
        .from('vendor_users')
        .select('vendor_id, role, is_active, created_at')
        .eq('user_id', userId)
        .eq('is_active', true),
    ]);

    if (rolesResult.error || vendorResult.error) {
      const queryError = rolesResult.error || vendorResult.error;
      return res.status(500).json({
        success: false,
        error: { code: 'QUERY_ERROR', message: queryError.message },
      });
    }

    const roleDetails = (rolesResult.data || []).filter((row) => !isVendorRole(row.role));
    const vendorMemberships = vendorResult.data || [];
    const platformRoles = filterPlatformRoles(roleDetails.map((row) => row.role));
    const vendorRoles = [...new Set(vendorMemberships.map((row) => mapVendorMemberRole(row.role)).filter(Boolean))];
    const roleData = buildEffectiveRoleData(
      roleDetails.map((row) => ({ user_id: userId, role: row.role })),
      vendorMemberships.map((row) => ({ ...row, user_id: userId })),
      [userId],
    );

    return respond(req, res, {
      success: true,
      user: profile,
      roles: roleData[userId]?.roles || [],
      platformRoles,
      vendorRoles,
      roleDetails,
      vendorMemberships,
    }, { cacheControl: CACHE.adminConfig });
  } catch (err) {
    console.error('getUserRoles error:', err);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to get user roles' },
    });
  }
}

/**
 * PUT /admin/users/:userId/roles
 * Replace all roles for a user. Body: { roles: ['admin', 'finance'] }
 */
export async function setUserRoles(req, res) {
  try {
    const { userId } = req.params;
    const { roles } = req.body;

    if (!Array.isArray(roles)) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'roles must be an array' },
      });
    }

    // Check user exists
    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('id', userId)
      .single();

    if (profileError || !profile) {
      return res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User not found' },
      });
    }

    const { data: previousRoles, error: rolesReadError } = await supabaseAdmin
      .from('user_roles')
      .select('role, expires_at')
      .eq('user_id', userId);

    if (rolesReadError) {
      return res.status(500).json({
        success: false,
        error: { code: 'ROLES_READ_ERROR', message: rolesReadError.message },
      });
    }

    const existingRoles = (previousRoles || []).map((item) => item.role);
    const requestedRoles = Array.isArray(roles) ? [...new Set(roles)] : roles;
    const validationError = validateAssignableRoles(requestedRoles, existingRoles);
    if (validationError) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: validationError },
      });
    }

    const now = Date.now();
    const activeRoles = (previousRoles || [])
      .filter((item) => !item.expires_at || Date.parse(item.expires_at) > now)
      .map((item) => item.role);
    const currentRoleSet = [...new Set(activeRoles)].sort();
    const requestedRoleSet = [...requestedRoles].sort();
    if (currentRoleSet.length === requestedRoleSet.length
      && currentRoleSet.every((role, index) => role === requestedRoleSet[index])) {
      return res.json({
        success: true,
        userId,
        roles: currentRoleSet,
        unchanged: true,
      });
    }

    // Prevent removing own admin role (self-demotion guard)
    if (userId === req.user.id && !requestedRoles.includes('admin')) {
      return res.status(400).json({
        success: false,
        error: { code: 'SELF_DEMOTION_BLOCKED', message: 'Cannot remove your own admin role' },
      });
    }

    const expiredRequestedRoles = (previousRoles || [])
      .filter((item) => item.expires_at && Date.parse(item.expires_at) <= now && requestedRoles.includes(item.role))
      .map((item) => item.role);
    const rolesToRemove = [...new Set([
      ...(previousRoles || []).filter((item) => !requestedRoles.includes(item.role)).map((item) => item.role),
      ...expiredRequestedRoles,
    ])];
    const rolesToAdd = [...new Set([
      ...requestedRoles.filter((role) => !activeRoles.includes(role)),
    ])];
    if (rolesToRemove.length) {
      const { error: deleteError } = await supabaseAdmin
        .from('user_roles')
        .delete()
        .eq('user_id', userId)
        .in('role', rolesToRemove);
      if (deleteError) {
        return res.status(500).json({
          success: false,
          error: { code: 'DELETE_ERROR', message: deleteError.message },
        });
      }
    }

    if (rolesToAdd.length) {
      const { error: insertError } = await supabaseAdmin
        .from('user_roles')
        .insert(
          rolesToAdd.map((role) => ({
            user_id: userId,
            role,
            granted_by: req.user.id,
          })),
        );

      if (insertError) {
        return res.status(500).json({
          success: false,
          error: { code: 'INSERT_ERROR', message: insertError.message },
        });
      }
    }

    await writeAudit(req, { action: 'UPDATE', tableName: 'public.user_roles', recordKey: userId, oldData: { roles: currentRoleSet }, newData: { roles: requestedRoleSet }, reason: 'Roles replaced', category: 'access' });

    res.json({
      success: true,
      userId,
      roles: requestedRoleSet,
    });
  } catch (err) {
    console.error('setUserRoles error:', err);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to set user roles' },
    });
  }
}

/**
 * POST /admin/users/:userId/roles
 * Add a role to a user. Body: { role: 'admin' }
 */
export async function addRole(req, res) {
  try {
    const { userId } = req.params;
    const { role } = req.body;

    const validationError = role ? validateAssignableRole(role) : 'Invalid role';
    if (validationError) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: validationError,
        },
      });
    }

    // Check user exists
    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('id', userId)
      .single();

    if (profileError || !profile) {
      return res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User not found' },
      });
    }

    const existingRole = await supabaseAdmin
      .from('user_roles')
      .select('role, expires_at, granted_at')
      .eq('user_id', userId)
      .eq('role', role)
      .maybeSingle();

    if (existingRole.error) {
      return res.status(500).json({
        success: false,
        error: { code: 'ROLE_READ_ERROR', message: existingRole.error.message },
      });
    }

    const { data: currentRoleRows, error: currentRolesError } = await supabaseAdmin
      .from('user_roles')
      .select('role, expires_at')
      .eq('user_id', userId);
    if (currentRolesError) {
      return res.status(500).json({
        success: false,
        error: { code: 'ROLES_READ_ERROR', message: currentRolesError.message },
      });
    }

    const currentRoles = (currentRoleRows || [])
      .filter((item) => !item.expires_at || Date.parse(item.expires_at) > Date.now())
      .map((item) => item.role);
    const existingRoleIsActive = existingRole.data
      && (!existingRole.data.expires_at || Date.parse(existingRole.data.expires_at) > Date.now());
    if (existingRoleIsActive) {
      return res.json({ success: true, userId, role, roles: currentRoles, unchanged: true });
    }

    const rolePayload = {
      user_id: userId,
      role,
      granted_by: req.user.id,
      ...(existingRole.data ? { granted_at: new Date().toISOString(), expires_at: null } : {}),
    };
    const { error: insertError } = await supabaseAdmin
      .from('user_roles')
      .upsert(
        rolePayload,
        { onConflict: 'user_id,role' },
      );

    if (insertError) {
      return res.status(500).json({
        success: false,
        error: { code: 'INSERT_ERROR', message: insertError.message },
      });
    }

    await writeAudit(req, {
      action: existingRole.data ? 'UPDATE' : 'INSERT',
      tableName: 'public.user_roles',
      recordKey: `${userId}:${role}`,
      oldData: existingRole.data || undefined,
      newData: { user_id: userId, role, granted_by: req.user.id, expires_at: null },
      reason: 'Role added',
      category: 'access',
    });

    // Fetch updated roles
    const { data: updatedRoles, error: updatedRolesError } = await supabaseAdmin
      .from('user_roles')
      .select('role')
      .eq('user_id', userId)
      .or('expires_at.is.null,expires_at.gt.now()');
    if (updatedRolesError) {
      return res.status(500).json({
        success: false,
        error: { code: 'ROLES_READ_ERROR', message: updatedRolesError.message },
      });
    }

    res.json({
      success: true,
      userId,
      role,
      roles: (updatedRoles || []).map((r) => r.role),
    });
  } catch (err) {
    console.error('addRole error:', err);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to add role' },
    });
  }
}

/**
 * DELETE /admin/users/:userId/roles/:role
 * Remove a role from a user.
 */
export async function removeRole(req, res) {
  try {
    const { userId, role } = req.params;

    if (!READABLE_PLATFORM_ROLES.includes(role)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: isVendorRole(role) ? VENDOR_ROLE_MESSAGE : `Invalid role: ${role}`,
        },
      });
    }

    // Prevent self-demotion
    if (userId === req.user.id && role === 'admin') {
      return res.status(400).json({
        success: false,
        error: { code: 'SELF_DEMOTION_BLOCKED', message: 'Cannot remove your own admin role' },
      });
    }

    const { data: deletedRoles, error } = await supabaseAdmin
      .from('user_roles')
      .delete()
      .eq('user_id', userId)
      .eq('role', role)
      .select('role, expires_at');

    if (error) {
      return res.status(500).json({
        success: false,
        error: { code: 'DELETE_ERROR', message: error.message },
      });
    }

    if (!deletedRoles?.length) {
      const { data: currentRoles, error: rolesReadError } = await supabaseAdmin
        .from('user_roles')
        .select('role')
        .eq('user_id', userId)
        .or('expires_at.is.null,expires_at.gt.now()');
      if (rolesReadError) {
        return res.status(500).json({
          success: false,
          error: { code: 'ROLES_READ_ERROR', message: rolesReadError.message },
        });
      }
      return res.json({
        success: true,
        userId,
        removedRole: role,
        roles: (currentRoles || []).map((item) => item.role),
        unchanged: true,
      });
    }

    await writeAudit(req, {
      action: 'DELETE',
      tableName: 'public.user_roles',
      recordKey: `${userId}:${role}`,
      oldData: { user_id: userId, role, ...deletedRoles[0] },
      reason: 'Role removed',
      category: 'access',
    });

    // Fetch updated roles
    const { data: updatedRoles } = await supabaseAdmin
      .from('user_roles')
      .select('role')
      .eq('user_id', userId)
      .or('expires_at.is.null,expires_at.gt.now()');

    res.json({
      success: true,
      userId,
      removedRole: role,
      roles: (updatedRoles || []).map((r) => r.role),
    });
  } catch (err) {
    console.error('removeRole error:', err);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to remove role' },
    });
  }
}

export {
  ASSIGNABLE_PLATFORM_ROLES,
  READABLE_PLATFORM_ROLES,
  LEGACY_REQUESTER_ROLES,
  validateAssignableRole,
  validateAssignableRoles,
};
