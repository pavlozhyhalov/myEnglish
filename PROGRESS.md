# PROGRESS — поточна робота

Журнал незавершених задач (правило — CLAUDE.md, «Як працювати»). Кожна задача: чекліст із галочками; після кожного пункту — коміт і push.
Після перезапуску чи ліміту продовжувати з першого невідміченого пункту. Завершену задачу звідси прибрати.

## Велике завдання 2026-11-29 (вечір): гості, Pre-A1, фон, 2FA, переїзд
Супервайзер — головна сесія (інтеграція: переклади інтерфейсу, bump, тести, push у main, деплой, рецензент). Агенти: кожен — свої файли, коміт лише своїх файлів, без bump і без i18n/*.json.
- [ ] A · Демо-дані й екскурсія для гостя (агент «guest-demo»): `js/demo.js`, `js/tour.js`, `js/guest.js`, `js/store.js` (лише гачок демо), `css/guest.css`, атрибути `data-tour`
  - [ ] A1 гачок демо в `js/store.js` (читання — знімок демо, запис — у пам'ять демо, черга синхронізації й IndexedDB не чіпаються)
  - [ ] A2 `js/demo.js`: детермінований учень B1 (сесії ~60 днів, серія ~3 тижні, картки FSRS, уроки, помилки з `rules.js`, тести); вимкнення при вході
  - [ ] A3 `css/guest.css` (перенос `.gg-*`), позначка «Приклад»
  - [ ] A4 `js/tour.js`: екскурсія (spotlight, safe-area, visualViewport, фокус-пастка, Escape, aria-live), `data-tour` атрибути, перезапуск
  - [ ] A5 Playwright: гість/увійшов, 390×844, 320×568, iPhone 13, світла/темна, IndexedDB без демо
- [ ] B · Зміст Pre-A1: читання, аудіювання, озвучка Kokoro, переклади змісту (агент «pre-a1»): `data/reading.json`, `data/listening.json`, `data/l10n/*`, `audio/*`
- [ ] C · «Слухати в дорозі» у фоні на iPhone (агент «bg-audio»): `js/pages/listengo.js`, `native/ios/*`
  - [ ] C1 `js/speech.js`: `audioUrl()` (Kokoro → Gemini, без зміни наявного API)
  - [ ] C2 `js/pages/listengo.js`: один `<audio>`, перехід за `ended`, паузи — тиша-WAV, наперед — наступний пункт, Media Session (дії, `setPositionState`), перерви (дзвінок, AirPods), час `listening` і в фоні
  - [ ] C3 `native/ios`: `UIBackgroundModes: audio`, `AVAudioSession .playback/.spokenAudio` в `AppDelegate.swift`
  - [ ] C4 Playwright: старт, перехід пунктів у схованій вкладці без таймерів, Media Session, 390/320 світла/темна
- [ ] D · Двофакторний вхід для адмінки (агент «admin-2fa»): `js/pages/auth.js`, `js/pages/admin.js`, `supabase/functions/admin`, `_shared/auth.ts`
  - [x] D1 сервер: `_shared/auth.ts` (tokenAal, hasVerifiedFactor, requireAal2IfEnrolled), `admin` — aal2, якщо є фактор (403 mfa_required); ping — без коду
  - [x] D2 клієнт: `js/mfa.js`, крок коду після пароля (`auth.js`), «Безпека» й нагадування в адмінці (`admin.js`), шторка коду на mfa_required
  - [ ] D3 деплой `admin` на SHA коміту + перевірка 401
  - [ ] D4 `docs/ops/admin-2fa.md` — відновлення й інструкція власнику
  - [ ] D5 Playwright (вхід без/з фактором, увімкнення, mfa_required; 390/320, світла/темна)
- [x] E · Стара адреса github.io → перенаправлення (супервайзер): `js/move.js`, `.github/workflows/pages.yml`
- [ ] F · Інтеграція: переклади нових рядків 7 мовами, bump, Playwright (iPhone 390/320, темна/світла), рецензент, push main, деплой, CONTEXT

### B · Зміст Pre-A1 (агент «pre-a1»)
- [ ] B1 · 12 текстів читання A0 (`data/reading.json`, у кінці; словнички, питання з `why`)
- [ ] B2 · 10 діалогів A0 + 30 речень диктанту A0 (`data/listening.json`, діалоги в кінці — індекси адрес не зсуваються)
- [ ] B3 · Переклади змісту es, pt, tr, pl, ru, en (`data/l10n/*/reading.json`, `listening.json`), `check-i18n` ✓
- [ ] B4 · Озвучка Kokoro (`audio/us`, `audio/uk`, `audio/index.json`)
- [ ] B5 · Перевірка Playwright (390/320, світла/темна, uk/pl) + аудит шляху Pre-A1 у звіті
