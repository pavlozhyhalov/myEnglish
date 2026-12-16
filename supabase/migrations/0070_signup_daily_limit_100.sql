-- 0070 · Ліміт нових реєстрацій без запрошення — 100 на добу замість 10 (власник 2026-12-16, перед випуском в App Store:
-- «Давай, звичайно»). Без підписки новий акаунт AI не витрачає — ліміт лише від ботів.
create or replace function public.owner_only_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  invited boolean := exists (select 1 from public.signup_invites i where i.email = lower(new.email) and i.used_at is null);
  is_app boolean := coalesce(new.raw_user_meta_data->>'platform', '') = 'ios';
  open boolean := case when is_app then public.signup_open_app()
                       else coalesce((select (value->>'open')::boolean from public.app_keys where id = 'signup'), true) end;
begin
  if not open and not invited then
    raise exception 'Signups are closed';
  end if;
  if not invited and (select count(*) from auth.users where created_at > now() - interval '24 hours') >= 100 then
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
