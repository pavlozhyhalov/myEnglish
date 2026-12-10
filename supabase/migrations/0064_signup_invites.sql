-- 0064 · Запрошення при закритій реєстрації (R4, 2026-12-10): власник відкриває реєстрацію окремим людям, поки вона закрита для всіх.
-- Адреси — лише в базі (особисті дані; у репозиторій не вписувати), додає Claude через SQL за словом власника.
create table if not exists public.signup_invites (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now(),
  used_at timestamptz
);
alter table public.signup_invites enable row level security;   -- без політик: лише сервер

-- чи може ця адреса зареєструватися: реєстрація відкрита або адресу запрошено
create or replace function public.signup_allowed(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select public.signup_open() or exists (select 1 from public.signup_invites i where i.email = lower(trim(p_email)) and i.used_at is null) $$;
grant execute on function public.signup_allowed(text) to anon, authenticated;

create or replace function public.owner_only_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare invited boolean := exists (select 1 from public.signup_invites i where i.email = lower(new.email) and i.used_at is null);
begin
  if coalesce((select (value->>'open')::boolean from public.app_keys where id = 'signup'), true) = false and not invited then
    raise exception 'Signups are closed';
  end if;
  if not invited and (select count(*) from auth.users where created_at > now() - interval '24 hours') >= 10 then
    raise exception 'Too many signups today, try again tomorrow';
  end if;
  if invited then
    update public.signup_invites set used_at = now() where email = lower(new.email);
  end if;
  new.created_at := coalesce(new.created_at, now());
  new.email_confirmed_at := coalesce(new.email_confirmed_at, now());
  return new;
end;
$$;
