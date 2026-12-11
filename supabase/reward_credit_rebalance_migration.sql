-- Run after subscription_rewards_migration.sql, feedback_migration.sql, and
-- workspace_reward_limits_migration.sql.
-- New rewards: Premium 65/month or 780/year; all other rewards cost/award 50.
-- Historical purchases and subscription grants keep their original amounts.
begin;

alter table public.shop_subscription_rewards
  drop constraint if exists shop_subscription_rewards_credits_awarded_check;
alter table public.shop_subscription_rewards
  add constraint shop_subscription_rewards_credits_awarded_check
  check (credits_awarded in (25, 65, 300, 780));

create or replace function public.purchase_shop_item(p_user_id uuid, p_item_id text, p_price integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_balance integer;
begin
  if p_item_id not in (
    'custom-loader', 'custom-accent', 'custom-text', 'clean-mode', 'custom-background', 'custom-mode',
    'mode-optimist', 'mode-pessimist', 'mode-skeptic', 'mode-pragmatist', 'mode-strategist',
    'mode-stakeholder', 'mode-contrarian', 'mode-decision-analyst',
    'unlimited-chats', 'unlimited-projects'
  ) or p_price <> 50 then raise exception 'INVALID_SHOP_ITEM'; end if;

  if exists(select 1 from public.shop_purchases where user_id = p_user_id and item_id = p_item_id) then
    select balance into v_balance from public.shop_wallets where user_id = p_user_id;
    return jsonb_build_object('status', 'owned', 'balance', coalesce(v_balance, 0));
  end if;

  select balance into v_balance from public.shop_wallets where user_id = p_user_id for update;
  if coalesce(v_balance, 0) < p_price then
    return jsonb_build_object('status', 'insufficient_credits', 'balance', coalesce(v_balance, 0));
  end if;

  insert into public.shop_purchases (user_id, item_id, price_paid) values (p_user_id, p_item_id, p_price);
  update public.shop_wallets set balance = balance - p_price, updated_at = now() where user_id = p_user_id;
  return jsonb_build_object('status', 'purchased', 'balance', v_balance - p_price);
end;
$$;

create or replace function public.grant_subscription_shop_credits(
  p_user_id uuid, p_invoice_id text, p_subscription_id text, p_interval text, p_credits integer
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_billing public.user_billing%rowtype;
  v_grant_id uuid;
  v_balance integer;
  v_expected integer := case when p_interval = 'month' then 65 when p_interval = 'year' then 780 else null end;
begin
  if p_invoice_id is null or p_invoice_id = '' or p_subscription_id is null or p_subscription_id = ''
     or v_expected is null or p_credits <> v_expected then
    raise exception 'INVALID_SUBSCRIPTION_REWARD';
  end if;
  select * into v_billing from public.user_billing where user_id = p_user_id for update;
  if not found or v_billing.plan_id <> 'premium'
     or v_billing.subscription_status not in ('active', 'trialing')
     or v_billing.stripe_subscription_id is distinct from p_subscription_id then
    raise exception 'INELIGIBLE_SUBSCRIPTION_REWARD';
  end if;
  insert into public.shop_subscription_rewards
    (invoice_id, subscription_id, user_id, billing_interval, credits_awarded)
  values (p_invoice_id, p_subscription_id, p_user_id, p_interval, p_credits)
  on conflict (invoice_id) do nothing returning id into v_grant_id;
  if v_grant_id is null then
    select coalesce(balance, 0) into v_balance from public.shop_wallets where user_id = p_user_id;
    return jsonb_build_object('status', 'already_granted', 'balance', coalesce(v_balance, 0));
  end if;
  insert into public.shop_credit_events (source, source_id, user_id, amount)
  values ('subscription', v_grant_id, p_user_id, p_credits);
  insert into public.shop_wallets (user_id, balance) values (p_user_id, p_credits)
  on conflict (user_id) do update
    set balance = public.shop_wallets.balance + excluded.balance, updated_at = now();
  select balance into v_balance from public.shop_wallets where user_id = p_user_id;
  return jsonb_build_object('status', 'awarded', 'credits', p_credits, 'balance', v_balance);
end;
$$;

create or replace function public.submit_product_feedback(
  p_user_id uuid, p_category text, p_message text, p_may_contact boolean
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_feedback_id uuid;
  v_reward integer := 50;
  v_balance integer;
  v_awarded boolean := false;
begin
  if p_category not in ('idea', 'problem', 'other')
     or char_length(trim(p_message)) not between 10 and 4000 then raise exception 'INVALID_FEEDBACK'; end if;
  perform 1 from auth.users where id = p_user_id for update;
  if (select count(*) from public.product_feedback where user_id = p_user_id
      and created_at >= now() - interval '24 hours') >= 5 then raise exception 'FEEDBACK_RATE_LIMIT'; end if;
  insert into public.product_feedback (user_id, category, message, may_contact)
  values (p_user_id, p_category, trim(p_message), coalesce(p_may_contact, false)) returning id into v_feedback_id;
  if not exists (select 1 from public.shop_credit_events where source = 'feedback' and user_id = p_user_id) then
    insert into public.shop_credit_events (source, source_id, user_id, amount)
    values ('feedback', v_feedback_id, p_user_id, v_reward);
    insert into public.shop_wallets (user_id, balance) values (p_user_id, v_reward)
    on conflict (user_id) do update
      set balance = public.shop_wallets.balance + excluded.balance, updated_at = now();
    v_awarded := true;
  end if;
  select coalesce(balance, 0) into v_balance from public.shop_wallets where user_id = p_user_id;
  return jsonb_build_object('submitted', true, 'id', v_feedback_id, 'rewarded', v_awarded,
    'creditsAwarded', case when v_awarded then v_reward else 0 end, 'balance', coalesce(v_balance, 0));
end;
$$;

revoke all on function public.purchase_shop_item(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.grant_subscription_shop_credits(uuid, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.submit_product_feedback(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.purchase_shop_item(uuid, text, integer) to service_role;
grant execute on function public.grant_subscription_shop_credits(uuid, text, text, text, integer) to service_role;
grant execute on function public.submit_product_feedback(uuid, text, text, boolean) to service_role;

commit;
notify pgrst, 'reload schema';
