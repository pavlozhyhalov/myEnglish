# Покупки в App Store (iPhone) — як це працює

Стан на 2026-11-30: код готовий і задеплоєний, але **неактивний**, доки немає облікового запису Apple Developer, продуктів в App Store Connect і `PREMIUM.enabled = true` у `js/premium.js`. Без цього ніхто нічого купити не може.

## Схема

```
iPhone (StoreKit 2)                       Supabase                                   Apple
SpeakavoPurchases.swift ── JWS ──► js/premium.js ── iap {action:'verify', jws} ──► функція iap ──► subscriptions / ai_extra
                                                                                     ▲
App Store Server Notifications V2 ── POST {signedPayload} ── /functions/v1/iap/apple ┘
```

- **Пристрій нічого не вирішує.** Він лише передає підписану Apple транзакцію (JWS). Продукт, термін, пробний період, повернення коштів сервер бере тільки з перевіреного підпису.
- **Перевірка підпису** (`supabase/functions/iap/apple.ts`) не потребує ні секретів, ні бібліотек. Перевіряється ланцюг x5c до **Apple Root CA - G3** (SHA-256 відбиток `63:34:3A:BF:…:3E:91:79`), підписи ланцюга, OID Apple листа й проміжного сертифіката, чинність сертифікатів на дату підпису і сам підпис ES256. Далі сервер звіряє пакет `com.speakavo.app` і середовище: `Production`, а також `Sandbox`, доки секрет `IAP_SANDBOX` не дорівнює `off`.
- **Власник покупки.** Під час покупки застосунок передає `appAccountToken`, тобто uuid учня в Supabase. `verify` приймає транзакцію лише від того учня, чий uuid у ній записаний; чужу відхиляє з кодом 403. Сповіщення Apple знаходять учня за `appAccountToken`, а якщо його немає — за `originalTransactionId`.
- **Завершення транзакції** (`finish`) відбувається лише після відповіді сервера. Якщо мережі не було, транзакція лишається незавершеною, і StoreKit віддасть її знову: подією `transaction` після запуску або через `pending()` після входу. Так куплене не губиться, зокрема «+30 хв».
- **Старіші дані не перезаписують новіші.** Порівнюється `signed_at`, бо Apple може надсилати сповіщення не по черзі. Стара транзакція після переходу на вищий рівень (`isUpgraded`) рядок не змінює.

## Продукти (App Store Connect)

Усі підписки — в **одній групі підписок**. Рівні в групі від найвищого: Max → Premium → Plus.

| Product ID | Тип | Рівень на сервері |
|---|---|---|
| `com.speakavo.app.plus.monthly` | автопродовжувана, 1 місяць | plus (30 хв/міс) |
| `com.speakavo.app.premium.monthly` | автопродовжувана, 1 місяць | premium (120 хв/міс) |
| `com.speakavo.app.premium.yearly` | автопродовжувана, 1 рік | premium |
| `com.speakavo.app.max.monthly` | автопродовжувана, 1 місяць | max (300 хв/міс) |
| `com.speakavo.app.max.yearly` | автопродовжувана, 1 рік | max |
| `com.speakavo.app.voice30` | **Consumable** (разова) | +30 хв живої розмови до кінця місяця покупки |

Пробний період — **вступна пропозиція (Introductory Offer) «Free trial, 1 week»** на Premium і Max (місяць і рік). Поки він триває, сервер дає рівень `trial`: близько 5 хв живої розмови за пробний тиждень, 5 AI-дій на день і бюджет $0,25. Ці значення можна змінити секретами `TRIAL_VOICE_MINUTES` і `TRIAL_MONTH_USD`. Перша оплата після пробного періоду переводить учня на звичайний рівень.

Межі рівнів задано в `supabase/functions/_shared/config.ts` (`PLANS`). Їх можна перевизначити секретами `PLUS_*`, `PREMIUM_*` і `MAX_*` (`*_MONTH_USD`, `*_VOICE_MONTH_MINUTES`).

## Дані (міграція 0060)

- `subscriptions` — один рядок на учня: `product_id`, `status` (active / grace / expired / revoked / refunded), `expires_at`, `environment`, `original_transaction_id`, а також нові поля:
  - `lifetime` — пожиттєвий Premium. Значення true мають перші учні (`founder_lifetime`) і службові акаунти (`internal_premium`). Сервер це поле **ніколи не змінює**: функція `iap` його не записує.
  - `trial` — зараз триває безкоштовний пробний період.
  - `signed_at` — коли Apple підписала останні дані.
  - `app_account_token` — uuid учня, переданий під час покупки.
- `ai_extra` — разові покупки «+30 хв», по рядку на транзакцію (повторна доставка нічого не дублює). `month` — місяць покупки за часом Варшави, як в обліку AI. `revoked_at` — коли гроші повернули.
- Рівень визначає SQL-функція `my_tier()` або `planOfRow()` у `config.ts`; обидві працюють однаково. `my_plan()` повертає `'premium'` для будь-якого рівня, крім безкоштовного; так улаштовано екран Premium.

### Перші учні, пожиттєвий Premium і службові акаунти

