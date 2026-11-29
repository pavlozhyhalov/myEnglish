-- 0045 · Журнал згод: ще два види — clip (збереження голосу для звіту «тоді й зараз») і push (маркетингові push), план юридичного захисту T2/T11 (2026-11-29).
-- 0044 ще порожня: стара таблиця перейменовується (без drop — його MCP не пропускає без ручного підтвердження), нова створюється з ширшою перевіркою.
alter table if exists public.consent_log rename to consent_log_v0;
alter index if exists public.consent_log_user rename to consent_log_v0_user;
create table if not exists public.consent_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('terms', 'privacy', 'age18', 'ai', 'email', 'push', 'clip', 'renew')),
  granted boolean not null,
  version text not null check (char_length(version) between 1 and 20),
  source text not null default 'app' check (source in ('signup', 'renew', 'settings', 'app')),
  ua text check (char_length(ua) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists consent_log_user on public.consent_log (user_id, created_at desc);
alter table public.consent_log enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'consent_log' and policyname = 'consent_log_insert_own2') then
    create policy consent_log_insert_own2 on public.consent_log for insert to authenticated with check (user_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'consent_log' and policyname = 'consent_log_select_own2') then
    create policy consent_log_select_own2 on public.consent_log for select to authenticated using (user_id = auth.uid());
  end if;
  if not exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'consent_log_check2' and c.relname = 'consent_log') then
    create trigger consent_log_check2 before insert on public.consent_log for each row execute function public.consent_log_check();
  end if;
end $$;
