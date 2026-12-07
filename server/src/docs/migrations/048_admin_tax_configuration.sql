-- Admin-managed tax rates, immutable order tax snapshots, and atomic audit writes.

alter table public.tax_rates
  add column if not exists updated_at timestamptz not null default clock_timestamp();

alter table public.orders
  add column if not exists tax_rate numeric(8,5) not null default 0
  check (tax_rate between 0 and 100);

alter table public.corporate_quotes
  add column if not exists tax_rate numeric(8,5) not null default 0
  check (tax_rate between 0 and 100);

create index if not exists tax_rates_effective_lookup
  on public.tax_rates(site_id, is_active, active_from desc);

create or replace function private.apply_configured_corporate_quote_tax()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_site_id uuid;
  v_rate numeric := 0;
begin
  select site_id into v_site_id from public.orders where id = new.order_id;
  select rate into v_rate from public.tax_rates
   where is_active and active_from <= clock_timestamp()
     and (active_until is null or active_until > clock_timestamp())
     and (site_id = v_site_id or site_id is null)
   order by (site_id is not null) desc, active_from desc, id desc limit 1 for share;
  v_rate := coalesce(v_rate, 0);
  new.tax_rate := v_rate;
  new.tax := round(new.subtotal * v_rate / 100, 2);
  new.total := round(new.subtotal + new.service_fee + new.tax, 2);
  return new;
end;
$$;

drop trigger if exists apply_configured_corporate_quote_tax on public.corporate_quotes;
create trigger apply_configured_corporate_quote_tax
  before insert or update of order_id, subtotal, service_fee, tax on public.corporate_quotes
  for each row execute function private.apply_configured_corporate_quote_tax();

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
     or length(p_reason) > 500 then
    raise exception using errcode = 'P0001', message = 'INVALID_TAX_RATE';
  end if;
  if v_site_id is not null and not exists (
    select 1 from public.sites where id = v_site_id and is_active
  ) then
    raise exception using errcode = 'P0001', message = 'TAX_SITE_NOT_FOUND';
  end if;

  perform set_config('app.audit_actor_id', p_actor_id::text, true);
  perform set_config('app.audit_reason', btrim(p_reason), true);
  perform set_config('app.audit_category', 'config', true);
  perform set_config('app.audit_ip_address', coalesce(p_ip_address::text, ''), true);
  perform set_config('app.audit_user_agent', left(coalesce(p_user_agent, ''), 500), true);

  if p_tax_rate_id is null then
    insert into public.tax_rates(name, site_id, rate, active_from, active_until, is_active, updated_at)
    values (btrim(p_rule->>'name'), v_site_id, v_rate_value, v_active_from, v_active_until, v_is_active, clock_timestamp())
    returning * into v_rate;
  else
    select * into v_rate from public.tax_rates where id = p_tax_rate_id for update;
    if not found then raise exception using errcode = 'P0001', message = 'TAX_RATE_NOT_FOUND'; end if;
    if v_rate.updated_at is distinct from p_expected_updated_at then
      raise exception using errcode = 'P0001', message = 'TAX_RATE_CONFLICT';
    end if;
    update public.tax_rates set name = btrim(p_rule->>'name'), site_id = v_site_id,
      rate = v_rate_value, active_from = v_active_from, active_until = v_active_until,
      is_active = v_is_active, updated_at = clock_timestamp()
    where id = p_tax_rate_id returning * into v_rate;
  end if;

  return jsonb_build_object('rate', to_jsonb(v_rate));
end;
$$;

-- The existing checkout RPC remains the inventory authority. This wrapper
-- applies the current tax contract and updates the order and payment atomically.
create or replace function public.create_order_with_configured_tax(p_request jsonb, p_tax numeric, p_tax_rate numeric)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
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
     and (site_id = v_site_id or site_id is null)
   order by (site_id is not null) desc, active_from desc, id desc
   limit 1 for share;
  if found then v_rate := v_rule.rate; end if;
  v_expected_tax := round((p_request->>'p_subtotal')::numeric * v_rate / 100, 2);
  if p_tax_rate is distinct from v_rate or p_tax is distinct from v_expected_tax then
    raise exception using errcode = 'P0001', message = 'TAX_RATE_CHANGED';
  end if;

  v_result := public.create_order_with_inventory(
    (p_request->>'p_cart_id')::uuid, (p_request->>'p_user_id')::uuid,
    (p_request->>'p_vendor_id')::uuid, (p_request->>'p_vendor_location_id')::uuid,
    (p_request->>'p_collection_slot_id')::uuid, p_request->>'p_order_reference',
    (p_request->>'p_site_id')::uuid, nullif(p_request->>'p_building_id', '')::uuid,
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
  v_site_id uuid := (p_request->>'p_vendor_location_id')::uuid;
  v_actual_site uuid;
  v_rule public.tax_rates%rowtype;
  v_rate numeric := 0;
  v_expected_tax numeric(12,2);
  v_result jsonb;
  v_order public.orders%rowtype;
begin
  select site_id into v_actual_site from public.vendor_locations where id = v_site_id and is_active;
  if v_actual_site is null then raise exception using errcode = 'P0001', message = 'CORPORATE_LOCATION_NOT_FOUND'; end if;
  select * into v_rule from public.tax_rates
   where is_active and active_from <= clock_timestamp()
     and (active_until is null or active_until > clock_timestamp())
     and (site_id = v_actual_site or site_id is null)
   order by (site_id is not null) desc, active_from desc, id desc limit 1 for share;
  if found then v_rate := v_rule.rate; end if;
  v_expected_tax := round((p_request->>'p_subtotal')::numeric * v_rate / 100, 2);
  if p_tax_rate is distinct from v_rate or p_tax is distinct from v_expected_tax then
    raise exception using errcode = 'P0001', message = 'TAX_RATE_CHANGED';
  end if;
  v_result := public.create_corporate_catering_request(
    (p_request->>'p_user_id')::uuid, (p_request->>'p_vendor_id')::uuid,
    (p_request->>'p_vendor_location_id')::uuid, p_request->>'p_order_reference',
    p_request->>'p_idempotency_key', (p_request->>'p_subtotal')::numeric,
    (p_request->>'p_service_fee')::numeric,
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

revoke all on function public.save_admin_tax_rate(uuid, jsonb, uuid, text, timestamptz, inet, text) from public, anon, authenticated;
grant execute on function public.save_admin_tax_rate(uuid, jsonb, uuid, text, timestamptz, inet, text) to service_role;
revoke all on function public.create_order_with_configured_tax(jsonb, numeric, numeric) from public, anon, authenticated;
grant execute on function public.create_order_with_configured_tax(jsonb, numeric, numeric) to service_role;
revoke all on function public.create_corporate_request_with_configured_tax(jsonb, numeric, numeric) from public, anon, authenticated;
grant execute on function public.create_corporate_request_with_configured_tax(jsonb, numeric, numeric) to service_role;
