# Вхід через Apple — що зробити власнику (2026-12-18)

Код готовий: кнопка «Продовжити з Apple» у застосунку iPhone, крок «Ще один крок» (дата народження й згоди),
видалення акаунта з відкликанням доступу Apple. Щоб запрацювало — 3 кроки в панелях (≈10 хв) і нова версія в App Store.

## 1. Supabase — увімкнути Apple (1 хв, обов'язково)
supabase.com → проєкт myEnglish → Authentication → Sign In / Providers → **Apple** → Enable.
- **Client IDs:** `com.speakavo.app`
- Інші поля (Secret Key, Team ID, Key ID для вебу) — порожні: вхід лише з застосунку.
- Save.

## 2. Apple Developer — ключ для відкликання доступу (5 хв, обов'язково для App Review 5.1.1(v))
developer.apple.com → Certificates, IDs & Profiles → **Keys** → «+»
- Назва: `Speakavo Sign in with Apple`, позначити **Sign in with Apple** → Configure → Primary App ID: `com.speakavo.app` → Save → Continue → Register.
- **Download** (файл .p8 завантажується лише один раз) і запам'ятати **Key ID**.
- Supabase → Edge Functions → **Secrets** → додати (вміст файлу — цілком, разом з рядками BEGIN/END):
  - `APPLE_SIWA_KEY_P8` — вміст .p8
  - `APPLE_SIWA_KEY_ID` — Key ID
  - `APPLE_TEAM_ID` — Team ID (вгорі праворуч на developer.apple.com, 10 символів), якщо ще немає `APNS_TEAM_ID`
- Ключ у чат не надсилати.

## 3. Apple Developer — пошта на приховані адреси Apple (3 хв)
Хто обирає «Сховати мій email», отримує адресу `…@privaterelay.appleid.com`; листи на неї Apple пересилає лише від зареєстрованих відправників.
developer.apple.com → Certificates, IDs & Profiles → **Services** → Sign in with Apple for Email Communication → Configure → «+»
- Domains: `speakavo.com`
- Email Addresses: `support@speakavo.com`
- Register. (SPF домену вже містить Brevo — `include:spf.brevo.com`, додано 18.12.)

## 4. Нова версія 1.0.1 в App Store
Збірка з модулем Apple іде в TestFlight автоматично (GitHub Actions «iOS»). Перевірити в TestFlight: «Продовжити з Apple» →
вікно Apple → «Ще один крок» → акаунт; «Видалити акаунт» → підтвердження Apple. Потім — подати 1.0.1 (як 1.0: `docs/owner/appstore-submit.pdf`),
у «What's New»: «Вхід через Apple». Заодно — німецька сторінка магазину (`docs/appstore/listing.md`, розділ de-DE).

### «What's New in This Version» для 1.0.1 (вставити в кожну мову сторінки)
Порядок: спершу кроки 1–3 (без них кнопки Apple не буде — застосунок сам її ховає, поки Apple не ввімкнено в Supabase).

| Мова в App Store Connect | Текст |
|---|---|
| Ukrainian | Вхід через Apple — в один дотик, без пароля. Німецька мова інтерфейсу. Дрібні покращення. |
| English (U.S.) | Sign in with Apple — one tap, no password. German interface language. Minor improvements. |
| Spanish (Mexico) | Inicia sesión con Apple: un toque, sin contraseña. Interfaz en alemán. Pequeñas mejoras. |
| Portuguese (Brazil) | Entre com a Apple: um toque, sem senha. Interface em alemão. Pequenas melhorias. |
| Turkish | Apple ile Giriş Yap: tek dokunuş, şifre yok. Almanca arayüz. Küçük iyileştirmeler. |
| Polish | Logowanie przez Apple — jednym dotknięciem, bez hasła. Interfejs po niemiecku. Drobne ulepszenia. |
| Russian | Вход через Apple — одним касанием, без пароля. Немецкий язык интерфейса. Небольшие улучшения. |
| German (нова сторінка) | Mit Apple anmelden – mit einem Tippen, ohne Passwort. Speakavo jetzt auf Deutsch. Kleine Verbesserungen. |

Німецька сторінка: тексти — `docs/appstore/listing.md` (de-DE), скріншоти — `docs/appstore/screens/de-*.jpg` (8 шт., 1320×2868), підписки — `docs/owner/appstore-subscriptions.html` (рядок de).

### Ключові слова (Keywords) — оновити разом з 1.0.1 (19.12)
У кожній мові «cefr» (майже не шукають) замінено на «вчити / learn / aprender / öğren / учить»; у польській додано «lektor,konwersacje».
Скопіювати поле **Keywords** кожної мови з `docs/appstore/listing.md` (перевірка лімітів — `node scripts/appstore-listing-check.mjs`, усі ok).
