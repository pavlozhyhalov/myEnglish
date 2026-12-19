// #/premium — екран перед покупкою підписки (T10; Apple 3.1.2). Рівні Plus / Premium / Max: можливості однакові,
// різниця — лише «сили вчителя» (власник 2026-11-30: «не треба переставляти — давай лімітами показувати»). Цифр лімітів
// учень не бачить — лише шкалу з поділок (рішення 2026-11-28 і 2026-11-30). Ціни — з App Store мовою й валютою учня.
import { h, seg } from '../ui/dom.js';
import { setTitle } from '../ui/shell.js';
import { txGroup, txRow, txRows, txPrimary, txResult, txLogin, tx, txPill } from '../ui/tiles.js';
import { toast } from '../ui/toast.js';
import { user } from '../supa.js';
import { loc, t } from '../i18n.js';
import { bonusUntil } from '../referral.js';
import { PREMIUM, canBuy, isNative, storePrices, buy, restore, myPlan, mySubscription, tierOf, manageSubscriptions } from '../premium.js';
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
  // гість: плани й ціни видно й без входу, оформлення — після входу (App Review 3.1.2 / 5.1.1, 2026-12-11)
  if (!user()) {
    if (!PREMIUM.enabled) { view.replaceChildren(h('div.stack-lg', txLogin('Premium — після входу'))); return done; }
    view.replaceChildren(h('p.small.dim', 'Завантаження…'));
    storePrices().then(p => { if (alive) paintOffer(p); });
    return done;
  }
  view.replaceChildren(h('p.small.dim', 'Завантаження…'));

  (async () => {
    // доки Premium не запущено — сторінку бачать лише адміністратори
    if (!PREMIUM.enabled && !(await checkAdmin().catch(() => false))) {
      if (alive) view.replaceChildren(h('div.stack-lg', txResult({ icon: 'hourglass', title: 'Premium скоро', sub: 'Підписка з\'явиться в застосунку для iPhone' })));
      return;
    }
    const [plan, prices] = await Promise.all([myPlan({ force: true }), storePrices()]);
    if (!alive) return;
    if (plan === 'premium') { const [sub, gift] = await Promise.all([mySubscription(), bonusUntil()]); if (alive) paintActive(sub, prices, gift); return; }
    paintOffer(prices);
  })();

  function paintActive(sub, prices, gift = null) {
    // тиждень Premium від друга (js/referral.js, міграція 0073): лише коли він і дає рівень (без підписки, пробний чи Plus)
    const subOn = sub && ['active', 'grace'].includes(sub.status) && (!sub.expires_at || Date.parse(sub.expires_at) > Date.now());
    if (gift && subOn && !sub.trial && tierOf(sub.product_id) !== 'plus' || gift && sub?.lifetime) gift = null;
    if (gift) sub = { product_id: 'gift', expires_at: gift };
    const until = sub?.expires_at ? new Date(sub.expires_at).toLocaleDateString(loc(), { day: 'numeric', month: 'long', year: 'numeric' }) : null;
    // перші учні (до запуску платних планів) — пожиттєвий Premium (власник 2026-11-30, міграція 0058)
    const founder = sub?.product_id === 'founder_lifetime';
    const appStoreSub = /^com\.speakavo\.app\./.test(sub?.product_id || '');
    const tier = PREMIUM.tiers.find(x => x.id === tierOf(sub?.product_id)) || PREMIUM.tiers[1];
    const higher = PREMIUM.tiers.filter(x => x.power > tier.power);
    // пробний тиждень (вступна пропозиція App Store) — сервер дає рівень trial з малими силами (_shared/config.ts):
    // не показувати «Premium активний» і шкалу Premium (аудит 13.12, App Review 3.1.2 — чесно, що людина отримує)
    const trial = !!sub?.trial && !gift;
    view.replaceChildren(h('div.stack-lg.pm',
      txResult({ icon: 'star', tone: 'good', label: tier.name, title: gift ? 'Premium у подарунок' : trial ? 'Пробний тиждень' : `${tier.name} ${t('активний')}`,
        sub: founder ? 'Назавжди — дякуємо, що ви з нами від самого початку' : gift ? `${t('Від друга — до')} ${until}` : until ? `${t(trial ? 'Перша оплата' : 'Наступне поновлення')}: ${until}` : null }),
      txGroup('Сили вчителя', txRows([trial
        ? txRow({ icon: 'lightning', label: 'Пробний тиждень — сили обмежені', sub: 'Повні — з першої оплати', chevron: false, end: powerBar(1, 'Пробний тиждень — сили обмежені') })
        : txRow({ icon: 'lightning', label: tier.tag, chevron: false, end: powerBar(tier.power, tier.tag) })])),
      // хочеться більше — доплатити (власник 2026-11-30: «як хотітимуть збільшити — доплатять»)
      higher.length && PREMIUM.enabled ? txGroup('Більше сил', txRows(higher.map(x => txRow({ icon: 'rocket-launch', label: x.name, sub: x.tag,
        end: powerBar(x.power, x.tag), onclick: () => paintOffer(prices || {}, x.id) })))) : null,
      // 2026-12-11 (App Review 2.1): з активним рівнем видно всі плани й ціни та «Відновити покупки» — і в службових акаунтів (демо для Apple)
      txGroup('Підписка', txRows([
        PREMIUM.enabled ? txRow({ icon: 'list', label: 'Усі плани', sub: 'Plus, Premium і Max — ціни й періоди', onclick: () => paintOffer(prices || {}, tier.id) }) : null,
        // «+30 хв» (разова покупка, власник 2026-11-30: «як хотітимуть збільшити — доплатять»); App Review 2.1 — покупку видно в застосунку
        PREMIUM.enabled && canBuy() && prices?.[PREMIUM.voice30]?.price ? txRow({ icon: 'microphone', label: 'Ще 30 хвилин розмови', sub: 'Жива розмова — до кінця цього місяця',
          end: h('span.small', prices[PREMIUM.voice30].price), onclick: async () => {
            try { const r = await buy(PREMIUM.voice30); if (r === 'done') toast('Додано 30 хвилин розмови'); else if (r === 'pending') toast('Покупка чекає підтвердження'); }
            catch { toast('Покупку не завершено'); }
          } }) : null,
        // лише справжня підписка App Store: у службового (демо для Apple) і пожиттєвого доступу вікно Apple порожнє
        appStoreSub ? txRow({ icon: 'gear-six', label: 'Керувати підпискою', sub: 'Змінити план або скасувати — в App Store', onclick: () => manageSubscriptions() }) : null,
        restoreRow(prices)].filter(Boolean))),
      txGroup('Що входить', featureList())));
  }

  // Apple 3.1.1 — «Відновити покупки» на екрані покупки і з активним рівнем
  function restoreRow(prices) {
    return isNative() ? txRow({ icon: 'arrow-clockwise', label: 'Відновити покупки', sub: 'Якщо підписку вже оплачено з цього Apple ID', onclick: async () => {
      try {
        const n = await restore();
        if (n === null) return;   // закрили вікно Apple ID — без повідомлення
        toast(n > 0 ? 'Підписку відновлено' : 'Активних покупок не знайдено');
        if (n > 0 && await myPlan({ force: true }) === 'premium') paintActive(await mySubscription(), prices);
      }
      catch { toast('Не вдалося відновити — спробуйте пізніше'); }
    } }) : null;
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
        onclick: () => { tier = x.id; if (!pp) { period = 'month'; periodSeg.querySelector('[data-v="month"]')?.click(); } repaint(); },
        attrs: { 'aria-pressed': String(on) },
      });
    }));
    const periodSeg = seg([['month', 'Місяць'], ['year', 'Рік · вигідніше']], period, (v) => {
      period = v;
      if (!prod(tier, period)) tier = 'premium';   // у «Рік» немає Plus — найближчий рівень з річною
      repaint();
    });

    // Apple 3.1.2 (2026-12-11): сума списання й період (і пробний тиждень, якщо Apple його пропонує) — на самій кнопці покупки
    const priceLine = () => {
      const p = prod(tier, period) || prod(tier, 'month');
      const pr = prices[p.id];
      if (!pr?.price) return 'Оплата через App Store';
      if (p.period === 'year') return pr.trial ? `${pr.trial} безкоштовно, потім ${pr.price} на рік` : `${pr.price} на рік`;
      return pr.trial ? `${pr.trial} безкоштовно, потім ${pr.price} на місяць` : `${pr.price} на місяць`;
    };
    let busy = false;
    const goBox = h('div');
    const paintGo = () => goBox.replaceChildren(!user()
      ? txPrimary({ icon: 'key', label: 'Увійти й оформити', sub: priceLine(), href: '#/auth' })
      : ready
      ? txPrimary({ icon: 'star', label: 'Оформити підписку', sub: priceLine(), onclick: async () => {
          if (busy) return; busy = true;
          try {
            const r = await buy(pid());
            if (r === 'pending') toast('Покупка чекає підтвердження');
            else if (r === 'done') { toast('Підписку оформлено'); if (await myPlan({ force: true }) === 'premium') paintActive(await mySubscription(), prices); }
          }
          catch { toast('Покупку не завершено'); }
          finally { busy = false; }
        } })
      // App Store не віддав ціни (немає мережі, збій) — повторити, а не «скоро» (App Review 2.1: без заглушок)
      : isNative() ? tx({ wide: true, icon: 'arrow-clockwise', label: 'Ціни не завантажились', sub: 'Перевірте інтернет і торкніться, щоб спробувати ще раз', onclick: async () => {
          const again = await storePrices();
          if (Object.keys(again).length) paintOffer(again, tier); else toast('App Store не відповідає — спробуйте за хвилину');
        } })
      : tx({ wide: true, icon: 'phone', label: 'Оформлення — у застосунку для iPhone', sub: 'Підписка оформлюється через App Store' }));
    // пробний тиждень дає менше сил, ніж повний рівень — сказати під кнопкою (аудит 13.12, App Review 3.1.2)
    const trialNote = () => { const p = prod(tier, period) || prod(tier, 'month'); return prices[p.id]?.trial ? h('p.xs.dim', 'У пробний тиждень сили вчителя обмежені — повні з першої оплати') : null; };
    const repaint = () => { paintTiers(); paintGo(); const n = trialNote(); if (n) goBox.append(n); };
    repaint();

    const restore1 = user() ? restoreRow(prices) : null;   // відновлення прив'язує покупку до акаунта — після входу

    view.replaceChildren(h('div.stack-lg.pm',
      txResult({ icon: 'star', tone: 'accent', label: 'Premium', title: 'Більше практики з AI-вчителем', sub: 'Прогрес зберігається, а вчитель завжди поруч' }),
      txGroup('Скільки сил у вчителя', [
        periodSeg,
        tiersBox,
        h('p.xs.dim', 'Plus — розмови, чат і перевірка. Premium і Max — ще місячний звіт, AI-аналіз та іспит рівня, і в учителя більше сил.')]),
      // Apple 3.1.2: кнопка, автопродовження, як скасувати, Умови й Політика — одразу під вибором плану, до переліку можливостей
      h('div.stack', goBox, restore1 ? txRows([restore1]) : null),
      h('div.stack',
        h('p.xs.dim', 'Підписка поновлюється автоматично за ту саму ціну, якщо не скасувати її щонайменше за 24 години до кінця періоду. Оплата — з вашого Apple ID після підтвердження покупки. Скасувати можна будь-коли: Налаштування iPhone → ваше ім\'я → Підписки.'),
        h('p.xs', h('a', { href: '#/about/terms' }, 'Умови користування'), ' · ', h('a', { href: '#/about/privacy' }, 'Політика приватності'))),
      txGroup('Що входить', featureList())));
  }
  return done;
}
