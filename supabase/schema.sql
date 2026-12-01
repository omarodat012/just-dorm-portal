-- Initial Phase 2 migration for a fresh Supabase project. Run as postgres.
begin;

create schema if not exists dorm_private;
revoke all on schema dorm_private from public;
grant usage on schema dorm_private to authenticated;

create type public.user_role as enum ('super_admin','owner','front_office','supervisor','housekeeping','technician','student');
create type public.account_status as enum ('pending','approved','rejected');
create type public.order_status as enum ('pending','accepted','scheduled','completed');

create function dorm_private.dorm_id(full_name text, room_number text) returns text
language sql immutable strict set search_path = '' as $$
  select (pg_catalog.regexp_split_to_array(pg_catalog.regexp_replace(full_name, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '[[:space:]]+'))[1]
         || '-' || pg_catalog.btrim(room_number)
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 150),
  email text not null,
  phone text check (char_length(phone) <= 50),
  role public.user_role not null default 'student',
  status public.account_status not null default 'pending',
  university_id text,
  floor_number integer,
  room_number text,
  unique_dorm_id text generated always as (
    case when role = 'student' then dorm_private.dorm_id(full_name, room_number) end
  ) stored,
  permissions jsonb not null default '{}' check (jsonb_typeof(permissions) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (role <> 'student' or (
    university_id is not null and char_length(btrim(university_id)) between 1 and 50
    and floor_number is not null and floor_number >= 0
    and room_number is not null and char_length(btrim(room_number)) between 1 and 40))
);
-- Pending registrations can show the requested ID. Approval reserves it.
create unique index profiles_approved_dorm_id on public.profiles (lower(unique_dorm_id))
  where role = 'student' and status = 'approved';
create unique index profiles_single_technician on public.profiles (role)
  where role = 'technician' and status = 'approved';

create table public.room_change_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id),
  current_room text not null,
  current_unique_id text not null,
  requested_floor integer not null check (requested_floor >= 0),
  requested_room text not null check (char_length(btrim(requested_room)) between 1 and 40),
  requested_unique_id text not null,
  reason text not null check (char_length(btrim(reason)) between 1 and 1000),
  status public.account_status not null default 'pending',
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index one_pending_room_change on public.room_change_requests(student_id) where status = 'pending';
create index room_changes_by_student on public.room_change_requests(student_id);

create table public.maintenance_orders (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id),
  category text not null check (category in ('plumbing','electrical','furniture','other')),
  description text not null check (char_length(btrim(description)) between 1 and 4000),
  photo_url text,
  status public.order_status not null default 'pending',
  accepted_by uuid references public.profiles(id),
  accepted_at timestamptz,
  scheduled_for timestamptz,
  progress_note text,
  completed_at timestamptz,
  rating smallint check (rating between 1 and 5),
  feedback text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_by_student on public.maintenance_orders(student_id);

-- Store full precision UTC timestamps. UI displays to the minute in Asia/Amman.
create table public.order_timeline (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.maintenance_orders(id),
  actor_id uuid not null references public.profiles(id),
  actor_name text not null,
  action text not null default 'submitted',
  status public.order_status not null,
  note text,
  occurred_at timestamptz not null default now()
);
create index timeline_by_order on public.order_timeline(order_id, occurred_at, id);

create function dorm_private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger touch_profile before update on public.profiles for each row execute function dorm_private.touch_updated_at();
create trigger touch_order before update on public.maintenance_orders for each row execute function dorm_private.touch_updated_at();

-- Only allow the public signup roles. Ignore metadata status and permissions.
create function dorm_private.handle_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  metadata jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  requested_role text := coalesce(metadata->>'role', 'student');
begin
  if requested_role not in ('student','owner','front_office','supervisor','housekeeping','technician') then
    raise exception 'Invalid signup role' using errcode = '22023';
  end if;
  insert into public.profiles(id, full_name, email, phone, role, status, university_id, floor_number, room_number)
  values (new.id, btrim(metadata->>'full_name'), new.email, nullif(btrim(metadata->>'phone'),''),
    requested_role::public.user_role, 'pending',
    case when requested_role = 'student' then btrim(metadata->>'university_id') end,
    case when requested_role = 'student' then (metadata->>'floor_number')::integer end,
    case when requested_role = 'student' then btrim(metadata->>'room_number') end);
  return new;
