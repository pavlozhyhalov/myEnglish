-- 0050 · Supabase Advisors (2026-11-29): тригерна функція журналу згод не має викликатися через API
revoke execute on function public.consent_log_check() from public, anon, authenticated;
-- signup_open() — навмисно публічна (лише «так/ні», чи відкрита реєстрація; 0049)
-- Таблиці без політик (ai_tokens, app_admins, app_keys, deleted_accounts, moderation_log, …) — навмисно: лише сервер (service role)
