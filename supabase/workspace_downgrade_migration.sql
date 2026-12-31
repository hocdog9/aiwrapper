-- Apply after workspace_reward_limits, guest_access_control and premium_uploads.
-- Keep saved content in place. Re-evaluate access on every statement, including
-- after expiry when a Stripe webhook has not yet arrived.
begin;
create or replace function private.workspace_access(p_conversation uuid default null)
returns table(chat_ids uuid[], project_ids uuid[], locked_chats bigint, locked_projects bigint, can_chat boolean, premium boolean)
language sql stable security definer set search_path = '' as $$
  with account as (
    select auth.uid() as owner_id, exists (
      select 1 from public.user_billing b
      where b.user_id = auth.uid() and b.plan_id = 'premium'
        and b.subscription_status in ('active', 'trialing')
        and coalesce(b.subscription_period_end, b.current_period_end) > now()
    ) as premium
  ), limits as (
    select owner_id, premium,
      case when not premium then 3 when exists (
        select 1 from public.shop_purchases where user_id = owner_id and item_id = 'unlimited-chats'
      ) then null else 25 end as chat_cap,
      case when not premium then 1 when exists (
        select 1 from public.shop_purchases where user_id = owner_id and item_id = 'unlimited-projects'
      ) then null else 5 end as project_cap
    from account
  ), folders as (
    select array(select p.id from public.projects p where p.user_id = l.owner_id
      order by exists(select 1 from public.chat_sessions c
        where c.user_id = l.owner_id and c.project_id = p.id) desc, p.created_at, p.id
      limit l.project_cap) as ids, l.owner_id, l.chat_cap, l.premium
    from limits l
  ), visible as (
    select f.*, array(select c.id from public.chat_sessions c
      where c.user_id = f.owner_id and (c.project_id is null or c.project_id = any(f.ids))
      order by c.pinned desc, c.updated_at desc, c.id limit f.chat_cap) as chats
    from folders f
  ), totals as (
    select v.*, (select count(*) from public.chat_sessions c where c.user_id = v.owner_id) as total
    from visible v
  )
  select v.chats, v.ids,
    v.total - cardinality(v.chats),
    (select count(*) from public.projects p where p.user_id = v.owner_id) - cardinality(v.ids),
    p_conversation is null or p_conversation = any(v.chats)
      or ((v.chat_cap is null or v.total < v.chat_cap) and not exists (
        select 1 from public.chat_sessions c where c.user_id = v.owner_id and c.id = p_conversation
      )),
    v.premium
  from totals v;
$$;
revoke all on function private.workspace_access(uuid) from public, anon;
grant execute on function private.workspace_access(uuid) to authenticated;

-- Avoid a recursive policy on the workspace tables. Only the caller's IDs
-- can enter these arrays, even if a more permissive owner policy is added.
drop policy if exists "Active chats" on public.chat_sessions;
create policy "Active chats" on public.chat_sessions as restrictive for select to authenticated
  using (id in (select unnest(chat_ids) from private.workspace_access()));
drop policy if exists "Active projects" on public.projects;
create policy "Active projects" on public.projects as restrictive for select to authenticated
  using (id in (select unnest(project_ids) from private.workspace_access()));

drop policy if exists "Edit active chats" on public.chat_sessions;
create policy "Edit active chats" on public.chat_sessions as restrictive for update to authenticated
  using (id in (select unnest(chat_ids) from private.workspace_access())) with check (user_id = auth.uid());
drop policy if exists "Edit active projects" on public.projects;
create policy "Edit active projects" on public.projects as restrictive for update to authenticated
  using (id in (select unnest(project_ids) from private.workspace_access())) with check (user_id = auth.uid());
drop policy if exists "Delete active chats" on public.chat_sessions;
create policy "Delete active chats" on public.chat_sessions as restrictive for delete to authenticated
  using (id in (select unnest(chat_ids) from private.workspace_access()));
drop policy if exists "Delete active projects" on public.projects;
create policy "Delete active projects" on public.projects as restrictive for delete to authenticated
  using (id in (select unnest(project_ids) from private.workspace_access()));

-- A direct API call must not continue a locked chat. A new conversation can
-- start before its first save, provided there is room for it.
create or replace function public.workspace_status(p_conversation uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('premium', w.premium, 'lockedChats', w.locked_chats, 'lockedProjects', w.locked_projects,
    'canChat', w.can_chat)
  from private.workspace_access(p_conversation) w;
$$;
revoke all on function public.workspace_status(uuid) from public, anon;
grant execute on function public.workspace_status(uuid) to authenticated;
commit;
notify pgrst, 'reload schema';
