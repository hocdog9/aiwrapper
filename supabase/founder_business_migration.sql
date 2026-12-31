-- Apply after founder_controls_migration.sql and the existing billing migrations.
begin;
create table if not exists public.founder_payments (
  event_id text primary key, live boolean not null, reference text not null, kind text not null,
  customer text, user_id uuid, currency text, amount bigint, tax bigint, discount bigint,
  created_at timestamptz not null, unique(live,kind,reference)
);
create index if not exists founder_payments_time on public.founder_payments(live,created_at desc);
create table if not exists public.founder_expenses (
  id uuid primary key, actor uuid not null, description text not null, category text not null,
  amount bigint not null check(amount>0), currency text not null check(currency in ('USD','CAD')),
  incurred date not null, frequency text not null check(frequency in ('once','monthly','annual')),
  ends date check(ends>=incurred), notes text, created_at timestamptz not null default now()
);
alter table public.founder_payments enable row level security;
alter table public.founder_expenses enable row level security;
revoke all on public.founder_expenses,public.founder_payments from public,anon,authenticated,service_role;
grant select on public.founder_expenses,public.founder_payments to service_role;
grant insert on public.founder_payments to service_role;

create or replace function public.founder_expense(p_actor uuid,p_value jsonb,p_reason text)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare expense public.founder_expenses;
begin
  insert into public.founder_expenses(id,actor,description,category,amount,currency,incurred,frequency,ends,notes)
    values((p_value->>'id')::uuid,p_actor,p_value->>'description',p_value->>'category',(p_value->>'amount')::bigint,
      p_value->>'currency',(p_value->>'incurred')::date,p_value->>'frequency',nullif(p_value->>'ends','')::date,p_value->>'notes')
    returning * into expense;
  insert into public.founder_audit(actor,action,reason,after_value) values(p_actor,'expense',p_reason,to_jsonb(expense));
end $$;

create or replace function public.founder_allocations(p_month date)
returns table(category text,currency text,cents numeric) language sql stable security definer set search_path=pg_catalog,public as $$
  with periods as (
    select e.*, (extract(year from p_month)::int-extract(year from incurred)::int)*12
      +extract(month from p_month)::int-extract(month from incurred)::int as elapsed
    from public.founder_expenses e where incurred < p_month+interval '1 month' and (ends is null or ends>=p_month)
  )
  select category,currency,sum(case when frequency='annual' then
    amount/12 + case when elapsed%12 < amount%12 then 1 else 0 end
    when frequency='monthly' or elapsed=0 then amount else 0 end)
  from periods group by category,currency;
$$;
revoke all on function public.founder_allocations(date) from public,anon,authenticated;
grant execute on function public.founder_allocations(date) to service_role;
create or replace function public.founder_business(p_start timestamptz,p_end timestamptz,p_live boolean)
returns jsonb language sql stable security definer set search_path=pg_catalog,public set timezone='UTC' as $$
select jsonb_build_object(
  'registered',(select count(*) from auth.users where not is_anonymous),
  'guests',(select count(*) from auth.users where is_anonymous),
  'signups',(select count(*) from auth.users where not is_anonymous and created_at>=p_start and created_at<p_end),
  'subscribers',(select count(*) from public.user_billing where plan_id='premium' and subscription_status='active' and subscription_period_end>now() and isfinite(subscription_period_end)),
  'dau',(select count(distinct user_id) from public.consensus_requests where status='succeeded' and created_at>=date_trunc('day',now())),
  'wau',(select count(distinct user_id) from public.consensus_requests where status='succeeded' and created_at>=date_trunc('day',now())-interval '6 days'),
  'mau',(select count(distinct user_id) from public.consensus_requests where status='succeeded' and created_at>=date_trunc('day',now())-interval '29 days'),
  'active',(select count(distinct user_id) from public.consensus_requests where status='succeeded' and created_at>=p_start and created_at<p_end),
  'comparisons',(select count(*) from public.consensus_requests where status='succeeded' and created_at>=p_start and created_at<p_end
    and exists(select 1 from public.founder_calls c where c.request_id=consensus_requests.id and 'consensus'=any(scopes))),
  'payments',(select jsonb_agg(t) from (select kind,currency,sum(amount) as amount,sum(tax) as tax,sum(discount) as discount,count(*) as count
    from public.founder_payments where live=p_live and created_at>=p_start and created_at<p_end group by kind,currency) t),
  'allocations',(select jsonb_agg(t) from public.founder_allocations(date_trunc('month',now())::date) t),
  'collections',(select jsonb_agg(t) from (select currency,sum(amount) as amount,sum(tax) as tax
    from public.founder_payments where live=p_live and created_at>=date_trunc('month',now()) and kind in ('topup','subscription')
    group by currency) t),
  'expenses',(select jsonb_agg(t) from (select category,currency,sum(amount) as amount from public.founder_expenses
    where incurred>=p_start::date and incurred<p_end::date group by category,currency) t)
);
$$;
create or replace function public.founder_performance(p_start timestamptz,p_end timestamptz)
returns table(provider text,model text,calls bigint,success_pct numeric,timeout_count bigint,rate_limits bigint,
  avg_ms numeric,median_ms double precision,p95_ms double precision,avg_cost numeric,avg_input numeric,avg_output numeric,
  last_success timestamptz,last_failure timestamptz)
