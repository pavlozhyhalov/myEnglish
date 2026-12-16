# App Review Information — нотатки для перевірки Apple

Редакція 2026-12-12 (аудит готовності: шляхи звірено з кодом; Notes — 3909 символів, з варіантом «за запрошенням» — 3930, ліміт 4000). Куди: App Store Connect → застосунок → версія → **App Review Information**.

| Поле | Що вписати |
|---|---|
| Sign-in required | **Yes** |
| User name | `appreview.demo@myenglish.app` (демо-учениця Emma, B1; службовий акаунт з `internal_premium` — повні ліміти рівня Premium, міграція 0059) |
| Password | **надіслати окремо** — пароль — у приватній таблиці Supabase `ops_notes` (key `appreview.demo.password`; читає лише service_role/SQL, власник 12.12: «записати, щоб не загубився»), у публічний репозиторій не вписувати. Перед поданням: увійти цим акаунтом на сайті й переконатися, що пароль дійсний |
| Contact | ім'я, телефон і email розробника — бачить лише Apple (не в репозиторії) |
| Notes | англійський текст нижче (≤ 4000 символів), без змін |
| Attachment | необов'язково: запис екрана 30–60 с — голосова розмова з вчителем і екран Premium (TestFlight-збірка) |

Другий демо-акаунт — `appreview.oliver@myenglish.app` (друг Emma для перевірки чатів і скарг); пароль Apple не потрібен.
Обидва акаунти приховані з пошуку людей і не рахуються в адмін-статистиці (`js/pages/admin.js`).

Профіль демо-акаунта (перевірено 12.12): `settings.lang` має бути `en` (мова з профілю головніша за мову телефону — інакше рецензент з англійським iPhone отримає український інтерфейс), `terms.v` ≥ поточного `docsVersion` з `age18: true` (інакше після входу шторка «Ми оновили Умови»). Після зміни `LAUNCH.docsVersion` — оновити `terms.v` демо-акаунта.

Перед поданням перевірити наживо цим акаунтом: вхід → «Мій день» → голосова розмова → чат з Oliver (скарга, блокування) → Premium (ціни з Sandbox, «Відновити покупки»).

---

## Notes (вставити дослівно)

```
Speakavo is an English course (zero to C1) with an AI tutor by voice and chat.

DEMO ACCOUNT
Sample learner Emma (B1) with progress, mistakes and a chat with demo learner Oliver. It has full Premium access, so no purchase is needed to test the AI tutor.

LANGUAGE
Follows the device language (7 languages); to switch, tap the language code at the top-left (e.g. "EN").

PREVIEW MODE (NO ACCOUNT)
Without signing in, all sections can be browsed with a sample learner ("Preview mode"); any action asks to sign in or create an account.

AI TUTOR AND MICROPHONE
- Chat: bottom bar → Tutor → Free chat.
- Voice: bottom bar → Tutor → Voice chat → "Start conversation". The microphone permission is requested only after this tap; audio is used only for the tutor's reply and pronunciation practice.
- Before the first AI request the app asks for consent to send data to Google Gemini. It can be revoked any time: Settings → More → Data → "Allow the AI tutor".
- Report a tutor reply: the flag button under any tutor message, or long-press it in a group → "Report this reply" (moderated within 24 hours). The tutor refuses romantic or sexual role-play.
- AI content is labelled: an "AI" badge on every tutor reply; AI audio and the PDF report carry AI metadata.
- The tutor only helps with learning English and declines unrelated requests.

AGE 18+
The app is for adults only (Google Gemini API terms). Sign-up asks for the date of birth and separate consents (Terms, Privacy Policy, 18+); under-18s cannot register.

SUBSCRIPTIONS (In-App Purchase)
- Without a subscription the course can be browsed and tried, but progress is not saved and the AI tutor is off. Plus (monthly), Premium and Max (monthly or yearly; 1-week free trial for new subscribers with a smaller AI allowance; what is saved in the trial stays) are auto-renewable subscriptions in one group. Plus: AI conversations, chat and checking. Premium and Max: also the monthly progress report (with PDF), AI analysis with a 14-day plan and the level exam; tiers also differ in monthly tutor time (a "Teacher's energy" bar, no numbers). "+30 min" is a consumable: extra voice time this month.
- Where: side menu → plan badge under your name (e.g. "Premium ›"), Settings → Plan, or Tutor → under "Teacher's energy".
- The subscription screen shows App Store prices and periods, auto-renewal terms, Terms and Privacy links, and "Restore purchases".
- Purchases are verified on our server (StoreKit 2 signed transactions, Server Notifications V2).
- The demo account has service Premium, so the Premium screen shows "Premium active"; "All plans" (every subscription) and "30 more minutes" are right below; buy with your Sandbox Apple ID.

USER-GENERATED CONTENT (chats and groups)
- Chat with Oliver: side menu → Friends → Chats → Oliver.
- Report a message: long-press a message → Report. Report or block a person: open the chat or group info → member → Report / Block.
- Offensive words are filtered before sending; reports reach the moderator within 24 hours; the moderator can hide messages and remove users. Community rules: Settings → Account → About → Terms and community rules.

ACCOUNT
- Delete account (in the app, permanent, with all data and files): Settings → Account → Delete account.
- Download my data: the same Account screen → Download my data.

OTHER
- No ads, no tracking, no third-party analytics. Notifications: daily reminders; push for chats (optional).
- Native iOS features: StoreKit 2, APNs push, haptics, background audio ("Listen on the go" plays with the screen locked: menu → Listening and reading → Listen on the go).
- Admin screens (moderation, statistics) open only for the developer's own account — the server checks the role; there are no other hidden or dormant features. Subscriptions are enabled in this build and submitted together with it.
- Support: https://speakavo.com/support · support@speakavo.com
```