end $$;
create trigger dorm_signup after insert on auth.users for each row execute function dorm_private.handle_signup();

create function dorm_private.sync_auth_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end $$;
create trigger dorm_auth_email after update of email on auth.users for each row
when (old.email is distinct from new.email) execute function dorm_private.sync_auth_email();

create function dorm_private.preserve_dorm_id() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and old.role = 'student' and
    dorm_private.dorm_id(old.full_name, old.room_number)
      is distinct from dorm_private.dorm_id(new.full_name, old.room_number) then
    raise exception 'Contact edits cannot change the dorm ID' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guard_contact_edit before update of full_name on public.profiles
for each row execute function dorm_private.preserve_dorm_id();

-- Read roles from the approved database profile on every request.
create function dorm_private.active_role() returns public.user_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = (select auth.uid()) and status = 'approved'
$$;

alter table public.profiles enable row level security;
alter table public.room_change_requests enable row level security;
alter table public.maintenance_orders enable row level security;
alter table public.order_timeline enable row level security;
revoke all on public.profiles, public.room_change_requests, public.maintenance_orders, public.order_timeline from anon, authenticated;
grant select on public.profiles, public.room_change_requests, public.maintenance_orders, public.order_timeline to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

create policy profile_read on public.profiles for select to authenticated using (
  id = (select auth.uid()) or (select dorm_private.active_role()) in ('super_admin','owner')
  or (role = 'student' and (select dorm_private.active_role()) in ('supervisor','front_office'))
);
-- Owners are read-only. Students can correct names without changing the generated ID.
create policy profile_edit_contact on public.profiles for update to authenticated
using (id = (select auth.uid()) and coalesce((select dorm_private.active_role()) <> 'owner', true))
with check (id = (select auth.uid()));
create policy room_change_read on public.room_change_requests for select to authenticated using (
  (student_id = (select auth.uid()) and (select dorm_private.active_role()) = 'student')
  or (select dorm_private.active_role()) in ('super_admin','owner','supervisor','front_office')
);
create policy order_read on public.maintenance_orders for select to authenticated using (
  (student_id = (select auth.uid()) and (select dorm_private.active_role()) = 'student')
  or (select dorm_private.active_role()) in ('super_admin','owner','front_office','supervisor','housekeeping','technician')
);
create policy timeline_read on public.order_timeline for select to authenticated using (
  exists (select 1 from public.maintenance_orders o where o.id = order_id)
);

-- Protected writes are RPCs. Every privileged RPC checks the actor and state itself.
create function public.review_registration(profile_id uuid, decision public.account_status) returns void
language plpgsql security definer set search_path = '' as $$
declare actor public.user_role := dorm_private.active_role();
begin
  if actor is null or actor not in ('super_admin','supervisor','front_office')
    or decision is null or decision not in ('approved','rejected') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  update public.profiles set status = decision
    where id = profile_id and status = 'pending' and (role = 'student' or actor = 'super_admin');
  if not found then raise exception 'Registration unavailable' using errcode = 'P0001'; end if;
end $$;

