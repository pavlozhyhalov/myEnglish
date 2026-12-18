# Процесори й договори обробки (GDPR ст. 28)

Кожен сервіс, якому передаються персональні дані учнів, — «процесор». З кожним має бути договір обробки (DPA). У великих сервісів DPA — частина умов; він діє автоматично з умовами сервісу (перевірено 06.12: Supabase у панелі — «No separate signed DPA is needed»). ⏳ — дія власника.

| Процесор | Що обробляє | Де | DPA | Передача за межі ЄС | Дія |
|---|---|---|---|---|---|
| **Supabase Inc.** | база, файли, функції | AWS eu-central-1 (Франкфурт) | supabase.com/legal/dpa (версія 2 від 2026-12-01) — входить в умови автоматично, окремий підпис не потрібен; TIA — Trust Center | субпроцесори в США (DPF/SCC) | ✅ 06.12 |
| **Google LLC** (Gemini API) | тексти, мовлення, озвучення | глобально | «Gemini API Additional Terms» + Google Cloud Data Processing Addendum (діє для платного тарифу) | так (DPF, SCC) | ✅ платний тариф з 12.12.2026 (Paid Tier, передоплата) — DPA діє автоматично; Google — процесор, дані не використовує для навчання моделей |
| **Cloudflare Inc.** (R2) | зашифровані резервні копії, файли | R2 з юрисдикцією ЄС | cloudflare.com/cloudflare-customer-dpa — входить в умови самообслуговування автоматично | DPF, SCC | ✅ (бакет `speakavo-backups`, юрисдикція ЄС, 29.11) |
| **GitHub Inc.** (Microsoft) | Pages — стара адреса на час переїзду (IP у журналах), Actions (транзит зашифрованих копій) | США | GitHub Data Protection Agreement — входить у умови для організацій / Customer Terms | DPF, SCC | ✅ (після домену — переглянути хостинг) |
| **Apple Inc.** | APNs (токен пристрою, кількість непрочитаних для цифри на іконці) — процесор; App Store — продавець підписок і окремий контролер (ми отримуємо підписані транзакції й App Store Server Notifications без платіжних даних); Sign in with Apple — підтвердження входу (ідентифікатор Apple для застосунку й email, можливо прихований; токен відкликається при видаленні акаунта) — окремий контролер | США/ЄС | Apple Developer Program License Agreement (Schedule 2, Apple як агент продажу) | DPF | ✅ з 12.12 (акаунт розробника), підписки — з 13.12 |
| Сервіси web push (Google FCM, Mozilla, Apple Web Push, Microsoft) | лише адреса підписки й зашифрований вміст сповіщення | різні | вміст шифрується end-to-end (RFC 8291) — сервіс не бачить тексту | — | ✅ |
| **Google LLC** (Gmail) | вхідні звернення на support@/privacy@ (пересилання Cloudflare); листи акаунта з 06.12 — через Brevo | глобально | ⚠ звичайний Gmail — **без DPA** (DPA є лише в Google Workspace) | так | прийнятно, поки учнів мало; переглянути з першими доходами (Google Workspace ≈ $7/міс) |
| **Cloudflare Inc.** (Pages, Email Routing) | сайт speakavo.com (IP у журналах), пересилання пошти support@/privacy@ | глобально | той самий DPA Cloudflare | DPF, SCC | ✅ з 29.11 |
| **Brevo** (Sendinblue SAS, Франція) | листи акаунта (SMTP Supabase Auth), навчальні листи: email, ім'я для звертання, текст листів, статуси доставки | ЄС (Франція/Німеччина) | brevo.com/legal/termsofuse — DPA (додаток 3) входить в умови | ні (субпроцесори — список Brevo) | ✅ 06.12 |

Перевірка сертифікації DPF: dataprivacyframework.gov → List (Supabase, Google, Cloudflare, GitHub, Apple — усі мають чинну участь станом на 2026 рік; звіряти раз на рік).

Субпроцесори в Політиці перелічені поіменно; при додаванні нового сервісу — оновити Політику (`js/pages/about.js`, «Хто ще обробляє дані»), `ropa.md` і цей файл.
