// Premium (етап 7, T10) — КАРКАС (власник 2026-11-29: «ціни й усе, що треба, додамо потім»).
// Ціни не зашиваються: їх віддає App Store (StoreKit) мовою й валютою учня. Покупка — лише через App Store (In-App Purchase).
// Готово (2026-11-30): нативний модуль StoreKit 2 (native/ios/App/App/SpeakavoPurchases.swift), функція iap — перевірка підпису Apple
// й сповіщення App Store → subscriptions / ai_extra (міграція 0060), ліміти за рівнем (_shared/config.ts). Опис — docs/ops/iap.md.
// Лишилось: власник — продукти в App Store Connect з цими id, URL сповіщень; потім LAUNCH.subscriptions = true (js/config.js) — Умови з підпискою вже готові.
import { getSupa, user, onAuth } from './supa.js';
import { loc } from './i18n.js';
import { ai } from './ai.js';
import { LAUNCH } from './config.js';

export const PREMIUM = {
  enabled: LAUNCH.subscriptions, // перемикач — js/config.js; доки false — сторінку бачать лише адміністратори (перевірка вигляду)
  // рівні (власник 2026-11-30: «не треба переставляти — давай лімітами показувати»): можливості однакові, різниця — «сили вчителя»;
  // power — частка сил відносно Max (шкала без цифр: 30 / 120 / 300 хв → 1 / 4 / 10 поділок)
  tiers: [
    { id: 'plus', name: 'Plus', tag: 'Для старту', power: 1 },
    { id: 'premium', name: 'Premium', tag: 'Щоденна практика', power: 4, popular: true },
    { id: 'max', name: 'Max', tag: 'Найбільше розмов', power: 10 },
  ],
  // Plus — лише помісячно (2026-11-30, власник: «як вважаєш краще»): річна вигода тягне до Premium, а не закріплює на найменшому рівні
  products: ['plus', 'premium', 'max'].flatMap(t => [
    { id: `com.speakavo.app.${t}.monthly`, tier: t, period: 'month' },
    ...(t === 'plus' ? [] : [{ id: `com.speakavo.app.${t}.yearly`, tier: t, period: 'year' }]),
  ]),
  // разова покупка: +30 хв живої розмови до кінця поточного місяця (сервер: EXTRA_PRODUCTS у _shared/config.ts)
  voice30: 'com.speakavo.app.voice30',
  manageUrl: 'https://apps.apple.com/account/subscriptions',
};

export const isNative = () => !!window.Capacitor?.isNativePlatform?.();
/** Нативний модуль покупок (StoreKit); без нього (сайт) покупка недоступна */
const iap = () => window.Capacitor?.Plugins?.SpeakavoPurchases || null;
export const canBuy = () => PREMIUM.enabled && isNative() && !!iap();

/** Ціни з App Store: { [productId]: { price: '€9,99', trial: '7 днів' | null } }; порожньо, якщо модуля немає */
export async function storePrices() {
  const p = iap();
  if (!p) return {};
  try {
    const r = await p.getProducts({ ids: [...PREMIUM.products.map(x => x.id), PREMIUM.voice30] });   // + «+30 хв» (разова)
    return Object.fromEntries((r?.products || []).map(x => [x.id, { price: x.displayPrice, trial: x.trial || null, trialDays: x.trialDays || 0 }]));
  } catch { return {}; }
}

// Відповіді сервера, після яких транзакцію можна завершити: сервер її ніколи не прийме (чужа, не наш застосунок, підробка)
const FINAL = new Set(['bad_jws', 'bad_bundle', 'bad_environment', 'unknown_product', 'other_account', 'bad_tx', 'no_user', 'bad_request']);
/** Підписана транзакція з пристрою → сервер (iap verify перевіряє підпис Apple і записує рівень). Завершити в StoreKit — лише коли
 *  сервер прийняв або остаточно відхилив; збій мережі — лишається незавершеною, StoreKit віддасть її знову. true — прийнято */
async function deliver(t) {
  const p = iap();
  if (!p || !t?.jws || !user()) return false;
  const finish = () => (t.transactionId ? p.finish({ transactionId: String(t.transactionId) }).catch(() => {}) : null);
  try {
    await ai('iap', 'verify', { jws: t.jws }, { noConsent: true });   // покупка — не AI: згода на AI не потрібна
    planCache = null; tierCache = null; window.dispatchEvent(new Event('me:tier'));   // збереження прогресу — знову (js/freeze.js)
    await finish();
    return true;
  } catch (e) {
    if (FINAL.has(e?.code)) await finish();
    return false;
  }
}
/** Незавершені транзакції (покупка без мережі, «Запитати дозвіл», продовження) — на сервер */
async function flushPending() {
  const p = iap();
  if (!p || !user()) return 0;
  let n = 0;
  try { for (const t of (await p.pending())?.transactions || []) if (await deliver(t)) n++; } catch { /* наступного разу */ }
  return n;
}
let listening = false;
/** Слухач StoreKit (продовження, покупка на іншому пристрої, повернення) і доставка незавершених; викликається при завантаженні модуля й після входу */
export function initPurchases() {
  const p = iap();
  if (!p || !isNative()) return;
  if (!listening) {
    listening = true;
    try { p.addListener('transaction', (t) => { deliver(t); }); } catch { listening = false; }
  }
  flushPending();
}

