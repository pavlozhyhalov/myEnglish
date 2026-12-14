-- 0068 · Окремі перемикачі реєстрації для сайту й застосунку (власник 2026-12-13: «реєструватися — лише там, де працює оплата:
-- застосунок — з випуском в App Store, сайт — після оплати на сайті»).
-- app_keys 'signup'     { open } — сайт (як і раніше; старі збірки застосунку теж питають його);
-- app_keys 'signup_app' { open } — застосунок iOS (немає запису → закрито).
-- Звідки реєстрація — raw_user_meta_data.platform ('ios' з застосунку, js/supa.js signUp). Це заявляє клієнт: підробкою
-- можна зареєструватися з сайту, коли відкрито лише застосунок, — шкоди немає (без оплати це безкоштовний рівень без AI, js/freeze.js).

insert into public.app_keys (id, value)
values ('signup_app', jsonb_build_object('open', false, 'at', now(), 'reason', 'відкрити з випуском в App Store'))
on conflict (id) do nothing;

create or replace function public.signup_open_app()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select coalesce((select (value->>'open')::boolean from public.app_keys where id = 'signup_app'), false) $$;
grant execute on function public.signup_open_app() to anon, authenticated;

create or replace function public.signup_allowed_app(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select public.signup_open_app() or exists (select 1 from public.signup_invites i where i.email = lower(trim(p_email)) and i.used_at is null) $$;
grant execute on function public.signup_allowed_app(text) to anon, authenticated;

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
