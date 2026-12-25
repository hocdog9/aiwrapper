-- Apply after the existing billing, guest and cooldown migrations.
begin;
create table if not exists public.founder_settings (
  singleton boolean primary key default true check(singleton),
  revision bigint not null default 0,
  paused boolean not null default false,
  message text not null default 'Merune is temporarily unavailable. Please try again later.',
  buffer_pct integer not null default 15 check(buffer_pct between 0 and 100),
  daily_quota integer not null default 1000 check(daily_quota between 1 and 100000),
  disabled text[] not null default '{}',
  budgets jsonb not null default '{"global":[2000000,10000000,50000000,50000]}'
);
insert into public.founder_settings(singleton) values(true) on conflict do nothing;
alter table public.founder_settings add column if not exists rates jsonb not null default '{}';
alter table public.founder_settings add column if not exists low_cost boolean not null default false;

create table if not exists public.founder_audit (
  id bigint generated always as identity primary key,
  actor uuid not null, action text not null, reason text not null,
  before_value jsonb, after_value jsonb, created_at timestamptz not null default now()
);
create table if not exists public.founder_calls (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null, user_id uuid not null, tier text not null,
  provider text not null, model text not null, feature text not null,
  scopes text[] not null, attempt text not null, pricing jsonb not null,
  reserved bigint not null check(reserved>0), created_at timestamptz not null default clock_timestamp(),
  unique(request_id,provider,attempt)
);
create index if not exists founder_calls_time on public.founder_calls(created_at desc);
create index if not exists founder_calls_user on public.founder_calls(user_id,created_at desc);
create table if not exists public.founder_outcomes (
  call_id uuid primary key references public.founder_calls(id),
  status text not null check(status in ('success','failed','cancelled','reconciled')),
  cost bigint check(cost>=0), input_tokens bigint, output_tokens bigint, cached_tokens bigint,
  reasoning_tokens bigint, latency_ms integer, category text, finished_at timestamptz default clock_timestamp()
);
create table if not exists public.founder_reconciliations (
  call_id uuid primary key references public.founder_calls(id), cost bigint not null check(cost>=0),
  actor uuid not null, reason text not null, created_at timestamptz not null default now()
);
create or replace view public.founder_ledger with (security_invoker=true) as
select c.*, o.status, o.cost, o.input_tokens, o.output_tokens, o.cached_tokens, o.reasoning_tokens,
  o.latency_ms, o.category, o.finished_at, coalesce(r.cost,o.cost,c.reserved) as exposure,
  r.cost as actual
