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
