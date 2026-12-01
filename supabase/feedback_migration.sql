-- Stores product feedback and its one-time reward. Run after shop_credits_migration.sql.
begin;

create table if not exists public.product_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('idea', 'problem', 'other')),
  message text not null check (char_length(message) between 10 and 4000),
  may_contact boolean not null default false,
  status text not null default 'new' check (status in ('new', 'reviewed', 'planned', 'closed')),
  created_at timestamptz not null default now()
);

alter table public.product_feedback enable row level security;
revoke all on public.product_feedback from public, anon, authenticated;
grant all on public.product_feedback to service_role;
create index if not exists product_feedback_user_created_idx on public.product_feedback(user_id, created_at desc);

-- Feedback is a one-time earning source. Serialize per user so simultaneous
-- submissions cannot claim the reward twice.
alter table public.shop_credit_events drop constraint if exists shop_credit_events_source_check;
alter table public.shop_credit_events add constraint shop_credit_events_source_check
  check (source in ('referral', 'weekly_activity', 'feedback', 'subscription'));

create or replace function public.submit_product_feedback(
  p_user_id uuid,
  p_category text,
  p_message text,
  p_may_contact boolean
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_feedback_id uuid;
  v_reward integer := 100;
  v_balance integer;
  v_awarded boolean := false;
begin
  if p_category not in ('idea', 'problem', 'other')
     or char_length(trim(p_message)) not between 10 and 4000 then
    raise exception 'INVALID_FEEDBACK';
  end if;
  perform 1 from auth.users where id = p_user_id for update;
  if (select count(*) from public.product_feedback where user_id = p_user_id and created_at >= now() - interval '24 hours') >= 5 then
    raise exception 'FEEDBACK_RATE_LIMIT';
  end if;

  insert into public.product_feedback (user_id, category, message, may_contact)
  values (p_user_id, p_category, trim(p_message), coalesce(p_may_contact, false))
  returning id into v_feedback_id;

  if not exists (select 1 from public.shop_credit_events where source = 'feedback' and user_id = p_user_id) then
    insert into public.shop_credit_events (source, source_id, user_id, amount)
    values ('feedback', v_feedback_id, p_user_id, v_reward);
    insert into public.shop_wallets (user_id, balance)
    values (p_user_id, v_reward)
    on conflict (user_id) do update set balance = public.shop_wallets.balance + excluded.balance, updated_at = now();
    v_awarded := true;
  end if;

  select coalesce(balance, 0) into v_balance from public.shop_wallets where user_id = p_user_id;
  return jsonb_build_object('submitted', true, 'id', v_feedback_id, 'rewarded', v_awarded,
    'creditsAwarded', case when v_awarded then v_reward else 0 end, 'balance', coalesce(v_balance, 0));
end;
$$;

revoke all on function public.submit_product_feedback(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.submit_product_feedback(uuid, text, text, boolean) to service_role;

commit;
notify pgrst, 'reload schema';