from public.founder_calls c left join public.founder_outcomes o on o.call_id=c.id
left join public.founder_reconciliations r on r.call_id=c.id;
do $$ declare t text; begin
  foreach t in array array['founder_settings','founder_audit','founder_calls','founder_outcomes','founder_reconciliations'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
    execute format('grant select on public.%I to service_role',t);
  end loop;
end $$;
revoke all on public.founder_ledger from public,anon,authenticated;
grant select on public.founder_ledger to service_role;

-- The same row lock serializes admissions, changes and reconciliation across instances.
create or replace function public.founder_reserve(p_request uuid,p_user uuid,p_provider text,p_model text,
  p_attempt text,p_features text[],p_max bigint,p_pricing jsonb)
returns uuid language plpgsql security definer set search_path=pg_catalog,public set timezone='UTC' as $$
declare
  cfg public.founder_settings; tier text; keys text[]; scope text; limits jsonb;
  stamp timestamptz; amount bigint; totals record; call_id uuid;
begin
  select * into strict cfg from public.founder_settings where singleton for update;
  stamp := clock_timestamp();
  select case when u.is_anonymous then 'guest' else b.plan_id end into strict tier
    from public.consensus_requests r join public.user_billing b on b.user_id=r.user_id
    join auth.users u on u.id=r.user_id
    where r.id=p_request and r.user_id=p_user and r.status='processing';
  keys := array['global',tier,p_provider,'model:'||p_model,'user:'||p_user] || p_features;
  if cfg.paused or cfg.disabled && keys then raise exception 'SERVICE_DISABLED'; end if;
  if cfg.low_cost and not coalesce((p_pricing->>'economy')::boolean,false) then raise exception 'SERVICE_DISABLED'; end if;
  if cfg.rates ? (p_provider||':'||p_model) and cfg.rates->(p_provider||':'||p_model)
     is distinct from (p_pricing-'inputBound'-'outputBound') then raise exception 'PRICE_CHANGED'; end if;
  if p_max is null or p_max<=0 or p_pricing is null then raise exception 'PRICE_UNAVAILABLE'; end if;
  amount := ceil(p_max::numeric*(100+cfg.buffer_pct)/100);
  if (select count(distinct request_id) from public.founder_calls where user_id=p_user
      and created_at>=date_trunc('day',stamp) and request_id<>p_request)>=cfg.daily_quota then
    raise exception 'DAILY_LIMIT';
  end if;
  for scope,limits in select key,value from jsonb_each(cfg.budgets) where key=any(keys) loop
    select coalesce(sum(exposure) filter(where created_at>=date_trunc('hour',stamp)),0) as hourly,
      coalesce(sum(exposure) filter(where created_at>=date_trunc('day',stamp)),0) as daily,
      coalesce(sum(exposure) filter(where created_at>=date_trunc('month',stamp)),0) as monthly,
      coalesce(sum(exposure) filter(where request_id=p_request),0) as comparison
    into totals from public.founder_ledger where scope=any(scopes)
      and (created_at>=date_trunc('month',stamp) or request_id=p_request);
    if totals.hourly+amount>(limits->>0)::bigint or totals.daily+amount>(limits->>1)::bigint
      or totals.monthly+amount>(limits->>2)::bigint or totals.comparison+amount>(limits->>3)::bigint then
      raise exception 'SPENDING_LIMIT';
    end if;
  end loop;
  insert into public.founder_calls(request_id,user_id,tier,provider,model,feature,scopes,attempt,pricing,reserved,created_at)
    values(p_request,p_user,tier,p_provider,p_model,p_features[1],keys,p_attempt,p_pricing,amount,stamp)
    returning id into call_id;
  return call_id;
end $$;

create or replace function public.founder_finish(p_id uuid,p_status text,p_cost bigint,p_input bigint,
  p_output bigint,p_cached bigint,p_reasoning bigint,p_latency integer,p_category text)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  perform 1 from public.founder_settings where singleton for update;
  insert into public.founder_outcomes(call_id,status,cost,input_tokens,output_tokens,cached_tokens,reasoning_tokens,latency_ms,category)
    values(p_id,p_status,p_cost,p_input,p_output,p_cached,p_reasoning,p_latency,p_category)
    on conflict(call_id) do nothing;
end $$;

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
    daily_quota=coalesce((p_change->>'daily_quota')::integer,daily_quota),
    low_cost=coalesce((p_change->>'low_cost')::boolean,low_cost),
    rates=rates || coalesce(p_change->'rates','{}'::jsonb),
    budgets=budgets || coalesce(p_change->'budgets','{}'::jsonb)
    where singleton returning * into new_cfg;
  insert into public.founder_audit(actor,action,reason,before_value,after_value)
    values(p_actor,'controls',p_reason,to_jsonb(old_cfg),to_jsonb(new_cfg));
end $$;

create or replace function public.founder_reconcile(p_actor uuid,p_id uuid,p_cost bigint,p_reason text)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare previous bigint;
begin
  perform 1 from public.founder_settings where singleton for update;
  select exposure into strict previous from public.founder_ledger where id=p_id and actual is null
    and (finished_at is not null or created_at<now()-interval '10 minutes');
  insert into public.founder_reconciliations(call_id,cost,actor,reason) values(p_id,p_cost,p_actor,p_reason);
  insert into public.founder_audit(actor,action,reason,before_value,after_value)
    values(p_actor,'reconcile',p_reason,jsonb_build_object('id',p_id,'exposure',previous),jsonb_build_object('id',p_id,'actual',p_cost));
end $$;
create or replace function public.founder_totals(p_start timestamptz,p_end timestamptz)
returns jsonb language sql stable security definer set search_path=pg_catalog,public set timezone='UTC' as $$
  select jsonb_build_object('calls',count(*),'requests',count(distinct request_id),
    'users',count(distinct user_id),'success',count(*) filter(where status='success'),
    'failed',count(*) filter(where status in ('failed','cancelled')),
    'active',count(*) filter(where status is null and actual is null and created_at>now()-interval '2 minutes'),
    'uncertain',count(*) filter(where cost is null and actual is null),
    'reserved',coalesce(sum(reserved) filter(where cost is null and actual is null),0),
    'actual',sum(actual),'estimated',sum(cost),'exposure',coalesce(sum(exposure),0),
    'input',sum(input_tokens),'output',sum(output_tokens),'cached',sum(cached_tokens),
    'latency',round(avg(latency_ms)), 'overruns',count(*) filter(where coalesce(actual,cost)>reserved))
  from public.founder_ledger where created_at>=p_start and created_at<p_end;
$$;
create or replace function public.founder_series(p_start timestamptz,p_end timestamptz)
returns table(bucket timestamptz,spend bigint,calls bigint,users bigint) language sql stable security definer
set search_path=pg_catalog,public set timezone='UTC' as $$
  select date_trunc(case when p_end-p_start>interval '120 days' then 'month'
    when p_end-p_start<=interval '1 day' then 'hour' else 'day' end,created_at),
    sum(exposure)::bigint,count(*),count(distinct user_id)
  from public.founder_ledger where created_at>=p_start and created_at<p_end
  group by 1 order by 1;
$$;
revoke all on function public.founder_series(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.founder_series(timestamptz,timestamptz) to service_role;
revoke all on function public.founder_reconcile(uuid,uuid,bigint,text), public.founder_reserve(uuid,uuid,text,text,text,text[],bigint,jsonb),
 public.founder_finish(uuid,text,bigint,bigint,bigint,bigint,bigint,integer,text),
 public.founder_change(uuid,bigint,jsonb,text),public.founder_totals(timestamptz,timestamptz)
 from public,anon,authenticated;
grant execute on function public.founder_reconcile(uuid,uuid,bigint,text), public.founder_reserve(uuid,uuid,text,text,text,text[],bigint,jsonb),
 public.founder_finish(uuid,text,bigint,bigint,bigint,bigint,bigint,integer,text),
 public.founder_change(uuid,bigint,jsonb,text),public.founder_totals(timestamptz,timestamptz)
 to service_role;
commit;
notify pgrst,'reload schema';
