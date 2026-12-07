-- Persist controlled text overrides for the server-owned notification catalog.

alter table public.notification_templates
  add column if not exists updated_at timestamptz not null default clock_timestamp();

drop trigger if exists audit_row_change on public.notification_templates;
create trigger audit_row_change
  after insert or update or delete on public.notification_templates
  for each row execute function private.audit_row_change();

create or replace function public.save_admin_notification_template(
  p_event_key text,
  p_title_template text,
  p_body_template text,
  p_channels public.notification_channel[],
  p_actor_id uuid,
  p_reason text,
  p_expected_updated_at timestamptz default null,
  p_ip_address inet default null,
  p_user_agent text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_template public.notification_templates%rowtype;
begin
  if nullif(btrim(coalesce(p_event_key, '')), '') is null
     or length(p_event_key) > 120
     or nullif(btrim(coalesce(p_title_template, '')), '') is null
     or length(p_title_template) > 120
     or nullif(btrim(coalesce(p_body_template, '')), '') is null
     or length(p_body_template) > 1000
     or p_channels is null or cardinality(p_channels) = 0
     or not ('in_app'::public.notification_channel = any(p_channels))
     or p_channels && array['push','sms']::public.notification_channel[]
     or p_actor_id is null
     or length(btrim(coalesce(p_reason, ''))) < 8 or length(p_reason) > 500 then
    raise exception using errcode = 'P0001', message = 'INVALID_NOTIFICATION_TEMPLATE';
  end if;

  perform set_config('app.audit_actor_id', p_actor_id::text, true);
  perform set_config('app.audit_reason', btrim(p_reason), true);
  perform set_config('app.audit_category', 'config', true);
  perform set_config('app.audit_ip_address', coalesce(p_ip_address::text, ''), true);
  perform set_config('app.audit_user_agent', left(coalesce(p_user_agent, ''), 500), true);

  select * into v_template from public.notification_templates
   where event_key = p_event_key for update;
  if p_expected_updated_at is null then
    if found then raise exception using errcode = 'P0001', message = 'NOTIFICATION_TEMPLATE_CONFLICT'; end if;
    insert into public.notification_templates(
      event_key, title_template, body_template, enabled_channels,
      is_active, updated_by, updated_at
    ) values (
      p_event_key, btrim(p_title_template), btrim(p_body_template), p_channels,
      true, p_actor_id, clock_timestamp()
    ) returning * into v_template;
  else
    if not found or v_template.updated_at is distinct from p_expected_updated_at then
      raise exception using errcode = 'P0001', message = 'NOTIFICATION_TEMPLATE_CONFLICT';
    end if;
    update public.notification_templates set
      title_template = btrim(p_title_template),
      body_template = btrim(p_body_template),
      enabled_channels = p_channels,
      is_active = true,
      updated_by = p_actor_id,
      updated_at = clock_timestamp()
    where event_key = p_event_key returning * into v_template;
  end if;

  return jsonb_build_object('template', to_jsonb(v_template));
end;
$$;

revoke all on function public.save_admin_notification_template(text, text, text, public.notification_channel[], uuid, text, timestamptz, inet, text) from public, anon, authenticated;
grant execute on function public.save_admin_notification_template(text, text, text, public.notification_channel[], uuid, text, timestamptz, inet, text) to service_role;
