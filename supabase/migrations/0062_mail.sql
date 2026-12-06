-- 0062 · Розсилки (docs/launch/email-plan.md, 2026-12-06): журнал листів, стоп-список, налаштування сценаріїв і дані для вибору кандидатів.
-- Поки провайдера не обрано — лише режим dry_run: функція `mail` пише в журнал, що відправила б, і нічого не надсилає.
-- Усе — лише для сервера: RLS увімкнено, політик немає (service role). Ідемпотентно: if not exists / create or replace, без drop.

-- ---------- 1. Журнал листів ----------
-- status: dry_run (лише журнал) | sent | delivered | opened | clicked | soft_bounce | bounced | complained | unsubscribed | failed
create table if not exists public.email_log (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete cascade,
  kind text not null check (char_length(kind) between 1 and 30),
  ref text check (char_length(ref) <= 60),              -- ключ «один раз»: день останнього заняття, місяць звіту, рівень, id новини
  service boolean not null default false,               -- службовий (без згоди, не рахується в ліміти)
  sent_at timestamptz not null default now(),
  provider_id text check (char_length(provider_id) <= 200),
  status text not null default 'dry_run' check (status in ('dry_run', 'sent', 'delivered', 'opened', 'clicked', 'soft_bounce', 'bounced', 'complained', 'unsubscribed', 'failed')),
  dry_run boolean not null default true,
  lang text check (char_length(lang) <= 5),
  updated_at timestamptz not null default now()
);
create index if not exists email_log_user on public.email_log (user_id, sent_at desc);
create index if not exists email_log_sent on public.email_log (sent_at desc);
-- «один раз»: той самий лист (вид + ключ) людині — один запис на режим; невдала спроба не заважає повтору
create unique index if not exists email_log_once on public.email_log (user_id, kind, coalesce(ref, ''), dry_run) where status <> 'failed';
create index if not exists email_log_provider on public.email_log (provider_id) where provider_id is not null;
alter table public.email_log enable row level security;

-- ---------- 2. Стоп-список ----------
-- reason: unsubscribed (лише навчальні листи; нова згода пізніше — знову можна) | hard_bounce | soft_bounce (2 поспіль) | complaint | invalid
-- email_hash — sha256(lower(email)), без самої адреси: скарга «це спам» діє й після видалення акаунта.
create table if not exists public.email_suppress (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  email_hash text check (email_hash ~ '^[0-9a-f]{64}$'),
  reason text not null check (reason in ('unsubscribed', 'hard_bounce', 'soft_bounce', 'complaint', 'invalid')),
  at timestamptz not null default now(),
  check (user_id is not null or email_hash is not null)
);
create index if not exists email_suppress_user on public.email_suppress (user_id, at desc);
create index if not exists email_suppress_hash on public.email_suppress (email_hash);
alter table public.email_suppress enable row level security;