- Без покупок вони мають рівень **premium**.
- Якщо такий учень купує **Max**, рядок отримує продукт Max і він користується Max. Коли підписка Max закінчиться або буде скасована, у рядку лишається `lifetime = true`, і учень повертається на **premium**.
- Якщо він купить **Plus** або оформить пробний період, рівень не впаде нижче premium.
- «+30 хв» додаються до будь-якого рівня.

### «+30 хв»

Хвилини діють до кінця календарного місяця покупки за часом Варшави. Разом із хвилинами місячний бюджет росте на їхню вартість (30 хв × 60 с × $0,000583 ≈ $1,05, тариф голосу з `meter.ts`). Безкоштовний учень після такої покупки теж може говорити наживо. Якщо Apple повертає гроші (сповіщення `REFUND`), хвилини знімаються.

## Що має зробити власник

1. **Apple Developer Program**: підписати Paid Apps Agreement, заповнити податкову форму й банківські реквізити (інструкція для App Store Connect у PDF, пункт C).
2. **App Store Connect → застосунок → Subscriptions**: створити групу (наприклад, «Speakavo»), у ній 5 підписок з ідентифікаторами з таблиці вище й порядком рівнів Max > Premium > Plus. Задати ціни (`docs/owner/pricing-policy.pdf`) і **Introductory Offer → Free → 1 week** на Premium і Max.
3. **In-App Purchases**: створити Consumable `com.speakavo.app.voice30`.
4. **App Information → App Store Server Notifications**: вибрати **Version 2** і для Production та Sandbox вказати URL
   `https://uxqdklwnxdtyifksphoz.supabase.co/functions/v1/iap/apple`
   Потім натиснути «Request a Test Notification». У журналі функції `iap` має з'явитися `iap notification test`.
5. Перевірити в TestFlight (нижче), увімкнути `PREMIUM.enabled = true` у `js/premium.js` (`scripts/bump.sh`, push) і зібрати новий білд.
6. Необов'язково: секрет `IAP_SANDBOX=off` після запуску. Але App Review перевіряє покупки саме в Sandbox, тому вимикати варто лише тоді, коли застосунок уже схвалено й видно, що тестових покупок більше немає. Безпечніше лишити як є. Покупки TestFlight безкоштовні для запрошених тестувальників, і Sandbox-підписки самі закінчуються після кількох прискорених продовжень.

Ключ App Store Server API **не потрібен**: перевірка працює за публічними сертифікатами Apple. Він знадобиться лише для запитів історії або повернень із сервера, а їх поки немає.

## Як перевірити (тільки на пристрої Apple)

1. **TestFlight / Sandbox**: у Settings → App Store → Sandbox Account увійти тестовим Apple ID (App Store Connect → Users and Access → Sandbox Testers). Купити Premium і перевірити:
   - у `subscriptions` з'явився рядок `com.speakavo.app.premium.monthly`, `status = active`, `environment = Sandbox`, `trial = true` (якщо є пробний період);
   - `select public.my_tier()` під цим учнем повертає `trial`, а після першого продовження — `premium` (у Sandbox місяць триває 5 хвилин).
2. **Продовження, збій оплати, повернення**: у Sandbox це можна змінити в налаштуваннях тестувальника, а в Xcode — через StoreKit Transaction Manager. Щоразу має прийти сповіщення, а в журналі `iap` з'явиться `iap notification active|grace|expired|refunded`.
3. **Max для першого учня**: купити Max акаунтом з `lifetime = true`, дочекатися закінчення (у Sandbox — кілька хвилин після скасування) і переконатися, що `my_tier()` знову повертає `premium`.
4. **«+30 хв»**: купити й переконатися, що в `ai_extra` з'явився рядок на 30 хв, а шкала «Сили вчителя» зменшилась.
5. **Відновлення**: на іншому пристрої з тим самим Apple ID натиснути «Відновити покупки», і рівень має з'явитися.

Без Apple перевірено тестами `node --experimental-strip-types supabase/functions/iap/iap_test.mjs` (29 тестів). Вони створюють власний тестовий ланцюг сертифікатів через openssl і окремо перевіряють справжній ланцюг Apple з тестів офіційної бібліотеки `apple/app-store-server-library`. Перевіряються підробки, чужий власник, середовище, стани підписки, перші учні й «+30 хв».

## Файли

- `native/ios/App/App/SpeakavoPurchases.swift` — модуль StoreKit 2 і `AppViewController`, що його реєструє (`SceneDelegate` використовує `AppViewController`).
- `js/premium.js` — `buy`, `restore`, `initPurchases` (слухач і доставка незавершених), `myTier`.
- `supabase/functions/iap/` — `index.ts` (HTTP), `service.ts` (логіка), `apple.ts` (підпис), `iap_test.mjs`.
- `supabase/functions/_shared/config.ts` — `PLANS` з `trial`, `planOfRow`, `SUB_PRODUCTS`, `EXTRA_PRODUCTS`. `_shared/auth.ts` — `planOf`, `extraMinutes`, `planLimits`, `monthVoiceLeft` (токен Live не довший за залишок місяця).
- `supabase/migrations/0060_iap.sql`.
