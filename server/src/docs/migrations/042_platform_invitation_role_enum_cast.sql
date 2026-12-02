-- Fix enum/text comparison in the invitation replacement query.
-- Migration 041 is already deployed in some environments, so replace the RPC
-- without changing its signature or permissions.
create or replace function public.create_platform_invitation(
  p_email text,
  p_role text,
  p_created_by uuid,
  p_token_hash text,
  p_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation public.platform_invitations%rowtype;
  v_existing public.platform_invitations%rowtype;
begin
  if p_email is null or p_email <> lower(trim(p_email))
     or p_role not in ('support', 'auditor')
     or p_token_hash !~ '^[0-9a-f]{64}$'
     or p_expires_at <= now() then
    raise exception using errcode = '22023', message = 'INVALID_PLATFORM_INVITATION';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_email || ':' || p_role));

  for v_existing in
    select * from public.platform_invitations
     where email = p_email
       and role = p_role::public.app_role
       and status = 'pending'
     for update
  loop
    update public.platform_invitations
       set status = case when v_existing.expires_at <= now() then 'expired' else 'revoked' end
     where id = v_existing.id;
    insert into public.audit_logs(actor_user_id, action, table_name, record_key, old_data, new_data, reason, category)
    values (
      p_created_by, 'UPDATE', 'public.platform_invitations', v_existing.id::text,
      jsonb_build_object('status', 'pending'),
      jsonb_build_object(
        'status', case when v_existing.expires_at <= now() then 'expired' else 'revoked' end,
        'email', v_existing.email, 'role', v_existing.role
      ), 'Superseded by a new platform-role invitation', 'access'
    );
  end loop;

  insert into public.platform_invitations(email, role, created_by, token_hash, expires_at)
  values (p_email, p_role::public.app_role, p_created_by, p_token_hash, p_expires_at)
  returning * into v_invitation;

  insert into public.audit_logs(actor_user_id, action, table_name, record_key, new_data, reason, category)
  values (
    p_created_by, 'INSERT', 'public.platform_invitations', v_invitation.id::text,
    jsonb_build_object('email', p_email, 'role', p_role, 'status', 'pending', 'expires_at', p_expires_at),
    'Platform-role invitation created', 'access'
  );

  return v_invitation.id;
end;
$$;

revoke all on function public.create_platform_invitation(text, text, uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.create_platform_invitation(text, text, uuid, text, timestamptz) to service_role;
