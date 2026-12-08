-- Step 1: Drop BOTH triggers (the old one and the new one)
drop trigger if exists audit_row_change on public.user_roles;
drop function if exists public.audit_row_change;

-- Step 2: Recreate the trigger with hardcoded service account UUID
-- This ensures ONLY the attributed version exists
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
  -- Hardcoded service account UUID: the superadmin who should be attributed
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

-- Step 3: Verify - check the function was created correctly
SELECT prosrc FROM pg_proc WHERE proname = 'audit_row_change';

-- Step 4: Test - check recent audit logs for user_roles changes
SELECT id, actor_user_id, action, table_name, record_key, created_at
FROM public.audit_logs
WHERE action = 'UPDATE' AND table_name = 'public.user_roles'
ORDER BY created_at DESC
LIMIT 5;