-- 0046 · Юридичний захист, технічні задачі (2026-11-29, власник: «закривай всі питання, які можеш закрити»; план — docs/legal/plan.md).

-- T5 · Журнал видалень: після відновлення з резервної копії видалені акаунти видаляються повторно.
-- Зберігається лише sha256 ідентифікатора (не сам ідентифікатор і не email) і дата.
create table if not exists public.deleted_accounts (
  id_hash text primary key check (id_hash ~ '^[0-9a-f]{64}$'),
  deleted_at timestamptz not null default now()
);
alter table public.deleted_accounts enable row level security;   -- без політик: лише сервер

-- T15 · Журнал модерації: хто з адміністраторів, що зробив, з чим, чому (DSA ст. 16–17, доказ).
create table if not exists public.moderation_log (
  id bigint generated always as identity primary key,
  admin_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('hide_message', 'delete_account', 'block', 'report_reviewed', 'report_police', 'signup_open', 'signup_closed', 'note')),
  target text check (char_length(target) <= 200),
  reason text check (char_length(reason) <= 1000),
  created_at timestamptz not null default now()
);
alter table public.moderation_log enable row level security;     -- без політик: лише сервер (#/admin через функцію admin)

-- T6 · Приватність за замовчуванням: нові люди не видно в пошуку за іменем, доки не ввімкнуть самі.
alter table public.friend_profiles alter column discoverable set default false;

-- R4 · Перемикач реєстрації (якщо вирішено закрити реєстрацію нових людей до платного Gemini): app_keys id 'signup' { open: false }.
create or replace function public.owner_only_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce((select (value->>'open')::boolean from public.app_keys where id = 'signup'), true) = false then
    raise exception 'Signups are closed';
  end if;
  if (select count(*) from auth.users where created_at > now() - interval '24 hours') >= 10 then
    raise exception 'Too many signups today, try again tomorrow';
  end if;
  new.created_at := coalesce(new.created_at, now());
  new.email_confirmed_at := coalesce(new.email_confirmed_at, now());
  return new;
end;
$$;
