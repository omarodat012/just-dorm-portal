-- Apply after schema.sql. Payment confirmation and term extension share a transaction.
begin;

create table public.student_contracts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null unique references public.profiles(id),
  dorm_id_snapshot text not null, room_number text not null, floor integer not null,
  contract_start_date date not null, contract_end_date date not null, next_payment_due_date date not null,
  duration_months integer not null check (duration_months between 1 and 120),
  amount_paid_jod numeric(10,2) not null default 0 check (amount_paid_jod between 0 and 99999999.99),
  monthly_rate_jod numeric(14,6) not null check (monthly_rate_jod > 0 and monthly_rate_jod <= 99999999.99),
  last_payment_date timestamptz,
  status text not null default 'active' check (status in ('active','expiring_soon','expired','pending_renewal')),
  notes text check (length(notes)<=2000), updated_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (contract_end_date >= contract_start_date and next_payment_due_date >= contract_start_date),
  unique (id,student_id)
);

create table public.contract_payments (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.student_contracts(id), student_id uuid not null references public.profiles(id),
  paid_by_user_id uuid not null references public.profiles(id),
  amount_jod numeric(10,2) not null check (amount_jod > 0 and amount_jod <= 99999999.99),
  duration_months integer not null check (duration_months in (1,3,4,6,12)),
  payment_method text not null check (payment_method in ('cash','cliq','card_online')),
  payment_status text not null default 'pending_confirmation' check (payment_status in ('pending_confirmation','completed','rejected')),
  reference_note text check (length(reference_note)<=500),
  gateway_provider text not null default 'manual' check (gateway_provider in ('manual','stripe_test_mode')),
  gateway_transaction_id text unique,
  confirmed_by uuid references public.profiles(id), created_at timestamptz not null default now(), confirmed_at timestamptz,
  foreign key(contract_id,student_id) references public.student_contracts(id,student_id)
);
create unique index contract_one_pending on public.contract_payments(contract_id) where payment_status='pending_confirmation';
create index contract_payment_history on public.contract_payments(student_id,created_at desc);

create function dorm_private.contract_manager() returns boolean language sql stable set search_path='' as $$
  select coalesce(dorm_private.active_role() in ('super_admin','supervisor','front_office','owner'),false)
$$;
revoke all on function dorm_private.contract_manager() from public;
grant execute on function dorm_private.contract_manager() to authenticated;
alter table public.student_contracts enable row level security;
alter table public.contract_payments enable row level security;
revoke all on public.student_contracts,public.contract_payments from public,anon,authenticated;
grant select,insert on public.student_contracts to authenticated;
grant update(contract_start_date,contract_end_date,next_payment_due_date,notes,monthly_rate_jod) on public.student_contracts to authenticated;
grant select,insert(id,contract_id,duration_months,amount_jod,payment_method,reference_note),update(payment_status) on public.contract_payments to authenticated;

create policy contract_staff on public.student_contracts for all to authenticated
 using ((select dorm_private.contract_manager())) with check ((select dorm_private.contract_manager()));
create policy contract_own on public.student_contracts for select to authenticated
 using (student_id=(select auth.uid()) and (select dorm_private.active_role())='student');
create policy payment_staff on public.contract_payments for all to authenticated
 using ((select dorm_private.contract_manager())) with check ((select dorm_private.contract_manager()));
create policy payment_own on public.contract_payments for select to authenticated
 using (student_id=(select auth.uid()) and (select dorm_private.active_role())='student');
create policy payment_submit on public.contract_payments for insert to authenticated
 with check (student_id=(select auth.uid()) and paid_by_user_id=(select auth.uid()) and (select dorm_private.active_role())='student');

create function dorm_private.contract_date_status(ends date) returns text language sql stable set search_path='' as $$
 select case when ends < (now() at time zone 'Asia/Amman')::date then 'expired'
             when ends <= (now() at time zone 'Asia/Amman')::date + 14 then 'expiring_soon' else 'active' end
$$;

create function dorm_private.stamp_contract() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then
   select unique_dorm_id,room_number,floor_number into strict new.dorm_id_snapshot,new.room_number,new.floor
   from public.profiles where id=new.student_id and role='student' and status='approved';
 end if;
 new.updated_by:=auth.uid(); new.updated_at:=clock_timestamp();
 new.status:=case when exists(select 1 from public.contract_payments where contract_id=new.id and payment_status='pending_confirmation')
   then 'pending_renewal' else dorm_private.contract_date_status(new.contract_end_date) end;
 return new;
