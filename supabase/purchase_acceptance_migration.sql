begin;
create table if not exists public.purchase_acceptances (
  session_id text primary key,
  user_id uuid not null,
  customer_id text not null,
  price_id text,
  purchase_type text not null check (purchase_type in ('month','year','topup')),
  amount integer not null check (amount > 0),
  currency text not null,
  terms_version text not null,
  refund_version text not null,
  wording text not null,
  agreement text not null,
  accepted_at timestamptz not null default now(),
  payment_id text,
  paid_at timestamptz,
  paid_total integer,
  tax integer,
  confirmation_sent_at timestamptz,
  payment_status text not null default 'pending' check (payment_status in ('pending','paid','failed','expired'))
);
create index if not exists purchase_acceptances_owner on public.purchase_acceptances(user_id, accepted_at desc);
alter table public.purchase_acceptances enable row level security;
revoke all on public.purchase_acceptances from public, anon, authenticated, service_role;
grant select, insert on public.purchase_acceptances to service_role;
grant update (payment_id, paid_at, paid_total, tax, confirmation_sent_at, payment_status)
  on public.purchase_acceptances to service_role;
commit;
notify pgrst, 'reload schema';