create function public.update_staff(profile_id uuid, new_role public.user_role, new_permissions jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if dorm_private.active_role() is distinct from 'super_admin'::public.user_role
    or new_role is null or new_role = 'student' or profile_id = auth.uid() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  update public.profiles set role = new_role, permissions = coalesce(new_permissions, permissions)
    where id = profile_id and role <> 'student';
  if not found then raise exception 'Staff account unavailable' using errcode = 'P0001'; end if;
end $$;

create function public.request_room_change(new_floor integer, new_room text, change_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare student public.profiles%rowtype;
begin
  select * into student from public.profiles where id = auth.uid() for update;
  if student.role is distinct from 'student'::public.user_role or student.status is distinct from 'approved'::public.account_status then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if new_floor = student.floor_number and btrim(new_room) = student.room_number then
    raise exception 'No assignment change' using errcode = '22023';
  end if;
  insert into public.room_change_requests(student_id,current_room,current_unique_id,requested_floor,requested_room,requested_unique_id,reason)
    values (student.id,student.room_number,student.unique_dorm_id,new_floor,btrim(new_room),
      dorm_private.dorm_id(student.full_name,new_room),btrim(change_reason));
end $$;

create function public.review_room_change(request_id uuid, decision public.account_status) returns void
language plpgsql security definer set search_path = '' as $$
declare
  request public.room_change_requests%rowtype;
  actor public.user_role := dorm_private.active_role();
begin
  if actor is null or actor not in ('super_admin','supervisor','front_office')
    or decision is null or decision not in ('approved','rejected') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  select * into request from public.room_change_requests where id = request_id and status = 'pending' for update;
  if not found then raise exception 'Room request unavailable' using errcode = 'P0001'; end if;
  if decision = 'approved' then
    update public.profiles set floor_number = request.requested_floor, room_number = request.requested_room
      where id = request.student_id and role = 'student' and status = 'approved'
        and room_number = request.current_room and unique_dorm_id = request.current_unique_id
        and dorm_private.dorm_id(full_name,request.requested_room) = request.requested_unique_id;
    if not found then raise exception 'Student assignment changed' using errcode = 'P0001'; end if;
  end if;
  update public.room_change_requests set status = decision, reviewed_by = auth.uid(), reviewed_at = now()
    where id = request.id;
end $$;

-- Private maintenance images use the student UUID as their first path segment.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('maintenance-photos','maintenance-photos',false,5242880,array['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif']);

create policy maintenance_photo_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'maintenance-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select dorm_private.active_role()) = 'student'
);
create policy maintenance_photo_read on storage.objects for select to authenticated using (
  bucket_id = 'maintenance-photos' and (
    ((storage.foldername(name))[1] = (select auth.uid())::text and (select dorm_private.active_role()) = 'student')
    or exists (select 1 from public.maintenance_orders o where o.photo_url = name)
  )
);
create policy maintenance_photo_cleanup on storage.objects for delete to authenticated using (
  bucket_id = 'maintenance-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select dorm_private.active_role()) = 'student'
  and not exists (select 1 from public.maintenance_orders o where o.photo_url = name)
);

create function public.submit_maintenance(issue_category text, issue_description text, attachment_path text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  order_id uuid;
  student public.profiles%rowtype;
begin
  select * into student from public.profiles where id = auth.uid();
  if student.role is distinct from 'student'::public.user_role or student.status is distinct from 'approved'::public.account_status then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if attachment_path is not null and (
    split_part(attachment_path,'/',1) <> student.id::text or
    not exists (select 1 from storage.objects where bucket_id = 'maintenance-photos' and name = attachment_path)
  ) then raise exception 'Invalid attachment' using errcode = '22023'; end if;
  insert into public.maintenance_orders(student_id,category,description,photo_url)
    values (student.id,issue_category,btrim(issue_description),attachment_path) returning id into order_id;
  insert into public.order_timeline(order_id,actor_id,actor_name,status)
    values (order_id,student.id,student.full_name,'pending');
end $$;

revoke execute on all functions in schema dorm_private from public, anon, authenticated;
grant execute on function dorm_private.active_role(), dorm_private.dorm_id(text,text) to authenticated;
revoke execute on function public.review_registration(uuid,public.account_status), public.update_staff(uuid,public.user_role,jsonb),
  public.request_room_change(integer,text,text), public.review_room_change(uuid,public.account_status),
  public.submit_maintenance(text,text,text) from public, anon, authenticated;
grant execute on function public.review_registration(uuid,public.account_status), public.update_staff(uuid,public.user_role,jsonb),
  public.request_room_change(integer,text,text), public.review_room_change(uuid,public.account_status),
  public.submit_maintenance(text,text,text) to authenticated;

commit;

