-- 0054 · Реєстрацію нових людей закрито (рішення власника R4, 2026-11-29): безкоштовний ключ Gemini
-- не дозволяє обробляти дані учнів з ЄС. Наявні учні працюють як раніше; відкрити знову — `#/admin` → «Модерація».
insert into public.app_keys (id, value)
values ('signup', jsonb_build_object('open', false, 'at', now(), 'reason', 'R4: безкоштовний Gemini до платного ключа'))
on conflict (id) do update set value = excluded.value where public.app_keys.id = 'signup';

insert into public.moderation_log (admin_id, action, target, reason)
select a.user_id, 'signup_closed', null, 'R4 (рішення власника 2026-11-29): до платного ключа Gemini'
  from public.app_admins a
 order by a.user_id
 limit 1;
