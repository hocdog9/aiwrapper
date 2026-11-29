-- Cosmetic credits only. Independent of user_billing and chat allowances.
begin;
create table if not exists public.shop_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);
alter table public.shop_wallets enable row level security;
drop policy if exists "Users can view their own cosmetic credits" on public.shop_wallets;
create policy "Users can view their own cosmetic credits" on public.shop_wallets
  for select to authenticated using (auth.uid() = user_id);
revoke all on public.shop_wallets from anon, authenticated;
grant select on public.shop_wallets to authenticated;
grant all on public.shop_wallets to service_role;
-- No client writes, earning functions or redemption functions in this release.
-- An absent wallet row represents a zero balance; reads never create rows.
commit;
notify pgrst, 'reload schema';