/** «Керувати підпискою»: системне вікно iOS поверх застосунку (StoreKit); без нього (старіша збірка, сайт) — сторінка підписок App Store */
export async function manageSubscriptions() {
  const p = iap();
  if (p) { try { await p.manage(); return; } catch { /* метод відсутній у збірці — посилання нижче */ } }
  window.open(PREMIUM.manageUrl, '_blank', 'noopener');
}

/** Купити: StoreKit → підписана транзакція → сервер перевіряє й записує subscriptions.
 *  Повертає 'done' (сервер прийняв), 'cancelled' (учень закрив вікно Apple — без повідомлення) або 'pending'
 *  («Запитати дозвіл» / підтвердження банку — покупка прийде подією transaction після дозволу). Збій — виняток */
export async function buy(productId) {
  const p = iap();
  if (!p) throw new Error('unavailable');
  if (!user()) throw new Error('need_login');
  let r;
  try { r = await p.purchase({ id: productId, appAccountToken: user().id }); }
  catch (e) { if (e?.code === 'cancelled') return 'cancelled'; throw e; }
  if (r?.pending) return 'pending';
  if (!r?.jws) throw new Error('no_transaction');
  if (!(await deliver(r))) throw new Error('not_verified');
  return 'done';
}

/** Відновити покупки (Apple 3.1.1 — обов'язкова кнопка): AppStore.sync → чинні підписки → сервер.
 *  Повертає кількість покупок, які сервер прийняв (0 — відновлювати нічого; службовий чи пробний доступ не рахується);
 *  null — учень закрив вікно Apple ID (без повідомлення) */
export async function restore() {
  const p = iap();
  if (!p) throw new Error('unavailable');
  let r;
  try { r = await p.restore(); }
  catch (e) { if (e?.code === 'cancelled') return null; throw e; }
  let n = 0;
  for (const t of r?.transactions || []) if (await deliver(t)) n++;
  n += await flushPending();
  return n;
}

let planCache = null;
let tierCache = null;
onAuth(() => { planCache = null; tierCache = null; initPurchases(); });   // інший акаунт — план питаємо заново; незавершені покупки — на сервер
/** Рівень учня: 'free' | 'trial' | 'plus' | 'premium' | 'max' (SQL my_tier, міграція 0060; пожиттєвий — не нижче premium) */
export async function myTier({ force = false } = {}) {
  if (!user()) return 'free';
  if (tierCache && !force) return tierCache;
  try {
    const { data, error } = await (await getSupa()).rpc('my_tier');
    if (error) throw error;
    tierCache = ['trial', 'plus', 'premium', 'max'].includes(data) ? data : 'free';
  } catch { tierCache = tierCache || 'free'; }
  return tierCache;
}
/** План учня з сервера: 'premium' | 'free' (без входу — 'free') */
export async function myPlan({ force = false } = {}) {
  if (!user()) return 'free';
  if (planCache && !force) return planCache;
  try {
    const { data, error } = await (await getSupa()).rpc('my_plan');
    if (error) throw error;
    planCache = data === 'premium' ? 'premium' : 'free';
  } catch { planCache = planCache || 'free'; }
  return planCache;
}

/** Пробний тиждень закінчується (≤ 2 доби до expires_at, власник 2026-12-14): дата кінця або null. Кеш 10 хв — дзвіночок питає щохвилини */
let trialCache = null;
export async function trialEnding() {
  if (!user()) return null;
  if (!trialCache || Date.now() - trialCache.at > 600e3) {
    const sub = await mySubscription().catch(() => null);
    trialCache = { at: Date.now(), sub };
  }
  const s = trialCache.sub;
  if (!s?.trial || !['active', 'grace'].includes(s.status) || !s.expires_at) return null;
  const end = new Date(s.expires_at), left = end - Date.now();
  return left > 0 && left <= 48 * 3600e3 ? end : null;
}
/** Рядок для дзвіночка й головної: «Пробний тиждень закінчується 16 грудня» */
export const trialEndLabel = (end) => `Пробний тиждень закінчується ${end.toLocaleDateString(loc(), { day: 'numeric', month: 'long' })}`;
export const TRIAL_END_SUB = 'Далі підписка продовжиться автоматично. Змінити тариф чи скасувати — тут';

/** Дата закінчення поточного періоду (для «Premium активний до …»); lifetime — пожиттєвий Premium перших учнів, trial — пробний період */
export async function mySubscription() {
  if (!user()) return null;
  const { data } = await (await getSupa()).from('subscriptions').select('product_id,status,expires_at,lifetime,trial').maybeSingle();
  return data || null;
}

/** Рівень з продукту (як на сервері, _shared/config.ts planOfProduct): founder_lifetime, internal_premium → premium */
export function tierOf(productId) {
  const p = String(productId || '');
  return /\.max(\.|$)/.test(p) ? 'max' : /\.plus(\.|$)/.test(p) ? 'plus' : 'premium';
}

// покупки, що чекають на сервер (без мережі, продовження) — щойно модуль завантажено
setTimeout(initPurchases, 0);
