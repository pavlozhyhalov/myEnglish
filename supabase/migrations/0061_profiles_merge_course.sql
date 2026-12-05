-- Прогрес курсу Pre-A1 (profile.data.course.a0) не губиться між пристроями (рецензія 2026-12-05):
-- старіший пристрій надсилав увесь course — заняття з іншого пристрою зникали. Тепер course.a0 зливається:
-- done / tests — за ключами (новіше поверх), steps — об'єднання списків кроків кожного заняття, final — новий, якщо є.
create or replace function public.profiles_merge()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
declare
  oc jsonb; nc jsonb; st jsonb; k text;
begin
  if tg_op = 'UPDATE' and jsonb_typeof(old.data) = 'object' and jsonb_typeof(new.data) = 'object' then
    oc := old.data->'course'->'a0';
    nc := new.data->'course'->'a0';
    new.data := old.data || new.data;
    if jsonb_typeof(old.data->'settings') = 'object' and jsonb_typeof(new.data->'settings') = 'object' then
      new.data := jsonb_set(new.data, '{settings}', (old.data->'settings') || (new.data->'settings'));
    end if;
    if jsonb_typeof(old.data->'about') = 'object' and jsonb_typeof(new.data->'about') = 'object' then
      new.data := jsonb_set(new.data, '{about}', (old.data->'about') || (new.data->'about'));
    end if;
    if jsonb_typeof(oc) = 'object' and jsonb_typeof(nc) = 'object' then
      st := coalesce(oc->'steps', '{}'::jsonb) || coalesce(nc->'steps', '{}'::jsonb);
      for k in select jsonb_object_keys(coalesce(oc->'steps', '{}'::jsonb)) loop
        if jsonb_typeof(oc->'steps'->k) = 'array' and jsonb_typeof(nc->'steps'->k) = 'array' then
          st := jsonb_set(st, array[k], (select coalesce(jsonb_agg(distinct v), '[]'::jsonb)
            from jsonb_array_elements((oc->'steps'->k) || (nc->'steps'->k)) v));
        end if;
      end loop;
      nc := oc || nc
        || jsonb_build_object('steps', st)
        || jsonb_build_object('done', coalesce(oc->'done', '{}'::jsonb) || coalesce(nc->'done', '{}'::jsonb))
        || jsonb_build_object('tests', coalesce(oc->'tests', '{}'::jsonb) || coalesce(nc->'tests', '{}'::jsonb));
      new.data := jsonb_set(new.data, '{course,a0}', nc);
    end if;
  end if;
  return new;
end $function$;
