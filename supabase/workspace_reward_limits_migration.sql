-- Run after annual_billing_migration.sql, free_workspace_limits_migration.sql,
-- and subscription_rewards_migration.sql.
-- Free: 3 chats / 1 project. Active Premium: 25 chats / 5 projects.
-- The two 100-credit upgrades remove their respective Premium limit while
-- Premium is active. Purchased ownership remains if Premium later lapses.
begin;

alter table public.shop_purchases drop constraint if exists shop_purchases_item_id_check;
alter table public.shop_purchases add constraint shop_purchases_item_id_check check (item_id in (
  'custom-loader', 'custom-accent', 'custom-text', 'clean-mode', 'custom-background', 'custom-mode',
  'mode-optimist', 'mode-pessimist', 'mode-skeptic', 'mode-pragmatist', 'mode-strategist',
  'mode-stakeholder', 'mode-contrarian', 'mode-decision-analyst',
  'unlimited-chats', 'unlimited-projects'
));

create or replace function public.purchase_shop_item(p_user_id uuid, p_item_id text, p_price integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_balance integer;
begin
  if p_item_id not in (
    'custom-loader', 'custom-accent', 'custom-text', 'clean-mode', 'custom-background', 'custom-mode',
    'mode-optimist', 'mode-pessimist', 'mode-skeptic', 'mode-pragmatist', 'mode-strategist',
    'mode-stakeholder', 'mode-contrarian', 'mode-decision-analyst',
    'unlimited-chats', 'unlimited-projects'
  ) or p_price <> 100 then raise exception 'INVALID_SHOP_ITEM'; end if;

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
revoke all on function public.purchase_shop_item(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.purchase_shop_item(uuid, text, integer) to service_role;

create or replace function public.enforce_workspace_chat_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_premium boolean := false;
  v_unlimited boolean := false;
  v_limit integer := 3;
begin
  perform 1 from auth.users where id = new.user_id for update;
  select coalesce(plan_id = 'premium'
      and subscription_status in ('active', 'trialing')
      and coalesce(subscription_period_end, current_period_end) > now(), false)
    into v_premium from public.user_billing where user_id = new.user_id;

  if v_premium then
    v_limit := 25;
    select exists(select 1 from public.shop_purchases
      where user_id = new.user_id and item_id = 'unlimited-chats') into v_unlimited;
  end if;

  -- Upserts of an existing saved chat must remain writable at the limit.
  if not v_unlimited
      and not exists(select 1 from public.chat_sessions where id = new.id and user_id = new.user_id)
      and (select count(*) from public.chat_sessions where user_id = new.user_id) >= v_limit then
    raise exception 'WORKSPACE_CHAT_LIMIT' using errcode = 'P0001',
      hint = case when v_premium then 'Premium includes 25 chats. Unlock Unlimited chats in Rewards.'
        else 'Free includes three chats. Upgrade to Premium to create more.' end;
  end if;
  return new;
end;
$$;

create or replace function public.enforce_workspace_project_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_premium boolean := false;
  v_unlimited boolean := false;
  v_limit integer := 1;
begin
  perform 1 from auth.users where id = new.user_id for update;
  select coalesce(plan_id = 'premium'
      and subscription_status in ('active', 'trialing')
      and coalesce(subscription_period_end, current_period_end) > now(), false)
    into v_premium from public.user_billing where user_id = new.user_id;

  if v_premium then
    v_limit := 5;
    select exists(select 1 from public.shop_purchases
      where user_id = new.user_id and item_id = 'unlimited-projects') into v_unlimited;
  end if;

  if not v_unlimited and (select count(*) from public.projects where user_id = new.user_id) >= v_limit then
    raise exception 'WORKSPACE_PROJECT_LIMIT' using errcode = 'P0001',
      hint = case when v_premium then 'Premium includes five projects. Unlock Unlimited projects in Rewards.'
        else 'Free includes one project. Upgrade to Premium to create more.' end;
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_workspace_chat_limit() from public, anon, authenticated;
revoke all on function public.enforce_workspace_project_limit() from public, anon, authenticated;

-- The retired free limit migration used the `_trigger` suffix. Remove both
-- spellings so rerunning this migration also repairs existing databases.
drop trigger if exists enforce_free_chat_limit_trigger on public.chat_sessions;
drop trigger if exists enforce_free_chat_limit on public.chat_sessions;
drop trigger if exists enforce_workspace_chat_limit on public.chat_sessions;
create trigger enforce_workspace_chat_limit before insert on public.chat_sessions
for each row execute function public.enforce_workspace_chat_limit();

drop trigger if exists enforce_free_project_limit_trigger on public.projects;
drop trigger if exists enforce_free_project_limit on public.projects;
drop trigger if exists enforce_workspace_project_limit on public.projects;
create trigger enforce_workspace_project_limit before insert on public.projects
for each row execute function public.enforce_workspace_project_limit();

commit;
