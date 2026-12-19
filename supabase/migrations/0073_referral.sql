-- «Запроси друга — тиждень Premium обом» (рішення власника 2026-12-19).
-- Код запрошення — той самий код друга (friend_profiles.code, посилання #/friends?code=…).
-- Новий акаунт (≤ 7 днів) один раз вводить код або відкриває посилання → обом +7 днів Premium (bonus_premium).
-- Межа: 10 нагород на одного запрошувача. Платна підписка App Store не змінюється — бонус лише піднімає free/trial/plus до premium.

create table if not exists public.referrals (
  invitee uuid primary key references auth.users(id) on delete cascade,
  inviter uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint referral_not_self check (invitee <> inviter)
);
create index if not exists referrals_inviter on public.referrals (inviter);
alter table public.referrals enable row level security;   -- без політик: лише через функції

create table if not exists public.bonus_premium (
  user_id uuid primary key references auth.users(id) on delete cascade,
  until timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.bonus_premium enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'bonus_premium' and policyname = 'bonus_own_select') then
    create policy bonus_own_select on public.bonus_premium for select to authenticated using (user_id = (select auth.uid()));
  end if;
end $$;

-- Рівень учня (дзеркало _shared/config.ts planOfRow + bonus): бонус від друга піднімає free / trial / plus до premium
create or replace function public.my_tier() returns text
language sql stable security invoker set search_path = public as $$
  with base as (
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
        when s.status in ('active', 'grace') and (s.expires_at is null or s.expires_at > now()) then 'premium'
        when s.lifetime then 'premium'
        else 'free'
      end
      from public.subscriptions s where s.user_id = auth.uid()
    ), 'free') as t
  )
  select case
    when b.t in ('free', 'trial', 'plus') and exists (select 1 from public.bonus_premium x where x.user_id = auth.uid() and x.until > now()) then 'premium'
    else b.t end
  from base b
$$;
grant execute on function public.my_tier() to authenticated;

-- Один раз: новий акаунт отримує подарунок від друга. Статуси: ok | self | not_found | too_old | already | limit
create or replace function public.referral_claim(p_code text)
returns table (status text, until timestamptz, name text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_inviter uuid;
  v_name text;
  v_until timestamptz;
begin
  if v_uid is null then raise exception 'need_login' using errcode = '28000'; end if;
  select f.user_id, left(coalesce(nullif(btrim(f.display_name), ''), nullif(btrim((select p.data -> 'about' ->> 'name' from public.profiles p where p.user_id = f.user_id)), '')), 40) into v_inviter, v_name
    from public.friend_profiles f where f.code = v_code;
  if v_inviter is null then return query select 'not_found'::text, null::timestamptz, null::text; return; end if;
  if v_inviter = v_uid then return query select 'self'::text, null::timestamptz, v_name; return; end if;
  if exists (select 1 from public.referrals r where r.invitee = v_uid) then return query select 'already'::text, null::timestamptz, v_name; return; end if;
  if (select u.created_at from auth.users u where u.id = v_uid) < now() - interval '7 days'
     or (select u.created_at from auth.users u where u.id = v_inviter) > (select u.created_at from auth.users u where u.id = v_uid)
     or exists (select 1 from public.referrals r where r.invitee = v_inviter and r.inviter = v_uid) then
    return query select 'too_old'::text, null::timestamptz, v_name; return;
  end if;
  insert into public.referrals (invitee, inviter) values (v_uid, v_inviter) on conflict (invitee) do nothing;
  if not found then return query select 'already'::text, null::timestamptz, v_name; return; end if;
  -- новому — тиждень завжди; запрошувачу — до 10 нагород
  insert into public.bonus_premium as b (user_id, until) values (v_uid, now() + interval '7 days')
    on conflict (user_id) do update set until = greatest(b.until, now()) + interval '7 days', updated_at = now()
    returning b.until into v_until;
  if (select count(*) from public.referrals r where r.inviter = v_inviter) <= 10 then
    insert into public.bonus_premium as b (user_id, until) values (v_inviter, now() + interval '7 days')
      on conflict (user_id) do update set until = greatest(b.until, now()) + interval '7 days', updated_at = now();
  end if;
  return query select 'ok'::text, v_until, v_name;
end $$;

-- Мої запрошення: скільки друзів прийшло, до якої дати бонус, чи можна ще ввести код друга
create or replace function public.referral_stats()
returns table (invited integer, bonus_until timestamptz, can_claim boolean, code text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'need_login' using errcode = '28000'; end if;
  perform public.my_friend_code(null);
  return query select
    (select count(*)::integer from public.referrals r where r.inviter = v_uid),
    (select b.until from public.bonus_premium b where b.user_id = v_uid and b.until > now()),
    (not exists (select 1 from public.referrals r where r.invitee = v_uid)
      and (select u.created_at from auth.users u where u.id = v_uid) > now() - interval '7 days'),
    (select f.code from public.friend_profiles f where f.user_id = v_uid);
end $$;

-- anon: функції самі відмовляють без входу (need_login)
grant execute on function public.referral_claim(text), public.referral_stats() to authenticated;
