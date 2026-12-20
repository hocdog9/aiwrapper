-- Run after chat_sessions_migration.sql.
-- Adds cross-device chat pinning without changing chat activity timestamps.
begin;

alter table public.chat_sessions
  add column if not exists pinned boolean not null default false;

create index if not exists chat_sessions_user_pinned_updated_idx
  on public.chat_sessions(user_id, pinned desc, updated_at desc);

commit;
notify pgrst, 'reload schema';
