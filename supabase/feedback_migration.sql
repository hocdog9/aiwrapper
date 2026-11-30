-- Stores product feedback submitted from Rewards. Run after the base auth migrations.
begin;

create table if not exists public.product_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('idea', 'problem', 'other')),
  message text not null check (char_length(message) between 10 and 4000),
  may_contact boolean not null default false,
  status text not null default 'new' check (status in ('new', 'reviewed', 'planned', 'closed')),
  created_at timestamptz not null default now()
);

alter table public.product_feedback enable row level security;
revoke all on public.product_feedback from public, anon, authenticated;
grant all on public.product_feedback to service_role;
create index if not exists product_feedback_user_created_idx on public.product_feedback(user_id, created_at desc);

commit;
notify pgrst, 'reload schema';

