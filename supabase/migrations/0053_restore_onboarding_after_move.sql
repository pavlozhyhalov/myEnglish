-- 0053 · Після переїзду на speakavo.com (2026-11-29) у учнів з історією «Знайомство» на новій адресі записало поверх акаунта
-- onboarded.partial і «Старт · день 1». Для всіх, хто займався до 2026-11-28, а «Старт» почався 2026-11-29: start прибрано
-- (null — так профіль видаляє ключ), onboarded — пройдено (дата першого заняття). Причину виправлено в js/store.js
-- (adoptServerProfile: при першому вході на пристрої хмарний профіль головний) і js/move.js (перехід одразу на вхід).
update public.profiles p
   set data = p.data || jsonb_build_object('start', null,
         'onboarded', jsonb_build_object('v', 1, 'at', (select min(s.day)::text from public.sessions s where s.user_id = p.user_id), 'short', true, 'restored', '2026-11-29')),
       updated_at = now()
 where p.data->'start'->>'from' = '2026-11-29'
   and exists (select 1 from public.sessions s where s.user_id = p.user_id and s.day < date '2026-11-28' and not s.deleted);
