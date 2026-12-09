// #/premium — екран перед покупкою підписки (T10; Apple 3.1.2). Рівні Plus / Premium / Max: можливості однакові,
// різниця — лише «сили вчителя» (власник 2026-11-30: «не треба переставляти — давай лімітами показувати»). Цифр лімітів
// учень не бачить — лише шкалу з поділок (рішення 2026-11-28 і 2026-11-30). Ціни — з App Store мовою й валютою учня.
import { h, seg } from '../ui/dom.js';
import { setTitle } from '../ui/shell.js';
import { txGroup, txRow, txRows, txPrimary, txResult, txLogin, tx, txPill } from '../ui/tiles.js';
import { toast } from '../ui/toast.js';
import { user } from '../supa.js';
import { loc, t } from '../i18n.js';
import { PREMIUM, canBuy, isNative, storePrices, buy, restore, myPlan, mySubscription, tierOf } from '../premium.js';
import { checkAdmin } from './admin.js';

// усе, що вміє AI-вчитель; 4-й елемент true — лише Premium і Max (власник 2026-12-09), решта — в усіх платних рівнях
const FEATURES = [
  ['arrow-clockwise', 'Прогрес зберігається', 'На всіх пристроях — продовжуйте з того ж місця'],
  ['microphone', 'Жива розмова голосом', 'Вчитель слухає, відповідає й виправляє наживо'],
  ['chat-circle-dots', 'AI-вчитель у чаті', 'Виправлення, варіанти відповіді, «Поясни правило»'],
  ['seal-check', 'Підсумок розмови з оцінкою рівня', 'Рівень CEFR з прикладами з ваших слів'],
  ['users-three', 'Сценарії й місії з життя', 'Рольові розмови з вчителем'],
  ['pencil-line', 'Перевірка письма й щоденника', 'Детальний розбір кожної помилки'],
  ['waveform', 'Вимова з оцінкою', 'Звуки й слова, де ви помиляєтесь'],
  ['headphones', 'Слухати в дорозі', 'З озвучкою перекладу, навіть з вимкненим екраном'],
  ['users', 'Вчитель у групах з друзями', 'Домашнє завдання й тема дня'],
  ['chart-line-up', 'AI-аналіз і план на 14 днів', 'Що тренувати далі — саме вам', true],
  ['exam', 'Іспит рівня з розмовою', 'Перехід на наступний рівень', true],
  ['calendar-blank', 'Місячний звіт «тоді й зараз»', 'З вашим голосом на початку й тепер', true],
  ['notebook', 'PDF-звіт вчителя', 'Сторінки з діаграмами — роздрукувати чи поділитися', true],
];

/** Шкала сил: 10 поділок, заповнено power (без цифр) */
const powerBar = (power, label) => h('span.pm-power', { role: 'img', 'aria-label': label },
  Array.from({ length: 10 }, (_, i) => h('i' + (i < power ? '.on' : ''))));

/** Список можливостей: 6 видно, решта — «Показати всі» */
function featureList() {
  const rows = FEATURES.map(([icon, label, s, pm]) => txRow({ icon, label, sub: s, chevron: false, pill: pm ? { text: 'Premium і Max', tone: 'accent' } : null }));
  const list = txRows(rows.slice(0, 6));
  const more = txRow({ icon: 'caret-down', label: `${t('Показати всі')} · ${FEATURES.length}`, chevron: false, cls: 'tx-showall',
    attrs: { 'aria-expanded': 'false' },
    onclick: () => { list.replaceChildren(...rows); more.remove(); } });
  return [list, more];
}

