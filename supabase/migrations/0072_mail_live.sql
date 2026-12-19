-- Рішення власника 2026-12-19: розсилки — «Справжні» (Brevo; секрети BREVO_API_KEY і MAIL_MODE=live уже є).
update public.mail_settings set mode = 'live' where id = 'main';
