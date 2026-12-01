-- Apply after schema.sql. Tokens are private to the signed-in account.
begin;

create table if not exists public.device_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  token text not null check (octet_length(btrim(token)) between 1 and 2048 and token = btrim(token)),
  platform text not null check (platform in ('web','android','ios')),
  updated_at timestamptz not null default now(),
  unique (platform, token)
);
create index if not exists device_tokens_user_idx on public.device_tokens(user_id);

drop trigger if exists touch_device_token on public.device_tokens;
create trigger touch_device_token before update on public.device_tokens
for each row execute function dorm_private.touch_updated_at();

alter table public.device_tokens enable row level security;
revoke all on public.device_tokens from public, anon, authenticated;
grant select, delete on public.device_tokens to authenticated;
grant insert (user_id, token, platform), update (user_id, token, platform) on public.device_tokens to authenticated;
-- Future send workers read tokens through a server-side service account.
grant select, delete on public.device_tokens to service_role;

drop policy if exists device_token_read_own on public.device_tokens;
create policy device_token_read_own on public.device_tokens for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists device_token_insert_own on public.device_tokens;
create policy device_token_insert_own on public.device_tokens for insert to authenticated
with check (user_id = (select auth.uid()) and (select dorm_private.active_role()) is not null);

drop policy if exists device_token_update_own on public.device_tokens;
create policy device_token_update_own on public.device_tokens for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()) and (select dorm_private.active_role()) is not null);

drop policy if exists device_token_remove_own on public.device_tokens;
create policy device_token_remove_own on public.device_tokens for delete to authenticated
using (user_id = (select auth.uid()));

commit;


