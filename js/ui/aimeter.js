// Шкала «Сили вчителя» (власник 2026-11-30: «шкала використання токенів денних для вчителя, без цифр, просто шкала —
// так бачитимуть, чи треба докупити і на скільки вистачає; у пробному періоді — що з Premium ліміти вищі»).
// Сервер (tutor → usage) віддає лише частки 0–1 (день і місяць), без лімітів і цифр; учень бачить смужку й слова.
import { h, ic } from './dom.js';
import { ai } from '../ai.js';
import { user } from '../supa.js';

let cache = null, cacheAt = 0;
/** Частки використання { day, month } (кеш 60 с; після розмови — force) */
export async function aiUsage({ force = false } = {}) {
  if (!user()) return null;
  if (cache && !force && Date.now() - cacheAt < 60_000) return cache;
  try {
    // без даних учня — без запиту згоди на AI (інакше відкриття сторінки вчителя питало б згоду)
    const r = await ai('tutor', 'usage', {}, { noConsent: true });
    if (r?.meter) { cache = r.meter; cacheAt = Date.now(); }
  } catch { /* офлайн — без шкали */ }
  return cache;
}

/** Скільки сил лишилось цього місяця (0–1); денний запобіжник вичерпано — «до завтра» (власник 2026-11-30: «лінійка не денна, а місячна — підписка на місяць») */
function left(m) {
  return { v: 1 - (m.month || 0), dayOut: (m.day || 0) >= 1 };
}
function words(v, dayOut) {
  if (v <= 0.02) return ['Вчитель відпочиває', 'Сили повернуться на початку місяця'];
  if (dayOut) return ['Вчитель відпочиває', 'Сили повернуться завтра'];
  if (v <= 0.25) return ['Сили закінчуються', 'Цього місяця вистачить ненадовго'];
  if (v <= 0.6) return ['Сил ще вистачить', 'На кілька розмов цього місяця'];
  return ['Вчитель повний сил', 'Цього місяця — з запасом'];
}

/** Плитка зі шкалою. plan: 'free' | 'trial' | 'premium'; premiumOn — чи продається Premium (js/premium.js PREMIUM.enabled) */
export function aiMeter({ plan = 'free', premiumOn = false } = {}) {
  const fill = h('i');
  const bar = h('span.am-bar', { role: 'img' }, fill);
  const title = h('span.tx-l'), sub = h('span.tx-s');
  const more = h('a.am-more', { href: '#/premium', hidden: true });
  const el = h('section.am', { hidden: true },
    h('div.am-row', h('span.tx-sq', ic('lightning', { size: 18 })), h('span.tx-body', title, sub)), bar, more);
  const paint = (m) => {
    if (!m) return;
    // безкоштовний рівень — AI немає (власник 2026-12-08): замість шкали — «з Premium»
    if (m.locked) {
      title.textContent = 'AI-вчитель — з Premium'; sub.textContent = 'Розмови, перевірка й аналіз — у підписці';
      fill.style.width = '0%'; el.dataset.level = 'low'; bar.setAttribute('aria-label', `${title.textContent}. ${sub.textContent}`);
      more.hidden = !premiumOn; more.textContent = 'Про Premium'; el.hidden = false;
      return;
    }
    const { v, dayOut } = left(m);
    const [t, s] = words(v, dayOut);
    title.textContent = t; sub.textContent = s;
    fill.style.width = `${Math.round(Math.max(0.03, v) * 100)}%`;
    el.dataset.level = v <= 0.25 ? 'low' : v <= 0.6 ? 'mid' : 'high';
    bar.setAttribute('aria-label', `${t}. ${s}`);
    // пробний період — завжди підказка, що в Premium сил більше; безкоштовний — коли сили закінчуються
    const offer = premiumOn && plan !== 'premium' && (plan === 'trial' || v <= 0.25);
    // з підпискою — завжди посилання на тарифи (власник 2026-12-11: «щоб не шукати по всьому сайту»)
    more.hidden = !premiumOn;
    more.textContent = !offer ? 'Тариф і сили вчителя' : plan === 'trial' ? 'Це пробний період — у Premium у вчителя значно більше сил' : 'Більше сил у вчителя — з Premium';
    el.hidden = false;
  };
  aiUsage().then(paint);
  el.refresh = () => aiUsage({ force: true }).then(paint);
  return el;
}
