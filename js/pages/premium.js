// #/premium — екран перед покупкою підписки (T10; Apple 3.1.2): що входить, план і ціна з App Store, автопродовження,
// як скасувати, Умови й Політика, «Відновити покупки». КАРКАС — ціни й покупка з'являться разом з модулем StoreKit (js/premium.js).
// Учень не бачить цифр лімітів AI (рішення власника) — лише що входить.
import { h } from '../ui/dom.js';
import { setTitle } from '../ui/shell.js';
import { txGroup, txRow, txRows, txPrimary, txResult, txLogin, tx } from '../ui/tiles.js';
import { toast } from '../ui/toast.js';
import { user } from '../supa.js';
import { loc, t } from '../i18n.js';
import { PREMIUM, canBuy, isNative, storePrices, buy, restore, myPlan, mySubscription } from '../premium.js';
import { checkAdmin } from './admin.js';

const PERIOD = { month: 'Щомісяця', year: 'Щороку' };

const FEATURES = [
  ['microphone', 'Голосові розмови з вчителем', 'Довші й частіші, з виправленнями наживо'],
  ['chat-circle-dots', 'Чат і підсумки розмов', 'Оцінка рівня з поясненням'],
  ['chart-line-up', 'AI-аналіз прогресу', 'План занять на 14 днів'],
  ['pencil-line', 'Перевірка письма', 'Детальні виправлення й поради'],
];

export default function premium(view) {
  setTitle('Premium');
  let alive = true;
  const done = () => { alive = false; };
  if (!user()) { view.replaceChildren(h('div.stack-lg', txLogin('Premium — після входу'))); return done; }
  view.replaceChildren(h('p.small.dim', 'Завантаження…'));

  (async () => {
    // доки Premium не запущено — сторінку бачать лише адміністратори
    if (!PREMIUM.enabled && !(await checkAdmin().catch(() => false))) {
      if (alive) view.replaceChildren(h('div.stack-lg', txResult({ icon: 'hourglass', title: 'Premium скоро', sub: 'Увесь курс доступний безкоштовно' })));
      return;
    }
    const [plan, prices] = await Promise.all([myPlan({ force: true }), storePrices()]);
    if (!alive) return;
    if (plan === 'premium') return paintActive(await mySubscription());
    paintOffer(prices);
  })();

  function paintActive(sub) {
    const until = sub?.expires_at ? new Date(sub.expires_at).toLocaleDateString(loc(), { day: 'numeric', month: 'long', year: 'numeric' }) : null;
    // перші учні (до запуску платних планів) — пожиттєвий Premium (власник 2026-11-30, міграція 0058)
    const founder = sub?.product_id === 'founder_lifetime';
    view.replaceChildren(h('div.stack-lg',
      txResult({ icon: 'star', tone: 'good', label: 'Premium', title: 'Premium активний',
        sub: founder ? 'Назавжди — дякуємо, що ви з нами від самого початку' : until ? `${t('Наступне поновлення')}: ${until}` : null }),
      txGroup('Що входить', txRows(FEATURES.map(([icon, label, s]) => txRow({ icon, label, sub: s, chevron: false })))),
      founder ? null : txGroup('Підписка', txRows([
        txRow({ icon: 'gear-six', label: 'Керувати підпискою', sub: 'Змінити план або скасувати — в App Store', href: PREMIUM.manageUrl, attrs: { target: '_blank', rel: 'noopener' } })]))));
  }

  function paintOffer(prices) {
    let pick = PREMIUM.products[PREMIUM.products.length - 1].id;   // за замовчуванням — річний
    const ready = canBuy() && Object.keys(prices).length > 0;
    const plans = h('div.tx-rows');
    const paintPlans = () => plans.replaceChildren(...PREMIUM.products.map(p => {
      const pr = prices[p.id];
      return txRow({
        icon: pick === p.id ? 'check-circle' : 'circle-half', on: pick === p.id,
        label: PERIOD[p.period],
        sub: pr ? [pr.price, pr.trial ? `${t('Безкоштовно')}: ${pr.trial}` : null].filter(Boolean).join(' · ') : 'Ціну буде показано перед оплатою',
        pill: p.period === 'year' && pr ? { text: 'Вигідніше', tone: 'accent' } : null,
        chevron: false,
        onclick: () => { pick = p.id; paintPlans(); },
        attrs: { 'aria-pressed': String(pick === p.id) },
      });
    }));
    paintPlans();

    let busy = false;
    const go = ready
      ? txPrimary({ icon: 'star', label: 'Оформити Premium', sub: 'Оплата через App Store', onclick: async () => {
          if (busy) return; busy = true;
          try { if (await buy(pick)) { toast('Premium активний'); paintActive(await mySubscription()); } }
          catch { toast('Покупку не завершено'); }
          finally { busy = false; }
        } })
      : tx({ wide: true, icon: 'hourglass', label: 'Скоро', sub: isNative() ? 'Premium з\'явиться в оновленні застосунку' : 'Premium буде доступний у застосунку для iPhone' });

    const restoreRow = isNative() ? txRow({ icon: 'arrow-clockwise', label: 'Відновити покупки', sub: 'Якщо Premium уже оплачено з цього Apple ID', onclick: async () => {
      try { toast(await restore() ? 'Premium відновлено' : 'Активних покупок не знайдено'); if (await myPlan() === 'premium') paintActive(await mySubscription()); }
      catch { toast('Не вдалося відновити — спробуйте пізніше'); }
    } }) : null;

    view.replaceChildren(h('div.stack-lg',
      txResult({ icon: 'star', tone: 'accent', label: 'Premium', title: 'Більше практики з AI-вчителем', sub: 'Курс без AI лишається безкоштовним' }),
      txGroup('Що входить', txRows(FEATURES.map(([icon, label, s]) => txRow({ icon, label, sub: s, chevron: false })))),
      txGroup('План', [plans, go, restoreRow ? txRows([restoreRow]) : null]),
      // Apple 3.1.2: автопродовження, ціна за період, як скасувати, посилання на Умови й Політику
      h('div.stack',
        h('p.xs.dim', 'Підписка поновлюється автоматично за ту саму ціну, якщо не скасувати її щонайменше за 24 години до кінця періоду. Оплата — з вашого Apple ID після підтвердження покупки. Скасувати можна будь-коли: Налаштування iPhone → ваше ім\'я → Підписки.'),
        h('p.xs', h('a', { href: '#/about/terms' }, 'Умови користування'), ' · ', h('a', { href: '#/about/privacy' }, 'Політика приватності')))));
  }
  return done;
}
