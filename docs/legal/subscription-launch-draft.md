# Тексти до запуску підписок (чернетка, 2026-11-30)

**2026-12-09: розділи 1–2 уже в коді й перекладено 7 мовами** — сховані за перемикачем `LAUNCH` (`js/config.js`): `subscriptions: true` показує «Підписка й ціна» в Умовах, дані підписки в Політиці, вмикає Premium (`PREMIUM.enabled`) і тексти реєстрації «Пробний період безкоштовно»; `geminiPaid: true` прибирає з Політики застереження про безкоштовний тариф Gemini. Будь-який перемикач ставить нову редакцію `LAUNCH.docsVersion` (одна повторна згода) — у день увімкнення вписати туди фактичну дату. Текст нижче — оновлений під тарифи 2026-12-08/09; джерело правди — `js/pages/about.js`.

## 1. Умови користування — розділ «Ціна» → «Підписка й ціна» (`js/pages/about.js`, TERMS)

Див. `js/pages/about.js` (`LAUNCH.subscriptions ? ['Підписка й ціна', …]`): без підписки — перегляд і проходження курсу без збереження прогресу й без AI; пробний період нового акаунта; Plus / Premium і Max — різниця можливостей і «Сили вчителя»; автопродовження, скасування, повернення, перехід між рівнями, «+30 хв», перші учні; після закінчення — збережене лишається.

## 2. Політика приватності — «Які дані ми збираємо», додати речення

Підписка: рівень, статус, дата закінчення, ідентифікатор транзакції Apple і країна магазину (без платіжних даних — оплату обробляє Apple) — щоб надати оплачений рівень; зберігаємо, доки діє підписка, і стільки, скільки вимагає облік податків.

## 3. Push і дзвіночок першим учням (міграція 0058, `founder_lifetime`) — у день запуску

- uk: «Speakavo Premium — для вас назавжди 🎁» / «Дякуємо, що ви з нами від самого початку. Premium безкоштовно й безстроково — у Налаштуваннях → Premium.»
- en: «Speakavo Premium — yours for good» / «Thank you for being with us from the very start. Premium is free for you, forever — Settings → Premium.»
- es: «Speakavo Premium: tuyo para siempre» / «Gracias por estar con nosotros desde el principio. Premium gratis y para siempre: Ajustes → Premium.»
- pt: «Speakavo Premium — seu para sempre» / «Obrigado por estar com a gente desde o começo. Premium grátis e para sempre — Ajustes → Premium.»
- tr: «Speakavo Premium — süresiz sizin» / «En başından beri bizimle olduğunuz için teşekkürler. Premium size ücretsiz ve süresiz — Ayarlar → Premium.»
- pl: «Speakavo Premium — na zawsze dla Ciebie» / «Dziękujemy, że jesteś z nami od samego początku. Premium za darmo i na zawsze — Ustawienia → Premium.»
- ru: «Speakavo Premium — для вас навсегда» / «Спасибо, что вы с нами с самого начала. Premium бесплатно и бессрочно — Настройки → Premium.»

(Емодзі в push — лише якщо дозволяє правило дизайну сповіщень; інакше без нього.)

## 4. Чекліст дня запуску (Claude)
1. Покупки перевірено в Sandbox/TestFlight (`docs/ops/iap.md`).
2. `LAUNCH.subscriptions = true` і `LAUNCH.docsVersion` = дата дня (розділи 1–2 вже в `about.js` 7 мовами) (вона ж покриє зміни Політики 2026-12-06: розділ «Якщо ви в Латинській Америці», Brevo в обробниках), `ropa.md`/`processors.md` (Apple — продавець).
3. `PREMIUM.enabled` вмикається тим самим перемикачем; рядок «Тариф» у налаштуваннях уже є; `scripts/bump.sh`, перезняти `node scripts/appstore-screens.mjs` за потреби.
4. Push першим учням (розділ 3).
5. Платний Gemini → `LAUNCH.geminiPaid = true` (знову підняти `docsVersion`, якщо підписки ввімкнено раніше). Реєстрація відкрита (`#/admin` → «Модерація») — лише після платного Gemini й пошти з DPA.
