-- Admin-managed cancellation policies and atomic customer/admin cancellation.

create or replace function public.save_admin_cancellation_rule(
  p_vendor_location_id uuid,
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
  v_rule public.cancellation_rules%rowtype;
  v_cutoff integer := (p_rule->>'cutoff_minutes_before_collection')::integer;
  v_allow_paid boolean := (p_rule->>'allow_cancel_after_payment')::boolean;
  v_refund_percent numeric := (p_rule->>'default_refund_percentage')::numeric;
  v_admin_override boolean := (p_rule->>'admin_override_allowed')::boolean;
begin
  if p_vendor_location_id is null or p_actor_id is null or p_rule is null
     or jsonb_typeof(p_rule) <> 'object'
     or length(btrim(coalesce(p_reason, ''))) < 8 or length(p_reason) > 500
     or v_cutoff is null or v_cutoff not between 0 and 1440
     or v_allow_paid is null or v_admin_override is null
     or v_refund_percent is null or v_refund_percent not between 0 and 100 then
    raise exception using errcode = 'P0001', message = 'INVALID_CANCELLATION_RULE';
  end if;

  perform 1 from public.vendor_locations where id = p_vendor_location_id and is_active = true;
  if not found then
    raise exception using errcode = 'P0001', message = 'CANCELLATION_LOCATION_NOT_FOUND';
  end if;

  perform set_config('app.audit_actor_id', p_actor_id::text, true);
  perform set_config('app.audit_reason', btrim(p_reason), true);
  perform set_config('app.audit_category', 'config', true);
  perform set_config('app.audit_ip_address', coalesce(p_ip_address::text, ''), true);
  perform set_config('app.audit_user_agent', left(coalesce(p_user_agent, ''), 500), true);

  select * into v_rule from public.cancellation_rules
   where vendor_location_id = p_vendor_location_id for update;
  if p_expected_updated_at is null then
    if found then
      raise exception using errcode = 'P0001', message = 'CANCELLATION_RULE_EXISTS';
    end if;
    insert into public.cancellation_rules(vendor_location_id, cutoff_minutes_before_collection,
      allow_cancel_after_payment, default_refund_percentage, admin_override_allowed, updated_at)
    values (p_vendor_location_id, v_cutoff, v_allow_paid, v_refund_percent, v_admin_override, clock_timestamp())
    returning * into v_rule;
  else
    if not found or v_rule.updated_at is distinct from p_expected_updated_at then
      raise exception using errcode = 'P0001', message = 'CANCELLATION_RULE_CONFLICT';
    end if;
    update public.cancellation_rules set
      cutoff_minutes_before_collection = v_cutoff,
      allow_cancel_after_payment = v_allow_paid,
      default_refund_percentage = v_refund_percent,
      admin_override_allowed = v_admin_override,
      updated_at = clock_timestamp()
    where vendor_location_id = p_vendor_location_id returning * into v_rule;
  end if;

  return jsonb_build_object('rule', to_jsonb(v_rule));
end;
$$;

create or replace function public.cancel_order_with_policy(
  p_order_id uuid,
  p_actor_id uuid,
  p_is_admin boolean,
  p_reason text,
  p_ip_address inet default null,
  p_user_agent text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_rule public.cancellation_rules%rowtype;
  v_payment public.payments%rowtype;
  v_slot_starts_at timestamptz;
  v_override boolean := false;
  v_refund_percent numeric := 100;
  v_refund_amount numeric := 0;
  v_refund jsonb := null;
  v_reason text := left(btrim(coalesce(p_reason, 'Order cancellation requested')), 500);
  v_now timestamptz := clock_timestamp();
  v_refunds_total numeric := 0;
begin
  if p_order_id is null or p_actor_id is null or p_is_admin is null then
    raise exception using errcode = 'P0001', message = 'INVALID_CANCELLATION_REQUEST';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_FOUND';
  end if;
  if not p_is_admin and v_order.user_id <> p_actor_id then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_OWNED';
  end if;
  if (p_is_admin and v_order.status not in ('payment_pending','submitted','payment_confirmed','received_by_vendor','accepted','preparing','ready_for_collection'))
     or (not p_is_admin and v_order.status not in ('payment_pending','submitted','payment_confirmed','received_by_vendor','accepted')) then
    raise exception using errcode = 'P0001', message = 'ORDER_NOT_CANCELLABLE';
  end if;

  select * into v_rule from public.cancellation_rules where vendor_location_id = v_order.vendor_location_id for share;
  if found then
    v_refund_percent := v_rule.default_refund_percentage;
    v_override := p_is_admin and v_rule.admin_override_allowed;
  end if;
  if v_order.collection_slot_id is not null then
    select starts_at into v_slot_starts_at from public.collection_slots where id = v_order.collection_slot_id;
  end if;
  if not v_override and v_slot_starts_at is not null
     and v_now >= v_slot_starts_at - make_interval(mins => coalesce(v_rule.cutoff_minutes_before_collection, 15)) then
    raise exception using errcode = 'P0001', message = 'CANCELLATION_CUTOFF_PASSED';
  end if;
  if not v_override and v_order.payment_status in ('succeeded','partially_refunded')
     and not coalesce(v_rule.allow_cancel_after_payment, true) then
    raise exception using errcode = 'P0001', message = 'PAID_CANCELLATION_DISABLED';
  end if;

  perform set_config('app.audit_actor_id', p_actor_id::text, true);
  perform set_config('app.audit_reason', v_reason, true);
  perform set_config('app.audit_category', 'lifecycle', true);
  perform set_config('app.audit_ip_address', coalesce(p_ip_address::text, ''), true);
  perform set_config('app.audit_user_agent', left(coalesce(p_user_agent, ''), 500), true);

  if v_order.payment_status in ('succeeded','partially_refunded') then
    select * into v_payment from public.payments
     where order_id = p_order_id and status = 'succeeded'
     order by paid_at desc nulls last, created_at desc limit 1 for update;
    if not found then
      raise exception using errcode = 'P0001', message = 'PAID_PAYMENT_NOT_FOUND';
    end if;
    select coalesce(sum(amount), 0) into v_refunds_total from public.refunds
     where payment_id = v_payment.id and status in ('pending','processing','succeeded');
    v_refund_amount := least(
      round(v_order.total * v_refund_percent / 100, 2),
      greatest(v_payment.amount - v_refunds_total, 0)
    );
    if v_refund_amount > 0 then
      insert into public.refunds as created_refund(payment_id, order_id, status, amount, reason, requested_by)
      values (v_payment.id, p_order_id, 'pending', v_refund_amount, v_reason, p_actor_id)
      returning to_jsonb(created_refund) into v_refund;
    end if;
  end if;

  update public.orders set status = 'cancelled', cancellation_reason = v_reason,
    cancelled_at = v_now, updated_at = v_now where id = p_order_id returning * into v_order;
  return jsonb_build_object('order', to_jsonb(v_order), 'refund', v_refund);
end;
$$;

revoke all on function public.save_admin_cancellation_rule(uuid, jsonb, uuid, text, timestamptz, inet, text) from public, anon, authenticated;
grant execute on function public.save_admin_cancellation_rule(uuid, jsonb, uuid, text, timestamptz, inet, text) to service_role;
revoke all on function public.cancel_order_with_policy(uuid, uuid, boolean, text, inet, text) from public, anon, authenticated;
grant execute on function public.cancel_order_with_policy(uuid, uuid, boolean, text, inet, text) to service_role;
