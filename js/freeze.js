// Безкоштовний рівень — прогрес не зберігається (власник 2026-12-08: «зберігся на пробному, а потім не зберігається без према;
// купив прем — все продовжується»). Рівень учня (SQL my_tier) → js/store.js setFrozen: заняття працюють, але зміни живуть до
// перезапуску; що збережено раніше — лишається. Плашка «Прогрес не зберігається · Premium» над нижньою панеллю (стиль плашки гостя).
// Сервер теж відкидає записи (міграція 0063) і не дає AI (код premium). Покупка (js/premium.js) шле подію me:tier → перевірка заново.
import * as store from './store.js';
import { user, onAuth, getSupa } from './supa.js';
import { h, ic } from './ui/dom.js';

const KEY = 'me:tier';
const HIDE = new Set(['premium', 'auth', 'about', 'support']);
let curRoute = null, bar = null, seq = 0;
let tier = null;   // останній відомий рівень учня ('free' | 'trial' | 'plus' | 'premium' | 'max'); null — невідомо / гість

/** Назви рівнів для показу (бокове меню, налаштування, екран Premium) */
export const TIER_NAME = { free: 'Безкоштовно', trial: 'Пробний', plus: 'Plus', premium: 'Premium', max: 'Max' };
/** Поточний рівень учня (null — гість або ще невідомо) */
export const tierNow = () => (user() ? tier : null);
/** Функції лише для Premium і Max (власник 2026-12-09: Plus — без місячного звіту й PDF, AI-аналізу й іспиту рівня).
 *  Пробний — як Premium. Гість (приклад учня) і невідомий рівень — не замикаємо. */
export const hasPremiumFeature = () => { const t = tierNow(); return !t || t === 'premium' || t === 'max' || t === 'trial'; };
function setTier(t) {
  if (t === tier) return;
  tier = t;
  window.dispatchEvent(new Event('me:tier-changed'));
}

function cached() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }

function paint() {
  const show = !!user() && store.frozenActive() && curRoute && !HIDE.has(curRoute.name);
  if (!show) { if (bar) { bar.remove(); bar = null; document.body.classList.remove('gg-reader'); } return; }
  if (!bar) {
    bar = h('div.gg-bar.fz-bar', { role: 'group', 'aria-label': 'Прогрес не зберігається' },
      h('span.gg-bar-ic', ic('warning-circle', { size: 16 })), h('span.gg-bar-t', 'Прогрес не зберігається'),
      h('a.gg-bar-cta', { href: '#/premium' }, 'Premium'));
    document.body.append(bar);
  }
  document.body.classList.add('gg-reader');
}

/** Рівень з сервера → режим збереження. Збій мережі — лишається останній відомий рівень (не заморожуємо Premium через збій) */
export async function refreshTier() {
  const my = ++seq;
  const u = user();
  if (!u) { setTier(null); await store.setFrozen(false); paint(); return; }
  const c = cached();
  if (c && c.u === u.id) { setTier(c.t); await store.setFrozen(c.t === 'free'); }
  paint();
  try {
    const { data, error } = await (await getSupa()).rpc('my_tier');
    if (error) throw error;
    if (my !== seq) return;
    const t = ['free', 'trial', 'plus', 'premium', 'max'].includes(data) ? data : 'free';
    try { localStorage.setItem(KEY, JSON.stringify({ u: u.id, t })); } catch { /* приватний режим */ }
    setTier(t);
    await store.setFrozen(t === 'free');
  } catch (e) { console.warn('tier', e); }
  paint();
}

/** Підключення (js/app.js) — до першої синхронізації: рівень з кешу застосовується одразу */
export function initFreeze(onRoute) {
  onRoute((r) => { curRoute = r; paint(); });
  onAuth(() => refreshTier());
  window.addEventListener('me:tier', () => refreshTier());
  // підписка могла закінчитись чи поновитись, поки застосунок був у фоні — перевірка не частіше ніж раз на годину
  let at = Date.now();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - at > 3600e3) { at = Date.now(); refreshTier(); } });
  // плашка видна постійно — окремий тост на перший запис не потрібен (перекривав би плашку)
  store.on((t) => { if (t === 'frozen') paint(); });
}
/** Рівень з кешу пристрою — синхронно до входу (щоб перша синхронізація не відправила зайвого) */
export function applyCachedTier() {
  const c = cached();
  if (c?.u && c.t === 'free') store.setFrozen(true);
}
