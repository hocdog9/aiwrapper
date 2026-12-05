-- Run after subscription_rewards_migration.sql.
-- Clean mode is now a free display preference and the default interface style.
begin;

alter table public.shop_preferences alter column clean_mode set default true;

-- Users who bought Clean mode may have explicitly selected Standard. Preserve
-- that choice. Everyone else receives the new Clean default.
update public.shop_preferences preference
set clean_mode = true,
    updated_at = now()
where preference.clean_mode = false
  and not exists (
    select 1
    from public.shop_purchases purchase
    where purchase.user_id = preference.user_id
      and purchase.item_id = 'clean-mode'
  );

commit;
notify pgrst, 'reload schema';
