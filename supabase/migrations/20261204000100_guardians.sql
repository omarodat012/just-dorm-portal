-- Apply after supervisor maintenance, resident requests, and contracts/payments.
begin;
alter type public.user_role add value if not exists 'guardian';
create table public.guardian_student_links (
 id uuid primary key default gen_random_uuid(),
 guardian_id uuid not null references public.profiles(id),
 student_id uuid references public.profiles(id),
 relationship text not null check(relationship in ('father','mother','brother','sister','other')),
 requested_student_identifier text not null check(length(btrim(requested_student_identifier)) between 1 and 320),
 status public.account_status not null default 'pending',
 reviewed_by uuid references public.profiles(id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(status <> 'approved' or (student_id is not null and reviewed_by is not null))
);
create unique index guardian_approved_pair on public.guardian_student_links(guardian_id,student_id) where status='approved';
alter table public.guardian_student_links enable row level security;
revoke all on public.guardian_student_links from public,anon,authenticated;
grant select,update(student_id,status) on public.guardian_student_links to authenticated;
create policy guardian_links_read on public.guardian_student_links for select to authenticated
 using (guardian_id=(select auth.uid()) or (select dorm_private.contract_manager()));
create policy guardian_links_review on public.guardian_student_links for update to authenticated
 using ((select dorm_private.contract_manager())) with check ((select dorm_private.contract_manager()));

create function dorm_private.guardian_can_read(resident uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(dorm_private.active_role()::text='guardian',false) and exists (
   select 1 from public.guardian_student_links l join public.profiles s on s.id=l.student_id
   where l.guardian_id=auth.uid() and l.student_id=resident and l.status='approved' and s.role='student' and s.status='approved')
$$;
revoke all on function dorm_private.guardian_can_read(uuid) from public,anon;
grant execute on function dorm_private.guardian_can_read(uuid) to authenticated;

-- Return only the permitted profile projection. No guardian SELECT policy on full profiles.
create function public.guardian_residents() returns table(id uuid,name text,"dormId" text,room text,floor text,relationship text)
language sql stable security definer set search_path='' as $$
 select s.id,s.full_name,s.unique_dorm_id,s.room_number,s.floor_number::text,l.relationship
 from public.guardian_student_links l join public.profiles s on s.id=l.student_id
 where l.guardian_id=auth.uid() and l.status='approved' and dorm_private.guardian_can_read(s.id) order by s.full_name,s.id
$$;
revoke all on function public.guardian_residents() from public,anon;
grant execute on function public.guardian_residents() to authenticated;
create policy guardian_applicant_staff_read on public.profiles for select to authenticated
 using (role::text='guardian' and (select dorm_private.contract_manager()));

create function dorm_private.prepare_guardian_review() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not dorm_private.contract_manager() or new.status='pending' then raise exception 'Invalid review' using errcode='42501'; end if;
 perform 1 from public.profiles where id=new.guardian_id and role::text='guardian' for update;
 if not found then raise exception 'Invalid guardian'; end if;
 if new.status='approved' then
   perform 1 from public.profiles where id=new.student_id and role='student' and status='approved' for share;
   if not found then raise exception 'Select an approved student'; end if;
 end if;
 new.reviewed_by:=auth.uid(); new.updated_at:=clock_timestamp(); return new;
end $$;
create trigger guardian_review before update on public.guardian_student_links for each row execute function dorm_private.prepare_guardian_review();
create function dorm_private.sync_guardian_status() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.profiles set status=case
   when exists(select 1 from public.guardian_student_links where guardian_id=new.guardian_id and status='approved') then 'approved'::public.account_status
   when exists(select 1 from public.guardian_student_links where guardian_id=new.guardian_id and status='pending') then 'pending'::public.account_status
   else 'rejected'::public.account_status end where id=new.guardian_id and role::text='guardian';
 return new;
end $$;
create trigger guardian_account_status after update on public.guardian_student_links for each row execute function dorm_private.sync_guardian_status();
revoke all on function dorm_private.prepare_guardian_review(),dorm_private.sync_guardian_status() from public,anon,authenticated;

create or replace function dorm_private.handle_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  metadata jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  requested_role text := coalesce(metadata->>'role', 'student');
begin
  if requested_role not in ('guardian','student','front_office','supervisor','housekeeping','technician') then
    raise exception 'Invalid signup role' using errcode = '22023';
  end if;
  insert into public.profiles(id, full_name, email, phone, role, status, university_id, floor_number, room_number)
  values (new.id, btrim(metadata->>'full_name'), new.email, nullif(btrim(metadata->>'phone'),''),
    requested_role::public.user_role, 'pending',
    case when requested_role = 'student' then btrim(metadata->>'university_id') end,
    case when requested_role = 'student' then (metadata->>'floor_number')::integer end,
    case when requested_role = 'student' then btrim(metadata->>'room_number') end);
  if requested_role='guardian' then
    insert into public.guardian_student_links(guardian_id,relationship,requested_student_identifier)
      values(new.id, metadata->>'relationship', btrim(metadata->>'requested_student_identifier'));
  end if;
  return new;
end $$;
create or replace function public.review_registration(profile_id uuid, decision public.account_status) returns void
language plpgsql security definer set search_path = '' as $$
declare actor public.user_role := dorm_private.active_role();
begin
  if actor is null or actor not in ('super_admin','supervisor','front_office')
    or decision is null or decision not in ('approved','rejected') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  update public.profiles set status = decision
    where role::text <> 'guardian' and id = profile_id and status = 'pending' and (role = 'student' or actor = 'super_admin');
  if not found then raise exception 'Registration unavailable' using errcode = 'P0001'; end if;
end $$;
create or replace function public.update_staff(profile_id uuid, new_role public.user_role, new_permissions jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if dorm_private.active_role() is distinct from 'super_admin'::public.user_role
    or new_role is null or new_role::text in ('student','guardian') or profile_id = auth.uid() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  update public.profiles set role = new_role, permissions = coalesce(new_permissions, permissions)
    where id = profile_id and role::text not in ('student','guardian');
  if not found then raise exception 'Staff account unavailable' using errcode = 'P0001'; end if;
end $$;

create policy guardian_orders on public.maintenance_orders for select to authenticated using (dorm_private.guardian_can_read(student_id));
-- Existing timeline and photo read policies inherit order visibility.
create policy guardian_requests on public.resident_requests for select to authenticated
 using (privacy_level='standard' and dorm_private.guardian_can_read(student_id));
create policy guardian_contracts on public.student_contracts for select to authenticated using(dorm_private.guardian_can_read(student_id));
create policy guardian_payments on public.contract_payments for select to authenticated using(dorm_private.guardian_can_read(student_id));
create policy guardian_renew on public.contract_payments for insert to authenticated
 with check (paid_by_user_id=(select auth.uid()) and dorm_private.guardian_can_read(student_id));

-- Preserve the verified relationship on the receipt even if the link is revoked later.
alter table public.contract_payments add column guardian_relationship text;
create or replace function dorm_private.prepare_contract_payment() returns trigger language plpgsql security definer set search_path='' as $$
declare c public.student_contracts%rowtype; manager boolean:=dorm_private.contract_manager();
begin
 select * into strict c from public.student_contracts where id=new.contract_id for update;
 if not manager and (dorm_private.active_role() is distinct from 'student'::public.user_role or c.student_id<>auth.uid())
    and not dorm_private.guardian_can_read(c.student_id) then
   raise exception 'Forbidden' using errcode='42501';
 end if;
 if tg_op='UPDATE' then
   if not manager or old.payment_status<>'pending_confirmation' or new.payment_status not in ('completed','rejected') then
     raise exception 'Invalid confirmation' using errcode='22023';
   end if;
   new.confirmed_by:=auth.uid(); new.confirmed_at:=clock_timestamp();
   return new;
 end if;
 new.student_id:=c.student_id; new.paid_by_user_id:=case when manager then c.student_id else auth.uid() end;
 if dorm_private.active_role()::text='guardian' then
   select relationship into strict new.guardian_relationship from public.guardian_student_links
     where guardian_id=auth.uid() and student_id=c.student_id and status='approved' for share;
 end if;
 if not manager then
   if exists(select 1 from public.contract_payments where contract_id=c.id and payment_status='pending_confirmation') then
     raise exception 'Renewal already pending' using errcode='23505';
   end if;
   if new.amount_jod is not null and new.amount_jod <> greatest(0.01,round(c.monthly_rate_jod*new.duration_months,2)) then
     raise exception 'Renewal quote changed' using errcode='40001';
   end if;
   new.amount_jod:=greatest(0.01,round(c.monthly_rate_jod*new.duration_months,2));
 end if;
 if new.payment_method='card_online' then
   if manager then raise exception 'Use a manual payment method' using errcode='22023'; end if;
   new.gateway_provider:='stripe_test_mode'; new.gateway_transaction_id:='mock_'||gen_random_uuid()::text;
   new.reference_note:=null; new.payment_status:='completed'; new.confirmed_at:=clock_timestamp();
 elsif manager then
   new.payment_status:='completed'; new.confirmed_by:=auth.uid(); new.confirmed_at:=clock_timestamp();
 else
   new.payment_status:='pending_confirmation';
 end if;
 return new;
end $$;
-- Phase 3 creates the portal's Realtime publication. The self-read policy also
-- delivers approval and revocation changes to the guardian's active session.
alter publication supabase_realtime add table public.guardian_student_links;
commit;
