# App Privacy («етикетка приватності») — відповіді для App Store Connect

Редакція 2026-12-05. Куди: App Store Connect → застосунок → **App Privacy** → Get Started / Edit.
Джерела: `docs/legal/ropa.md` (операції 1–17), `docs/legal/processors.md`. Те саме записано в маніфесті `native/ios/App/App/PrivacyInfo.xcprivacy` —
відповіді в анкеті й маніфест мають збігатися (Apple звіряє їх під час перевірки збірки).

## Загальні питання

| Питання | Відповідь |
|---|---|
| Do you or your third-party partners collect data from this app? | **Yes, we collect data from this app** |
| Privacy Policy URL | `https://speakavo.com/#/about/privacy` |
| User Privacy Choices URL (необов'язково) | `https://speakavo.com/support.html` |
| Tracking (дані для реклами чи брокерів, ATT) | **No** — реклами, рекламних ідентифікаторів і сторонньої аналітики немає; `NSPrivacyTracking = false`, доменів трекінгу немає |

Для **кожного** типу нижче: Linked to the user's identity — **Yes** (усе прив'язано до акаунта); Used for tracking — **No**;
Purpose — **App Functionality** і нічого іншого (не Analytics, не Product Personalization окремо — персоналізація навчання є частиною самої послуги;
не Developer's Advertising, не Third-Party Advertising, не Other Purposes).

## Типи даних

| Категорія Apple | Тип | Що це в Speakavo | ROPA | Процесори |
|---|---|---|---|---|
| Contact Info | **Email Address** | вхід в акаунт, листи акаунта (скидання пароля) | 1, 16 | Supabase, пошта |
| Contact Info | **Name** | ім'я чи звертання в профілі — за бажанням | 2, 7 | Supabase |
| User Content | **Audio Data** | голос у розмові з вчителем (потоково в Gemini), голосові в чатах, «тоді й зараз» — лише за окремою згодою | 5, 7 | Google, Supabase |
| User Content | **Photos or Videos** | скріншот у «Написати розробнику» — лише за бажанням | 9 | Supabase |
| User Content | **Customer Support** | звернення й скарги | 8, 9 | Supabase |
| User Content | **Other User Content** | розмови з вчителем, «пам'ять вчителя», повідомлення в чатах і групах, щоденник, тексти на перевірку, «Про вас» у профілі | 2, 4, 7 | Google, Supabase |
| Purchases | **Purchase History** | рівень підписки (Plus/Premium/Max), статус, дата закінчення, id транзакції Apple, «+30 хв». Платіжних даних немає — оплату обробляє Apple | 17 | Apple, Supabase |
| Identifiers | **User ID** | ідентифікатор акаунта (uuid), він же `appAccountToken` у покупках | 1, 17 | Supabase, Apple |
| Identifiers | **Device ID** | токен APNs для сповіщень про чати (лише якщо учень увімкнув сповіщення) | 10 | Apple, Supabase |
| Usage Data | **Product Interaction** | час занять, прогрес, картки, помилки, тести | 3 | Supabase |
| Usage Data | **Other Usage Data** | статус «у мережі» для друзів (можна вимкнути), облік використання AI для лімітів | 7, 12 | Supabase |
| Diagnostics | **Crash Data** | журнал помилок застосунку (30 днів) | 11 | Supabase |
| Diagnostics | **Other Diagnostic Data** | сторінка, версія, браузер у журналі помилок і зверненнях | 9, 11 | Supabase |

## Не збираємо (не позначати)

Location (Precise/Coarse) — ні (місто, якщо учень сам вписав у «Про вас», — це Other User Content); Contacts; Health & Fitness; Financial Info
(Payment Info, Credit Info) — ні, оплата лише через Apple; Sensitive Info — ні (спецкатегорії в пам'яті вчителя не зберігаються, `SENSITIVE_FACT`);
Browsing History; Search History — ні (пошук людей за іменем не зберігається); Phone Number; Physical Address; Gameplay Content; Emails or Text Messages
(у сенсі пошти/SMS пристрою) — ні; Advertising Data — ні. Дата народження під час реєстрації **не зберігається** — лише позначка «перевірено» (`terms.ageCheck`).

## Маніфест `PrivacyInfo.xcprivacy` (перевірено 2026-12-05, звірено з кодом 2026-12-12)

- `NSPrivacyTracking` — false, `NSPrivacyTrackingDomains` — порожньо.
- `NSPrivacyCollectedDataTypes` — 13 типів з таблиці вище (2026-12-05 додано Purchase History, Device ID, Other Usage Data, Other Diagnostic Data).
- `NSPrivacyAccessedAPITypes` — лише `UserDefaults` з причиною `CA92.1` (дані застосунку для самого застосунку; плагіни Capacitor).
  Власний код (`AppDelegate.swift`, `SceneDelegate.swift`, `SpeakavoPurchases.swift`) не викликає API з обов'язковою причиною
  (час файлів, час запуску системи, вільне місце, активні клавіатури). Capacitor і його плагіни мають власні маніфести у своїх пакетах.
- Після нової нативної залежності — перевірити її маніфест і цей файл; Xcode → Product → Archive → Generate Privacy Report показує зведення.

## Дозволи iPhone (`Info.plist` + `<мова>.lproj/InfoPlist.strings`, 7 мов — перевірено)

| Ключ | Навіщо | Коли питає |
|---|---|---|
| `NSMicrophoneUsageDescription` | розмова з вчителем, вимова, голосові в чатах | лише після дотику «Почати розмову» / запису |
| `NSSpeechRecognitionUsageDescription` | розпізнавання мовлення у вправах (вимова, тренажер плавності) | при першому розпізнаванні |
| `NSCameraUsageDescription` | фото до звернення розробнику — лише за бажанням | при виборі «Зробити фото» |
| `NSPhotoLibraryUsageDescription` | скріншот до звернення розробнику — лише за бажанням | при виборі фото |
| Сповіщення | нагадування й чати | після дотику «Увімкнути нагадування» |

Немає й не потрібні: `NSUserTrackingUsageDescription` (немає трекінгу), геолокація, контакти, Bluetooth.

## Коли змінювати

Нова функція з персональними даними → рядок у `ropa.md` → рядок тут → тип у `PrivacyInfo.xcprivacy` → Політика (`js/pages/about.js`, 7 мов) →
оновити анкету в App Store Connect (зміна анкети не потребує нової збірки, але має збігатися з маніфестом наступної).
