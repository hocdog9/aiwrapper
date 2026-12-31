-- Run after annual_billing_migration.sql. Only the database owner can grant access.
begin;
create or replace function public.billing_month_window(p_anchor timestamptz, p_end timestamptz, p_now timestamptz default now())
returns table(window_start timestamptz, window_end timestamptz)
language plpgsql set search_path = public set timezone = 'UTC' as $$
declare v_month integer := 0;
begin
  if p_anchor is null or p_end is null or p_end <= p_anchor then raise exception 'INVALID_BILLING_PERIOD'; end if;
  -- Ongoing access has no Stripe renewal. Reset its allowance every UTC month.
  if p_end = 'infinity'::timestamptz then
    return query select greatest(p_anchor, date_trunc('month', p_now)), date_trunc('month', p_now) + interval '1 month';
    return;
  end if;
  while p_anchor + make_interval(months => v_month + 1) <= p_now
    and p_anchor + make_interval(months => v_month + 1) < p_end loop
    v_month := v_month + 1;
    if v_month > 120 then raise exception 'INVALID_BILLING_PERIOD'; end if;
  end loop;
  return query select p_anchor + make_interval(months => v_month), least(p_anchor + make_interval(months => v_month + 1), p_end);
end;
$$;

-- This entitlement survives Stripe updates and is bound to the verified user ID.
create table if not exists private.founder_premium (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_at timestamptz not null default now()
);
alter table private.founder_premium enable row level security;
revoke all on private.founder_premium from public, anon, authenticated, service_role;

create or replace function private.apply_founder_premium()
returns trigger language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
begin
  if new.plan_id <> 'free' or new.stripe_subscription_id is not null
    or not exists (select 1 from private.founder_premium where user_id = new.user_id) then
    return new;
  end if;

  -- A cancellation can arrive before the paid period ends. Keep the remaining
  -- allowance in that case. Replayed cancellations must not refill the account.
  new.plan_id := 'premium';
  new.subscription_status := 'active';
  new.billing_mode := 'managed';
  new.billing_interval := 'month';
  new.subscription_period_end := 'infinity';
  if old.plan_id = 'premium' and old.subscription_period_end > now() then
    new.subscription_period_start := old.subscription_period_start;
    new.current_period_start := old.current_period_start;
    new.current_period_end := old.current_period_end;
    new.credits_used := old.credits_used;
    new.included_credits := old.included_credits;
  else
    new.subscription_period_start := now();
    new.current_period_start := now();
    new.current_period_end := date_trunc('month', now()) + interval '1 month';
    new.credits_used := 0;
    select monthly_credits into strict new.included_credits from public.plan_catalog where plan_id = 'premium' and active;
  end if;
  return new;
end;
$$;
revoke all on function private.apply_founder_premium() from public, anon, authenticated, service_role;
drop trigger if exists apply_founder_premium on public.user_billing;
create trigger apply_founder_premium before update of plan_id on public.user_billing
  for each row execute function private.apply_founder_premium();

create or replace function private.grant_founder_premium(p_owner uuid)
returns void language plpgsql set search_path = '' as $$
declare
  billing public.user_billing%rowtype;
begin
  perform 1 from auth.users where id = p_owner and is_anonymous is false
    and email_confirmed_at is not null for update;
  if not found then raise exception 'VERIFIED_ACCOUNT_REQUIRED'; end if;
  insert into public.user_billing(user_id) values (p_owner) on conflict (user_id) do nothing;
  select * into strict billing from public.user_billing where user_id = p_owner for update;
  insert into private.founder_premium(user_id) values (p_owner) on conflict (user_id) do nothing;
  -- Leave a linked subscription and its paid usage untouched until Stripe ends it.
  if billing.plan_id = 'free' and billing.stripe_subscription_id is null then
    update public.user_billing set plan_id = 'free', updated_at = now() where user_id = p_owner;
  end if;
end;
$$;
revoke all on function private.grant_founder_premium(uuid) from public, anon, authenticated, service_role;
commit;
