-- Apply after schema.sql and phase3_maintenance.sql. The existing RPC-only write model still applies.
begin;

alter type public.order_status add value if not exists 'closed' after 'completed';

alter table public.maintenance_orders
  add column if not exists submitted_by uuid references public.profiles(id),
  add column if not exists closed_at timestamptz;

update public.maintenance_orders set submitted_by = student_id where submitted_by is null;
alter table public.maintenance_orders
  alter column submitted_by set not null,
  alter column student_id drop not null;

-- Student orders keep their resident FK and assignment snapshot. Supervisor orders
-- have a location and floor, with no resident or dorm ID.
alter table public.maintenance_orders drop constraint if exists maintenance_orders_submitter_check;
alter table public.maintenance_orders add constraint maintenance_orders_submitter_check check (
  (student_id is not null and student_id = submitted_by) or (
    student_id is null and unique_dorm_id is null and room_number is not null
    and char_length(btrim(room_number)) between 1 and 120
    and floor_number is not null and floor_number >= 0
  )
);

create or replace function dorm_private.handle_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  metadata jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  requested_role text := coalesce(metadata->>'role', 'student');
begin
  if requested_role not in ('student','front_office','supervisor','housekeeping','technician') then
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

-- Existing order/timeline SELECT policies already cover staff and restrict students
-- to their own orders. Allow supervisor uploads into the same private per-user path.
drop policy if exists maintenance_photo_upload on storage.objects;
create policy maintenance_photo_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'maintenance-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select dorm_private.active_role()) in ('student','supervisor')
);
drop policy if exists maintenance_photo_read on storage.objects;
create policy maintenance_photo_read on storage.objects for select to authenticated using (
  bucket_id = 'maintenance-photos' and (
    ((storage.foldername(name))[1] = (select auth.uid())::text and (select dorm_private.active_role()) in ('student','supervisor'))
    or exists (select 1 from public.maintenance_orders o where o.photo_url = name)
  )
);
drop policy if exists maintenance_photo_cleanup on storage.objects;
create policy maintenance_photo_cleanup on storage.objects for delete to authenticated using (
  bucket_id = 'maintenance-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select dorm_private.active_role()) in ('student','supervisor')
  and not exists (select 1 from public.maintenance_orders o where o.photo_url = name)
);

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
  insert into public.maintenance_orders(id,submitted_by,student_id,category,description,photo_url,room_number,floor_number,unique_dorm_id)
    values (new_order_id,student.id,student.id,issue_category,btrim(issue_description),attachment_path,
      student.room_number,student.floor_number,student.unique_dorm_id)
    on conflict (id) do nothing;
  if not found and not exists (select 1 from public.maintenance_orders where id = new_order_id and student_id = student.id) then
    raise exception 'Order ID unavailable' using errcode = '23505';
  end if;
end $$;

