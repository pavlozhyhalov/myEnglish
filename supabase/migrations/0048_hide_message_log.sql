-- 0048 · «Сховати повідомлення» (0039) пише журнал модерації (план юридичного захисту T15, 2026-11-29)
create or replace function public.admin_hide_message(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.app_admins a where a.user_id = auth.uid()) then raise exception 'not_admin' using errcode = '42501'; end if;
  update public.chat_messages set deleted_at = now(), body = '', audio_path = null
   where id = p_id and deleted_at is null;
  if found then
    insert into public.moderation_log (admin_id, action, target, reason) values (auth.uid(), 'hide_message', 'msg:' || p_id::text, 'скарга');
    return true;
  end if;
  return false;
end $$;
