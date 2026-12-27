-- Run after guest_access_control_migration.sql, billing_topups_migration.sql and model_retry_migration.sql.
begin;

-- Only Merune tables are in scope. Preserve service_role grants, including
-- column-specific permissions for purchase confirmations and founder records.
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'api_profiles', 'chat_sessions', 'projects', 'plan_catalog', 'user_billing',
    'billing_topups', 'shop_wallets', 'shop_credit_events', 'consensus_requests',
    'user_provider_credentials', 'usage_events', 'user_rate_windows', 'billing_webhook_events',
    'guest_rate_limits', 'chat_request_cooldowns', 'answer_shares', 'legal_acceptances',
    'purchase_acceptances', 'product_feedback', 'shop_purchases', 'shop_preferences',
    'shop_referral_codes', 'shop_referrals', 'shop_cosmetics', 'shop_custom_accents',
    'shop_custom_backgrounds', 'shop_custom_modes', 'shop_custom_text_colors',
    'shop_weekly_activity_rewards', 'shop_subscription_rewards', 'founder_credit_entries',
    'founder_audit', 'founder_calls', 'founder_expenses', 'founder_outcomes',
    'founder_payments', 'founder_reconciliations', 'founder_settings'
  ] loop
    if to_regclass(format('public.%I', table_name)) is not null then
      execute format('alter table public.%I enable row level security', table_name);
      execute format('revoke all on public.%I from public, anon, authenticated', table_name);
    end if;
  end loop;
end $$;

-- The guest migration supplies restrictive ownership and permanent-account checks.
grant select, insert, update, delete on public.chat_sessions, public.projects, public.api_profiles to authenticated;
grant select on public.plan_catalog, public.user_billing, public.billing_topups,
  public.shop_wallets, public.shop_credit_events to authenticated;

-- Keep the existing permissive read policies. These restrictions also apply
-- if a dashboard policy later grants broader access.
drop policy if exists "Active plans only" on public.plan_catalog;
create policy "Active plans only" on public.plan_catalog as restrictive
  for select to authenticated using (active);
drop policy if exists "Billing owner only" on public.user_billing;
create policy "Billing owner only" on public.user_billing as restrictive
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "Top-up owner only" on public.billing_topups;
create policy "Top-up owner only" on public.billing_topups as restrictive
  for select to authenticated using (user_id = (select auth.uid()));

-- Only server routes read request payloads. Retire historical client RPCs.
drop policy if exists "Users can view their own consensus requests" on public.consensus_requests;
revoke execute on function public.reserve_consensus_credit(uuid),
  public.complete_consensus_request(uuid, jsonb), public.fail_consensus_request(uuid),
  public.set_billing_mode(text) from public, anon, authenticated;
create index if not exists shop_credit_events_user_created_idx
  on public.shop_credit_events(user_id, created_at);
commit;
notify pgrst, 'reload schema';