-- ---------- 3. Налаштування (один рядок 'main') ----------
-- mode: off | dry_run | live. live діє лише разом із секретами функції MAIL_MODE=live і BREVO_API_KEY.
-- kinds: { welcome, day1, day3, week1, back3, back7, back21, monthly, exam, news } → true/false
-- news: { id, items: { <lang>: [рядок, …] } } — новина продукту (сценарій 10); started_at — з якого часу вітати нових людей.
create table if not exists public.mail_settings (
  id text primary key check (id = 'main'),
  mode text not null default 'dry_run' check (mode in ('off', 'dry_run', 'live')),
  kinds jsonb not null default '{}'::jsonb,
  news jsonb,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.mail_settings enable row level security;
insert into public.mail_settings (id, mode, kinds)
values ('main', 'dry_run', '{"welcome":true,"day1":true,"day3":true,"week1":true,"back3":true,"back7":true,"back21":true,"monthly":true,"exam":true,"news":false}')
on conflict (id) do nothing;

-- ---------- 4. Дані для вибору кандидатів ----------
-- Один рядок на людину з підтвердженою поштою: мова, пояс, згода, рівень, хвилини по днях за 62 дні, лічильники.
-- Адреса повертається лише функції `mail` (service role) для відправки; у журнал і адмінку не потрапляє.
create or replace function public.mail_candidates()
returns table (
  user_id uuid, email text, created_at timestamptz, confirmed_at timestamptz,
  lang text, tz text, consent jsonb, name text, level text, level_ready jsonb, level_exam jsonb, topic_ids text[],
  days jsonb, active_days integer, last_day date, last_ts timestamptz,
  chats integer, words7 integer, fixed7 integer, due integer, push_on boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and coalesce(current_setting('role', true), '') <> 'service_role' then raise exception 'forbidden'; end if;
  return query
  select u.id, u.email::text, u.created_at, u.email_confirmed_at,
         coalesce(p.data->'settings'->>'lang', 'uk'),
         coalesce(fp.tz, (select ps.tz from public.push_subscriptions ps where ps.user_id = u.id order by ps.updated_at desc nulls last limit 1), 'Europe/Kyiv'),
         p.data->'emailConsent',
         nullif(left(trim(coalesce(p.data->'about'->>'name', '')), 40), ''),
         coalesce(p.data->'settings'->>'level', p.data->>'level'),
         p.data->'levelReady', p.data->'levelExam',
         coalesce((select array_agg(e->>'id') from (select e from jsonb_array_elements(case when jsonb_typeof(p.data->'topicLog') = 'array' then p.data->'topicLog' else '[]'::jsonb end) e limit 40) t where e->>'id' is not null), '{}'),
         coalesce((select jsonb_object_agg(d.day::text, d.sec) from (
             select s.day, sum(s.seconds)::int as sec from public.sessions s
              where s.user_id = u.id and not s.deleted and s.day >= current_date - 62 group by s.day) d), '{}'::jsonb),
         (select count(distinct s.day)::int from public.sessions s where s.user_id = u.id and not s.deleted and s.seconds > 0),
         (select max(s.day) from public.sessions s where s.user_id = u.id and not s.deleted and s.seconds > 0),
         greatest((select max(s.ts) from public.sessions s where s.user_id = u.id and not s.deleted), p.updated_at),
         (select count(*)::int from public.tutor_chats c where c.user_id = u.id and not c.deleted),
         (select count(*)::int from public.cards c where c.user_id = u.id and not c.deleted and c.created_at > now() - interval '7 days'),
         (select count(*)::int from public.mistakes m where m.user_id = u.id and not m.deleted and m.resolved and m.updated_at > now() - interval '7 days'),
         (select count(*)::int from public.cards c where c.user_id = u.id and not c.deleted and c.due is not null and c.due <= now()),
         exists (select 1 from public.push_subscriptions ps where ps.user_id = u.id and ps.enabled)
    from auth.users u
    left join public.profiles p on p.user_id = u.id
    left join public.friend_profiles fp on fp.user_id = u.id
   where u.email is not null and u.email_confirmed_at is not null and u.deleted_at is null
     and coalesce(u.is_anonymous, false) = false;
end $$;

-- Відписка за посиланням з листа: стоп-запис + згода в профілі вимикається (налаштування в застосунку показують «вимкнено»).
create or replace function public.mail_unsubscribe(p_uid uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and coalesce(current_setting('role', true), '') <> 'service_role' then raise exception 'forbidden'; end if;
  if not exists (select 1 from auth.users u where u.id = p_uid) then return false; end if;
  if exists (select 1 from public.email_suppress s where s.user_id = p_uid and s.reason = 'unsubscribed' and s.at > now() - interval '1 day') then return true; end if;
  insert into public.email_suppress (user_id, reason) values (p_uid, 'unsubscribed');
  insert into public.consent_log (user_id, kind, granted, version, source) values (p_uid, 'email', false, '1', 'app');
  update public.profiles set data = data || jsonb_build_object('emailConsent', jsonb_build_object('v', 1, 'at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'on', false, 'src', 'unsubscribe')),
         updated_at = now()
   where user_id = p_uid;
  return true;
end $$;

revoke all on function public.mail_candidates() from public, anon, authenticated;
revoke all on function public.mail_unsubscribe(uuid) from public, anon, authenticated;
grant execute on function public.mail_candidates() to service_role;
grant execute on function public.mail_unsubscribe(uuid) to service_role;

-- ---------- 5. Розклад: щогодини (хвилина 23 — не разом із push і копіями) ----------
select cron.schedule('myenglish-mail', '23 * * * *', $cron$
  select net.http_post(
    url := 'https://uxqdklwnxdtyifksphoz.supabase.co/functions/v1/mail',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'push_cron_secret' limit 1), '')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$cron$);
