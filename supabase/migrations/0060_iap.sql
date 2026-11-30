-- Покупки в App Store (2026-11-30, агент «iap»): функція iap перевіряє підписані транзакції Apple (JWS) і сповіщення
-- App Store Server Notifications V2 та пише сюди службовим ключем. Учень лише читає власні рядки.
--
-- subscriptions — один рядок на учня (група підписок одна: Max > Premium > Plus):
--   lifetime  — пожиттєвий Premium (перші учні founder_lifetime, службові internal_premium). Якщо такий учень купить вищий рівень,
--               рядок отримує продукт App Store, але lifetime лишається true — коли платна підписка скінчиться, він знову Premium.
--   trial     — поточний період — безкоштовний пробний (вступна пропозиція App Store) → рівень 'trial' з дуже малими силами.
--   signed_at — час підпису останніх даних Apple: старіші сповіщення (Apple може слати не по черзі) рядок не перезаписують.
alter table public.subscriptions add column if not exists lifetime boolean not null default false;
alter table public.subscriptions add column if not exists trial boolean not null default false;
alter table public.subscriptions add column if not exists signed_at timestamptz;
alter table public.subscriptions add column if not exists app_account_token uuid;
update public.subscriptions set lifetime = true
 where product_id in ('founder_lifetime', 'internal_premium') and lifetime = false;

-- «+30 хв живої розмови цього місяця» (разова покупка com.speakavo.app.voice30): рядок на транзакцію (повтор не дублює хвилини).
-- month — місяць покупки (Europe/Warsaw, як облік ai_usage); revoked_at — повернення коштів (сповіщення REFUND).
create table if not exists public.ai_extra (
  transaction_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id text not null,
  month date not null,
  voice_minutes integer not null check (voice_minutes >= 0),
  environment text check (environment in ('Sandbox', 'Production')),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists ai_extra_user_month on public.ai_extra (user_id, month);
alter table public.ai_extra enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ai_extra' and policyname = 'ai_extra_own_select') then
    create policy ai_extra_own_select on public.ai_extra for select to authenticated using (user_id = (select auth.uid()));
  end if;
end $$;

-- Рівень учня (дзеркало _shared/auth.ts planOf): 'free' | 'trial' | 'plus' | 'premium' | 'max'.
-- Пожиттєвий — не нижче Premium (вищий платний рівень — його рівень).
create or replace function public.my_tier() returns text
language sql stable security invoker set search_path = public as $$
  select coalesce((
    select case
      when s.status in ('active', 'grace') and (s.expires_at is null or s.expires_at > now()) and s.product_id like 'com.speakavo.app.%' then
        case
          when s.product_id ~ '\.max(\.|$)' and not s.trial then 'max'
          when s.lifetime then 'premium'
          when s.trial then 'trial'
          when s.product_id ~ '\.plus(\.|$)' then 'plus'
          else 'premium'
        end
      when s.status in ('active', 'grace') and (s.expires_at is null or s.expires_at > now()) then 'premium'   -- founder_lifetime, internal_premium
      when s.lifetime then 'premium'
      else 'free'
    end
    from public.subscriptions s where s.user_id = auth.uid()
  ), 'free')
$$;
grant execute on function public.my_tier() to authenticated;

-- my_plan лишається двозначним для екрана Premium: будь-який рівень, крім безкоштовного (і пробний) — 'premium'
create or replace function public.my_plan() returns text
language sql stable security invoker set search_path = public as $$
  select case when public.my_tier() = 'free' then 'free' else 'premium' end
$$;
grant execute on function public.my_plan() to authenticated;
