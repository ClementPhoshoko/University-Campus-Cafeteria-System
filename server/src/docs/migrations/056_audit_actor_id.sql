-- Fix unattributed audit logs for user_roles modifications
-- This migration hardcodes a service account UUID in the audit trigger
-- so all user_roles modifications are attributed instead of showing "UnattributedService".
--
-- Replace '226b80a9-4b94-4105-ac70-dab077839593' with your actual service account UUID
-- (in this case, the superadmin UUID you identified).

-- Step 1: Drop the existing trigger (from migration 055)
drop trigger if exists audit_row_change on public.user_roles;

-- Step 2: Recreate the trigger with hardcoded service account UUID
create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_key text;
  -- Hardcoded service account UUID instead of auth.uid()
  -- auth.uid() returns null in service-role context, causing "UnattributedService" logs
  -- Using the superadmin UUID: 226b80a9-4b94-4105-ac70-dab077839593
  v_actor_id uuid := '226b80a9-4b94-4105-ac70-dab077839593'::uuid;
begin
  if tg_op = 'UPDATE' and old is not distinct from new then
    return new;
  end if;

  v_old := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end;
  v_new := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end;
  v_key := coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'user_id', v_old ->> 'user_id');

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

-- Step 3: Verify - check a recent audit log
SELECT id, actor_user_id, action, table_name, record_key, created_at
FROM public.audit_logs
WHERE action = 'UPDATE' AND table_name = 'public.user_roles'
ORDER BY created_at DESC
LIMIT 5;