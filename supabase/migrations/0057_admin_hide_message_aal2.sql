-- Двофакторний вхід адміністратора (2026-11-29, docs/ops/admin-2fa.md): «Сховати повідомлення» (RPC напряму з клієнта)
-- вимагає aal2, якщо в адміністратора є підтверджений фактор — так само, як функція `admin` (_shared/auth.ts requireAal2IfEnrolled).
create or replace function public.admin_hide_message(p_id uuid)
 returns boolean
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if not exists (select 1 from public.app_admins a where a.user_id = auth.uid()) then raise exception 'not_admin' using errcode = '42501'; end if;
  if exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
     and coalesce(auth.jwt()->>'aal', 'aal1') <> 'aal2' then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
  update public.chat_messages set deleted_at = now(), body = '', audio_path = null
   where id = p_id and deleted_at is null;
  if found then
    insert into public.moderation_log (admin_id, action, target, reason) values (auth.uid(), 'hide_message', 'msg:' || p_id::text, 'скарга');
    return true;
  end if;
  return false;
end $function$;
