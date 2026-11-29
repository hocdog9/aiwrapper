-- Cosmetic credits only. Independent of user_billing and chat allowances.
begin;
create table if not exists public.shop_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.shop_referral_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique check (code ~ '^[A-Za-z0-9_-]{12,32}$'),
  created_at timestamptz not null default now()
);

create table if not exists public.shop_referrals (
  referred_user_id uuid primary key references auth.users(id) on delete cascade,
  referrer_user_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  credits_awarded integer not null check (credits_awarded > 0),
  created_at timestamptz not null default now(),
  check (referred_user_id <> referrer_user_id)
);

create table if not exists public.shop_credit_events (
  source text not null check (source in ('referral', 'weekly_activity')),
  source_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount integer not null check (amount > 0),
  created_at timestamptz not null default now(),
  primary key (source, source_id)
);

alter table public.shop_wallets enable row level security;
alter table public.shop_referral_codes enable row level security;
alter table public.shop_referrals enable row level security;
alter table public.shop_credit_events enable row level security;
drop policy if exists "Users can view their own cosmetic credits" on public.shop_wallets;
create policy "Users can view their own cosmetic credits" on public.shop_wallets
  for select to authenticated using (auth.uid() = user_id);
revoke all on public.shop_wallets from anon, authenticated;
grant select on public.shop_wallets to authenticated;
grant all on public.shop_wallets to service_role;
revoke all on public.shop_referral_codes from public, anon, authenticated;
revoke all on public.shop_referrals from public, anon, authenticated;
grant all on public.shop_referral_codes to service_role;
grant all on public.shop_referrals to service_role;
drop policy if exists "Users can view their own cosmetic credit events" on public.shop_credit_events;
create policy "Users can view their own cosmetic credit events" on public.shop_credit_events
  for select to authenticated using (auth.uid() = user_id);
revoke all on public.shop_credit_events from anon, authenticated;
grant select on public.shop_credit_events to authenticated;
grant all on public.shop_credit_events to service_role;

-- Preserve analytics for referrals awarded before the event ledger was introduced.
insert into public.shop_credit_events (source, source_id, user_id, amount, created_at)
select 'referral', referred_user_id, referrer_user_id, credits_awarded, created_at
from public.shop_referrals
on conflict (source, source_id) do nothing;

create or replace function public.claim_shop_referral(
  p_referred_user_id uuid,
  p_code text,
  p_reward integer
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_referrer_user_id uuid;
  v_code_created_at timestamptz;
  v_referred_created_at timestamptz;
  v_inserted uuid;
begin
  if p_reward <= 0 then
    raise exception 'INVALID_REWARD';
  end if;

  select user_id, created_at into v_referrer_user_id, v_code_created_at
  from public.shop_referral_codes
  where code = p_code;

  if v_referrer_user_id is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  if v_referrer_user_id = p_referred_user_id then
    return jsonb_build_object('status', 'self_referral');
  end if;

  select created_at into v_referred_created_at from auth.users where id = p_referred_user_id;
  if v_referred_created_at is null or v_referred_created_at < v_code_created_at then
    return jsonb_build_object('status', 'ineligible');
  end if;

  insert into public.shop_referrals (referred_user_id, referrer_user_id, code, credits_awarded)
  values (p_referred_user_id, v_referrer_user_id, p_code, p_reward)
  on conflict (referred_user_id) do nothing
  returning referred_user_id into v_inserted;

  if v_inserted is null then
    return jsonb_build_object('status', 'already_claimed');
  end if;

  insert into public.shop_credit_events (source, source_id, user_id, amount)
  values ('referral', p_referred_user_id, v_referrer_user_id, p_reward);

  insert into public.shop_wallets (user_id, balance)
  values (v_referrer_user_id, p_reward)
  on conflict (user_id) do update
    set balance = public.shop_wallets.balance + excluded.balance,
        updated_at = now();

  return jsonb_build_object('status', 'awarded', 'credits', p_reward);
end;
$$;

revoke all on function public.claim_shop_referral(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.claim_shop_referral(uuid, text, integer) to service_role;

-- Clients can read only their wallet. Referral creation and awards stay server-authoritative.
-- An absent wallet row represents a zero balance; reads never create rows.
commit;
notify pgrst, 'reload schema';
