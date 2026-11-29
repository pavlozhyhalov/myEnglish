-- 0044 · Журнал згод (2026-11-28, власник: «додай прийняття умов… треба себе застерігати»).
-- Доказ для спору чи перевірки (GDPR ст. 7(1): адміністратор мусить уміти довести згоду): хто, що прийняв, яку редакцію, коли, звідки.
-- Записи лише додаються (без зміни й видалення клієнтом); видаляються разом з акаунтом (каскад).
create table if not exists public.consent_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('terms', 'privacy', 'age18', 'ai', 'email', 'renew')),
  granted boolean not null,
  version text not null check (char_length(version) between 1 and 20),
  source text not null default 'app' check (source in ('signup', 'renew', 'settings', 'app')),
  ua text check (char_length(ua) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists consent_log_user on public.consent_log (user_id, created_at desc);
alter table public.consent_log enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'consent_log' and policyname = 'consent_log_insert_own') then
    create policy consent_log_insert_own on public.consent_log for insert to authenticated with check (user_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'consent_log' and policyname = 'consent_log_select_own') then
    create policy consent_log_select_own on public.consent_log for select to authenticated using (user_id = auth.uid());
  end if;
end $$;

-- не більше 50 записів на годину на людину (захист від засмічення)
create or replace function public.consent_log_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.consent_log c where c.user_id = new.user_id and c.created_at > now() - interval '1 hour') >= 50 then
    raise exception 'too many consent records';
  end if;
  new.created_at := now();
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'consent_log_check') then
    create trigger consent_log_check before insert on public.consent_log for each row execute function public.consent_log_check();
  end if;
end $$;
