-- Records acceptance of specific legal versions. Run before deploying the matching app release.
begin;

create table if not exists public.legal_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  terms_version text not null check (char_length(terms_version) between 1 and 100),
  privacy_version text not null check (char_length(privacy_version) between 1 and 100),
  acceptance_context text not null check (acceptance_context in ('guest', 'signup', 'account', 'checkout')),
  accepted_at timestamptz not null default now(),
  unique (user_id, terms_version)
);

alter table public.legal_acceptances enable row level security;
revoke all on public.legal_acceptances from public, anon, authenticated;
grant all on public.legal_acceptances to service_role;
create index if not exists legal_acceptances_user_time_idx
  on public.legal_acceptances(user_id, accepted_at desc);

commit;
notify pgrst, 'reload schema';
