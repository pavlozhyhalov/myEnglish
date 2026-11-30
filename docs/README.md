# Документація Speakavo — карта

| Папка | Для кого | Що всередині |
|---|---|---|
| [`owner/`](owner/) | **власник** | PDF-інструкції, що зробити руками: [`launch-plan.pdf`](owner/launch-plan.pdf) (план запуску), [`name-domain.pdf`](owner/name-domain.pdf) (назва → марка → домен), [`backup-setup.pdf`](owner/backup-setup.pdf) (копії поза Supabase), [`legal-questions.pdf`](owner/legal-questions.pdf) (юридичні питання), [`appstore-plan.pdf`](owner/appstore-plan.pdf) (шлях до App Store), [`eu-representative.pdf`](owner/eu-representative.pdf) (доручення представника в ЄС, шаблон без адреси розробника), [`ip-transfer.pdf`](owner/ip-transfer.pdf) (договір передачі прав, шаблон без імен), [`dpa.pdf`](owner/dpa.pdf) (договори обробки даних), [`ropa.pdf`](owner/ropa.pdf) (реєстр обробки для представника), [`pricing-policy.pdf`](owner/pricing-policy.pdf) (цінова політика, ред. 3.1 — узгоджено 30.11), [`appstore-subscriptions.pdf`](owner/appstore-subscriptions.pdf) (App Store Connect: підписки, ціни, пробний період). Поруч — `.html`-джерело кожного PDF |
- `docs/owner/next-steps.pdf` — що зробити власнику: листи скидання пароля (Gmail SMTP), 2FA на акаунтах, новий токен Cloudflare, резервні копії (2026-11-29)
| [`decisions/`](decisions/) | розробник | рішення власника за темами (обов'язкові; індекс — у `CLAUDE.md`) |
| [`legal/`](legal/) | розробник, юрист | [`plan.md`](legal/plan.md) — план і стан (R — рішення власника, T — техзадачі); [`README.md`](legal/README.md) — аудит вимог; реєстр обробки, процесори, DPIA, безпека, DSA, AI Act, інциденти, запити людей, незаконний вміст, шаблон передачі прав |
| [`launch/`](launch/) | власник + розробник | [`names.md`](launch/names.md) — вільні назви; [`email-plan.md`](launch/email-plan.md) — розсилки (після домену) |
| [`appstore/`](appstore/) | розробник | [`connect.md`](appstore/connect.md) — відповіді для App Store Connect; [`listing.md`](appstore/listing.md) — тексти магазину 7 мовами; `screens/` — скріншоти 1320×2868 |
| [`ops/`](ops/) | розробник | [`backup.md`](ops/backup.md) — резервні копії й відновлення; [`gemini-cost.md`](ops/gemini-cost.md) — вартість AI і ціни; [`admin-2fa.md`](ops/admin-2fa.md) — двофакторний вхід адміністратора й відновлення; [`iap.md`](ops/iap.md) — покупки App Store: схема, продукти, налаштування |

Поза `docs/`: [`SPEC.md`](../SPEC.md) — ТЗ і план; [`CONTEXT.md`](../CONTEXT.md) — опис проєкту для нового діалогу; [`CLAUDE.md`](../CLAUDE.md) — правила розробки; [`PROGRESS.md`](../PROGRESS.md) — незавершена робота.

Правило: новий документ — у папку за призначенням; PDF для власника — `owner/` (HTML-джерело поруч, шрифти `../../fonts/`); посилання на документи — повним шляхом від кореня репозиторію (`docs/<папка>/<файл>`).
