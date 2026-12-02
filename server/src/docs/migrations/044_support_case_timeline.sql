-- Extend employee complaints into the single source of truth for support cases.
-- Apply 043_platform_staff_data_scope.sql before this migration.

alter table public.complaints
  add column if not exists priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'urgent')),
  add column if not exists first_response_at timestamptz;

insert into public.complaint_categories (name)
values
  ('Order problem'),
  ('Missing or incorrect items'),
  ('Food quality or safety'),
  ('Collection or pickup'),
  ('Payment or refund'),
  ('Vendor service'),
  ('App or account issue'),
  ('Other')
on conflict (name) do nothing;

create index if not exists idx_complaints_priority_created
  on public.complaints(priority, created_at asc);
create index if not exists idx_complaints_assigned_status_created
  on public.complaints(assigned_to, status, created_at asc);

create table if not exists public.complaint_events (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  actor_user_id uuid references public.profiles(id) on delete set null,
  event_type text not null check (event_type in ('case_created', 'reply', 'internal_note', 'assignment', 'status_change')),
  visibility text not null check (visibility in ('public', 'internal')),
  body text not null default '',
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now(),
  check (
    (event_type in ('internal_note', 'assignment') and visibility = 'internal')
    or (event_type in ('case_created', 'reply', 'status_change') and visibility = 'public')
  )
);

create index if not exists idx_complaint_events_case_created
  on public.complaint_events(complaint_id, created_at asc, id asc);

alter table public.complaint_events enable row level security;
alter table public.complaint_events force row level security;
revoke all on public.complaint_events from public, anon, authenticated;
grant all on public.complaint_events to service_role;
grant select on public.complaint_events to authenticated;

drop policy if exists complaint_events_case_visibility on public.complaint_events;
create policy complaint_events_case_visibility on public.complaint_events
for select to authenticated using (
  exists (
    select 1 from public.complaints c
    where c.id = complaint_id
      and (
        (c.user_id = (select auth.uid()) and visibility = 'public')
        or (c.assigned_to = (select auth.uid()) and (select private.is_support()))
        or (select private.is_admin())
      )
  )
);
