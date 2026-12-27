-- Run after guest_access_migration.sql, projects_migration.sql and shop_credits_migration.sql.
begin;
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Read the current identity, including after a guest links an email address.
create or replace function private.is_permanent_user()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users where id = (select auth.uid()) and is_anonymous is false
  );
$$;
revoke all on function private.is_permanent_user() from public, anon;
grant execute on function private.is_permanent_user() to authenticated;

-- Guests may use their own workspace. Keep the existing project ownership check.
drop policy if exists "Workspace owner only" on public.chat_sessions;
create policy "Workspace owner only" on public.chat_sessions as restrictive
  for all to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
drop policy if exists "Workspace owner only" on public.projects;
create policy "Workspace owner only" on public.projects as restrictive
  for all to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Restrictive policies intersect with the existing per-user grants.
drop policy if exists "Permanent account settings" on public.api_profiles;
create policy "Permanent account settings" on public.api_profiles as restrictive
  for all to authenticated using ((select private.is_permanent_user()) and user_id = (select auth.uid()))
  with check ((select private.is_permanent_user()) and user_id = (select auth.uid()));
drop policy if exists "Permanent account rewards" on public.shop_wallets;
create policy "Permanent account rewards" on public.shop_wallets as restrictive
  for all to authenticated using ((select private.is_permanent_user()) and user_id = (select auth.uid()));
drop policy if exists "Permanent account rewards" on public.shop_credit_events;
create policy "Permanent account rewards" on public.shop_credit_events as restrictive
  for all to authenticated using ((select private.is_permanent_user()) and user_id = (select auth.uid()));
commit;
notify pgrst, 'reload schema';
