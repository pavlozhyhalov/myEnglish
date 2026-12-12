# App Store Connect — що й куди вписати (Speakavo)

Редакція 2026-12-12 (акаунт Apple Developer активний; ключ API — роль Admin). Покроково для власника; зведений чекліст подання — `docs/owner/appstore-submit.pdf`, підписки — `docs/owner/appstore-subscriptions.pdf`.
Тексти сторінки — `listing.md`, нотатки для перевірки — `review-notes.md`, анкета приватності — `privacy-answers.md`, скріншоти — `screens/`.

## 1. Створити застосунок (Apps → «+» → New App)
| Поле | Значення |
|---|---|
| Platforms | iOS |
| Name | `Speakavo: AI English Tutor` (якщо зайнято — `Speakavo – Speak with AI`) |
| Primary Language | English (U.S.) |
| Bundle ID | `com.speakavo.app` (Certificates, Identifiers & Profiles → Identifiers; галочки **Push Notifications** та **In-App Purchase**) |
| SKU | `speakavo-ios` |
| User Access | Full Access |

## 2. App Information
| Поле | Значення |
|---|---|
| Subtitle | з `listing.md` для кожної мови |
| Category | Education; Secondary: Reference |
| Content Rights | «Contains, shows, or accesses third-party content» → **Yes**, «I have the necessary rights» (книги й оповідання — суспільне надбання, Standard Ebooks CC0; шрифти OFL; голоси Kokoro Apache-2.0; AI — умови Gemini API) |
| Age Rating | розділ 5 |
| Privacy Policy URL | `https://speakavo.com/#/about/privacy` |
| License Agreement | Apple Standard EULA (наші Умови — посиланням в описі: `https://speakavo.com/#/about/terms`) |
| Support URL | `https://speakavo.com/support.html` |
| Marketing URL | `https://speakavo.com/` |
| Copyright | `2026 ` + ім'я розробника з `js/legal.js` (`DEVELOPER.name`) — так само, як в акаунті Apple Developer |
| Localizations | English (U.S.), Ukrainian, Spanish (Spain) + Spanish (Mexico) — той самий текст, Portuguese (Brazil), Turkish, Polish, Russian |
| App Store Server Notifications | Version 2, Production і Sandbox: `https://uxqdklwnxdtyifksphoz.supabase.co/functions/v1/iap/apple` (`docs/ops/iap.md`) |

