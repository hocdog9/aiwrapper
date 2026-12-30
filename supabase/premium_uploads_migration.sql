-- Apply after workspace_reward_limits_migration.sql. Both tables accept direct
-- authenticated writes. A downgrade must still allow text edits and file removal.
begin;
create or replace function public.enforce_premium_uploads()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  previous jsonb;
  incoming jsonb;
  attachments constant jsonpath := '$[*] ? (exists(@.image) || exists(@.images[0]) || exists(@.referenceDocuments[0]) || exists(@.attachedFileNames[0]) || @.content like_regex "(^|\\n\\n)(Attached file: |PDF reference excerpts )")';
begin
  if tg_table_name = 'projects' then
    incoming := new.files;
    if tg_op = 'UPDATE' then
      previous := old.files;
    end if;
  else
    incoming := jsonb_path_query_array(new.chat, attachments);
    if tg_op = 'UPDATE' then
      previous := jsonb_path_query_array(old.chat, attachments);
    elsif incoming <> '[]'::jsonb then
      -- A chat upsert runs the insert trigger before the update trigger.
      select jsonb_path_query_array(chat, attachments) into previous
      from public.chat_sessions where id = new.id and user_id = new.user_id;
    end if;
  end if;
  if incoming = '[]'::jsonb or incoming = previous then return new; end if;
  if exists (
    select 1 from public.user_billing where user_id = new.user_id
      and plan_id = 'premium' and subscription_status in ('active', 'trialing')
      and coalesce(subscription_period_end, current_period_end) > now()
  ) then return new; end if;
  -- Allow removal of existing files, but reject additions or replacements.
  if previous is not null and not exists (
    select 1 from jsonb_array_elements(incoming) as added
    where not exists (select 1 from jsonb_array_elements(previous) as saved where saved = added)
  ) then return new; end if;
  raise exception 'PREMIUM_UPLOAD_REQUIRED' using errcode = 'P0001';
end;
$$;
revoke all on function public.enforce_premium_uploads() from public, anon, authenticated;

drop trigger if exists enforce_premium_project_uploads on public.projects;
create trigger enforce_premium_project_uploads before insert or update of files on public.projects
for each row execute function public.enforce_premium_uploads();
drop trigger if exists enforce_premium_chat_uploads on public.chat_sessions;
create trigger enforce_premium_chat_uploads before insert or update of chat on public.chat_sessions
for each row execute function public.enforce_premium_uploads();
commit;
