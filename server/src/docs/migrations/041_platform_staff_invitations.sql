-- Single-use invitations for platform staff roles that are not vendor scoped.
-- The API validates the admin actor; only service_role may execute these RPCs.

create table if not exists public.platform_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(trim(email))),
  role public.app_role not null check (role in ('support', 'auditor')),
  created_by uuid not null references public.profiles(id) on delete restrict,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'revoked', 'expired')),
  expires_at timestamptz not null,
  accepted_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  check (
    (status = 'accepted' and accepted_by is not null and accepted_at is not null)
    or (status <> 'accepted' and accepted_by is null and accepted_at is null)
  )
);

create index if not exists idx_platform_invitations_created
  on public.platform_invitations(created_at desc);
create index if not exists idx_platform_invitations_email_status
  on public.platform_invitations(email, status);

alter table public.platform_invitations enable row level security;
alter table public.platform_invitations force row level security;
revoke all on public.platform_invitations from public, anon, authenticated;
grant all on public.platform_invitations to service_role;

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
     where email = p_email and role = p_role::public.app_role and status = 'pending'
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

create or replace function public.redeem_platform_invitation(
  p_token_hash text,
  p_user_id uuid,
  p_email text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation public.platform_invitations%rowtype;
  v_had_role boolean;
  v_now timestamptz := now();
begin
  select * into v_invitation
    from public.platform_invitations
   where token_hash = p_token_hash
   for update;
  if not found then return jsonb_build_object('success', false, 'code', 'NOT_FOUND'); end if;
  if v_invitation.status <> 'pending' then
    return jsonb_build_object('success', false, 'code', upper(v_invitation.status));
  end if;
  if v_invitation.expires_at <= v_now then
    update public.platform_invitations set status = 'expired' where id = v_invitation.id;
    insert into public.audit_logs(actor_user_id, action, table_name, record_key, old_data, new_data, reason, category)
    values (
      p_user_id, 'UPDATE', 'public.platform_invitations', v_invitation.id::text,
      jsonb_build_object('status', 'pending'), jsonb_build_object('status', 'expired'),
      'Platform invitation expired during redemption', 'access'
    );
    return jsonb_build_object('success', false, 'code', 'EXPIRED');
  end if;
  if lower(trim(coalesce(p_email, ''))) <> v_invitation.email then
    return jsonb_build_object('success', false, 'code', 'EMAIL_MISMATCH');
  end if;

  select exists (
    select 1 from public.user_roles where user_id = p_user_id and role = v_invitation.role
  ) into v_had_role;

  insert into public.user_roles(user_id, role, granted_by)
  values (p_user_id, v_invitation.role, v_invitation.created_by)
  on conflict (user_id, role) do update
    set granted_by = excluded.granted_by,
        granted_at = v_now,
        expires_at = null;

  update public.platform_invitations
     set status = 'accepted', accepted_by = p_user_id, accepted_at = v_now
   where id = v_invitation.id;

  insert into public.audit_logs(actor_user_id, action, table_name, record_key, old_data, new_data, reason, category)
  values (
    p_user_id, case when v_had_role then 'UPDATE' else 'INSERT' end,
    'public.user_roles', p_user_id::text || ':' || v_invitation.role::text,
    case when v_had_role then jsonb_build_object('role', v_invitation.role, 'user_id', p_user_id) else null end,
    jsonb_build_object('role', v_invitation.role, 'user_id', p_user_id, 'granted_by', v_invitation.created_by),
    'Platform invitation accepted', 'access'
  );

  insert into public.audit_logs(actor_user_id, action, table_name, record_key, old_data, new_data, reason, category)
  values (
    p_user_id, 'UPDATE', 'public.platform_invitations', v_invitation.id::text,
    jsonb_build_object('status', 'pending'),
    jsonb_build_object('status', 'accepted', 'email', v_invitation.email, 'role', v_invitation.role,
      'accepted_by', p_user_id, 'accepted_at', v_now),
    'Platform invitation accepted', 'access'
  );

  return jsonb_build_object('success', true, 'invitation_id', v_invitation.id, 'email', v_invitation.email,
    'role', v_invitation.role, 'accepted_at', v_now);
end;
$$;

create or replace function public.revoke_platform_invitation(
  p_invitation_id uuid,
  p_actor_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation public.platform_invitations%rowtype;
begin
  select * into v_invitation from public.platform_invitations
   where id = p_invitation_id for update;
  if not found then return jsonb_build_object('success', false, 'code', 'NOT_FOUND'); end if;
  if v_invitation.status <> 'pending' then
    return jsonb_build_object('success', false, 'code', 'NOT_PENDING', 'status', v_invitation.status);
  end if;
  if v_invitation.expires_at <= now() then
    update public.platform_invitations set status = 'expired' where id = v_invitation.id;
    return jsonb_build_object('success', false, 'code', 'EXPIRED');
  end if;

  update public.platform_invitations set status = 'revoked' where id = v_invitation.id returning * into v_invitation;
  insert into public.audit_logs(actor_user_id, action, table_name, record_key, old_data, new_data, reason, category)
  values (
    p_actor_id, 'UPDATE', 'public.platform_invitations', v_invitation.id::text,
    jsonb_build_object('status', 'pending'),
    jsonb_build_object('status', 'revoked', 'email', v_invitation.email, 'role', v_invitation.role),
    'Platform invitation revoked', 'access'
  );
  return jsonb_build_object('success', true, 'id', v_invitation.id, 'email', v_invitation.email,
    'role', v_invitation.role, 'status', v_invitation.status);
end;
$$;

revoke all on function public.create_platform_invitation(text, text, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.redeem_platform_invitation(text, uuid, text) from public, anon, authenticated;
revoke all on function public.revoke_platform_invitation(uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_platform_invitation(text, text, uuid, text, timestamptz) to service_role;
grant execute on function public.redeem_platform_invitation(text, uuid, text) to service_role;
grant execute on function public.revoke_platform_invitation(uuid, uuid) to service_role;
