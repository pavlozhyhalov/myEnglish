-- 0047 · T6: приватність за замовчуванням — новий акаунт одразу отримує запис friend_profiles з discoverable = false
-- (пошук вважає людей без запису видимими — coalesce(…, true) у 0032), тож нових людей немає в пошуку за іменем, доки не ввімкнуть самі.
create or replace function private.new_user_private_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.friend_profiles (user_id, code, discoverable)
  values (new.id, private.new_friend_code(), false)
  on conflict (user_id) do nothing;
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'new_user_private_profile') then
    create trigger new_user_private_profile after insert on auth.users for each row execute function private.new_user_private_profile();
  end if;
end $$;
