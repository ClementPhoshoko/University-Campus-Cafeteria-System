-- Admin service-fee configuration: versioned writes and atomic audit records.
alter table public.fee_rules
  add column if not exists updated_at timestamptz not null default now();

-- Carry explicit service-role actor/reason metadata through the existing row
-- audit trigger so each fee mutation produces one attributed event atomically.
create or replace function private.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_key text;
  v_actor_id uuid;
begin
  v_old := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end;
  v_new := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end;
  v_key := coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'user_id', v_old ->> 'user_id');
  v_actor_id := coalesce((select auth.uid()), nullif(current_setting('app.audit_actor_id', true), '')::uuid);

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

create or replace function public.save_admin_service_fee_rule(
  p_rule_id uuid,
  p_rule jsonb,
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
  v_rule public.fee_rules%rowtype;
  v_now timestamptz := clock_timestamp();
  v_name text := btrim(coalesce(p_rule->>'name', ''));
  v_scope text := p_rule->>'scope';
  v_calculation text := p_rule->>'calculation_type';
  v_amount numeric := (p_rule->>'amount')::numeric;
  v_priority integer := (p_rule->>'priority')::integer;
  v_active_from timestamptz := (p_rule->>'active_from')::timestamptz;
  v_active_until timestamptz := nullif(p_rule->>'active_until', '')::timestamptz;
  v_site_id uuid := nullif(p_rule->>'site_id', '')::uuid;
  v_vendor_location_id uuid := nullif(p_rule->>'vendor_location_id', '')::uuid;
  v_is_active boolean := (p_rule->>'is_active')::boolean;
begin
  if p_actor_id is null or p_rule is null or jsonb_typeof(p_rule) <> 'object'
     or length(btrim(coalesce(p_reason, ''))) < 8 or length(p_reason) > 500
     or length(v_name) < 3 or length(v_name) > 100
     or v_scope is null or v_scope not in ('platform', 'site', 'vendor_location')
     or v_calculation is null or v_calculation not in ('fixed', 'percentage')
     or v_amount is null
     or v_amount < 0 or v_amount > (case when v_calculation = 'percentage' then 100 else 100000 end)
     or v_priority is null or v_priority not between -1000 and 1000
     or v_active_from is null or (v_active_until is not null and v_active_until <= v_active_from)
     or v_is_active is null
     or (v_scope = 'platform' and (v_site_id is not null or v_vendor_location_id is not null))
     or (v_scope = 'site' and (v_site_id is null or v_vendor_location_id is not null))
     or (v_scope = 'vendor_location' and (v_vendor_location_id is null or v_site_id is not null)) then
    raise exception using errcode = 'P0001', message = 'INVALID_FEE_RULE';
  end if;

  perform set_config('app.audit_actor_id', p_actor_id::text, true);
  perform set_config('app.audit_reason', btrim(p_reason), true);
  perform set_config('app.audit_category', 'config', true);
  perform set_config('app.audit_ip_address', coalesce(p_ip_address::text, ''), true);
  perform set_config('app.audit_user_agent', left(coalesce(p_user_agent, ''), 500), true);

  if p_rule_id is null then
    insert into public.fee_rules(name, scope, site_id, vendor_location_id, fee_type,
      calculation_type, amount, currency, active_from, active_until, priority, is_active, updated_at)
    values (v_name, v_scope, v_site_id, v_vendor_location_id, 'service_fee',
      v_calculation, v_amount, 'ZAR', v_active_from, v_active_until, v_priority, v_is_active, v_now)
    returning * into v_rule;
  else
    select * into v_rule from public.fee_rules where id = p_rule_id for update;
    if not found or v_rule.fee_type <> 'service_fee' then
      raise exception using errcode = 'P0001', message = 'FEE_RULE_NOT_FOUND';
    end if;
    if p_expected_updated_at is null or v_rule.updated_at is distinct from p_expected_updated_at then
      raise exception using errcode = 'P0001', message = 'FEE_RULE_CONFLICT';
    end if;
    update public.fee_rules set
      name = v_name, scope = v_scope, site_id = v_site_id,
      vendor_location_id = v_vendor_location_id, calculation_type = v_calculation,
      amount = v_amount, currency = 'ZAR', active_from = v_active_from,
      active_until = v_active_until, priority = v_priority, is_active = v_is_active,
      updated_at = v_now
    where id = p_rule_id returning * into v_rule;
  end if;

  return jsonb_build_object('rule', to_jsonb(v_rule));
end;
$$;

revoke all on function public.save_admin_service_fee_rule(uuid, jsonb, uuid, text, timestamptz, inet, text) from public, anon, authenticated;
grant execute on function public.save_admin_service_fee_rule(uuid, jsonb, uuid, text, timestamptz, inet, text) to service_role;
