-- Premium (етап 7, каркас 2026-11-29): стан підписки App Store на учня.
-- Пише лише сервер (майбутня функція перевірки покупок App Store Server API, service_role); учень бачить лише свій рядок.
create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  product_id text not null,
  original_transaction_id text unique,
  status text not null default 'active' check (status in ('active', 'grace', 'expired', 'revoked', 'refunded')),
  expires_at timestamptz,
  environment text check (environment in ('Sandbox', 'Production')),
  updated_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'subscriptions' and policyname = 'subscriptions_own_select') then
    create policy subscriptions_own_select on public.subscriptions for select to authenticated using (user_id = (select auth.uid()));
  end if;
end $$;

-- План учня: 'premium' — активна чи пільгова підписка, що ще не скінчилась; інакше 'free'
-- security invoker: читає лише власний рядок через RLS (без входу — 'free'), без попередження Advisors
create or replace function public.my_plan() returns text
language sql stable security invoker set search_path = public as $$
  select case when exists (
    select 1 from public.subscriptions s
    where s.user_id = auth.uid() and s.status in ('active', 'grace') and (s.expires_at is null or s.expires_at > now())
  ) then 'premium' else 'free' end
$$;
grant execute on function public.my_plan() to authenticated;
