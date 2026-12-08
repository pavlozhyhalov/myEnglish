-- 0063 · Безкоштовний рівень не зберігає прогрес (власник 2026-12-08: «зберігся на пробному, а потім не зберігається без према;
-- купив прем — все продовжується»). Запис учня з рівнем free у таблиці прогресу тихо пропускається (BEFORE-тригер повертає null):
-- те, що збережено раніше (пробний період), лишається; після покупки запис знову працює. Службові записи (edge-функції,
-- service_role — auth.uid() порожній) не зачіпаються. Клієнт у цьому режимі й не відправляє (js/store.js, «заморожено»).
create or replace function public.free_no_progress()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select auth.uid()) is not null and public.my_tier() = 'free' then
    return null;
  end if;
  return new;
end $$;
revoke execute on function public.free_no_progress() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['decks', 'cards', 'reviews', 'lessons_progress', 'mistakes', 'sessions', 'tutor_chats', 'tests'] loop
    -- «a_» — спрацьовує першим серед BEFORE-тригерів (порядок за назвою)
    if not exists (select 1 from pg_trigger where tgname = 'a_free_no_progress' and tgrelid = ('public.' || t)::regclass) then
      execute format('create trigger a_free_no_progress before insert or update on public.%I for each row execute function public.free_no_progress()', t);
    end if;
  end loop;
end $$;
