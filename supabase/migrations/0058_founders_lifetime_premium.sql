-- Пожиттєвий Premium для тих, хто зареєструвався до запуску платних планів (власник 2026-11-30:
-- «Ті хто вже зареєстрований матимуть пожиттєвий преміум зі стандартним лімітом. Як хотітимуть збільшити — доплатять»).
-- Стандартний ліміт Premium; більше — додатковими покупками. Тестові й демо-акаунти — без.
insert into public.subscriptions (user_id, product_id, status, expires_at, environment, updated_at)
select u.id, 'founder_lifetime', 'active', null, null, now()
from auth.users u
where u.deleted_at is null
  and u.created_at < '2026-12-01'
  and u.email not ilike '%@myenglish.test'
  and u.email not ilike 'appreview.%'
  and u.email not ilike 'tutor-eval%'
on conflict (user_id) do nothing;
