-- 0065 · Запрошення з пожиттєвим Premium (власник 2026-12-10: «він на рівні всіх, хто й зараз зареєстрований»):
-- signup_invites.lifetime = true → одразу після реєстрації subscriptions 'founder_lifetime', як у перших учнів (0058).
-- Адреси — лише в базі: update public.signup_invites set lifetime = true where email = lower('…');
alter table public.signup_invites add column if not exists lifetime boolean not null default false;

create or replace function public.invite_lifetime()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.signup_invites i where i.email = lower(new.email) and i.lifetime) then
    insert into public.subscriptions (user_id, product_id, status, expires_at, environment, updated_at)
    values (new.id, 'founder_lifetime', 'active', null, null, now())
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.invite_lifetime() from public, anon, authenticated;

drop trigger if exists invite_lifetime on auth.users;
create trigger invite_lifetime after insert on auth.users
for each row execute function public.invite_lifetime();
