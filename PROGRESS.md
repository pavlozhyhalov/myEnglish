# PROGRESS — поточна робота

Журнал незавершених задач (правило — CLAUDE.md, «Як працювати»). Кожна задача: чекліст із галочками; після кожного пункту — коміт і push.
Після перезапуску чи ліміту продовжувати з першого невідміченого пункту. Завершену задачу звідси прибрати.

## 2026-12-06 · Пункт 6 CONTEXT: хвости курсу, стара адреса, розсилки, C1, іконки
Супервайзер — головна сесія; агенти: «Розсилки» (розділ нижче) і «C1» (розділ нижче), не більше 2.
- [x] A1. Курс: явні id усіх кроків у `data/course/a0.json` (ключі кроків незмінні — прогрес не губиться). Критерій: розв'язаний курс до й після однаковий.
- [x] A2. Розділ 8: власне завдання письма Pre-A1 (`data/writing.json`, `unit: u8-city`, 7 мов), крок у `u8-l4`.
- [x] A3. Спільний прогрес слів курсу й інших колод (те саме `en`): курс оцінює вже вивчену картку, а не дубль (`js/pages/course.js`).
- [x] B. Стара адреса github.io: з 2026-12-29 — лише перенаправлення без шторки (`js/move.js`).
- [x] D. Іконки: однаковий стиль у меню й на сторінках (`css/tiles.css`, `css/*.css`), обидві теми, 390/320.
- [ ] Інтеграція: `scripts/bump.sh`, перевірки (`check-i18n`, `check-done`), Playwright, push у `main`, деплой, CONTEXT.

### Агент «Розсилки» (`docs/launch/email-plan.md`) — лише dry_run до вибору провайдера власником
- [x] 1. Міграція 0062: `email_log`, `email_suppress`, `mail_settings` (режим dry_run, перемикачі), `mail_candidates()`, pg_cron щогодини
- [x] 2. Функція `mail`: логіка сценаріїв 1–10 (`logic.ts`), відписка HMAC, вебхук, Brevo лише при `MAIL_MODE=live` + ключ
- [x] 3. Шаблони 7 мов (`templates.ts`): HTML 600 px + текст, сторінка відписки
- [x] 4. Адмінка `#/admin/mail` + переклади UI 6 мов
- [x] 5. Політика (`about.js`, 7 мов), `ropa.md`, `processors.md`, `email-plan.md` — стан реалізації
- [x] 6. Тести Deno (logic, templates) + Playwright адмінки 390/320, обидві теми
- [x] 7. Деплой: push → `deploy_edge_function` (SHA c2ae1e6) → `apply_migration` → cron → перевірка (15 кандидатів, зараз тихі години — журнал з 07:23 UTC)
- [ ] Супервайзеру: `scripts/bump.sh` (нові `js/pages/adminmail.js`, `unsubscribe.html`, зміни `admin.js`, `about.js`, `home.js`, i18n) і push у `main`

### Агент «C1» — більше змісту C1 (7 мов + Kokoro)
- [x] 3 колоди C1 (phrases-c1, concepts-c1, feelings-c1) по 40 карток + index.json
- [x] 5 уроків граматики C1 (concession-advanced, future-formal, comparison-advanced, anticipatory-it, modals-nuances) + index.json
- [x] 4 тексти читання C1 (c1-loneliness, c1-repair-culture, c1-sleep, c1-nostalgia)
- [x] 4 діалоги аудіювання C1 (у кінці dialogues, n 56–59: книжковий клуб, сусіди й живопліт, залишитися чи поїхати, цифровий детокс)
- [x] 2 сценарії C1 (sincere-apology, hotel-overbooked) + 2 завдання письма C1 (letter-to-editor, reflective-essay)
- [x] переклади es, pt, tr, pl, ru, en (check-i18n — усі мови ✓)
- [x] озвучка Kokoro: 209 записів × 2 акценти (картки, абзаци й глосарій текстів) + 4 діалоги × 2 акценти, audio/index.json
- [x] перевірка Playwright 390×844, світла/темна (колоди, 5 уроків + 10 вправ до результату, 4 тексти, 4 діалоги, 2 сценарії, 2 письма — без помилок консолі)