language sql stable security definer set search_path=pg_catalog,public as $$
  select l.provider,l.model,count(*),round(100*avg((status='success')::int),1),
    count(*) filter(where category='timeout'),count(*) filter(where category='rate_limit'),
    round(avg(latency_ms)),percentile_cont(0.5) within group(order by latency_ms),
    percentile_cont(0.95) within group(order by latency_ms),round(avg(exposure)),round(avg(input_tokens)),round(avg(output_tokens)),
    max(created_at) filter(where status='success'),max(created_at) filter(where status='failed')
  from public.founder_ledger l where created_at>=p_start and created_at<p_end
  group by l.provider,l.model order by count(*) desc limit 100;
$$;
revoke all on function public.founder_performance(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.founder_performance(timestamptz,timestamptz) to service_role;
create or replace function public.founder_retention(p_start timestamptz,p_end timestamptz)
returns table(cohort date,users bigint,d1 numeric,d7 numeric,d30 numeric) language sql stable security definer
set search_path=pg_catalog,public set timezone='UTC' as $$
  with first_use as (
    select user_id,min(created_at)::date as first_day from public.consensus_requests where status='succeeded' group by user_id
  ), activity as (
    select f.first_day,f.user_id,
      bool_or(r.created_at::date=f.first_day+1) as d1,
      bool_or(r.created_at::date=f.first_day+7) as d7,
      bool_or(r.created_at::date=f.first_day+30) as d30
    from first_use f join public.consensus_requests r on r.user_id=f.user_id and r.status='succeeded'
    where f.first_day>=p_start::date and f.first_day<p_end::date group by f.first_day,f.user_id
  )
  select date_trunc('week',first_day)::date,count(*),
    round(100*avg(d1::int) filter(where first_day+1<current_date),1),
    round(100*avg(d7::int) filter(where first_day+7<current_date),1),
    round(100*avg(d30::int) filter(where first_day+30<current_date),1)
  from activity group by 1 order by 1 desc limit 100;
$$;
revoke all on function public.founder_retention(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.founder_retention(timestamptz,timestamptz) to service_role;
create or replace function public.founder_users(p_query text,p_offset integer)
returns table(id uuid,created_at timestamptz,tier text,status text,remaining bigint,used integer,activity timestamptz,requests bigint,spend bigint)
language sql stable security definer set search_path=pg_catalog,public as $$
  select u.id,u.created_at,case when u.is_anonymous then 'guest' else b.plan_id end,b.subscription_status,
    greatest(0,b.included_credits-b.credits_used+coalesce((select sum(credits) from public.billing_topups where user_id=u.id and expires_at>now()),0)),
    b.credits_used,s.last_seen,s.requests,c.spend
  from (select id,created_at,is_anonymous from auth.users where id::text like p_query||'%'
    order by created_at desc,id limit 50 offset p_offset) u
  left join public.user_billing b on b.user_id=u.id
  left join lateral (select max(created_at) last_seen,count(*) requests from public.consensus_requests where user_id=u.id and status='succeeded') s on true
  left join lateral (select sum(exposure)::bigint spend from public.founder_ledger where user_id=u.id) c on true;
$$;
revoke all on function public.founder_expense(uuid,jsonb,text), public.founder_business(timestamptz,timestamptz,boolean),
 public.founder_users(text,integer) from public,anon,authenticated;
grant execute on function public.founder_expense(uuid,jsonb,text), public.founder_business(timestamptz,timestamptz,boolean),
 public.founder_users(text,integer) to service_role;
commit;
notify pgrst,'reload schema';
