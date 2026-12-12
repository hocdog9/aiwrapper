-- Run after reward_credit_rebalance_migration.sql.
-- Awards 10 credits per week after successful questions on three distinct UTC
-- dates in one Monday-Sunday calendar week.
begin;

create table if not exists public.shop_weekly_activity_rewards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null,
  credits_awarded integer not null check (credits_awarded > 0),
  created_at timestamptz not null default now(),
  unique (user_id, week_start)
);
alter table public.shop_weekly_activity_rewards enable row level security;
revoke all on public.shop_weekly_activity_rewards from public, anon, authenticated;
grant all on public.shop_weekly_activity_rewards to service_role;

-- Preserve a claim if the earlier one-time draft was applied before this repair.
insert into public.shop_weekly_activity_rewards (id, user_id, week_start, credits_awarded, created_at)
select source_id, user_id, date_trunc('week', created_at at time zone 'UTC')::date, amount, created_at
from public.shop_credit_events where source = 'weekly_activity'
on conflict (user_id, week_start) do nothing;

create or replace function public.claim_weekly_activity_reward(p_user_id uuid, p_reward integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_week_start date := date_trunc('week', now() at time zone 'UTC')::date;
  v_days integer := 0;
  v_balance integer := 0;
  v_grant_id uuid;
begin
  if p_reward <> 10 then raise exception 'INVALID_WEEKLY_ACTIVITY_REWARD'; end if;
  perform 1 from auth.users where id = p_user_id for update;
  if not found then raise exception 'ACCOUNT_NOT_FOUND'; end if;

  if exists(select 1 from public.shop_weekly_activity_rewards
      where user_id = p_user_id and week_start = v_week_start) then
    return jsonb_build_object('status', 'earned_this_week', 'daysUsed', 3, 'requiredDays', 3, 'creditsAwarded', 0);
  end if;

  select count(*)::integer into v_days from (
    select distinct (created_at at time zone 'UTC')::date
    from public.consensus_requests
    where user_id = p_user_id and status = 'succeeded'
      and created_at >= (v_week_start::timestamp at time zone 'UTC')
      and created_at < least(now(), ((v_week_start + 7)::timestamp at time zone 'UTC'))
  ) activity_days;

  if v_days < 3 then
    return jsonb_build_object('status', 'in_progress', 'daysUsed', v_days, 'requiredDays', 3, 'creditsAwarded', 0);
  end if;

  insert into public.shop_weekly_activity_rewards (user_id, week_start, credits_awarded)
  values (p_user_id, v_week_start, p_reward)
  on conflict (user_id, week_start) do nothing returning id into v_grant_id;
  if v_grant_id is null then
    return jsonb_build_object('status', 'earned_this_week', 'daysUsed', 3, 'requiredDays', 3, 'creditsAwarded', 0);
  end if;

  insert into public.shop_credit_events (source, source_id, user_id, amount)
  values ('weekly_activity', v_grant_id, p_user_id, p_reward);

  insert into public.shop_wallets (user_id, balance) values (p_user_id, p_reward)
  on conflict (user_id) do update
    set balance = public.shop_wallets.balance + excluded.balance, updated_at = now();
  select balance into v_balance from public.shop_wallets where user_id = p_user_id;
  return jsonb_build_object('status', 'awarded', 'daysUsed', 3, 'requiredDays', 3,
    'creditsAwarded', p_reward, 'balance', v_balance);
end;
$$;

revoke all on function public.claim_weekly_activity_reward(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_weekly_activity_reward(uuid, integer) to service_role;

commit;
notify pgrst, 'reload schema';
