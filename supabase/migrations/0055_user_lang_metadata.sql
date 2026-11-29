-- 0055 · Мова учня в auth.users.raw_user_meta_data.lang (2026-11-29): шаблони листів Supabase (скидання пароля,
-- підтвердження, зміна email) обирають мову за {{ .Data.lang }}. Нові й змінені — js/supa.js (syncUserLang);
-- тут — одноразово для наявних акаунтів з profiles.data.settings.lang. Лише додає ключ lang, решту метаданих не чіпає.
update auth.users u
   set raw_user_meta_data = coalesce(u.raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('lang', p.data -> 'settings' ->> 'lang')
  from public.profiles p
 where p.user_id = u.id
   and (p.data -> 'settings' ->> 'lang') in ('uk', 'ru', 'pl', 'es', 'pt', 'tr', 'en')
   and (u.raw_user_meta_data ->> 'lang') is distinct from (p.data -> 'settings' ->> 'lang');