export default function premium(view) {
  setTitle('Premium');
  let alive = true;
  const done = () => { alive = false; };
  if (!user()) { view.replaceChildren(h('div.stack-lg', txLogin('Premium — після входу'))); return done; }
  view.replaceChildren(h('p.small.dim', 'Завантаження…'));

  (async () => {
    // доки Premium не запущено — сторінку бачать лише адміністратори
    if (!PREMIUM.enabled && !(await checkAdmin().catch(() => false))) {
      if (alive) view.replaceChildren(h('div.stack-lg', txResult({ icon: 'hourglass', title: 'Premium скоро', sub: 'Підписка з\'явиться в застосунку для iPhone' })));
      return;
    }
    const [plan, prices] = await Promise.all([myPlan({ force: true }), storePrices()]);
    if (!alive) return;
    if (plan === 'premium') return paintActive(await mySubscription(), prices);
    paintOffer(prices);
  })();

  function paintActive(sub, prices) {
    const until = sub?.expires_at ? new Date(sub.expires_at).toLocaleDateString(loc(), { day: 'numeric', month: 'long', year: 'numeric' }) : null;
    // перші учні (до запуску платних планів) — пожиттєвий Premium (власник 2026-11-30, міграція 0058)
    const founder = sub?.product_id === 'founder_lifetime';
    const tier = PREMIUM.tiers.find(x => x.id === tierOf(sub?.product_id)) || PREMIUM.tiers[1];
    const higher = PREMIUM.tiers.filter(x => x.power > tier.power);
    view.replaceChildren(h('div.stack-lg.pm',
      txResult({ icon: 'star', tone: 'good', label: tier.name, title: `${tier.name} ${t('активний')}`,
        sub: founder ? 'Назавжди — дякуємо, що ви з нами від самого початку' : until ? `${t('Наступне поновлення')}: ${until}` : null }),
      txGroup('Сили вчителя', txRows([txRow({ icon: 'lightning', label: tier.tag, chevron: false, end: powerBar(tier.power, tier.tag) })])),
      txGroup('Що входить', featureList()),
      // хочеться більше — доплатити (власник 2026-11-30: «як хотітимуть збільшити — доплатять»)
      higher.length && PREMIUM.enabled ? txGroup('Більше сил', txRows(higher.map(x => txRow({ icon: 'rocket-launch', label: x.name, sub: x.tag,
        end: powerBar(x.power, x.tag), onclick: () => paintOffer(prices || {}, x.id) })))) : null,
      founder ? null : txGroup('Підписка', txRows([
        txRow({ icon: 'gear-six', label: 'Керувати підпискою', sub: 'Змінити план або скасувати — в App Store', href: PREMIUM.manageUrl, attrs: { target: '_blank', rel: 'noopener' } })]))));
  }

  function paintOffer(prices, startTier = 'premium') {
    let tier = startTier, period = 'year';   // за замовчуванням — Premium на рік
    const ready = canBuy() && Object.keys(prices).length > 0;
    const prod = (t, per) => PREMIUM.products.find(p => p.tier === t && p.period === per);
    const pid = () => (prod(tier, period) || prod(tier, 'month')).id;
    const tiersBox = h('div.tx-rows.pm-tiers');
    const paintTiers = () => tiersBox.replaceChildren(...PREMIUM.tiers.map(x => {
      const pp = prod(x.id, period);
      const pr = pp ? prices[pp.id] : null;
      const on = x.id === tier && !!pp;
      return txRow({
        icon: on ? 'check-circle' : 'circle-half', on, label: x.name,
        // Plus — лише помісячно: у «Рік» видно, але вибір перемикає на «Місяць»
        sub: [x.tag, x.id === 'plus' ? t('без звіту, аналізу й іспиту') : null, pp ? (pr ? pr.price : null) : t('Лише помісячно')].filter(Boolean).join(' · '),
        end: h('span.pm-end', x.popular ? txPill('Найчастіше обирають', 'accent') : null, powerBar(x.power, `${x.name}: ${x.tag}`)),
        chevron: false, cls: 'pm-tier',
        onclick: () => { tier = x.id; if (!pp) { period = 'month'; periodSeg.querySelector('[data-v="month"]')?.click(); } paintTiers(); },
        attrs: { 'aria-pressed': String(on) },
      });
    }));
    const periodSeg = seg([['month', 'Місяць'], ['year', 'Рік · вигідніше']], period, (v) => {
      period = v;
      if (!prod(tier, period)) tier = 'premium';   // у «Рік» немає Plus — найближчий рівень з річною
      paintTiers();
    });
    paintTiers();

    let busy = false;
    const go = ready
      ? txPrimary({ icon: 'star', label: 'Оформити підписку', sub: 'Оплата через App Store', onclick: async () => {
          if (busy) return; busy = true;
          try { if (await buy(pid())) { toast('Підписку оформлено'); paintActive(await mySubscription(), prices); } }
          catch { toast('Покупку не завершено'); }
          finally { busy = false; }
        } })
      : tx({ wide: true, icon: 'hourglass', label: 'Скоро', sub: isNative() ? 'Premium з\'явиться в оновленні застосунку' : 'Premium буде доступний у застосунку для iPhone' });

    const restoreRow = isNative() ? txRow({ icon: 'arrow-clockwise', label: 'Відновити покупки', sub: 'Якщо підписку вже оплачено з цього Apple ID', onclick: async () => {
      try { toast(await restore() ? 'Підписку відновлено' : 'Активних покупок не знайдено'); if (await myPlan() === 'premium') paintActive(await mySubscription(), prices); }
      catch { toast('Не вдалося відновити — спробуйте пізніше'); }
    } }) : null;

    view.replaceChildren(h('div.stack-lg.pm',
      txResult({ icon: 'star', tone: 'accent', label: 'Premium', title: 'Більше практики з AI-вчителем', sub: 'Прогрес зберігається, а вчитель завжди поруч' }),
      txGroup('Скільки сил у вчителя', [
        periodSeg,
        tiersBox,
        h('p.xs.dim', 'Plus — розмови, чат і перевірка. Premium і Max — ще місячний звіт, AI-аналіз та іспит рівня, і в учителя більше сил.')]),
      txGroup('Що входить', featureList()),
      h('div.stack', go, restoreRow ? txRows([restoreRow]) : null),
      // Apple 3.1.2: автопродовження, ціна за період, як скасувати, посилання на Умови й Політику
      h('div.stack',
        h('p.xs.dim', 'Підписка поновлюється автоматично за ту саму ціну, якщо не скасувати її щонайменше за 24 години до кінця періоду. Оплата — з вашого Apple ID після підтвердження покупки. Скасувати можна будь-коли: Налаштування iPhone → ваше ім\'я → Підписки.'),
        h('p.xs', h('a', { href: '#/about/terms' }, 'Умови користування'), ' · ', h('a', { href: '#/about/privacy' }, 'Політика приватності')))));
  }
  return done;
}
