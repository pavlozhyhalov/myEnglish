// Версія збірки: той самий рядок у sw.js (назва кешу) і в ?v= у index.html.
// Піднімати скриптом scripts/bump.sh після будь-якої зміни фронтенду.
// Перемикачі дня запуску (2026-12-09; порядок — docs/owner/appstore-submit.pdf, docs/legal/subscription-launch-draft.md). subscriptions — покупки App Store і розділ «Підписка й ціна» в Умовах і Політиці;
// geminiPaid — платний ключ Gemini (Політика без застереження про безкоштовний тариф). Будь-який перемикач → docsVersion = дата ввімкнення
// (нова редакція документів, усі учні один раз підтверджують її); увімкнули другий пізніше — дату docsVersion знову підняти.
export const LAUNCH = { subscriptions: true, geminiPaid: true, docsVersion: '2026-12-14' };

// Версія застосунку для людей — та сама, що MARKETING_VERSION у native/ios (перевіряє .github/workflows/checks.yml)
export const APP_VERSION = '1.0.1';

// Сторінка застосунку в App Store (випущено 2026-12-17): сайт веде туди, доки реєстрація на сайті закрита
export const APP_STORE_URL = 'https://apps.apple.com/app/id6846474987';

export const BUILD = '20261218234515';

// Supabase (окремий проєкт myEnglish — внутрішня назва). Publishable-ключ публічний за задумом:
// доступ до даних обмежує RLS (кожен бачить лише свої рядки); AI — будь-якому користувачу, що увійшов, з денними лімітами на кожного.
export const SUPABASE_URL = 'https://uxqdklwnxdtyifksphoz.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_whFEQwtTif6542v-nDGEdg_nPPEqbpc';
export const FUNCTIONS_URL = `${SUPABASE_URL}/functions/v1`;

// Моделі Gemini часто оновлюються — ID лише тут і в supabase/functions/_shared/config.ts
export const MODELS = {
  live: 'gemini-3.8-live',
  liveFallbacks: ['gemini-3.1-flash-live-preview', 'gemini-2.5-flash-native-audio-latest'],
};
export const LIVE_WS_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained';

// Голоси Gemini Live (prebuilt)
export const LIVE_VOICES = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Aoede', 'Leda', 'Orus', 'Zephyr'];

export const LIMITS = {
  textCallsPerDay: 150,
  voiceMinutesPerDay: 45,
  sessionResumeMs: 9 * 60 * 1000,   // перепідключення Live приблизно кожні 10 хв
  chatRetentionDays: 30,
};

export const DEFAULTS = {
  theme: 'auto',
  dailyGoal: 20,
  newPerDay: 15,
  accent: 'US',
  rate: 1,
  voice: 'Puck',
  tutorName: 'Alex',
  tutorTone: 'friendly but demanding',
  explainLang: 'uk',          // uk | en | mix
  strictness: 'important',    // important | all
  shareNews: true,           // новини друзям у групах: серія днів, іспит рівня, рекорди (міграція 0034)
  voicePause: 'auto',         // auto (A0–B1 — довга, вище — звичайна) | short | normal | long — скільки голосовий вчитель чекає, поки учень договорить
  quickbar: ['home', 'today', 'tutor', 'cards', 'progress'],   // 2026-11-08: «Мій день» замість «Граматики» (граматика — у меню)
  level: 'B1',
  retention: 0.9,
  ttsEngine: 'gemini',        // 2026-11-16: Gemini — основна озвучка; браузер — запасна (офлайн, після ліміту)
  autoSpeak: true,
  pinDrawer: true,
  voiceSubs: true,
  workFocus: false,          // професійний (виробничий) контекст у вчителя — за вибором
  autoKnown: true,           // слова, ужиті правильно у 2+ розмовах, — «вивчено» автоматично (js/usage.js)
  autoWords: true,           // нові слова з підсумку розмови — у картки автоматично (до 5 за розмову, 10 на день)
};

