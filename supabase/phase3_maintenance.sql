-- Apply after schema.sql. Re-running this migration preserves existing records and notifications.
begin;

alter table public.maintenance_orders
  add column if not exists room_number text,
  add column if not exists floor_number integer,
  add column if not exists unique_dorm_id text;
update public.maintenance_orders o
set room_number = p.room_number, floor_number = p.floor_number, unique_dorm_id = p.unique_dorm_id
from public.profiles p
where o.student_id = p.id and o.unique_dorm_id is null;

alter table public.maintenance_orders drop constraint if exists maintenance_orders_category_check;
alter table public.maintenance_orders add constraint maintenance_orders_category_check
  check (category in ('plumbing','electrical','climate','furniture','door_lock','other'));
alter table public.order_timeline add column if not exists actor_role public.user_role;
update public.order_timeline e set actor_role = p.role
from public.profiles p where p.id = e.actor_id and e.actor_role is null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('maintenance-photos','maintenance-photos',false,5242880,array['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists maintenance_photo_upload on storage.objects;
create policy maintenance_photo_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'maintenance-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select dorm_private.active_role()) = 'student'
);
drop policy if exists maintenance_photo_read on storage.objects;
create policy maintenance_photo_read on storage.objects for select to authenticated using (
  bucket_id = 'maintenance-photos' and (
    ((storage.foldername(name))[1] = (select auth.uid())::text and (select dorm_private.active_role()) = 'student')
    or exists (select 1 from public.maintenance_orders o where o.photo_url = name)
  )
);
drop policy if exists maintenance_photo_cleanup on storage.objects;
create policy maintenance_photo_cleanup on storage.objects for delete to authenticated using (
  bucket_id = 'maintenance-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select dorm_private.active_role()) = 'student'
  and not exists (select 1 from public.maintenance_orders o where o.photo_url = name)
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  order_id uuid not null references public.maintenance_orders(id) on delete cascade,
  title_en text not null,
  title_ar text not null,
  body_en text not null,
  body_ar text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_time on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
revoke all on public.notifications from public, anon, authenticated;
grant select, update (is_read) on public.notifications to authenticated;
drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated
using (user_id = (select auth.uid()) and (select dorm_private.active_role()) is not null);
drop policy if exists notifications_mark_read on public.notifications;
create policy notifications_mark_read on public.notifications for update to authenticated
using (user_id = (select auth.uid()) and (select dorm_private.active_role()) is not null)
with check (user_id = (select auth.uid()) and is_read and (select dorm_private.active_role()) is not null);

-- Order mutations produce an append-only event and recipient notifications atomically.
create or replace function dorm_private.record_maintenance_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  actor public.profiles%rowtype;
  event_action text;
  event_note text;
  title_en text;
  title_ar text;
  body_en text;
  body_ar text;
  include_student boolean := false;
  staff public.user_role[] := array['front_office','supervisor','housekeeping','technician']::public.user_role[];
  event_time timestamptz := statement_timestamp();
  visit text;
begin
  select * into strict actor from public.profiles where id = coalesce(auth.uid(), new.student_id);
  if tg_op = 'INSERT' then
    if new.status <> 'pending' then return new; end if;
    event_action := 'submitted';
    title_en := 'New maintenance order'; title_ar := 'طلب صيانة جديد';
    body_en := 'Room ' || coalesce(new.room_number, '—') || ' submitted a maintenance order.';
    body_ar := 'تم إرسال طلب صيانة من الغرفة ' || coalesce(new.room_number, '—') || '.';
  elsif new.status = 'accepted' and old.status = 'pending' then
    event_action := 'accepted';
    title_en := 'Order accepted'; title_ar := 'تم استلام الطلب';
    body_en := actor.full_name || ' accepted the maintenance order.';
    body_ar := 'استلم ' || actor.full_name || ' طلب الصيانة.';
    include_student := true;
    staff := array_remove(staff, actor.role);
  elsif new.status = 'scheduled' and old.status in ('accepted','scheduled') then
    event_action := case when old.status = 'scheduled' then 'rescheduled' else 'scheduled' end;
    event_note := new.progress_note;
    visit := to_char(new.scheduled_for at time zone 'Asia/Amman', 'YYYY-MM-DD HH24:MI');
    if event_action = 'rescheduled' then
      title_en := 'Visit rescheduled'; title_ar := 'تم تغيير موعد الزيارة';
    else
      title_en := 'Visit scheduled'; title_ar := 'تم تحديد موعد الزيارة';
    end if;
    body_en := 'Maintenance visit: ' || visit || ' (Amman time).';
    body_ar := 'موعد الصيانة: ' || visit || ' (بتوقيت عمّان).';
    include_student := true;
    staff := array_remove(staff, 'technician'::public.user_role);
  elsif new.status = 'completed' and old.status = 'scheduled' then
    event_action := 'completed';
    title_en := 'Order completed'; title_ar := 'تم إكمال الطلب';
    body_en := 'The student confirmed completion and rated the service.';
    body_ar := 'أكدت الطالبة إكمال الصيانة وقيّمت الخدمة.';
    staff := array_remove(staff, 'housekeeping'::public.user_role);
  else
    return new;
  end if;
  insert into public.order_timeline(order_id,actor_id,actor_name,actor_role,action,status,note,occurred_at)
    values (new.id,actor.id,actor.full_name,actor.role,event_action,new.status,event_note,event_time);
  insert into public.notifications(user_id,order_id,title_en,title_ar,body_en,body_ar,created_at)
    select p.id,new.id,title_en,title_ar,body_en,body_ar,event_time from public.profiles p
    where p.status = 'approved' and p.id <> actor.id
      and (p.role = any(staff) or (include_student and p.id = new.student_id));
  return new;
end $$;
drop trigger if exists maintenance_record_event on public.maintenance_orders;
create trigger maintenance_record_event after insert or update of status on public.maintenance_orders
for each row execute function dorm_private.record_maintenance_event();

-- The client supplies a stable UUID for retrying the same submission.
create or replace function public.submit_maintenance_order(new_order_id uuid, issue_category text, issue_description text, attachment_path text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare student public.profiles%rowtype;
begin
  select * into student from public.profiles where id = auth.uid();
  if student.role is distinct from 'student'::public.user_role or student.status is distinct from 'approved'::public.account_status then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.maintenance_orders where id = new_order_id and student_id = student.id) then return; end if;
  if attachment_path is not null and (
    split_part(attachment_path,'/',1) <> student.id::text or
    not exists (select 1 from storage.objects where bucket_id = 'maintenance-photos' and name = attachment_path)
  ) then raise exception 'Invalid attachment' using errcode = '22023'; end if;
  insert into public.maintenance_orders(id,student_id,category,description,photo_url,room_number,floor_number,unique_dorm_id)
    values (new_order_id,student.id,issue_category,btrim(issue_description),attachment_path,student.room_number,student.floor_number,student.unique_dorm_id)
    on conflict (id) do nothing;
  if not found and not exists (select 1 from public.maintenance_orders where id = new_order_id and student_id = student.id) then
    raise exception 'Order ID unavailable' using errcode = '23505';
  end if;
end $$;

-- Retain compatibility with the Phase 2 call signature.
create or replace function public.submit_maintenance(issue_category text, issue_description text, attachment_path text default null)
returns void language sql security definer set search_path = '' as $$
  select public.submit_maintenance_order(gen_random_uuid(), issue_category, issue_description, attachment_path)
$$;

create or replace function public.accept_maintenance_order(order_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(dorm_private.active_role() in ('front_office','supervisor'), false) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  update public.maintenance_orders set status = 'accepted', accepted_by = auth.uid(), accepted_at = statement_timestamp()
  where id = order_id and status = 'pending';
  if not found then raise exception 'Order is no longer pending' using errcode = 'P0001'; end if;
end $$;

create or replace function public.schedule_maintenance_order(order_id uuid, visit_local timestamp without time zone, technician_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare visit_at timestamptz := visit_local at time zone 'Asia/Amman';
begin
  if dorm_private.active_role() is distinct from 'technician'::public.user_role then raise exception 'Forbidden' using errcode = '42501'; end if;
  if visit_at is null or not isfinite(visit_at) or visit_at <= statement_timestamp() or char_length(technician_note) > 1000 then
    raise exception 'Invalid visit time or note' using errcode = '22023';
  end if;
  update public.maintenance_orders set status = 'scheduled', scheduled_for = visit_at, progress_note = nullif(btrim(technician_note),'')
  where id = order_id and status in ('accepted','scheduled')
    and (status = 'accepted' or scheduled_for is distinct from visit_at or progress_note is distinct from nullif(btrim(technician_note),''));
  if not found then raise exception 'Order cannot be scheduled or is already set to this visit' using errcode = 'P0001'; end if;
end $$;

create or replace function public.complete_maintenance_order(order_id uuid, stars integer, student_feedback text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if dorm_private.active_role() is distinct from 'student'::public.user_role then raise exception 'Forbidden' using errcode = '42501'; end if;
  if stars is null or stars not between 1 and 5 or char_length(student_feedback) > 2000 then
    raise exception 'Invalid rating or feedback' using errcode = '22023';
  end if;
  update public.maintenance_orders set status = 'completed', completed_at = statement_timestamp(),
    rating = stars, feedback = nullif(btrim(student_feedback),'')
  where id = order_id and student_id = auth.uid() and status = 'scheduled';
  if not found then raise exception 'Order cannot be completed' using errcode = 'P0001'; end if;
end $$;

revoke execute on function dorm_private.record_maintenance_event() from public, anon, authenticated;
revoke execute on function public.submit_maintenance_order(uuid,text,text,text), public.accept_maintenance_order(uuid),
  public.schedule_maintenance_order(uuid,timestamp without time zone,text), public.complete_maintenance_order(uuid,integer,text)
  from public, anon, authenticated;
grant execute on function public.submit_maintenance_order(uuid,text,text,text), public.accept_maintenance_order(uuid),
  public.schedule_maintenance_order(uuid,timestamp without time zone,text), public.complete_maintenance_order(uuid,integer,text)
  to authenticated;

-- Supabase provides this publication. Adding each table once preserves other configured tables.
do $$
declare table_name text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach table_name in array array['maintenance_orders','order_timeline','notifications'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = table_name) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end $$;

commit;

