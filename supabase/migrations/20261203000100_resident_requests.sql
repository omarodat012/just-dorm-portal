-- Run after schema.sql. This service has separate storage and access grants from maintenance.
begin;

create table if not exists public.resident_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null default auth.uid() references public.profiles(id),
  dorm_id_snapshot text not null,
  room_number text not null,
  floor integer not null,
  category text not null check (category in
    ('room_cleaning','linens_towels','cleaning_supplies','hygiene_supplies','roommate_conflict','other_admin')),
  description text not null check (char_length(btrim(description)) between 1 and 4000),
  privacy_level text generated always as
    (case when category = 'roommate_conflict' then 'confidential' else 'standard' end) stored,
  status text not null default 'pending' check (status in ('pending','in_progress','completed','rejected')),
  assigned_to uuid references public.profiles(id),
  staff_note text check (char_length(staff_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists resident_requests_by_student on public.resident_requests(student_id, created_at desc);

create table if not exists public.resident_request_timeline (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.resident_requests(id),
  actor_id uuid not null references public.profiles(id),
  actor_role public.user_role not null,
  status text not null,
  staff_note text,
  occurred_at timestamptz not null
);
create index if not exists resident_events_by_request on public.resident_request_timeline(request_id, occurred_at);

alter table public.resident_requests enable row level security;
alter table public.resident_request_timeline enable row level security;
revoke all on public.resident_requests, public.resident_request_timeline from public, anon, authenticated;
grant select on public.resident_requests, public.resident_request_timeline to authenticated;
grant insert (id,student_id,category,description) on public.resident_requests to authenticated;
grant update (status,staff_note) on public.resident_requests to authenticated;

drop policy if exists resident_requests_read on public.resident_requests;
create policy resident_requests_read on public.resident_requests for select to authenticated using (
  (student_id = (select auth.uid()) and (select dorm_private.active_role()) = 'student')
  or (select dorm_private.active_role()) in ('supervisor','front_office','owner','super_admin')
);
drop policy if exists resident_requests_submit on public.resident_requests;
create policy resident_requests_submit on public.resident_requests for insert to authenticated with check (
  student_id = (select auth.uid()) and (select dorm_private.active_role()) = 'student'
);
drop policy if exists resident_requests_review on public.resident_requests;
create policy resident_requests_review on public.resident_requests for update to authenticated
using ((select dorm_private.active_role()) in ('supervisor','front_office','owner','super_admin'))
with check ((select dorm_private.active_role()) in ('supervisor','front_office','owner','super_admin'));
drop policy if exists resident_events_read on public.resident_request_timeline;
create policy resident_events_read on public.resident_request_timeline for select to authenticated using (
  exists (select 1 from public.resident_requests r where r.id = request_id)
);

create or replace function dorm_private.prepare_resident_request() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    select p.unique_dorm_id, p.room_number, p.floor_number
      into strict new.dorm_id_snapshot, new.room_number, new.floor
      from public.profiles p where p.id = auth.uid() and p.role = 'student' and p.status = 'approved';
    new.description := btrim(new.description);
  else
    if new.status <> old.status and new.status = 'pending' then
      raise exception 'Invalid resident request transition' using errcode = '22023';
    end if;
    new.staff_note := nullif(btrim(new.staff_note),'');
    if new.status = old.status and new.staff_note is not distinct from old.staff_note then return old; end if;
    new.assigned_to := coalesce(old.assigned_to, auth.uid());
    new.updated_at := clock_timestamp();
    if new.status <> 'completed' then new.completed_at := null;
    elsif old.status <> 'completed' then new.completed_at := new.updated_at;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists prepare_resident_request on public.resident_requests;
create trigger prepare_resident_request before insert or update on public.resident_requests
for each row execute function dorm_private.prepare_resident_request();

create or replace function dorm_private.audit_resident_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.status = old.status and new.staff_note is not distinct from old.staff_note then return new; end if;
  insert into public.resident_request_timeline(request_id,actor_id,actor_role,status,staff_note,occurred_at)
    values(new.id,auth.uid(),dorm_private.active_role(),new.status,new.staff_note,new.updated_at);
  return new;
end $$;
drop trigger if exists audit_resident_request on public.resident_requests;
create trigger audit_resident_request after insert or update on public.resident_requests
for each row execute function dorm_private.audit_resident_request();
revoke execute on function dorm_private.prepare_resident_request(), dorm_private.audit_resident_request() from public, anon, authenticated;
commit;