create or replace function public.submit_supervisor_maintenance_order(
  new_order_id uuid, issue_category text, issue_description text, issue_floor integer, issue_location text, attachment_path text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare supervisor_id uuid := auth.uid();
begin
  if dorm_private.active_role() is distinct from 'supervisor'::public.user_role then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if new_order_id is null or issue_floor is null or issue_floor < 0 or issue_location is null
    or char_length(btrim(issue_location)) not between 1 and 120 then
    raise exception 'Invalid floor or location' using errcode = '22023';
  end if;
  if exists (select 1 from public.maintenance_orders where id = new_order_id and student_id is null and submitted_by = supervisor_id) then return; end if;
  if attachment_path is not null and (
    attachment_path <> supervisor_id::text || '/' || new_order_id::text or
    not exists (select 1 from storage.objects where bucket_id = 'maintenance-photos' and name = attachment_path)
  ) then raise exception 'Invalid attachment' using errcode = '22023'; end if;
  insert into public.maintenance_orders(id,submitted_by,category,description,photo_url,room_number,floor_number)
    values (new_order_id,supervisor_id,issue_category,btrim(issue_description),attachment_path,btrim(issue_location),issue_floor)
    on conflict (id) do nothing;
  if not found and not exists (select 1 from public.maintenance_orders where id = new_order_id and student_id is null and submitted_by = supervisor_id) then
    raise exception 'Order ID unavailable' using errcode = '23505';
  end if;
end $$;

create or replace function public.accept_maintenance_order(order_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare actor_role public.user_role := dorm_private.active_role();
begin
  if actor_role is null or actor_role not in ('front_office','supervisor','technician') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  update public.maintenance_orders set status = 'accepted', accepted_by = auth.uid(), accepted_at = statement_timestamp()
  where id = order_id and status = 'pending' and (
    (student_id is null and actor_role = 'technician') or
    (student_id is not null and actor_role in ('front_office','supervisor'))
  );
  if not found then raise exception 'Order cannot be accepted by this role in its current state' using errcode = 'P0001'; end if;
end $$;

-- Scheduling already checks the technician role and the current order state.
create or replace function public.finish_supervisor_maintenance_order(order_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if dorm_private.active_role() is distinct from 'technician'::public.user_role then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  update public.maintenance_orders set status = 'completed', completed_at = statement_timestamp()
  where id = order_id and student_id is null and status in ('accepted','scheduled');
  if not found then raise exception 'Order cannot be completed by the technician' using errcode = 'P0001'; end if;
end $$;

create or replace function public.close_supervisor_maintenance_order(order_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if dorm_private.active_role() is distinct from 'supervisor'::public.user_role then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  update public.maintenance_orders set status = 'closed', closed_at = statement_timestamp()
  where id = order_id and student_id is null and submitted_by = auth.uid() and status = 'completed';
  if not found then raise exception 'Order cannot be closed by this supervisor' using errcode = 'P0001'; end if;
end $$;

-- Reuse the existing trigger for student and supervisor orders. Each transition
-- and its notifications commit together, and the acting user is excluded.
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
  include_submitter boolean := false;
  staff public.user_role[] := array['front_office','supervisor','housekeeping','technician']::public.user_role[];
  event_time timestamptz := statement_timestamp();
  visit text;
begin
  select * into strict actor from public.profiles where id = coalesce(auth.uid(), new.submitted_by);
  if tg_op = 'INSERT' then
    if new.status <> 'pending' then return new; end if;
    event_action := 'submitted';
    title_en := 'New maintenance order'; title_ar := 'طلب صيانة جديد';
    if new.student_id is null then
      body_en := format('A supervisor reported a maintenance issue at %s (floor %s).', new.room_number, new.floor_number);
      body_ar := format('أبلغت مشرفة السكن عن مشكلة صيانة في %s (الطابق %s).', new.room_number, new.floor_number);
    else
      body_en := 'Room ' || coalesce(new.room_number, '—') || ' submitted a maintenance order.';
      body_ar := 'تم إرسال طلب صيانة من الغرفة ' || coalesce(new.room_number, '—') || '.';
    end if;
  elsif new.status = 'accepted' and old.status = 'pending' then
    event_action := 'accepted';
    title_en := 'Order accepted'; title_ar := 'تم استلام الطلب';
    body_en := actor.full_name || ' accepted the maintenance order.';
    body_ar := 'استلم ' || actor.full_name || ' طلب الصيانة.';
    include_submitter := true;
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
    include_submitter := true;
    staff := array_remove(staff, 'technician'::public.user_role);
  elsif new.status = 'completed' and new.student_id is not null and old.status = 'scheduled' then
    event_action := 'completed';
    title_en := 'Order completed'; title_ar := 'تم إكمال الطلب';
    body_en := 'The student confirmed completion and rated the service.';
    body_ar := 'أكدت الطالبة إكمال الصيانة وقيّمت الخدمة.';
    staff := array_remove(staff, 'housekeeping'::public.user_role);
  elsif new.status = 'completed' and new.student_id is null and old.status in ('accepted','scheduled') then
    event_action := 'work_completed';
    title_en := 'Maintenance work completed'; title_ar := 'تم إنجاز أعمال الصيانة';
    body_en := 'The technician completed the work. The submitting supervisor can now close the order.';
    body_ar := 'أنهى فني الصيانة العمل. يمكن للمشرفة التي أرسلت الطلب إغلاقه الآن.';
    include_submitter := true;
  elsif new.status = 'closed' and new.student_id is null and old.status = 'completed' then
    event_action := 'closed';
    title_en := 'Order closed'; title_ar := 'تم إغلاق الطلب';
    body_en := 'The supervisor closed the maintenance order.';
    body_ar := 'أغلقت مشرفة السكن طلب الصيانة.';
  else
    return new;
  end if;
  insert into public.order_timeline(order_id,actor_id,actor_name,actor_role,action,status,note,occurred_at)
    values (new.id,actor.id,actor.full_name,actor.role,event_action,new.status,event_note,event_time);
  insert into public.notifications(user_id,order_id,title_en,title_ar,body_en,body_ar,created_at)
    select p.id,new.id,title_en,title_ar,body_en,body_ar,event_time from public.profiles p
    where p.status = 'approved' and p.id <> actor.id
      and (p.role = any(staff) or (include_submitter and p.id = new.submitted_by));
  return new;
end $$;

revoke execute on function public.submit_supervisor_maintenance_order(uuid,text,text,integer,text,text),
  public.finish_supervisor_maintenance_order(uuid), public.close_supervisor_maintenance_order(uuid)
  from public, anon, authenticated;
grant execute on function public.submit_supervisor_maintenance_order(uuid,text,text,integer,text,text),
  public.finish_supervisor_maintenance_order(uuid), public.close_supervisor_maintenance_order(uuid)
  to authenticated;

commit;