## 3. Pricing and Availability
- Price: **Free** (застосунок безкоштовний; Plus / Premium / Max і «+30 хв» — покупки в застосунку, `appstore-subscriptions.pdf`).
- Availability (R3, рішення власника 2026-12-06) — **лише ці країни** («Manually select»):
  - **ЄС/ЄЕЗ:** Австрія, Бельгія, Болгарія, Хорватія, Кіпр, Чехія, Данія, Естонія, Фінляндія, Франція, Німеччина, Греція, Угорщина, Ірландія, Італія, Латвія, Литва, Люксембург, Мальта, Нідерланди, Польща, Португалія, Румунія, Словаччина, Словенія, Іспанія, Швеція + Ісландія, Ліхтенштейн, Норвегія;
  - **Україна;**
  - **Латинська Америка:** Аргентина, Болівія, Бразилія, Чилі, Колумбія, Коста-Рика, Домініканська Республіка, Еквадор, Сальвадор, Гватемала, Гондурас, Мексика, Нікарагуа, Панама, Парагвай, Перу, Уругвай.
  - **Інші ринки (рішення 2026-12-06, `docs/legal/markets.md`):** Австралія, Нова Зеландія, Ізраїль, ОАЕ, Грузія, Вірменія, ПАР, Індія, Сінгапур, Малайзія, Катар, Оман, Кувейт, Монголія, Таджикистан, Шрі-Ланка, Пакистан, Мозамбік (поза Європою при реєстрації — згода на передачу даних, Політика «Якщо ви в іншій країні»).
  - **Не вмикати:** Канаду (французька мова для Квебеку — пізніше), Туреччину (KVKK — потрібен представник у Туреччині й реєстрація VERBIS; після з'ясування), Велику Британію й Швейцарію (окремі представники), США (пізніше — ризик позовів щодо голосу), Балкани, Таїланд, Молдову (представник), Марокко, Туніс, Йорданію, Анголу, Кабо-Верде (дозвіл на передачу), Індонезію, В'єтнам, Кенію (реєстрація), Казахстан, Туркменистан (локалізація), Узбекистан (переглянути 2027), Єгипет, Саудівську Аравію, Венесуелу (санкційні ризики платежів), материковий Китай (ліцензія для AI), Росію й Білорусь (ніколи). Решта світу — пізніше, окремим рішенням.
- **DSA (ЄС) — Trader status:** з підписками — **«I'm a trader»**. Apple публічно покаже адресу, телефон і email: адреса розробника, службовий номер (eSIM, лінія вимкнена),
  `support@speakavo.com`. Без цих даних застосунок не буде доступний у ЄС.

## 4. App Privacy
Повні відповіді — `privacy-answers.md` (13 типів, усі «Linked: Yes», «Tracking: No», мета — лише App Functionality). Маніфест `PrivacyInfo.xcprivacy` їм відповідає.

## 5. Age Rating (анкета)
Нова анкета Apple (2025+; нові пункти з 16.11.2026, обов'язкові для всіх до 12.01.2027): відповідаємо чесно, потім вибираємо вищий вік вручну.

| Питання | Відповідь |
|---|---|
| Violence, horror, sexual content, nudity, gambling, contests, drugs, alcohol, tobacco, weapons | None |
| Medical or treatment information / health or wellness topics | None |
| Profanity or crude humor | **Infrequent/Mild** (офлайн-словник має грубі слова з позначкою «(груб.)»; у чатах грубі слова блокуються) |
| Mature or suggestive themes | None |
| User-generated content | **Yes** (переписка з людьми; є скарги, блокування, фільтр, модерація ≤ 24 год) |
| Messaging and chat | **Yes** |
| Unrestricted web access | No |
| Advertising | No |
| In-app controls: parental controls | No |
| In-app controls: age assurance | **Yes** — дата народження при реєстрації, окрема позначка 18+, журнал згод |
| Shared Location (з 16.11.2026) | **No** — місцезнаходження не передається нікому |
| Dating and Relationships (з 16.11.2026) | **No** — друзі й групи лише для практики англійської; вчитель відмовляє в романтичних і сексуальних рольових іграх (`SAFETY`) |
| Calculated rating → **Override / Higher age rating** | **18+** |

**Фактично подано 12.12.2026** (Apple не прийняла «Social Media: Yes» без «disabled under 13» — у нас соцмережі **No**, лише Messaging): Parental No · Age Assurance **Yes** · Web No · UGC **Yes** · Social Media No · Messaging **Yes** · Shared Location No · Advertising No · Profanity / Horror / Alcohol — **Infrequent** · Dating No · Medical — None · Sexual/Nudity — None · Cartoon violence None, Realistic violence **Infrequent**, Prolonged None, Guns **Infrequent** · Simulated gambling None, Contests **Infrequent**, Gambling No, Loot boxes No · Override → **18+** (Бразилія A18, Корея 19+). Infrequent для насильства, зброї, жахів, алкоголю й конкурсів — читання класики, книги й дуелі.

Чому 18+: умови Gemini API (Age Requirements) і Vertex AI забороняють сервіси, «спрямовані на або ймовірно доступні» людям до 18 (рішення власника 2026-11-28).
Не обирати категорію «Kids»; тексти й скріншоти — без дітей і дитячих тем. «Made for Kids» — No.

## 6. App Review Information
Демо-акаунт, нотатки (англійською, дослівно) і типові відповіді на відмови — `review-notes.md`. Пароль демо-акаунта — лише в полі Password і в приватній таблиці Supabase `ops_notes` (key `appreview.demo.password`, RLS без політик), не в репозиторії.
Для кожної підписки й «+30 хв» у Review Information — скріншот екрана Premium (`screens/en-premium.jpg`).

## 7. Build і Export Compliance
- **Export Compliance:** «Does your app use encryption?» → **Yes, only exempt** (лише HTTPS/TLS системи iOS і WebKit, власної криптографії немає;
  перевірка підпису Apple на сервері — не в застосунку). У `Info.plist` уже `ITSAppUsesNonExemptEncryption = NO` — питання для збірок не з'являтиметься,
  документів для США (CCATS) і Франції не потрібно.
- Збірку робить GitHub Actions (`.github/workflows/ios.yml`) після секретів `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, `APPLE_TEAM_ID`
  (Settings → Secrets and variables → Actions). Ключ: App Store Connect → Users and Access → Integrations → App Store Connect API → Team Keys (спершу Account Holder натискає «Request Access») → «+» → роль **Admin** (з App Manager `xcodebuild -allowProvisioningUpdates` не може створити сертифікат розповсюдження — збірка в CI впаде) → завантажити `.p8` (один раз).
- `APPLE_TEAM_ID` — developer.apple.com → Account → Membership details → Team ID.
- `App.entitlements` має `aps-environment = development`; підпис для App Store сам ставить `production` з профілю розповсюдження — нічого міняти не треба.

## 7a. Сповіщення про чати (APNs)
developer.apple.com → Certificates, Identifiers & Profiles → **Keys** → «+» → назва «Speakavo push», галочка **Apple Push Notifications service (APNs)** → Continue → Register → **Download** `.p8` (один раз). Запишіть Key ID.
Потім самі внесіть секрети функцій у Supabase → Edge Functions → Secrets: `APNS_KEY_P8` (увесь вміст .p8), `APNS_KEY_ID`, `APNS_TEAM_ID`, і скажіть Claude «ключ APNs внесено» (ключ у чат не передавати). Без них працюють лише локальні щоденні нагадування.

## 8. Перед «Submit for Review»
Покроково — `docs/owner/appstore-submit.pdf`. Коротко:
1. TestFlight на своєму iPhone: вхід демо-акаунтом, згода на AI, голосова розмова, картки, чат зі скаргою, покупка в Sandbox, «Відновити покупки», видалення тестового акаунта.
2. Claude у день подання: `LAUNCH.subscriptions = true` у `js/config.js` (Умови з підпискою, повторна згода, Premium, тексти реєстрації — уже готові 7 мовами), збірка.
3. Платний Gemini і пошта акаунта з DPA — до відкриття реєстрації (R4).
