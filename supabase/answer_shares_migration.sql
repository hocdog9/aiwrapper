-- Run after model_retry_migration.sql. Public reads happen only through the server.
begin;

create table if not exists public.answer_shares (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{16,32}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null references public.consensus_requests(id) on delete cascade,
  question text not null check (char_length(question) between 1 and 4000),
  answer text not null check (char_length(answer) between 1 and 12000),
  status text not null check (char_length(status) between 1 and 240),
  comparison jsonb,
  response_count smallint not null check (response_count between 1 and 3),
  attempted_count smallint not null check (attempted_count between response_count and 3),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (user_id, request_id)
);

alter table public.answer_shares enable row level security;
revoke all on public.answer_shares from public, anon, authenticated;
grant all on public.answer_shares to service_role;
create index if not exists answer_shares_owner_idx on public.answer_shares(user_id, created_at desc);

commit;
notify pgrst, 'reload schema';

