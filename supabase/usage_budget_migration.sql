-- Apply after founder_controls, annual_billing, purchase_acceptance and workspace migrations.
begin;
alter table public.founder_settings
  add column if not exists free_monthly_enabled boolean not null default true,
  add column if not exists free_monthly_micros integer not null default 100000 check (free_monthly_micros between 1 and 1000000000),
  add column if not exists premium_monthly_enabled boolean not null default true,
  add column if not exists premium_monthly_micros integer not null default 2000000 check (premium_monthly_micros between 1 and 1000000000),
  add column if not exists free_daily_enabled boolean not null default true,
  add column if not exists free_daily_micros integer not null default 30000 check (free_daily_micros between 1 and 1000000000),
  add column if not exists premium_daily_enabled boolean not null default true,
  add column if not exists premium_daily_micros integer not null default 250000 check (premium_daily_micros between 1 and 1000000000);

create or replace function public.founder_change(p_actor uuid,p_revision bigint,p_change jsonb,p_reason text)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare old_cfg public.founder_settings; new_cfg public.founder_settings;
begin
  select * into strict old_cfg from public.founder_settings where singleton for update;
  if old_cfg.revision<>p_revision then raise exception 'STALE_SETTINGS'; end if;
  if length(trim(p_reason))<3 then raise exception 'REASON_REQUIRED'; end if;
  update public.founder_settings set revision=revision+1,
    paused=coalesce((p_change->>'paused')::boolean,paused),
    message=coalesce(p_change->>'message',message),
    disabled=case when p_change?'disabled' then array(select jsonb_array_elements_text(p_change->'disabled')) else disabled end,
    buffer_pct=coalesce((p_change->>'buffer_pct')::integer,buffer_pct),
    free_monthly_enabled=coalesce((p_change->>'free_monthly_enabled')::boolean,free_monthly_enabled),
    free_monthly_micros=coalesce((p_change->>'free_monthly_micros')::integer,free_monthly_micros),
    premium_monthly_enabled=coalesce((p_change->>'premium_monthly_enabled')::boolean,premium_monthly_enabled),
    premium_monthly_micros=coalesce((p_change->>'premium_monthly_micros')::integer,premium_monthly_micros),
    free_daily_enabled=coalesce((p_change->>'free_daily_enabled')::boolean,free_daily_enabled),
    free_daily_micros=coalesce((p_change->>'free_daily_micros')::integer,free_daily_micros),
    premium_daily_enabled=coalesce((p_change->>'premium_daily_enabled')::boolean,premium_daily_enabled),
    premium_daily_micros=coalesce((p_change->>'premium_daily_micros')::integer,premium_daily_micros),
    daily_quota=coalesce((p_change->>'daily_quota')::integer,daily_quota),
    low_cost=coalesce((p_change->>'low_cost')::boolean,low_cost),
    rates=rates || coalesce(p_change->'rates','{}'::jsonb),
    budgets=budgets || coalesce(p_change->'budgets','{}'::jsonb)
    where singleton returning * into new_cfg;
  insert into public.founder_audit(actor,action,reason,before_value,after_value)
    values(p_actor,'controls',p_reason,to_jsonb(old_cfg),to_jsonb(new_cfg));
end $$;

-- Remove the old count gate if the earlier daily migration was installed.
drop trigger if exists enforce_daily_usage on public.consensus_requests;
alter table public.purchase_acceptances drop constraint if exists purchase_acceptances_purchase_type_check;
alter table public.purchase_acceptances add constraint purchase_acceptances_purchase_type_check
  check (purchase_type in ('month','year','topup','daily_topup','budget_topup'));

-- Each provider call can use its remaining plan allowance first, then the paid pack.
-- Recalculate from settled cost or the outstanding reservation on every read.
alter table public.founder_calls add column if not exists plan_micros bigint
  check (plan_micros >= 0);
create table if not exists private.usage_packs (
  session_id text primary key references public.purchase_acceptances(session_id),
  user_id uuid not null references auth.users(id) on delete cascade,
  micros bigint not null check (micros > 0),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null
);
alter table private.usage_packs enable row level security;
revoke all on private.usage_packs from public, anon, authenticated, service_role;
create index if not exists usage_packs_owner on private.usage_packs(user_id, expires_at);