end $$;
create trigger contract_stamp before insert or update on public.student_contracts for each row execute function dorm_private.stamp_contract();

-- The server derives the resident, payer, quote, gateway ID and confirmation metadata.
create function dorm_private.prepare_contract_payment() returns trigger language plpgsql security definer set search_path='' as $$
declare c public.student_contracts%rowtype; manager boolean:=dorm_private.contract_manager();
begin
 select * into strict c from public.student_contracts where id=new.contract_id for update;
 if not manager and (dorm_private.active_role() is distinct from 'student'::public.user_role or c.student_id<>auth.uid()) then
   raise exception 'Forbidden' using errcode='42501';
 end if;
 if tg_op='UPDATE' then
   if not manager or old.payment_status<>'pending_confirmation' or new.payment_status not in ('completed','rejected') then
     raise exception 'Invalid confirmation' using errcode='22023';
   end if;
   new.confirmed_by:=auth.uid(); new.confirmed_at:=clock_timestamp();
   return new;
 end if;
 new.student_id:=c.student_id; new.paid_by_user_id:=c.student_id;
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
create trigger prepare_payment before insert or update on public.contract_payments for each row execute function dorm_private.prepare_contract_payment();

create function dorm_private.apply_contract_payment() returns trigger language plpgsql security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Amman')::date;
begin
 if new.payment_status='completed' then
   update public.student_contracts set
     contract_end_date=(greatest(contract_end_date,today)+make_interval(months=>new.duration_months))::date,
     next_payment_due_date=(greatest(next_payment_due_date,today)+make_interval(months=>new.duration_months))::date,
     duration_months=new.duration_months, amount_paid_jod=new.amount_jod,last_payment_date=new.confirmed_at
     where id=new.contract_id;
 else
   update public.student_contracts set updated_at=clock_timestamp() where id=new.contract_id;
 end if;
 return new;
end $$;
create trigger apply_payment after insert or update on public.contract_payments for each row execute function dorm_private.apply_contract_payment();
revoke all on function dorm_private.prepare_contract_payment(),dorm_private.apply_contract_payment(),dorm_private.stamp_contract() from public,anon,authenticated;

-- The explicit dates are staff-entered terms. Lock the student even for first-time creation.
create function public.record_contract_term(p_id uuid,p_student uuid,p_start date,p_end date,p_due date,
 p_months integer,p_amount numeric,p_method text,p_reference text,p_notes text,p_version timestamptz)
returns void language plpgsql security invoker set search_path='' as $$
declare c public.student_contracts%rowtype;
begin
 if not dorm_private.contract_manager() then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_amount<=0 or p_months not in (1,3,4,6,12) or p_method not in ('cash','cliq') or p_end<=p_start or p_due<p_start then
   raise exception 'Invalid contract terms' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_student::text,0));
 if exists(select 1 from public.contract_payments where id=p_id and student_id=p_student and confirmed_by=auth.uid()) then return; end if;
 select * into c from public.student_contracts where student_id=p_student for update;
 if c.updated_at is distinct from p_version then raise exception 'Contract changed, reload' using errcode='40001'; end if;
 if c.id is null then
   insert into public.student_contracts(student_id,contract_start_date,contract_end_date,next_payment_due_date,duration_months,monthly_rate_jod)
    values(p_student,p_start,p_end,p_due,p_months,p_amount/p_months) returning * into c;
 elsif p_end<=c.contract_end_date or p_due<=c.next_payment_due_date then
   raise exception 'Extension must advance the end and due dates' using errcode='22023';
 end if;
 insert into public.contract_payments(id,contract_id,duration_months,amount_jod,payment_method,reference_note)
 values(p_id,c.id,p_months,p_amount,p_method,p_reference);
 update public.student_contracts set contract_start_date=p_start,contract_end_date=p_end,next_payment_due_date=p_due,
  monthly_rate_jod=p_amount/p_months,notes=p_notes where id=c.id;
end $$;
revoke all on function public.record_contract_term(uuid,uuid,date,date,date,integer,numeric,text,text,text,timestamptz) from public,anon;
grant execute on function public.record_contract_term(uuid,uuid,date,date,date,integer,numeric,text,text,text,timestamptz) to authenticated;
commit;
