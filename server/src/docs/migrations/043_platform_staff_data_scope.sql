-- Scope platform staff reads to their approved responsibilities.
-- Support can see only the order/customer context for cases assigned to them.
-- Auditors read audit/security events without broad access to operational data.

create or replace function private.can_view_order(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.orders o
    where o.id = p_order_id
      and (
        o.user_id = (select auth.uid())
        or (select private.is_vendor_member(o.vendor_id))
        or (select private.is_admin())
        or (select private.is_finance())
        or (
          (select private.is_support())
          and exists (
            select 1 from public.complaints c
            where c.order_id = o.id and c.assigned_to = (select auth.uid())
          )
        )
      )
  );
$$;

create or replace function private.can_view_corporate_order(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.corporate_orders co
    join public.orders o on o.id = co.order_id
    where co.order_id = p_order_id
      and (
        co.requester_user_id = (select auth.uid())
        or co.on_behalf_of_user_id = (select auth.uid())
        or exists (
          select 1 from public.corporate_approval_steps cas
          where cas.order_id = p_order_id and cas.approver_user_id = (select auth.uid())
        )
        or (select private.is_vendor_member(o.vendor_id))
        or (select private.is_admin())
        or (select private.is_finance())
        or (
          (select private.is_support())
          and exists (
            select 1 from public.complaints c
            where c.order_id = p_order_id and c.assigned_to = (select auth.uid())
          )
        )
      )
  );
$$;

drop policy if exists profiles_self_or_admin on public.profiles;
create policy profiles_self_or_admin on public.profiles
for select to authenticated
using (
  id = (select auth.uid())
  or (select private.is_admin())
  or (
    (select private.is_support())
    and exists (
      select 1 from public.complaints c
      where c.user_id = profiles.id and c.assigned_to = (select auth.uid())
    )
  )
);

drop policy if exists user_roles_self_or_admin on public.user_roles;
create policy user_roles_self_or_admin on public.user_roles
for select to authenticated
using (
  user_id = (select auth.uid())
  or (select private.is_admin())
);

drop policy if exists orders_owner_or_authorized on public.orders;
create policy orders_owner_or_authorized on public.orders
for select to authenticated
using (
  user_id = (select auth.uid())
  or (select private.is_vendor_member(vendor_id))
  or (select private.is_admin())
  or (select private.is_finance())
  or (
    (select private.is_support())
    and exists (
      select 1 from public.complaints c
      where c.order_id = orders.id and c.assigned_to = (select auth.uid())
    )
  )
);

drop policy if exists payments_authorized on public.payments;
create policy payments_authorized on public.payments
for select to authenticated
using (exists (
  select 1 from public.orders o
  where o.id = order_id
    and (
      o.user_id = (select auth.uid())
      or (select private.is_vendor_member(o.vendor_id))
      or (select private.is_admin())
      or (select private.is_finance())
    )
));

drop policy if exists refunds_authorized on public.refunds;
create policy refunds_authorized on public.refunds
for select to authenticated
using (exists (
  select 1 from public.orders o
  where o.id = order_id
    and (
      o.user_id = (select auth.uid())
      or (select private.is_vendor_member(o.vendor_id))
      or (select private.is_admin())
      or (select private.is_finance())
    )
));

drop policy if exists ratings_owner_or_authorized on public.ratings;
create policy ratings_owner_or_authorized on public.ratings
for select to authenticated using (
  user_id = (select auth.uid())
  or (select private.is_vendor_member(vendor_id))
  or (select private.is_admin())
  or (
    (select private.is_support())
    and exists (
      select 1 from public.complaints c
      where c.order_id = ratings.order_id and c.assigned_to = (select auth.uid())
    )
  )
);

drop policy if exists complaint_owner_or_authorized on public.complaints;
create policy complaint_owner_or_authorized on public.complaints
for select to authenticated using (
  user_id = (select auth.uid())
  or (assigned_to = (select auth.uid()) and (select private.is_support()))
  or (select private.is_admin())
  or (vendor_id is not null and (select private.is_vendor_member(vendor_id)))
);

drop policy if exists corporate_orders_authorized on public.corporate_orders;
create policy corporate_orders_authorized on public.corporate_orders
for select to authenticated using ((select private.can_view_corporate_order(order_id)));