create or replace function public.account_usage_status(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' set timezone = 'UTC' as $$
declare
  stamp timestamptz := statement_timestamp();
  day_start timestamptz := date_trunc('day', stamp);
  month_start timestamptz;
  daily_limit bigint;
  monthly_limit bigint;
  daily_used bigint;
  monthly_used bigint;
  pack_used bigint;
  pack_start timestamptz;
  pack_value bigint;
  plan_left bigint;
  pack_left bigint;
  active_premium boolean;
  legacy_remaining bigint;
  legacy_start timestamptz;
  legacy_credits bigint;
  prior_used bigint;
begin
  select b.current_period_start, b.plan_id = 'premium' and b.subscription_status in ('active','trialing')
    and b.subscription_period_end > stamp and u.is_anonymous is false
    into strict month_start, active_premium
  from public.user_billing b join auth.users u on u.id = b.user_id where b.user_id = p_user_id;

  select case when active_premium then case when premium_daily_enabled then premium_daily_micros end
              else case when free_daily_enabled then free_daily_micros end end,
         case when active_premium then case when premium_monthly_enabled then premium_monthly_micros end
              else case when free_monthly_enabled then free_monthly_micros end end
    into strict daily_limit, monthly_limit from public.founder_settings where singleton;

  -- Existing request packs retain their original units and expiry. New requests
  -- use credit_cost only when drawing on an outstanding legacy purchase.
  select min(created_at), coalesce(sum(credits), 0) into legacy_start, legacy_credits
    from public.billing_topups where user_id=p_user_id and expires_at > stamp;
  if legacy_credits > 0 then
    select count(*) into prior_used from public.consensus_requests
      where user_id=p_user_id and created_at >= legacy_start and credit_cost > 0;
    legacy_remaining := greatest(0, legacy_credits - prior_used);
  else
    legacy_remaining := 0;
  end if;

  select min(created_at), coalesce(sum(micros),0) into pack_start, pack_value
    from private.usage_packs where user_id = p_user_id and expires_at > stamp;
  select coalesce(sum(least(l.exposure, c.plan_micros)) filter (where c.created_at >= day_start),0),
         coalesce(sum(least(l.exposure, c.plan_micros)) filter (where c.created_at >= month_start),0),
         coalesce(sum(greatest(l.exposure - c.plan_micros,0)) filter (where c.created_at >= pack_start),0)
    into daily_used, monthly_used, pack_used
    from public.founder_calls c join public.founder_ledger l on l.id=c.id
    join public.consensus_requests r on r.id=c.request_id and r.user_id=c.user_id
    where c.user_id = p_user_id and c.created_at >= least(day_start, month_start, pack_start)
      and r.status in ('processing','succeeded') and not r.retryable and r.retry_of is null and r.credit_cost = 0;

  plan_left := greatest(0, least(daily_limit - daily_used, monthly_limit - monthly_used));
  pack_left := greatest(0, pack_value - pack_used);
  return jsonb_build_object('dailyBlocked', coalesce(daily_limit <= daily_used, false) and pack_left = 0 and legacy_remaining = 0,
    'legacyRemaining', legacy_remaining,
    'monthlyBlocked', coalesce(monthly_limit <= monthly_used, false) and pack_left = 0 and legacy_remaining = 0,
    'dailyResetAt', day_start + interval '1 day', 'planLeft', plan_left, 'packLeft', pack_left,
    'unlimited', daily_limit is null and monthly_limit is null,
    'dailyLeft', daily_limit - daily_used, 'monthlyLeft', monthly_limit - monthly_used);
end;
$$;
revoke all on function public.account_usage_status(uuid) from public, anon, authenticated;
grant execute on function public.account_usage_status(uuid) to service_role;

create or replace function public.reserve_chat_request(p_user_id uuid, p_request_id uuid, p_fingerprint text, p_retry_of uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := p_user_id;
  v_parent public.consensus_requests%rowtype;
  v_cost integer := 0;
  v_billing public.user_billing%rowtype;
  v_plan public.plan_catalog%rowtype;
  v_existing public.consensus_requests%rowtype;
  v_window public.user_rate_windows%rowtype;
begin
  if v_user_id is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;

  insert into public.user_billing (user_id, plan_id, billing_mode, included_credits)
  values (v_user_id, 'free', 'managed', 10)
  on conflict (user_id) do nothing;

  select * into v_billing from public.user_billing where user_id = v_user_id for update;
  perform public.refresh_billing_allowance(v_user_id);
  select * into v_billing from public.user_billing where user_id = v_user_id for update;

  select * into v_existing from public.consensus_requests
   where id = p_request_id and user_id = v_user_id for update;
  if found then
    if v_existing.response is not null then
      return jsonb_build_object(
        'status', v_existing.status,
        'cachedResponse', v_existing.response,
        'billingMode', v_existing.billing_mode
      );
    end if;
    if v_existing.status = 'processing' then
      raise exception 'REQUEST_IN_PROGRESS' using errcode = 'P0001';
    end if;
    raise exception 'REQUEST_ALREADY_PROCESSED' using errcode = 'P0001';
  end if;

  if p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' then raise exception 'INVALID_RETRY'; end if;
  if p_retry_of is not null then
    select * into v_parent from public.consensus_requests
      where id = p_retry_of and user_id = v_user_id for update;
    if not found or v_parent.status = 'processing' or not v_parent.retryable
      or v_parent.request_fingerprint is distinct from p_fingerprint then
      raise exception 'INVALID_RETRY';
    end if;
    if exists(select 1 from public.consensus_requests where retry_of = p_retry_of) then
      raise exception 'RETRY_ALREADY_USED';
    end if;
    v_cost := 0;
  end if;

  select * into v_plan from public.plan_catalog where plan_id = v_billing.plan_id and active;
  if not found then
    raise exception 'PLAN_UNAVAILABLE' using errcode = 'P0001';
  end if;
  if v_billing.plan_id <> 'free' and (v_billing.subscription_status not in ('active', 'trialing') or v_billing.subscription_period_end is null or v_billing.subscription_period_end <= now()) then
    raise exception 'PLAN_LIMIT' using errcode = 'P0001';
  end if;

  if (select count(*) from public.consensus_requests
      where user_id = v_user_id and status = 'processing') >= v_plan.max_concurrent_requests then
    raise exception 'CONCURRENCY_LIMIT' using errcode = 'P0001';
  end if;

  insert into public.user_rate_windows (user_id, window_started_at, request_count)
  values (v_user_id, now(), 1)
  on conflict (user_id) do update
    set window_started_at = case
          when public.user_rate_windows.window_started_at < now() - interval '1 minute' then now()
          else public.user_rate_windows.window_started_at
        end,
        request_count = case
          when public.user_rate_windows.window_started_at < now() - interval '1 minute' then 1
          else public.user_rate_windows.request_count + 1
        end
  returning * into v_window;
  if v_window.request_count > v_plan.requests_per_minute then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;

  -- Honour unexpired request packs sold before cost-based billing.
  if p_retry_of is null and (public.account_usage_status(v_user_id)->>'legacyRemaining')::bigint > 0 then
    v_cost := 1;
  end if;

  insert into public.consensus_requests (id, user_id, billing_mode, credit_cost, status, request_fingerprint, retry_of)
  values (
    p_request_id,
    v_user_id,
    v_billing.billing_mode,
    v_cost,
    'processing', p_fingerprint, p_retry_of
  );

  if v_cost > 0 then
    update public.user_billing
       set credits_used = credits_used + 1, updated_at = now()
     where user_id = v_user_id
     returning * into v_billing;
  end if;

  return jsonb_build_object(
    'status', 'reserved',
    'billingMode', v_billing.billing_mode,
    'planId', v_billing.plan_id
  );
end;
$$;

create or replace function public.finish_chat_request(p_user_id uuid, p_request_id uuid, p_response jsonb, p_had_errors boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_request public.consensus_requests%rowtype;
  v_billing public.user_billing%rowtype;
  v_response jsonb := p_response;
begin
  perform public.refresh_billing_allowance(p_user_id);
  -- Match reservation's lock order to avoid deadlocks.
  select * into v_billing from public.user_billing where user_id = p_user_id for update;
  select * into v_request from public.consensus_requests where id = p_request_id and user_id = p_user_id for update;
  if not found then raise exception 'REQUEST_NOT_FOUND'; end if;
  if v_request.status <> 'processing' then return v_request.response; end if;
  if (p_had_errors or p_response is null) and v_request.credit_cost > 0 then
    -- Never refund an old reservation into a newly renewed billing period.
    if v_request.created_at >= v_billing.current_period_start then
      update public.user_billing set credits_used = greatest(credits_used - v_request.credit_cost, 0), updated_at = now()
        where user_id = p_user_id returning * into v_billing;
    end if;
    v_request.credit_cost := 0;
  end if;
  if v_response is not null then
    v_response := v_response - 'usage';
    v_response := jsonb_set(v_response, '{retryable}', to_jsonb(p_had_errors));
  end if;
  update public.consensus_requests set
    status = case when v_response is null then 'failed' else 'succeeded' end,
    response = v_response, credit_cost = v_request.credit_cost,
    retryable = p_had_errors or p_response is null, updated_at = now()
    where id = p_request_id;
  return v_response;
end;
$$;
-- founder_reserve already locks founder_settings before inserting each call.
-- This check shares that lock across providers, comparisons, and concurrent chats.
create or replace function private.enforce_account_budget()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  usage_status jsonb;
  available bigint;
begin
  if exists (select 1 from public.consensus_requests
    where id = new.request_id and user_id = new.user_id and (retry_of is not null or credit_cost > 0)) then
    return new;
  end if;
  usage_status := public.account_usage_status(new.user_id);
  if (usage_status->>'unlimited')::boolean then return new; end if;
  available := (usage_status->>'planLeft')::bigint;
  if new.reserved > available + (usage_status->>'packLeft')::bigint then
    if (usage_status->>'monthlyLeft')::bigint <= (usage_status->>'dailyLeft')::bigint
        or usage_status->>'dailyLeft' is null then
      raise exception 'MONTHLY_USAGE_BUDGET';
    end if;
    raise exception 'DAILY_USAGE_BUDGET';
  end if;
  new.plan_micros := least(available, new.reserved);
  return new;
end;
$$;
revoke all on function private.enforce_account_budget() from public, anon, authenticated, service_role;
drop trigger if exists enforce_account_budget on public.founder_calls;
create trigger enforce_account_budget before insert on public.founder_calls
  for each row execute function private.enforce_account_budget();

create or replace function public.apply_budget_topup(p_user_id uuid, p_session_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  period_end timestamptz;
begin
  perform 1 from public.user_billing where user_id = p_user_id for update;
  if not found then raise exception 'BILLING_NOT_FOUND'; end if;
  if exists (select 1 from private.usage_packs where session_id = p_session_id and user_id = p_user_id) then return; end if;
  if not exists (
    select 1 from public.purchase_acceptances a join auth.users u on u.id=a.user_id
    where a.session_id=p_session_id and a.user_id=p_user_id and u.is_anonymous is false
      and a.purchase_type='budget_topup' and a.amount=300 and a.currency='cad'
  ) then raise exception 'INVALID_TOPUP'; end if;
  perform public.refresh_billing_allowance(p_user_id);
  select current_period_end into strict period_end from public.user_billing where user_id=p_user_id;
  if period_end <= now() then raise exception 'AWAITING_RENEWAL'; end if;
  insert into private.usage_packs(session_id,user_id,micros,expires_at)
    values(p_session_id,p_user_id,1000000,period_end);
end;
$$;
revoke all on function public.apply_budget_topup(uuid,text) from public, anon, authenticated;
grant execute on function public.apply_budget_topup(uuid,text) to service_role;

-- Keep the existing reporting columns but show monthly provider cost, not request credits.
create or replace function public.founder_users(p_query text,p_offset integer)
returns table(id uuid,created_at timestamptz,tier text,status text,remaining bigint,used integer,activity timestamptz,requests bigint,spend bigint)
language sql stable security definer set search_path=pg_catalog,public as $$
  select u.id,u.created_at,case when u.is_anonymous then 'guest' else b.plan_id end,b.subscription_status,
    case when (limits.info->>'unlimited')::boolean then null
      else (limits.info->>'planLeft')::bigint + (limits.info->>'packLeft')::bigint end,
    least(c.monthly,2147483647)::integer,s.last_seen,s.requests,c.spend
  from (select id,created_at,is_anonymous from auth.users where id::text like p_query||'%'
    order by created_at desc,id limit 50 offset p_offset) u
  left join public.user_billing b on b.user_id=u.id
  left join lateral (select public.account_usage_status(b.user_id) info where b.user_id is not null) limits on true
  left join lateral (select max(created_at) last_seen,count(*) requests from public.consensus_requests where user_id=u.id and status='succeeded') s on true
  left join lateral (select sum(exposure)::bigint spend, sum(exposure) filter (where created_at>=b.current_period_start) monthly
    from public.founder_ledger where user_id=u.id) c on true;
$$;
revoke all on function public.founder_users(text,integer) from public,anon,authenticated;
grant execute on function public.founder_users(text,integer) to service_role;
commit;
notify pgrst,'reload schema';
