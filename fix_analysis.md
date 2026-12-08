# Fix Analysis: Unattributed Audit Logs for user_roles

## Root Cause Identified

The `UnattributedService` audit logs are caused by the **PostgreSQL trigger `audit_row_change()`** on the `user_roles` table. This trigger fires for ALL INSERT/UPDATE/DELETE operations on `user_roles` and inserts into `audit_logs` with:

```sql
v_actor_id := coalesce((select auth.uid()), nullif(current_setting('app.audit_actor_id', true), '')::uuid);
```

**The problem**: `auth.uid()` returns `null` when using Supabase's service role key (`supabaseAdmin`), because there's no JWT auth context. The fallback `current_setting('app.audit_actor_id')` is also not set in the current configuration, so `v_actor_id` becomes `null`.

**Result**: Every `user_roles` modification creates an audit log entry with `actor_user_id = null`, which displays as "UnattributedService" in the UI.

## Why "It's Always Been There"

This has existed since the beginning because:
1. The trigger was designed to audit all `user_roles` changes
2. It uses `auth.uid()` which naturally returns null in service-role context
3. No one set `app.audit_actor_id` fallback value
4. The `writeAudit()` controller function was added later but only covers admin API paths

## Code Paths That DO Call `writeAudit()` (Properly Attributed)

These admin controller functions already properly attribute logs when `req.user` is available:

| Function | File | Line | Status |
|----------|------|------|--------|
| `setUserRoles` | `adminController.js` | 315 | ✅ Calls `writeAudit(req, {...})` |
| `addRole` | `adminController.js` | 419 | ✅ Calls `writeAudit(req, {...})` |

These will produce **attributed** logs (showing "Clement Phoshoko" etc.) when called through the admin API with proper authentication.

## Code Paths That DON'T Call `writeAudit()` (Trigger-Generated Unattributed)

Any `user_roles` modification that goes directly via `supabaseAdmin` without the `writeAudit()` wrapper will trigger the PostgreSQL trigger, creating unattributed entries. This includes:

- Background workers/services
- External system integrations  
- Any code using `supabaseAdmin.from('user_roles').insert/update/delete` directly
- Scheduled jobs

## Fix Strategy

### Option 1: Fix the Trigger (Recommended) - Most Permanent

**Modify the trigger** to use a configured service account ID instead of `auth.uid()`.

The trigger currently:
```sql
v_actor_id := coalesce((select auth.uid()), nullif(current_setting('app.audit_actor_id', true), '')::uuid);
```

**Fix**: Set `app.audit_actor_id` to a valid UUID, or modify the trigger to use a hardcoded service account UUID.

**How to find the service account UUID**:
- Check Supabase dashboard → Settings → API
- Or query: `SELECT id FROM profiles WHERE email = 'your-service-account-email'`
- Or use the Supabase project's default service user ID pattern

**Migration example** (server/src/docs/migrations/):

```sql
create or replace function public.audit_row_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_key text;
  v_actor_id uuid;  -- Changed: use service account ID instead of auth.uid()
begin
  if tg_op = 'UPDATE' and old is not distinct from new then
    return new;
  end if;

  v_old := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end;
  v_new := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end;
  v_key := coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'user_id', v_old ->> 'user_id');
  -- Use configured service account ID:
  v_actor_id := '00000000-0000-0000-0000-000000000000'::uuid;  -- TODO: replace with actual service account UUID

  insert into public.audit_logs(actor_user_id, action, table_name, record_key,
    old_data, new_data, ip_address, user_agent, reason, category)
  values (v_actor_id, tg_op, tg_table_schema || '.' || tg_table_name, v_key,
    v_old, v_new, nullif(current_setting('app.audit_ip_address', true), '')::inet,
    nullif(current_setting('app.audit_user_agent', true), ''),
    nullif(current_setting('app.audit_reason', true), ''),
    nullif(current_setting('app.audit_category', true), ''));

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
```

### Option 2: Drop the Trigger (If writeAudit() Covers All Cases)

If you can confirm that ALL `user_roles` modifications go through the admin API controllers (which call `writeAudit()`), you could drop the trigger entirely:

```sql
drop trigger if exists audit_row_change on public.user_roles;
```

**Risk**: This removes audit logging for `user_roles` changes that don't go through `writeAudit()`. Only use if you're certain all modification paths are covered.

### Option 3: Ensure All user_roles Modifications Go Through writeAudit()

Add `writeAudit()` calls to any background processes or services that modify `user_roles`. This won't prevent the trigger from firing (and creating unattributed entries), but it WILL create a SECOND attributed entry alongside the unattributed one.

**Actually this won't solve the problem** because the trigger fires regardless of `writeAudit()`. The only way to fix the unattributed entries is Option 1 or 2.

## Immediate Action Items

### 1. Investigate what's generating the unattributed logs

Run this query to examine the audit logs:
```sql
SELECT id, actor_user_id, action, table_name, record_key, created_at
FROM public.audit_logs
WHERE action = 'UPDATE' AND table_name = 'public.user_roles'
ORDER BY created_at DESC
LIMIT 20;
```

Check if `actor_user_id` is always null.

### 2. Find the service account UUID

Check your Supabase project settings or ask your DevOps/Supabase admin for the service role user ID. This is typically available in the Supabase dashboard.

### 3. Apply the fix

**If you choose Option 1 (modify trigger)**:
- Create a new migration file: `056_audit_actor_id.sql` 
- Update the trigger to use the service account UUID
- Run the migration against your Supabase project

**If you choose Option 2 (drop trigger)**:
- Run: `drop trigger if exists audit_row_change on public.user_roles;`
- Ensure all `user_roles` modifications go through admin API controllers

### 3. Verify the fix

After applying the fix, run the same query and confirm `actor_user_id` is no longer null for `user_roles` UPDATE actions.

## Summary

The unattributed logs are **not a bug** - they're the expected behavior when the `audit_row_change()` trigger uses `auth.uid()` in a service-role context. The fix requires either:

1. **Configuring a fallback actor ID** for the trigger (recommended)
2. **Dropping the trigger** if `writeAudit()` covers all needed logging
3. **Ensuring all `user_roles` modifications** go through the admin API controllers

The admin controllers (`setUserRoles`, `addRole`) are already correctly implemented - they just need the trigger to stop creating unattributed entries, or for all modification paths to go through them.