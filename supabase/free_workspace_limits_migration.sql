-- Run after free_premium_migration.sql and projects_migration.sql.
-- Free accounts may store two chats and one project. Active Premium accounts are unrestricted.
begin;

create or replace function public.enforce_free_chat_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_premium boolean;
begin
  -- Serialize creations for one user so simultaneous requests cannot bypass the count.
  perform 1 from auth.users where id = new.user_id for update;
  select coalesce(
    plan_id = 'premium'
    and subscription_status in ('active', 'trialing')
    and current_period_end > now(),
    false
  ) into v_is_premium
  from public.user_billing
  where user_id = new.user_id;

  if not coalesce(v_is_premium, false)
     and (select count(*) from public.chat_sessions where user_id = new.user_id) >= 2 then
    raise exception 'FREE_CHAT_LIMIT' using errcode = 'P0001',
      hint = 'Free accounts can store two chats. Upgrade to Premium for unlimited chats.';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_free_chat_limit_trigger on public.chat_sessions;
create trigger enforce_free_chat_limit_trigger
before insert on public.chat_sessions
for each row execute function public.enforce_free_chat_limit();

create or replace function public.enforce_free_project_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_premium boolean;
begin
  perform 1 from auth.users where id = new.user_id for update;
  select coalesce(
    plan_id = 'premium'
    and subscription_status in ('active', 'trialing')
    and current_period_end > now(),
    false
  ) into v_is_premium
  from public.user_billing
  where user_id = new.user_id;

  if not coalesce(v_is_premium, false)
     and (select count(*) from public.projects where user_id = new.user_id) >= 1 then
    raise exception 'FREE_PROJECT_LIMIT' using errcode = 'P0001',
      hint = 'Free accounts can store one project. Upgrade to Premium for unlimited projects.';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_free_project_limit_trigger on public.projects;
create trigger enforce_free_project_limit_trigger
before insert on public.projects
for each row execute function public.enforce_free_project_limit();

revoke all on function public.enforce_free_chat_limit() from public, anon, authenticated;
revoke all on function public.enforce_free_project_limit() from public, anon, authenticated;

commit;
notify pgrst, 'reload schema';
