-- Apply after founder_business_migration.sql, shop credits and annual billing.
begin;
create table if not exists public.founder_credit_entries (
  id uuid primary key default gen_random_uuid(), user_id uuid not null, kind text not null,
  delta integer not null, reference text not null, created_at timestamptz not null default clock_timestamp(),
  unique(kind,reference)
);
alter table public.founder_credit_entries enable row level security;
revoke all on public.founder_credit_entries from public,anon,authenticated,service_role;
grant select on public.founder_credit_entries to service_role;
create index if not exists founder_credit_time on public.founder_credit_entries(created_at desc);

create or replace function public.founder_credit_event() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if tg_table_name='shop_credit_events' then
    insert into public.founder_credit_entries(user_id,kind,delta,reference)
      values(new.user_id,'reward:'||new.source,new.amount,new.source_id::text);
  elsif tg_table_name='shop_purchases' then
    insert into public.founder_credit_entries(user_id,kind,delta,reference)
      values(new.user_id,'reward:spent',-new.price_paid,new.user_id||':'||new.item_id);
  elsif tg_table_name='billing_topups' then
    insert into public.founder_credit_entries(user_id,kind,delta,reference)
      values(new.user_id,'usage:purchased',new.credits,new.checkout_session_id);
  elsif new.status='succeeded' and new.credit_cost>0 and old.status='processing' then
    insert into public.founder_credit_entries(user_id,kind,delta,reference)
      values(new.user_id,'usage:consumed',-new.credit_cost,new.id::text);
  end if;
  return new;
end $$;
revoke all on function public.founder_credit_event() from public,anon,authenticated;
drop trigger if exists founder_credit_event on public.shop_credit_events;
create trigger founder_credit_event after insert on public.shop_credit_events for each row execute function public.founder_credit_event();
drop trigger if exists founder_credit_event on public.shop_purchases;
create trigger founder_credit_event after insert on public.shop_purchases for each row execute function public.founder_credit_event();
drop trigger if exists founder_credit_event on public.billing_topups;
create trigger founder_credit_event after insert on public.billing_topups for each row execute function public.founder_credit_event();
drop trigger if exists founder_credit_event on public.consensus_requests;
create trigger founder_credit_event after update of status on public.consensus_requests for each row execute function public.founder_credit_event();

create or replace function public.founder_adjust(p_actor uuid,p_user uuid,p_reference uuid,p_action text,p_delta integer,p_reason text)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare before_amount integer; after_amount integer;
begin
  if p_action='reward' then
    insert into public.shop_wallets(user_id) values(p_user) on conflict do nothing;
    select balance into strict before_amount from public.shop_wallets where user_id=p_user for update;
    after_amount := before_amount+p_delta;
    if after_amount<0 then raise exception 'INSUFFICIENT_REWARDS'; end if;
    update public.shop_wallets set balance=after_amount,updated_at=now() where user_id=p_user;
  elsif p_action in ('allowance','reset') then
    perform 1 from public.user_billing where user_id=p_user for update;
    if exists(select 1 from public.consensus_requests where user_id=p_user and status='processing') then raise exception 'IN_FLIGHT'; end if;
    if p_action='reset' then
      select credits_used into strict before_amount from public.user_billing where user_id=p_user;
      after_amount := 0;
      update public.user_billing set credits_used=0,updated_at=now() where user_id=p_user;
    else
      select included_credits into strict before_amount from public.user_billing where user_id=p_user;
      after_amount := before_amount+p_delta;
      if after_amount<0 then raise exception 'INVALID_ALLOWANCE'; end if;
      update public.user_billing set included_credits=after_amount,updated_at=now() where user_id=p_user;
    end if;
  else raise exception 'INVALID_ACTION';
  end if;
  insert into public.founder_credit_entries(user_id,kind,delta,reference)
    values(p_user,'admin:'||p_action,case when p_action='reset' then before_amount else p_delta end,p_reference::text);
  insert into public.founder_audit(actor,action,reason,before_value,after_value)
    values(p_actor,p_action,p_reason,jsonb_build_object('user',p_user,'value',before_amount),jsonb_build_object('user',p_user,'value',after_amount));
end $$;
revoke all on function public.founder_adjust(uuid,uuid,uuid,text,integer,text) from public,anon,authenticated;
grant execute on function public.founder_adjust(uuid,uuid,uuid,text,integer,text) to service_role;
commit;
notify pgrst,'reload schema';
