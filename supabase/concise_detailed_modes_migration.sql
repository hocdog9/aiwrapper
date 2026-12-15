-- Run after reward_credit_rebalance_migration.sql and workspace_reward_limits_migration.sql.
-- Adds the Concise and Detailed Premium model-mode rewards.
begin;

alter table public.shop_purchases drop constraint if exists shop_purchases_item_id_check;
alter table public.shop_purchases add constraint shop_purchases_item_id_check check (item_id in (
  'custom-loader', 'custom-accent', 'custom-text', 'clean-mode', 'custom-background', 'custom-mode',
  'mode-concise', 'mode-detailed',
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
    'mode-concise', 'mode-detailed',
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

revoke all on function public.purchase_shop_item(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.purchase_shop_item(uuid, text, integer) to service_role;

commit;
notify pgrst, 'reload schema';
