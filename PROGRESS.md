# PROGRESS — поточна робота

Журнал незавершених задач (правило — CLAUDE.md, «Як працювати»). Кожна задача: чекліст із галочками; після кожного пункту — коміт і push.
Після перезапуску чи ліміту продовжувати з першого невідміченого пункту. Завершену задачу звідси прибрати.

## Переїзд на speakavo.com і назва Speakavo (2026-11-29, власник купив домен; рішення: Cloudflare Pages, токен для Claude, перейменувати всюди)
- [x] PDF для власника `docs/owner/domain-setup.pdf`: токен Cloudflare (права), секрет GitHub `CLOUDFLARE_API_TOKEN`, Supabase Auth URL, адреса для пересилання пошти; запит токена (request_credential, api.cloudflare.com).
- [ ] Перейменування Speakavo → Speakavo: інтерфейс 7 мов, заголовок, маніфест, логотип/іконка, PDF-звіт, push-тексти (сервер), support.html, документи (Політика/Умови), App Store, iOS (назва; bundle id — лише якщо просто). Внутрішні ключі (me:*, кеші myenglish-*) не чіпати.
- [x] Деплой на Cloudflare Pages: `.github/workflows/cloudflare.yml` (wrangler pages deploy, без native/supabase/scripts/docs), проєкт Pages через API, домени speakavo.com + www → speakavo.com.
- [~] Адреса: `SITE` (js/native.js), `SUBJECT` (push), siteBase; Supabase Auth redirect (власник); пересилання support@/privacy@ (API).
- [x] Переїзд учнів: на старій адресі — картка «Ми переїхали» (спершу синхронізація, потім перехід), без втрати даних; нагадування про сповіщення на новій адресі.
- [ ] Перевірка на speakavo.com (обхід, вхід, push), CONTEXT/CLAUDE/docs, коміт, деплой функцій.
  - ВІДКРИТЕ ПИТАННЯ (власник 29.11): пошту для пересилання створить пізніше — Email Routing увімкнено, адресу призначення й правила support@/privacy@ — після цього.
  - Лишилось: власник — Email Routing (адреса призначення) → Claude створює правила support@/privacy@; власник — Supabase Auth URL; заміна токена (засвітився на скріншоті) — після налаштування пошти.
