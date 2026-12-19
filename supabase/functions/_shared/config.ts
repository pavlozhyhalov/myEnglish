// ID моделей Gemini — дзеркало js/config.js. Можна перевизначити секретами.
const env = (k: string) => Deno.env.get(k) || '';
const list = (...xs: string[]) => [...new Set(xs.filter(Boolean))];

// БЕЗКОШТОВНИЙ ТАРИФ (замір 2026-11-01): у кожної моделі свій ліміт. Сильні flash (3.5, 3.6, 3-flash-preview, flash-latest) —
// лише 20 запитів на день кожна; lite-моделі — значно більше; Pro/Omni — недоступні; 3.7/3.8-flash зависають; 2.5-* зникли.
// Тому навантаження розподілене: рідкісні важливі оцінки — найточніша модель першою; чат — інша сильна модель;
// масові дії (кожна репліка в голосі, слова, переклад, службові дані) — lite. Вичерпана модель пропускається до скидання ліміту (gemini.ts).
//
// 10 КОРИСТУВАЧІВ (2026-11-13, власник: «щоб Gemini вистачало на 10 людей»). Сильних викликів на всіх ~60–80 на день, тож:
// — чат і генерація вправ/діалогів/місій — lite першими (щоденний автотест: 3.5-flash-lite ловить помилки не гірше, recall 0,87 проти 0,78),
//   сильні — лише запасні; різні дії починають з різних lite-моделей, щоб денні ліміти витрачались рівномірно;
// — сильні першими лише для найважливіших оцінок (PRO, SMART), і кожен користувач має денну частку LIMITS.strongCalls (charge_strong, міграція 0019);
//   понад частку — ті самі дії на lite (liteOnly), без відмови.
const LITE = ['gemini-flash-lite-latest', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-flash-lite-preview'];
const STRONG = ['gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3-flash-preview', 'gemini-flash-latest'];
/** Генерація (вправи, діалоги, місії, історії, тижнева порада, вимова) — lite, починаючи з 3.1 */
export const TEXT_MODELS = list(env('GEMINI_TEXT_MODEL'), 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite-preview', 'gemini-flash-lite-latest', ...STRONG);
/** Чат із вчителем (стрімінг) — найкраща lite першою, далі інші lite, сильні — запасні */
export const CHAT_MODELS = list(env('GEMINI_CHAT_MODEL'), 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.1-flash-lite-preview', ...STRONG);
/** Лише lite з переліку (понад денну частку сильних викликів) */
export const liteOnly = (models: string[]) => { const l = models.filter(m => m.includes('lite')); return l.length ? l : LITE; };
/** Перевірка текстів і щоденник */
export const SMART_MODELS = list(env('GEMINI_SMART_MODEL'), 'gemini-3-flash-preview', 'gemini-3.6-flash', 'gemini-3.5-flash', ...LITE, 'gemini-flash-latest');
/** Найважливіші оцінки (підсумок розмови з рівнем, глибокий аналіз, письмо тесту рівня): найточніша безкоштовна (9/9 помилок у замірі) з глибокими роздумами */
export const PRO_MODELS = list(env('GEMINI_PRO_MODEL'), ...SMART_MODELS);
/** Масові короткі дії: перевірка кожної репліки в голосі, транскрипція, переклад слова/тексту, підказки, перевірка перекладу */
export const LIGHT_MODELS = list(env('GEMINI_LIGHT_MODEL'), ...LITE, 'gemini-3-flash-preview', 'gemini-3.5-flash', 'gemini-3.6-flash');
/** Службові виклики після відповіді (варіанти відповіді, слова, пам'ять), нагадування — без «роздумів» */
export const FAST_MODELS = list(env('GEMINI_FAST_MODEL'), 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.1-flash-lite', 'gemini-3.1-flash-lite-preview');
/** TUTOR_META=off вимикає додаткову подію meta в чаті (економія квоти) */
export const META_ENABLED = env('TUTOR_META').toLowerCase() !== 'off';
export const TTS_MODELS = list(env('GEMINI_TTS_MODEL'), 'gemini-3.8-flash-tts', 'gemini-2.5-flash-preview-tts');
export const LIVE_MODELS = list(env('GEMINI_LIVE_MODEL'), 'gemini-3.8-live', 'gemini-3.1-flash-live-preview', 'gemini-2.5-flash-native-audio-latest');

export const LIMITS = {
  // на одного користувача за день (2026-11-13, розрахунок на 10 людей; найбільше в найактивнішого за 2 тижні: 91 текстовий виклик, 38 хв голосу, 17 озвучень, 5 токенів)
  textCalls: Number(env('LIMIT_TEXT_CALLS')) || 150,
  voiceSeconds: (Number(env('LIMIT_VOICE_MINUTES')) || 45) * 60,
  ttsCalls: Number(env('LIMIT_TTS_CALLS')) || 60,
  liveTokens: Number(env('LIMIT_LIVE_TOKENS')) || 30,   // попереднє з'єднання голосу бере токен і на відкриття панелі
  strongCalls: Number(env('LIMIT_STRONG_CALLS')) || 8,  // частка сильних моделей: ~8 × 10 людей ≈ 80 — денний запас трьох-чотирьох сильних моделей
  // МІСЯЧНИЙ БЮДЖЕТ НА ЛЮДИНУ (2026-11-28, власник: «ліміти з платних токенів — можна юзати безперервно»; міграція 0042):
  // вартість за фактичними токенами (текст, озвучення) + голос за часом; понад бюджет — AI до 1-го числа недоступний (крім підсумку розмови).
  // Типовий учень ≈ $4–5 на місяць (docs/ops/gemini-cost.md). Адміністратори (ALLOWED_USERS) — без місячного бюджету.
  // Premium (власник 2026-11-30: «Давай пробувати» — цінова політика ред. 2): до 120 хв живої розмови на місяць однаково для всіх;
  // бюджет $5,5 = 120 хв × ≈$0,033 + текстовий AI. Нові назви секретів — щоб старі (8 $ / 300 хв) не перекривали рішення.
  monthUsd: Number(env('PREMIUM_MONTH_USD')) || 5.5,
  voiceMonthMinutes: Number(env('PREMIUM_VOICE_MONTH_MINUTES')) || 120,
  // голос: токен Live відкриває сесії 15 хв; за день сервер видає токенів не більше ніж на 3× денного ліміту голосу + 30 хв (клієнт не може це обійти)
  liveTokenMinutes: 15,
  liveIssueFactor: 3,
  // запити не про англійську: перші OFFTOPIC_SOFT за день — вчитель коротко повертає до уроку; далі — відповідь не довша за кілька речень
  offtopicSoft: 3,
};
/** Рівні (власник 2026-11-30: «не треба переставляти — давай лімітами показувати»): можливості однакові в усіх платних рівнях,
 *  різниця — лише місячні «сили вчителя» (жива розмова + текстовий AI; однаково для всіх країн). Перші учні й службові акаунти — premium.
 *  Безкоштовно: курс без AI і без збереження прогресу (що збережено в пробному — лишається), без живої розмови. */
export type Plan = 'free' | 'trial' | 'plus' | 'premium' | 'max';
export const PLANS: Record<Plan, { monthUsd: number; voiceMonthMinutes: number; textCalls?: number; ttsCalls?: number; liveTokens?: number }> = {
  // безкоштовно — без AI зовсім (власник 2026-12-08: «AI нуль»; checkMonth відмовляє кодом premium); прогрес не зберігається (міграція 0063)
  free: { monthUsd: 0, voiceMonthMinutes: 0, textCalls: 0, ttsCalls: 0, liveTokens: 0 },
  // пробні 7 днів (вступна пропозиція App Store; власник 2026-11-30: «ліміти ШІ на пробний період дуже низькі»):
  // ≈5 хв живої розмови за пробний тиждень і 5 AI-дій на день
  trial: { monthUsd: Number(env('TRIAL_MONTH_USD')) || 0.25, voiceMonthMinutes: Number(env('TRIAL_VOICE_MINUTES')) || 5, textCalls: 5, ttsCalls: 10, liveTokens: 4 },
  plus: { monthUsd: Number(env('PLUS_MONTH_USD')) || 1.6, voiceMonthMinutes: Number(env('PLUS_VOICE_MONTH_MINUTES')) || 30 },
  premium: { monthUsd: Number(env('PREMIUM_MONTH_USD')) || 5.5, voiceMonthMinutes: Number(env('PREMIUM_VOICE_MONTH_MINUTES')) || 120 },
  max: { monthUsd: Number(env('MAX_MONTH_USD')) || 11, voiceMonthMinutes: Number(env('MAX_VOICE_MONTH_MINUTES')) || 300 },
};
/** Продукт App Store / службовий → рівень */
export function planOfProduct(productId: string): Plan {
  const p = String(productId || '');
  if (/\.max(\.|$)/.test(p)) return 'max';
  if (/\.plus(\.|$)/.test(p)) return 'plus';
  return 'premium';   // premium.*, founder_lifetime, internal_premium
}
/** Рядок subscriptions → рівень (дзеркало SQL my_tier, міграція 0060). Пожиттєвий (lifetime) — не нижче Premium;
 *  пробний період (trial) — 'trial', крім пожиттєвих (у них Premium); Max у пробному — теж 'trial' (сили пробного однакові). */
export type SubRow = { product_id: string; status: string; expires_at: string | null; lifetime?: boolean | null; trial?: boolean | null };
export function planOfRow(row: SubRow | null | undefined, now = Date.now()): Plan {
  if (!row) return 'free';
  const active = ['active', 'grace'].includes(row.status) && (!row.expires_at || Date.parse(row.expires_at) > now);
  const store = String(row.product_id || '').startsWith('com.speakavo.app.');
  if (active && store) {
    const tier = planOfProduct(row.product_id);
    if (tier === 'max' && !row.trial) return 'max';
    if (row.lifetime) return 'premium';
    if (row.trial) return 'trial';
    return tier;
  }
  if (active) return 'premium';   // founder_lifetime, internal_premium
  return row.lifetime ? 'premium' : 'free';
}
/** Тиждень Premium від друга (міграція 0073, bonus_premium): піднімає free / trial / plus до premium, вищий рівень не чіпає */
export function withBonus(plan: Plan, bonusUntil: string | null | undefined, now = Date.now()): Plan {
  return bonusUntil && Date.parse(bonusUntil) > now && (plan === 'free' || plan === 'trial' || plan === 'plus') ? 'premium' : plan;
}
/** Разові покупки: хвилини живої розмови до кінця місяця покупки */
export const EXTRA_PRODUCTS: Record<string, number> = { 'com.speakavo.app.voice30': 30 };
/** Підписки App Store (одна група: Max > Premium > Plus; Plus — лише помісячно) */
export const SUB_PRODUCTS = ['com.speakavo.app.plus.monthly', 'com.speakavo.app.premium.monthly', 'com.speakavo.app.premium.yearly', 'com.speakavo.app.max.monthly', 'com.speakavo.app.max.yearly'];
export const BUNDLE_ID = 'com.speakavo.app';
export const LIVE_VOICES = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Aoede', 'Leda', 'Orus', 'Zephyr'];
