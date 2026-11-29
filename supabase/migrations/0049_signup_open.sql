-- 0049 · Чи відкрита реєстрація (R4, 2026-11-29): клієнт питає до спроби — тригер у auth.users повертає лише «Database error saving new user»
create or replace function public.signup_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select coalesce((select (value->>'open')::boolean from public.app_keys where id = 'signup'), true) $$;
grant execute on function public.signup_open() to anon, authenticated;
