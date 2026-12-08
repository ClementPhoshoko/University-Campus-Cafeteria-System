# Analysis of Unattributed Audit Logs

## Root Cause

The "UnattributedService" audit logs you're seeing are entries where `actor_user_id` is `null` in the `audit_logs` database table. This happens when:

1. **Service role key used without auth context**: The `supabaseAdmin` client (using `SUPABASE_SERVICE_ROLE_KEY`) is used for operations, and `auth.uid()` returns `null` in that context.

2. **`writeAudit` function behavior**: The `writeAudit()` utility in `server/src/utils/audit.js` sets `actor_user_id: req.user?.id || null`. If `req.user` is unavailable/null, the actor becomes unattributed.

3. **Database trigger behavior**: The `audit_row_change()` trigger (migration `055_audit_noop_updates.sql`) records a NULL actor for service-role writes when `auth.uid() is null`.

## Why You See "UnattributedService"

- The actor_name defaults to `'Unattributed service action'` when `actor_user_id` is null (see `auditController.js` line 298)
- The resource_name shows who the role change affected (e.g., "Clement Phoshoko · 226b80a9")
- The actor displays as "UnattributedService" because the system couldn't identify which user performed the action

## Concerning Frequency

You mentioned concern about the **frequency** of these entries. Looking at your audit log timestamps (spread from ~11:07 to 13:26), the unattributed role updates could be caused by:

### Possible Causes:

1. **Background role management process** - Automated role assignment/sync that runs periodically without a specific user context

2. **Session/token refresh** - Periodic re-validation of user sessions that triggers role audit logs

3. **Missing `req.user` in some code path** - Some role-update operations might be calling `writeAudit` or inserting audit logs directly without proper authentication context

4. **External system integration** - Role sync from an external HR or identity management system

### What to Check:

- **Are these new?** Check if this pattern started recently or has always existed
- **Check the `actor_user_id` values** in the database directly to confirm they're all null
- **Review deployment timeline** - Did this start after any recent changes?
- **Monitor for patterns** - Are they evenly spaced or clustered around certain events?

### Normal vs Concerning:

| Situation | Concern Level |
|-----------|--------------|
| Occasional unattributed logs (e.g., <5/day) | Low - normal system operations |
| Many unattributed logs (10+/day) | Medium - worth investigating |
| Sudden increase from normal | High - may indicate issue |
| Unattributed logs with unexpected resource changes | High - investigate immediately |

## Recommendations

1. **Short-term**: Monitor the pattern - if it stabilizes at a low level, it may be normal

2. **Medium-term**: Identify which code path is inserting these logs. Check if any service/job is using `supabaseAdmin` directly for role updates without proper user context.

3. **Long-term**: Ensure that all role-update operations go through the `writeAudit()` function with proper `req.user` context, or explicitly set `actor_user_id` when inserting audit logs from service processes.

4. **If concerning**: Add filtering/faceting in the admin UI to easily identify and review unattributed events, and investigate the root cause.