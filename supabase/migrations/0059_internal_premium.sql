-- Рівні за лімітами (2026-11-30): без підписки — безкоштовний рівень (без живої розмови, кілька AI-дій на день).
-- Службові акаунти мусять працювати як Premium: щоденний автотест якості (tutor-eval*), демо для Apple (appreview.*), тестові (@myenglish.test).
insert into public.subscriptions (user_id, product_id, status, expires_at, environment, updated_at)
select u.id, 'internal_premium', 'active', null, null, now()
from auth.users u
where u.deleted_at is null
  and (u.email ilike '%@myenglish.test' or u.email ilike 'appreview.%' or u.email ilike 'tutor-eval%')
on conflict (user_id) do nothing;
