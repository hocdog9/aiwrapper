-- Cosmetic credits only. Independent of user_billing and chat allowances.
begin;
create table if not exists public.shop_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.shop_referral_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique check (code ~ '^[A-Za-z0-9_-]{12,32}$'),
  created_at timestamptz not null default now()
);

create table if not exists public.shop_referrals (
  referred_user_id uuid primary key references auth.users(id) on delete cascade,
  referrer_user_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  credits_awarded integer not null check (credits_awarded > 0),
  created_at timestamptz not null default now(),
  check (referred_user_id <> referrer_user_id)
);

create table if not exists public.shop_credit_events (
  source text not null check (source in ('referral', 'weekly_activity')),
  source_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount integer not null check (amount > 0),
  created_at timestamptz not null default now(),
  primary key (source, source_id)
);

create table if not exists public.shop_cosmetics (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id text not null check (item_id = 'custom-loader'),
  image_data_url text not null check (image_data_url like 'data:image/png;base64,%' and octet_length(image_data_url) <= 700000),
  owned_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

create table if not exists public.shop_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  loading_item_id text check (loading_item_id is null or loading_item_id = 'custom-loader'),
  accent_color text check (accent_color is null or accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  body_text_color text check (body_text_color is null or body_text_color ~ '^#[0-9A-Fa-f]{6}$'),
  clean_mode boolean not null default false,
  background_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.shop_preferences add column if not exists accent_color text;
alter table public.shop_preferences add column if not exists body_text_color text;
alter table public.shop_preferences add column if not exists clean_mode boolean not null default false;
alter table public.shop_preferences add column if not exists background_enabled boolean not null default false;
alter table public.shop_preferences drop constraint if exists shop_preferences_accent_color_check;
alter table public.shop_preferences add constraint shop_preferences_accent_color_check
  check (accent_color is null or accent_color ~ '^#[0-9A-Fa-f]{6}$');
alter table public.shop_preferences drop constraint if exists shop_preferences_body_text_color_check;
alter table public.shop_preferences add constraint shop_preferences_body_text_color_check
  check (body_text_color is null or body_text_color ~ '^#[0-9A-Fa-f]{6}$');

create table if not exists public.shop_custom_accents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  owned_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.shop_custom_text_colors (
  user_id uuid primary key references auth.users(id) on delete cascade,
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  owned_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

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

create table if not exists public.shop_purchases (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id text not null check (item_id in ('custom-loader', 'custom-accent', 'custom-text', 'clean-mode', 'custom-background', 'custom-mode', 'mode-optimist', 'mode-pessimist', 'mode-skeptic', 'mode-pragmatist', 'mode-strategist', 'mode-stakeholder', 'mode-contrarian', 'mode-decision-analyst')),
  price_paid integer not null check (price_paid >= 0),
  purchased_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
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

-- Preserve ownership from the earlier configure-and-redeem flow.
insert into public.shop_purchases (user_id, item_id, price_paid, purchased_at)
select user_id, 'custom-loader', 300, owned_at from public.shop_cosmetics
on conflict (user_id, item_id) do nothing;
insert into public.shop_purchases (user_id, item_id, price_paid, purchased_at)
select user_id, 'custom-accent', 250, owned_at from public.shop_custom_accents
on conflict (user_id, item_id) do nothing;
insert into public.shop_purchases (user_id, item_id, price_paid, purchased_at)
select user_id, 'custom-text', 250, owned_at from public.shop_custom_text_colors
on conflict (user_id, item_id) do nothing;

alter table public.shop_wallets enable row level security;
alter table public.shop_referral_codes enable row level security;
alter table public.shop_referrals enable row level security;
alter table public.shop_credit_events enable row level security;
alter table public.shop_cosmetics enable row level security;
alter table public.shop_preferences enable row level security;
alter table public.shop_custom_accents enable row level security;
alter table public.shop_custom_text_colors enable row level security;
alter table public.shop_custom_modes enable row level security;
alter table public.shop_custom_backgrounds enable row level security;
alter table public.shop_purchases enable row level security;
drop policy if exists "Users can view their own cosmetic credits" on public.shop_wallets;
create policy "Users can view their own cosmetic credits" on public.shop_wallets
  for select to authenticated using (auth.uid() = user_id);
revoke all on public.shop_wallets from anon, authenticated;
grant select on public.shop_wallets to authenticated;
grant all on public.shop_wallets to service_role;
revoke all on public.shop_referral_codes from public, anon, authenticated;
revoke all on public.shop_referrals from public, anon, authenticated;
grant all on public.shop_referral_codes to service_role;
grant all on public.shop_referrals to service_role;
drop policy if exists "Users can view their own cosmetic credit events" on public.shop_credit_events;
create policy "Users can view their own cosmetic credit events" on public.shop_credit_events
  for select to authenticated using (auth.uid() = user_id);
revoke all on public.shop_credit_events from anon, authenticated;
grant select on public.shop_credit_events to authenticated;
grant all on public.shop_credit_events to service_role;
revoke all on public.shop_cosmetics from public, anon, authenticated;
revoke all on public.shop_preferences from public, anon, authenticated;
grant all on public.shop_cosmetics to service_role;
grant all on public.shop_preferences to service_role;
revoke all on public.shop_custom_accents from public, anon, authenticated;
grant all on public.shop_custom_accents to service_role;
revoke all on public.shop_custom_text_colors from public, anon, authenticated;
revoke all on public.shop_custom_modes from public, anon, authenticated;
grant all on public.shop_custom_text_colors to service_role;
grant all on public.shop_custom_modes to service_role;
revoke all on public.shop_custom_backgrounds from public, anon, authenticated;
grant all on public.shop_custom_backgrounds to service_role;
revoke all on public.shop_purchases from public, anon, authenticated;
grant all on public.shop_purchases to service_role;

-- Preserve analytics for referrals awarded before the event ledger was introduced.
insert into public.shop_credit_events (source, source_id, user_id, amount, created_at)
select 'referral', referred_user_id, referrer_user_id, credits_awarded, created_at
from public.shop_referrals
on conflict (source, source_id) do nothing;

create or replace function public.claim_shop_referral(
  p_referred_user_id uuid,
  p_code text,
  p_reward integer
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_referrer_user_id uuid;
  v_code_created_at timestamptz;
  v_referred_created_at timestamptz;
  v_inserted uuid;
begin
  if p_reward <= 0 then
    raise exception 'INVALID_REWARD';
  end if;

  select user_id, created_at into v_referrer_user_id, v_code_created_at
  from public.shop_referral_codes
  where code = p_code;

  if v_referrer_user_id is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  if v_referrer_user_id = p_referred_user_id then
    return jsonb_build_object('status', 'self_referral');
  end if;

  select created_at into v_referred_created_at from auth.users where id = p_referred_user_id;
  if v_referred_created_at is null or v_referred_created_at < v_code_created_at then
    return jsonb_build_object('status', 'ineligible');
  end if;

  insert into public.shop_referrals (referred_user_id, referrer_user_id, code, credits_awarded)
  values (p_referred_user_id, v_referrer_user_id, p_code, p_reward)
  on conflict (referred_user_id) do nothing
  returning referred_user_id into v_inserted;

  if v_inserted is null then
    return jsonb_build_object('status', 'already_claimed');
  end if;

  insert into public.shop_credit_events (source, source_id, user_id, amount)
  values ('referral', p_referred_user_id, v_referrer_user_id, p_reward);

  insert into public.shop_wallets (user_id, balance)
  values (v_referrer_user_id, p_reward)
  on conflict (user_id) do update
    set balance = public.shop_wallets.balance + excluded.balance,
        updated_at = now();

  return jsonb_build_object('status', 'awarded', 'credits', p_reward);
end;
$$;

revoke all on function public.claim_shop_referral(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.claim_shop_referral(uuid, text, integer) to service_role;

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
  v_expected_price integer;
begin
  v_expected_price := case p_item_id
    when 'custom-loader' then 100
    when 'custom-accent' then 100
    when 'custom-text' then 100
    when 'clean-mode' then 100
    when 'custom-background' then 100
    when 'custom-mode' then 100
    when 'mode-optimist' then 100
    when 'mode-pessimist' then 100
    when 'mode-skeptic' then 100
    when 'mode-pragmatist' then 100
    when 'mode-strategist' then 100
    when 'mode-stakeholder' then 100
    when 'mode-contrarian' then 100
    when 'mode-decision-analyst' then 100
    else null
  end;
  if v_expected_price is null or p_price <> v_expected_price then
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

revoke all on function public.purchase_shop_item(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.purchase_shop_item(uuid, text, integer) to service_role;

create or replace function public.redeem_custom_loader(
  p_user_id uuid,
  p_price integer,
  p_image_data_url text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance integer;
begin
  if p_price <= 0 or p_image_data_url not like 'data:image/png;base64,%' or octet_length(p_image_data_url) > 700000 then
    raise exception 'INVALID_CUSTOM_LOADER';
  end if;

  if exists(select 1 from public.shop_cosmetics where user_id = p_user_id and item_id = 'custom-loader') then
    update public.shop_cosmetics
      set image_data_url = p_image_data_url, updated_at = now()
      where user_id = p_user_id and item_id = 'custom-loader';
    return jsonb_build_object('status', 'updated');
  end if;

  select balance into v_balance from public.shop_wallets where user_id = p_user_id for update;
  if coalesce(v_balance, 0) < p_price then
    return jsonb_build_object('status', 'insufficient_credits', 'balance', coalesce(v_balance, 0));
  end if;

  update public.shop_wallets set balance = balance - p_price, updated_at = now() where user_id = p_user_id;
  insert into public.shop_cosmetics (user_id, item_id, image_data_url)
    values (p_user_id, 'custom-loader', p_image_data_url);
  insert into public.shop_preferences (user_id, loading_item_id)
    values (p_user_id, 'custom-loader')
    on conflict (user_id) do update set loading_item_id = excluded.loading_item_id, updated_at = now();

  return jsonb_build_object('status', 'redeemed', 'balance', v_balance - p_price);
end;
$$;

revoke all on function public.redeem_custom_loader(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.redeem_custom_loader(uuid, integer, text) to service_role;

create or replace function public.redeem_custom_accent(
  p_user_id uuid,
  p_price integer,
  p_color text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance integer;
begin
  if p_price <= 0 or p_color !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'INVALID_CUSTOM_ACCENT';
  end if;

  if exists(select 1 from public.shop_custom_accents where user_id = p_user_id) then
    update public.shop_custom_accents set color = upper(p_color), updated_at = now() where user_id = p_user_id;
    insert into public.shop_preferences (user_id, accent_color)
      values (p_user_id, upper(p_color))
      on conflict (user_id) do update set accent_color = excluded.accent_color, updated_at = now();
    return jsonb_build_object('status', 'updated');
  end if;

  select balance into v_balance from public.shop_wallets where user_id = p_user_id for update;
  if coalesce(v_balance, 0) < p_price then
    return jsonb_build_object('status', 'insufficient_credits', 'balance', coalesce(v_balance, 0));
  end if;

  update public.shop_wallets set balance = balance - p_price, updated_at = now() where user_id = p_user_id;
  insert into public.shop_custom_accents (user_id, color) values (p_user_id, upper(p_color));
  insert into public.shop_preferences (user_id, accent_color)
    values (p_user_id, upper(p_color))
    on conflict (user_id) do update set accent_color = excluded.accent_color, updated_at = now();

  return jsonb_build_object('status', 'redeemed', 'balance', v_balance - p_price);
end;
$$;

revoke all on function public.redeem_custom_accent(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.redeem_custom_accent(uuid, integer, text) to service_role;

-- Clients can read only their wallet. Referral creation and awards stay server-authoritative.
-- An absent wallet row represents a zero balance; reads never create rows.
commit;
notify pgrst, 'reload schema';
