-- Add vendor-wide settings while retaining existing campus rules as fallback.
alter table public.fee_rules
  add column if not exists vendor_id uuid references public.vendors(id) on delete cascade;

alter table public.fee_rules drop constraint if exists fee_rules_scope_check;
alter table public.fee_rules drop constraint if exists fee_rules_check;
alter table public.fee_rules
  add constraint fee_rules_scope_check
    check (scope in ('platform', 'site', 'vendor_location', 'vendor')),
  add constraint fee_rules_check
    check (
      (scope = 'platform' and site_id is null and vendor_id is null and vendor_location_id is null)
      or (scope = 'site' and site_id is not null and vendor_id is null and vendor_location_id is null)
      or (scope = 'vendor_location' and site_id is null and vendor_id is null and vendor_location_id is not null)
      or (scope = 'vendor' and site_id is null and vendor_id is not null and vendor_location_id is null)
    );

create index if not exists fee_rules_vendor_effective_lookup
  on public.fee_rules(vendor_id, is_active, active_from desc)
  where scope = 'vendor';

alter table public.tax_rates
  add column if not exists vendor_id uuid references public.vendors(id) on delete cascade;

alter table public.tax_rates
  drop constraint if exists tax_rates_scope_target_check;

alter table public.tax_rates
  add constraint tax_rates_scope_target_check
    check (not (site_id is not null and vendor_id is not null));

create index if not exists tax_rates_vendor_effective_lookup
  on public.tax_rates(vendor_id, is_active, active_from desc);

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
  v_vendor_id uuid := nullif(p_rule->>'vendor_id', '')::uuid;
  v_vendor_location_id uuid := nullif(p_rule->>'vendor_location_id', '')::uuid;
  v_is_active boolean := (p_rule->>'is_active')::boolean;
begin
  if p_actor_id is null or p_rule is null or jsonb_typeof(p_rule) <> 'object'
     or length(btrim(coalesce(p_reason, ''))) < 8 or length(p_reason) > 500
     or length(v_name) < 3 or length(v_name) > 100
     or v_scope is null or v_scope not in ('platform', 'site', 'vendor_location', 'vendor')
     or v_calculation is null or v_calculation not in ('fixed', 'percentage')
     or v_amount is null
     or v_amount < 0 or v_amount > (case when v_calculation = 'percentage' then 100 else 100000 end)
     or v_priority is null or v_priority not between -1000 and 1000
     or v_active_from is null or (v_active_until is not null and v_active_until <= v_active_from)
     or v_is_active is null
     or (v_scope = 'platform' and (v_site_id is not null or v_vendor_id is not null or v_vendor_location_id is not null))
     or (v_scope = 'site' and (v_site_id is null or v_vendor_id is not null or v_vendor_location_id is not null))
     or (v_scope = 'vendor_location' and (v_site_id is not null or v_vendor_id is not null or v_vendor_location_id is null))
     or (v_scope = 'vendor' and (v_site_id is not null or v_vendor_id is null or v_vendor_location_id is not null))
     or (p_rule_id is null and v_scope in ('site', 'vendor_location')) then
    raise exception using errcode = 'P0001', message = 'INVALID_FEE_RULE';
  end if;
  if v_site_id is not null and not exists (
    select 1 from public.sites where id = v_site_id and is_active
  ) then
    raise exception using errcode = 'P0001', message = 'FEE_SITE_NOT_FOUND';
  end if;
  if v_vendor_id is not null and not exists (
    select 1 from public.vendors where id = v_vendor_id and status = 'approved'
  ) then
    raise exception using errcode = 'P0001', message = 'FEE_VENDOR_NOT_FOUND';
  end if;
  if v_vendor_location_id is not null and not exists (
    select 1 from public.vendor_locations where id = v_vendor_location_id and is_active
  ) then
    raise exception using errcode = 'P0001', message = 'FEE_LOCATION_NOT_FOUND';
  end if;

  perform set_config('app.audit_actor_id', p_actor_id::text, true);
  perform set_config('app.audit_reason', btrim(p_reason), true);
  perform set_config('app.audit_category', 'config', true);
  perform set_config('app.audit_ip_address', coalesce(p_ip_address::text, ''), true);
  perform set_config('app.audit_user_agent', left(coalesce(p_user_agent, ''), 500), true);

  if p_rule_id is null then
    insert into public.fee_rules(name, scope, site_id, vendor_id, vendor_location_id, fee_type,
      calculation_type, amount, currency, active_from, active_until, priority, is_active, updated_at)
    values (v_name, v_scope, v_site_id, v_vendor_id, v_vendor_location_id, 'service_fee',
      v_calculation, v_amount, 'ZAR', v_active_from, v_active_until, v_priority, v_is_active, v_now)
    returning * into v_rule;
  else
    select * into v_rule from public.fee_rules where id = p_rule_id for update;
    if not found or v_rule.fee_type <> 'service_fee' then
      raise exception using errcode = 'P0001', message = 'FEE_RULE_NOT_FOUND';
    end if;
    if v_rule.updated_at is distinct from p_expected_updated_at then
      raise exception using errcode = 'P0001', message = 'FEE_RULE_CONFLICT';
    end if;
    if v_scope in ('site', 'vendor_location')
       and (v_scope is distinct from v_rule.scope
         or v_site_id is distinct from v_rule.site_id
         or v_vendor_location_id is distinct from v_rule.vendor_location_id) then
      raise exception using errcode = 'P0001', message = 'INVALID_FEE_RULE';
    end if;
    update public.fee_rules set
      name = v_name, scope = v_scope, site_id = v_site_id, vendor_id = v_vendor_id,
      vendor_location_id = v_vendor_location_id, calculation_type = v_calculation,
      amount = v_amount, currency = 'ZAR', active_from = v_active_from,
      active_until = v_active_until, priority = v_priority, is_active = v_is_active,
      updated_at = v_now
    where id = p_rule_id returning * into v_rule;
  end if;

  return jsonb_build_object('rule', to_jsonb(v_rule));
