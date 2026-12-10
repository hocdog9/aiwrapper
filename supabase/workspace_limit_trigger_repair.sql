-- Run if workspace_reward_limits_migration.sql was applied before this repair.
-- The obsolete triggers enforce the retired 2-chat/unlimited-Premium rules in
-- addition to the current 3/25 chat and 1/5 project limits.
begin;

drop trigger if exists enforce_free_chat_limit_trigger on public.chat_sessions;
drop trigger if exists enforce_free_chat_limit on public.chat_sessions;
drop trigger if exists enforce_free_project_limit_trigger on public.projects;
drop trigger if exists enforce_free_project_limit on public.projects;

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

  if not v_unlimited
      and not exists(select 1 from public.chat_sessions where id = new.id and user_id = new.user_id)
      and (select count(*) from public.chat_sessions where user_id = new.user_id) >= v_limit then
    raise exception 'WORKSPACE_CHAT_LIMIT' using errcode = 'P0001',
      hint = case when v_premium then 'Premium includes 25 saved chats. Unlock Unlimited chats in Rewards.'
        else 'Free includes three saved chats. Upgrade to Premium to save more.' end;
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_workspace_chat_limit() from public, anon, authenticated;

-- Do not silently leave limits unenforced if the current migration was skipped.
drop trigger if exists enforce_workspace_chat_limit on public.chat_sessions;
create trigger enforce_workspace_chat_limit before insert on public.chat_sessions
for each row execute function public.enforce_workspace_chat_limit();

drop trigger if exists enforce_workspace_project_limit on public.projects;
create trigger enforce_workspace_project_limit before insert on public.projects
for each row execute function public.enforce_workspace_project_limit();

commit;
notify pgrst, 'reload schema';