---


**Якщо подаємо із закритою реєстрацією** (R4: Gemini ще безкоштовний) — у Notes замінити рядок під «PREVIEW MODE (NO ACCOUNT)» на цей (довжина майже та сама, ліміт 4000 тримається):

```
Without signing in, all sections can be browsed with a sample learner ("Preview mode"). New accounts can be created in the app with any email (no email confirmation needed); a new account starts on the free tier, so please use the demo account to see the subscription features.
```
Застосунок у цьому стані пише «Нові акаунти — поки за запрошенням» (не «скоро»), а спроба реєстрації — «лише за запрошенням, support@speakavo.com».

## Якщо Apple відхилить — типові причини й відповіді

| Пункт | Що відповісти / зробити |
|---|---|
| 2.1 «не змогли увійти» | перевірити пароль демо-акаунта; якщо реєстрацію ще закрито (R4) — пояснити, що демо-акаунт дає повний доступ |
| 3.1.2 опис підписки | у описі є блок «Subscriptions» і посилання на Умови й Політику; на екрані Premium — ціна, період, автопродовження, «Відновити покупки» |
| 5.1.1(v) видалення акаунта | шлях вище; видалення повне й одразу (функція `account`) |
| 5.1.2(i) дані в AI | згода перед першим запитом, перемикач у «Налаштування → Дані», Gemini названо в Політиці |
| 1.2 UGC | фільтр, «Поскаржитися», «Заблокувати», модерація ≤ 24 год, правила в Умовах |
| 2.5.19 приховані функції | Premium і підписки увімкнені вже в збірці для рецензії й подані разом з версією; адмін-екрани відкриваються лише акаунту розробника (сервер перевіряє роль) — сказати про це в Notes |
| 1.2 AI-контент | «Поскаржитися» на відповідь вчителя (є з 07.12), фільтр `SAFETY` і тем (`scope.ts`), позначка «AI» |
| 2.5.14 запис голосу | мікрофон лише після «Почати розмову», видимий індикатор розмови, кнопка завершення |
| 4.2 «лише веб-обгортка» | нативне: StoreKit 2, APNs, локальні нагадування, фонове аудіо («Слухати в дорозі»), мікрофон з Live-голосом, тактильний відгук; картки й уроки працюють без мережі |
| 2.1 збій на iPad | застосунок лише для iPhone (`TARGETED_DEVICE_FAMILY = 1`), але Apple може перевіряти на iPad у режимі сумісності — у TestFlight відкрити й на iPad: вхід, голос, Premium |
| 2.3.8 / 4.0 скріншоти | скріншоти — справжні екрани застосунку (`scripts/appstore-screens.mjs`) |
