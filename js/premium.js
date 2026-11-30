// Premium (етап 7, T10) — КАРКАС (власник 2026-11-29: «ціни й усе, що треба, додамо потім»).
// Ціни не зашиваються: їх віддає App Store (StoreKit) мовою й валютою учня. Покупка — лише через App Store (In-App Purchase).
// Що лишилось до запуску (docs/decisions/launch-legal.md, «Premium — каркас»):
//   1) власник: ціни й періоди, продукти в App Store Connect з цими id; 2) нативний модуль покупок (StoreKit 2) у native/ios;
//   3) функція перевірки покупок (App Store Server API) → таблиця subscriptions (міграція 0056); 4) ліміти AI за планом (_shared/config.ts);
//   5) Умови: розділ про підписку; 6) PREMIUM.enabled = true.
import { getSupa, user, onAuth } from './supa.js';

export const PREMIUM = {
  enabled: false,           // доки false — сторінку бачать лише адміністратори (перевірка вигляду)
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
  manageUrl: 'https://apps.apple.com/account/subscriptions',
};

export const isNative = () => !!window.Capacitor?.isNativePlatform?.();
/** Нативний модуль покупок (StoreKit). Ще не підключено — до того покупка недоступна, сторінка показує «Скоро». */
const iap = () => window.Capacitor?.Plugins?.SpeakavoPurchases || null;
export const canBuy = () => PREMIUM.enabled && isNative() && !!iap();

/** Ціни з App Store: { [productId]: { price: '€9,99', trial: '7 днів' | null } }; порожньо, якщо модуля немає */
export async function storePrices() {
  const p = iap();
  if (!p) return {};
  try {
    const r = await p.getProducts({ ids: PREMIUM.products.map(x => x.id) });
    return Object.fromEntries((r?.products || []).map(x => [x.id, { price: x.displayPrice, trial: x.trial || null }]));
  } catch { return {}; }
}

/** Купити: StoreKit → підписана транзакція → сервер перевіряє й записує subscriptions. Повертає true, якщо Premium активний */
export async function buy(productId) {
  const p = iap();
  if (!p) throw new Error('unavailable');
  await p.purchase({ id: productId, appAccountToken: user()?.id });
  return (await myPlan({ force: true })) === 'premium';
}

/** Відновити покупки (Apple 3.1.1 — обов'язкова кнопка) */
export async function restore() {
  const p = iap();
  if (!p) throw new Error('unavailable');
  await p.restore();
  return (await myPlan({ force: true })) === 'premium';
}

let planCache = null;
onAuth(() => { planCache = null; });   // інший акаунт у тій самій вкладці — план питаємо заново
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

/** Дата закінчення поточного періоду (для «Premium активний до …») */
export async function mySubscription() {
  if (!user()) return null;
  const { data } = await (await getSupa()).from('subscriptions').select('product_id,status,expires_at').maybeSingle();
  return data || null;
}

/** Рівень з продукту (як на сервері, _shared/config.ts planOfProduct): founder_lifetime, internal_premium → premium */
export function tierOf(productId) {
  const p = String(productId || '');
  return /\.max(\.|$)/.test(p) ? 'max' : /\.plus(\.|$)/.test(p) ? 'plus' : 'premium';
}
