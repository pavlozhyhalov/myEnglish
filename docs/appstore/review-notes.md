# App Review Information — нотатки для перевірки Apple

Редакція 2026-12-05. Куди: App Store Connect → застосунок → версія → **App Review Information**.

| Поле | Що вписати |
|---|---|
| Sign-in required | **Yes** |
| User name | `appreview.demo@myenglish.app` (демо-учениця Emma, B1; службовий акаунт з `internal_premium` — повні ліміти рівня Premium, міграція 0059) |
| Password | **надіслати окремо** — пароль є лише у власника; у репозиторій, листування й чати з Claude не вписувати. Перед поданням: увійти цим акаунтом на сайті й переконатися, що пароль дійсний |
| Contact | ім'я, телефон і email розробника — бачить лише Apple (не в репозиторії) |
| Notes | англійський текст нижче (≤ 4000 символів), без змін |
| Attachment | необов'язково: запис екрана 30–60 с — голосова розмова з вчителем і екран Premium (TestFlight-збірка) |

Другий демо-акаунт — `appreview.oliver@myenglish.app` (друг Emma для перевірки чатів і скарг); пароль Apple не потрібен.
Обидва акаунти приховані з пошуку людей і не рахуються в адмін-статистиці (`js/pages/admin.js`).

Перед поданням перевірити наживо цим акаунтом: вхід → «Мій день» → голосова розмова → чат з Oliver (скарга, блокування) → Premium (ціни з Sandbox, «Відновити покупки»).

---

## Notes (вставити дослівно)

```
Speakavo is an English-learning app (course from zero to C1) with an AI tutor that talks by voice and in chat.

DEMO ACCOUNT
The demo account (credentials in the fields above) is a sample learner, Emma (level B1), with progress, lessons, mistakes and a chat with another demo learner, Oliver. It has full AI access, so you do not need to buy anything to test the AI tutor.

LANGUAGE
The app follows the device language (English, Ukrainian, Spanish, Portuguese, Turkish, Polish, Russian). To switch, tap the language code at the top-left of the header (e.g. "EN").

PREVIEW MODE (NO ACCOUNT)
Without signing in, the app opens in "Preview mode": all sections can be browsed with a sample learner marked "Example", and any action (exercise, tutor, chat) asks the user to sign in or create an account. Learning, the AI tutor and sync need an account.

AI TUTOR AND MICROPHONE
- Chat: bottom bar → Tutor → Free chat.
- Voice: bottom bar → Tutor → Voice chat → "Start conversation". The microphone permission is requested only after this tap. The microphone is used only to talk with the tutor and for pronunciation practice; audio is streamed to the AI for the reply and is not used for anything else.
- Before the first AI request the app asks for consent to send data to Google Gemini. It can be revoked any time: Settings → Data → "Allow the AI tutor".
- Report a tutor reply: the flag button under any tutor message (chat, lesson history, voice transcripts in history) or long-press a tutor message in a group → "Report this reply". Reports go to the same moderation queue as chat reports (reviewed within 24 hours). The tutor refuses romantic, flirtatious or sexual role-play and stays on English learning only.
- AI-generated content is labelled: an "AI" badge next to every tutor reply (chat, voice, groups); AI audio files and the PDF progress report carry AI metadata. "How the AI tutor works": Settings → About.
- The tutor only helps with learning English and declines unrelated requests.

AGE 18+
The app is for adults only (Google Gemini API terms). Sign-up asks for the date of birth and separate consents (Terms, Privacy Policy, 18+); under-18s cannot register.

SUBSCRIPTIONS (In-App Purchase)
- The course itself is free with a few AI actions a day. Speakavo Plus (monthly), Premium and Max (monthly or yearly; 1-week free trial for new subscribers) are auto-renewable subscriptions in one group. All tiers have the same features; they differ only in monthly live-conversation time and tutor work (shown as a "Teacher's energy" bar, without numbers). "+30 min" is a consumable add-on for extra live conversation in the current month.
- Where: Settings → Premium, or Tutor → "Teacher's energy" bar → Premium.
- The subscription screen shows the price and period from the App Store, auto-renewal terms, links to the Terms of Use and Privacy Policy, and "Restore purchases".
- Purchases are verified on our server from the signed App Store transaction (StoreKit 2) and App Store Server Notifications V2.
- The demo account already has full access as a service account; to test a purchase, please use your Sandbox Apple ID.

USER-GENERATED CONTENT (chats and groups)
- Chat with Oliver: menu → Me → Friends → Chats → Oliver.
- Report a message: long-press a message → Report. Report or block a person: open the chat or group info → member → Report / Block.
- Offensive words are filtered before sending; reports reach the moderator within 24 hours; the moderator can hide messages and remove users. Community rules: About → Terms and community rules.

ACCOUNT
- Delete account (in the app, permanent, with all data and files): Settings → Data → Account → Manage → Other → Delete account.
- Download my data: the same Account screen → Download my data.

OTHER
- No ads, no tracking, no third-party analytics.
- Notifications: local daily reminders; push notifications for chats (optional).
- Background audio (UIBackgroundModes: audio): "Listen on the go" keeps playing word and dialogue audio with the screen locked (menu → Listening and reading → On the go).
- Admin screens (moderation, statistics) open only for the developer's own account — the server checks the role; there are no other hidden or dormant features. Subscriptions are enabled in this build and submitted together with it.
- Support: https://speakavo.com/support.html · support@speakavo.com
```

---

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
| 2.3.8 / 4.0 скріншоти | скріншоти — справжні екрани застосунку (`scripts/appstore-screens.mjs`) |
