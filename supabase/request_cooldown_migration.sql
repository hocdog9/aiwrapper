-- Run after annual_billing_migration.sql. Enforces one chat request per user every five seconds.
begin;

create table if not exists public.chat_request_cooldowns (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_reserved_at timestamptz not null
);

alter table public.chat_request_cooldowns enable row level security;
revoke all on public.chat_request_cooldowns from public, anon, authenticated;
grant all on public.chat_request_cooldowns to service_role;

create or replace function public.enforce_chat_request_cooldown()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reserved_at timestamptz;
  v_now timestamptz := clock_timestamp();
begin
  insert into public.chat_request_cooldowns (user_id, last_reserved_at)
  values (new.user_id, v_now)
  on conflict (user_id) do update
    set last_reserved_at = excluded.last_reserved_at
    where public.chat_request_cooldowns.last_reserved_at <= excluded.last_reserved_at - interval '5 seconds'
  returning last_reserved_at into v_reserved_at;

  if v_reserved_at is null then
    raise exception 'RATE_LIMITED_5_SECONDS' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_chat_request_cooldown() from public, anon, authenticated;

drop trigger if exists enforce_chat_request_cooldown on public.consensus_requests;
create trigger enforce_chat_request_cooldown
before insert on public.consensus_requests
for each row execute function public.enforce_chat_request_cooldown();

commit;
