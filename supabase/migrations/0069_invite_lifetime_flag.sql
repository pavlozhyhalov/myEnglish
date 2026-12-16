-- 0069 · Запрошені з пожиттєвим Premium отримують і позначку lifetime (2026-12-16).
-- 0065 вставляв founder_lifetime без lifetime = true: Premium працював, але якби такий учень купив вищий тариф,
-- то після кінця платної підписки втратив би пожиттєвий Premium (0060: повернення до Premium — лише за lifetime).
create or replace function public.invite_lifetime()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.signup_invites i where i.email = lower(new.email) and i.lifetime) then
    insert into public.subscriptions (user_id, product_id, status, expires_at, environment, lifetime, updated_at)
    values (new.id, 'founder_lifetime', 'active', null, null, true, now())
    on conflict (user_id) do update set lifetime = true;
  end if;
  return new;
end;
$$;
revoke all on function public.invite_lifetime() from public, anon, authenticated;

update public.subscriptions set lifetime = true
 where product_id in ('founder_lifetime', 'internal_premium') and lifetime = false;
