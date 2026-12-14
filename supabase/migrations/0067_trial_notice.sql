-- Нагадування про кінець пробного тижня (власник 2026-12-14: «в сповіщення чи банер на головному екрані»):
-- функція push один раз за ~2 доби до expires_at надсилає push; позначка — щоб не повторювати.
alter table public.subscriptions add column if not exists trial_notice_at timestamptz;
