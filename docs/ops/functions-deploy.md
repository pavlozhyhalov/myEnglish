# Деплой edge-функцій Supabase

## Зараз (репозиторій публічний, до 30.12.2026)
Однорядковий `index.ts` через Supabase MCP (`deploy_edge_function`, `verify_jwt: false`):
```ts
import 'https://raw.githubusercontent.com/pavlozhyhalov/myEnglish/<commit-sha>/supabase/functions/<fn>/index.ts';
```
Порядок: зміни → commit → push → деплой з новим SHA.

## Після 30.12 (репозиторій приватний)
raw.githubusercontent приватного репозиторію недоступний: **уже задеплоєні функції працюють і далі** (Supabase зберігає зібраний код), але нові деплої — лише файлами.

**Основний шлях — GitHub Actions `Functions` (`.github/workflows/functions.yml`):**
- push у `main` зі зміною `supabase/functions/**` → тести Deno → деплой лише тих функцій, чиї файли змінились (залежності рахує `scripts/fn-files.js`) → перевірка, що функція відповідає не 5xx;
- вручну: GitHub → Actions → Functions → Run workflow → `all` або назва функції.

**Разове налаштування (власник, ≈3 хв):**
1. supabase.com → аватар → Account preferences → **Access Tokens** → Generate new token, назва `github-functions`, термін — найдовший доступний.
2. GitHub → репозиторій → Settings → Secrets and variables → Actions → New repository secret: `SUPABASE_ACCESS_TOKEN` = цей токен.
3. Actions → Functions → Run workflow → `tts` → зелена галочка = працює.

Без секрету workflow лише пише попередження й нічого не деплоїть.

**Запасний шлях — Supabase MCP файлами (ще не перевірено наживо):** `node scripts/fn-files.js <fn> --json` дає `[{name, content}]` (index.ts + `../_shared/*.ts`) для `deploy_edge_function`. Підходить для малих функцій (tts-ingest, backup, admin); tutor/push/mail — 230–360 КБ, краще через Actions.

## Хвилини Actions
Деплой — ubuntu (×1), ~1–2 хв. Ліміт приватного репо — 2000 хв/міс безкоштовно, ліміт витрат GitHub $0 (понад ліміт — зупинка, без оплати).