end;
$$;

create or replace function public.save_admin_tax_rate(
  p_tax_rate_id uuid,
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
  v_rate public.tax_rates%rowtype;
  v_site_id uuid := nullif(p_rule->>'site_id', '')::uuid;
  v_vendor_id uuid := nullif(p_rule->>'vendor_id', '')::uuid;
  v_rate_value numeric := (p_rule->>'rate')::numeric;
  v_active_from timestamptz := (p_rule->>'active_from')::timestamptz;
  v_active_until timestamptz := nullif(p_rule->>'active_until', '')::timestamptz;
  v_is_active boolean := (p_rule->>'is_active')::boolean;
begin
  if p_rule is null or jsonb_typeof(p_rule) <> 'object'
     or nullif(btrim(p_rule->>'name'), '') is null or length(p_rule->>'name') > 100
     or v_rate_value is null or v_rate_value not between 0 and 100
     or v_active_from is null or v_is_active is null
     or (v_active_until is not null and v_active_until <= v_active_from)
     or (p_tax_rate_id is null and p_expected_updated_at is not null)
     or (p_tax_rate_id is not null and p_expected_updated_at is null)
     or p_actor_id is null or length(btrim(coalesce(p_reason, ''))) < 8
     or length(p_reason) > 500
     or (v_vendor_id is not null and v_site_id is not null)
     or (p_tax_rate_id is null and v_site_id is not null) then
    raise exception using errcode = 'P0001', message = 'INVALID_TAX_RATE';
  end if;
  if v_site_id is not null and not exists (
    select 1 from public.sites where id = v_site_id and is_active
  ) then
    raise exception using errcode = 'P0001', message = 'TAX_SITE_NOT_FOUND';
  end if;
  if v_vendor_id is not null and not exists (
    select 1 from public.vendors where id = v_vendor_id and status = 'approved'
  ) then
    raise exception using errcode = 'P0001', message = 'TAX_VENDOR_NOT_FOUND';
  end if;

  perform set_config('app.audit_actor_id', p_actor_id::text, true);
  perform set_config('app.audit_reason', btrim(p_reason), true);
  perform set_config('app.audit_category', 'config', true);
  perform set_config('app.audit_ip_address', coalesce(p_ip_address::text, ''), true);
  perform set_config('app.audit_user_agent', left(coalesce(p_user_agent, ''), 500), true);

  if p_tax_rate_id is null then
    insert into public.tax_rates(name, site_id, vendor_id, rate, active_from, active_until, is_active, updated_at)
    values (btrim(p_rule->>'name'), v_site_id, v_vendor_id, v_rate_value, v_active_from, v_active_until, v_is_active, clock_timestamp())
    returning * into v_rate;
  else
    select * into v_rate from public.tax_rates where id = p_tax_rate_id for update;
    if not found then raise exception using errcode = 'P0001', message = 'TAX_RATE_NOT_FOUND'; end if;
    if v_rate.updated_at is distinct from p_expected_updated_at then
      raise exception using errcode = 'P0001', message = 'TAX_RATE_CONFLICT';
    end if;
    if v_site_id is not null and v_site_id is distinct from v_rate.site_id then
      raise exception using errcode = 'P0001', message = 'INVALID_TAX_RATE';
    end if;
    update public.tax_rates set name = btrim(p_rule->>'name'), site_id = v_site_id,
      vendor_id = v_vendor_id, rate = v_rate_value, active_from = v_active_from,
      active_until = v_active_until, is_active = v_is_active, updated_at = clock_timestamp()
    where id = p_tax_rate_id returning * into v_rate;
  end if;

  return jsonb_build_object('rate', to_jsonb(v_rate));
end;
$$;

create or replace function private.apply_configured_corporate_quote_tax()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vendor_id uuid;
  v_site_id uuid;
  v_rate numeric := 0;
begin
  select vendor_id, site_id into v_vendor_id, v_site_id
    from public.orders where id = new.order_id;
  select rate into v_rate from public.tax_rates
   where is_active and active_from <= clock_timestamp()
     and (active_until is null or active_until > clock_timestamp())
     and (vendor_id = v_vendor_id or (vendor_id is null and site_id = v_site_id) or (vendor_id is null and site_id is null))
   order by (vendor_id is not null) desc, (site_id is not null) desc, active_from desc, id desc
   limit 1 for share;
  v_rate := coalesce(v_rate, 0);
  new.tax_rate := v_rate;
  new.tax := round(new.subtotal * v_rate / 100, 2);
  new.total := round(new.subtotal + new.service_fee + new.tax, 2);
  return new;
end;
$$;

create or replace function public.create_order_with_configured_tax(p_request jsonb, p_tax numeric, p_tax_rate numeric)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vendor_id uuid := (p_request->>'p_vendor_id')::uuid;
  v_site_id uuid := (p_request->>'p_site_id')::uuid;
  v_rule public.tax_rates%rowtype;
  v_rate numeric := 0;
  v_expected_tax numeric(12,2);
  v_result jsonb;
  v_order public.orders%rowtype;
begin
  select * into v_rule from public.tax_rates
   where is_active and active_from <= clock_timestamp()
     and (active_until is null or active_until > clock_timestamp())
     and (vendor_id = v_vendor_id or (vendor_id is null and site_id = v_site_id) or (vendor_id is null and site_id is null))
   order by (vendor_id is not null) desc, (site_id is not null) desc, active_from desc, id desc
   limit 1 for share;
  if found then v_rate := v_rule.rate; end if;
  v_expected_tax := round((p_request->>'p_subtotal')::numeric * v_rate / 100, 2);
  if p_tax_rate is distinct from v_rate or p_tax is distinct from v_expected_tax then
    raise exception using errcode = 'P0001', message = 'TAX_RATE_CHANGED';
  end if;

  v_result := public.create_order_with_inventory(
    (p_request->>'p_cart_id')::uuid, (p_request->>'p_user_id')::uuid,
    v_vendor_id, (p_request->>'p_vendor_location_id')::uuid,
    (p_request->>'p_collection_slot_id')::uuid, p_request->>'p_order_reference',
    v_site_id, nullif(p_request->>'p_building_id', '')::uuid,
    nullif(p_request->>'p_collection_point_id', '')::uuid, p_request->>'p_notes',
    p_request->>'p_idempotency_key', p_request->>'p_collection_reference_hash',
    p_request->>'p_collection_reference_last4', (p_request->>'p_subtotal')::numeric,
    (p_request->>'p_service_fee')::numeric,
    ((p_request->>'p_subtotal')::numeric + (p_request->>'p_service_fee')::numeric),
    p_request->>'p_currency', p_request->>'p_payment_idempotency_key', p_request->'p_items',
    (p_request->>'p_actor_id')::uuid, (p_request->>'p_expires_at')::timestamptz
  );
  if not coalesce((v_result->>'success')::boolean, false) then return v_result; end if;
  update public.orders set tax = v_expected_tax, tax_rate = v_rate,
    total = subtotal + service_fee + v_expected_tax, updated_at = clock_timestamp()
   where id = (v_result->'order'->>'id')::uuid returning * into v_order;
  update public.payments set amount = v_order.total where order_id = v_order.id
    and idempotency_key = p_request->>'p_payment_idempotency_key' and status = 'pending';
  return jsonb_set(v_result, '{order}', to_jsonb(v_order), true);
end;
$$;

create or replace function public.create_corporate_request_with_configured_tax(p_request jsonb, p_tax numeric, p_tax_rate numeric)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vendor_id uuid := (p_request->>'p_vendor_id')::uuid;
  v_location_id uuid := (p_request->>'p_vendor_location_id')::uuid;
  v_actual_vendor uuid;
  v_actual_site uuid;
  v_rule public.tax_rates%rowtype;
  v_rate numeric := 0;
  v_expected_tax numeric(12,2);
  v_result jsonb;
  v_order public.orders%rowtype;
begin
  select vendor_id, site_id into v_actual_vendor, v_actual_site
    from public.vendor_locations where id = v_location_id and is_active;
  if v_actual_vendor is distinct from v_vendor_id or v_actual_site is null then
    raise exception using errcode = 'P0001', message = 'CORPORATE_LOCATION_NOT_FOUND';
  end if;
  select * into v_rule from public.tax_rates
   where is_active and active_from <= clock_timestamp()
     and (active_until is null or active_until > clock_timestamp())
     and (vendor_id = v_vendor_id or (vendor_id is null and site_id = v_actual_site) or (vendor_id is null and site_id is null))
   order by (vendor_id is not null) desc, (site_id is not null) desc, active_from desc, id desc
   limit 1 for share;
  if found then v_rate := v_rule.rate; end if;
  v_expected_tax := round((p_request->>'p_subtotal')::numeric * v_rate / 100, 2);
  if p_tax_rate is distinct from v_rate or p_tax is distinct from v_expected_tax then
    raise exception using errcode = 'P0001', message = 'TAX_RATE_CHANGED';
  end if;
  v_result := public.create_corporate_catering_request(
    (p_request->>'p_user_id')::uuid, v_vendor_id, v_location_id,
    p_request->>'p_order_reference', p_request->>'p_idempotency_key',
    (p_request->>'p_subtotal')::numeric, (p_request->>'p_service_fee')::numeric,
    ((p_request->>'p_subtotal')::numeric + (p_request->>'p_service_fee')::numeric),
    p_request->>'p_currency', p_request->'p_items', p_request->>'p_event_name',
    (p_request->>'p_meeting_start_at')::timestamptz, (p_request->>'p_meeting_end_at')::timestamptz,
    (p_request->>'p_required_delivery_at')::timestamptz, p_request->>'p_venue',
    (p_request->>'p_attendee_count')::integer, p_request->'p_dietary_requirements',
    p_request->'p_allergy_requirements', p_request->>'p_delivery_setup_requirements',
    p_request->'p_serviceware_requirements', p_request->>'p_special_instructions',
    p_request->>'p_purchase_order_number', p_request->>'p_department',
    p_request->>'p_business_unit', p_request->>'p_cost_centre',
    nullif(p_request->>'p_floor_id', '')::uuid, nullif(p_request->>'p_on_behalf_of_user_id', '')::uuid,
    (p_request->>'p_actor_id')::uuid
  );
  if not coalesce((v_result->>'success')::boolean, false) then return v_result; end if;
  update public.orders set tax = v_expected_tax, tax_rate = v_rate,
    total = subtotal + service_fee + v_expected_tax, updated_at = clock_timestamp()
   where id = (v_result->'order'->>'id')::uuid returning * into v_order;
  update public.payments set amount = v_order.total where order_id = v_order.id and status = 'succeeded';
  return jsonb_set(v_result, '{order}', to_jsonb(v_order), true);
end;
$$;

revoke all on function public.save_admin_service_fee_rule(uuid, jsonb, uuid, text, timestamptz, inet, text) from public, anon, authenticated;
grant execute on function public.save_admin_service_fee_rule(uuid, jsonb, uuid, text, timestamptz, inet, text) to service_role;
revoke all on function public.save_admin_tax_rate(uuid, jsonb, uuid, text, timestamptz, inet, text) from public, anon, authenticated;
grant execute on function public.save_admin_tax_rate(uuid, jsonb, uuid, text, timestamptz, inet, text) to service_role;
revoke all on function public.create_order_with_configured_tax(jsonb, numeric, numeric) from public, anon, authenticated;
grant execute on function public.create_order_with_configured_tax(jsonb, numeric, numeric) to service_role;
revoke all on function public.create_corporate_request_with_configured_tax(jsonb, numeric, numeric) from public, anon, authenticated;
grant execute on function public.create_corporate_request_with_configured_tax(jsonb, numeric, numeric) to service_role;
