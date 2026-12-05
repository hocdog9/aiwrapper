-- Run after annual_billing_migration.sql, shop_credits_migration.sql, and feedback_migration.sql.
-- Cosmetic credits are separate from chat request allowances.
begin;

alter table public.shop_credit_events drop constraint if exists shop_credit_events_source_check;
alter table public.shop_credit_events add constraint shop_credit_events_source_check
  check (source in ('referral', 'weekly_activity', 'feedback', 'subscription'));

alter table public.shop_preferences add column if not exists clean_mode boolean not null default false;
alter table public.shop_preferences add column if not exists background_enabled boolean not null default false;
create table if not exists public.shop_custom_backgrounds (
  user_id uuid primary key references auth.users(id) on delete cascade,
  kind text not null check (kind in ('color', 'image')),
  value text not null,
  mime_type text check (mime_type is null or mime_type in ('image/png', 'image/gif')),
  updated_at timestamptz not null default now(),
  check ((kind = 'color' and value ~ '^#[0-9A-Fa-f]{6}$' and mime_type is null)
    or (kind = 'image' and value ~ '^data:image/(png|gif);base64,' and mime_type is not null and octet_length(value) <= 2800000))
);
create table if not exists public.shop_custom_modes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  instruction text not null check (char_length(btrim(instruction)) between 10 and 1000),
  updated_at timestamptz not null default now()
);
alter table public.shop_custom_backgrounds enable row level security;
alter table public.shop_custom_modes enable row level security;
revoke all on public.shop_custom_backgrounds from public, anon, authenticated;
revoke all on public.shop_custom_modes from public, anon, authenticated;
grant all on public.shop_custom_backgrounds to service_role;
grant all on public.shop_custom_modes to service_role;
alter table public.shop_purchases drop constraint if exists shop_purchases_item_id_check;
alter table public.shop_purchases drop constraint if exists shop_purchases_price_paid_check;
alter table public.shop_purchases add constraint shop_purchases_price_paid_check check (price_paid >= 0);
update public.shop_purchases set item_id = 'custom-mode' where item_id = 'custom-model'
  and not exists (select 1 from public.shop_purchases existing where existing.user_id = shop_purchases.user_id and existing.item_id = 'custom-mode');
delete from public.shop_purchases where item_id = 'custom-model';
alter table public.shop_purchases add constraint shop_purchases_item_id_check
  check (item_id in ('custom-loader', 'custom-accent', 'custom-text', 'clean-mode', 'custom-background', 'custom-mode', 'mode-optimist', 'mode-pessimist', 'mode-skeptic', 'mode-pragmatist', 'mode-strategist', 'mode-stakeholder', 'mode-contrarian', 'mode-decision-analyst'));

-- Preserve the two modes that were available before mode purchases existed.
do $$
begin
  if to_regclass('public.api_profiles') is not null then
    execute $grant$
      insert into public.shop_purchases (user_id, item_id, price_paid)
      select distinct user_id, 'mode-optimist', 0 from public.api_profiles
      where settings->'GPT'->>'perspective' = 'optimist'
         or settings->'Gemini'->>'perspective' = 'optimist'
         or settings->'Claude'->>'perspective' = 'optimist'
      on conflict (user_id, item_id) do nothing
    $grant$;
    execute $grant$
      insert into public.shop_purchases (user_id, item_id, price_paid)
      select distinct user_id, 'mode-pessimist', 0 from public.api_profiles
      where settings->'GPT'->>'perspective' = 'pessimist'
         or settings->'Gemini'->>'perspective' = 'pessimist'
         or settings->'Claude'->>'perspective' = 'pessimist'
      on conflict (user_id, item_id) do nothing
    $grant$;
  end if;
end;
$$;

create table if not exists public.shop_subscription_rewards (
  id uuid primary key default gen_random_uuid(),
  invoice_id text not null unique check (char_length(invoice_id) between 1 and 255),
  subscription_id text not null check (char_length(subscription_id) between 1 and 255),
  user_id uuid not null references auth.users(id) on delete cascade,
  billing_interval text not null check (billing_interval in ('month', 'year')),
  credits_awarded integer not null check (credits_awarded in (25, 300)),
  created_at timestamptz not null default now()
);

alter table public.shop_subscription_rewards enable row level security;
revoke all on public.shop_subscription_rewards from public, anon, authenticated;
grant all on public.shop_subscription_rewards to service_role;
create index if not exists shop_subscription_rewards_user_created_idx
  on public.shop_subscription_rewards(user_id, created_at desc);

-- All currently implemented shop rewards cost 100 credits.
create or replace function public.purchase_shop_item(
  p_user_id uuid,
  p_item_id text,
  p_price integer
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance integer;
begin
  if p_item_id not in ('custom-loader', 'custom-accent', 'custom-text', 'clean-mode', 'custom-background', 'custom-mode', 'mode-optimist', 'mode-pessimist', 'mode-skeptic', 'mode-pragmatist', 'mode-strategist', 'mode-stakeholder', 'mode-contrarian', 'mode-decision-analyst') or p_price <> 100 then
    raise exception 'INVALID_SHOP_ITEM';
  end if;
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
  p_user_id uuid,
  p_invoice_id text,
  p_subscription_id text,
  p_interval text,
  p_credits integer
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_billing public.user_billing%rowtype;
  v_grant_id uuid;
  v_balance integer;
  v_expected integer := case when p_interval = 'month' then 25 when p_interval = 'year' then 300 else null end;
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
  on conflict (invoice_id) do nothing
  returning id into v_grant_id;

  if v_grant_id is null then
    select coalesce(balance, 0) into v_balance from public.shop_wallets where user_id = p_user_id;
    return jsonb_build_object('status', 'already_granted', 'balance', coalesce(v_balance, 0));
  end if;

  insert into public.shop_credit_events (source, source_id, user_id, amount)
  values ('subscription', v_grant_id, p_user_id, p_credits);
  insert into public.shop_wallets (user_id, balance)
  values (p_user_id, p_credits)
  on conflict (user_id) do update
    set balance = public.shop_wallets.balance + excluded.balance, updated_at = now();
  select balance into v_balance from public.shop_wallets where user_id = p_user_id;
  return jsonb_build_object('status', 'awarded', 'credits', p_credits, 'balance', v_balance);
end;
$$;

revoke all on function public.purchase_shop_item(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.purchase_shop_item(uuid, text, integer) to service_role;
revoke all on function public.grant_subscription_shop_credits(uuid, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.grant_subscription_shop_credits(uuid, text, text, text, integer) to service_role;

commit;
notify pgrst, 'reload schema';
