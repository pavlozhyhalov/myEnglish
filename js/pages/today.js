// «Мій день за 15 хвилин» у мові плиток: кільце прогресу, показники, три кроки-рядки по черзі й одна головна синя дія
import { h, ic, ring } from '../ui/dom.js';
import { tx, txPrimary, txGrid, txGroup, txRow, txBar, txLogin } from '../ui/tiles.js';
import { plural } from '../strings.js';
import * as store from '../store.js';
import { streak, todaySeconds } from '../stats.js';
import { buildPlan, markStarted } from '../daily.js';
import { skel, skelLines } from '../ui/skeleton.js';
import { setTitle } from '../ui/shell.js';
import { loc } from '../i18n.js';
import { maybeAskReview } from '../apprating.js';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Кільце прогресу дня: стартує з нуля й плавно доходить до значення (без анімації — одразу) */
export function planRing(pct, { size = 176, stroke = 14, label, done = false } = {}) {
  const el = ring(pct, 100, { size, stroke, label });
  el.classList.add('plan-ring');
  if (done) el.classList.add('is-done');
  el.setAttribute('aria-label', `План дня виконано на ${pct}%`);
  const bar = el.querySelector('.bar');
  if (bar && !reduced() && pct > 0) {
    const target = bar.getAttribute('stroke-dashoffset');
    bar.setAttribute('stroke-dashoffset', bar.getAttribute('stroke-dasharray'));
    requestAnimationFrame(() => requestAnimationFrame(() => bar.setAttribute('stroke-dashoffset', target)));
  }
  return el;
}

/** Підпис головної кнопки: «Почати» → «Продовжити: крок» */
export function startLabel(plan) {
  if (!plan.next) return null;
  const any = plan.steps.some(s => !s.skipped && s.progress > 0);
  return any || plan.started ? `Продовжити: ${plan.next.title}` : `Почати · ${Math.round(plan.totalMin)} хв`;
}

/** Почати або продовжити план: позначка «розпочато» → наступний крок */
export function startNext(plan) {
  if (!plan.next) return;
  markStarted();
  location.hash = plan.next.href;
}

/** Виконаний крок веде до результату (2026-11-14, власник: «хочу бачити результат пройденого завдання»): розмова — до підсумку сьогоднішньої розмови з поверненням у план */
function doneHref(s) {
  if (s.id !== 'voice') return null;
  const day = new Date().toDateString();
  const chat = store.all('tutor_chats').filter(c => c.mode === 'voice' && !c.deleted && c.created_at && new Date(c.created_at).toDateString() === day)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
  return chat ? `#/tutor?chat=${encodeURIComponent(chat.id)}&view=summary&back=${encodeURIComponent('#/today')}` : null;
}

export default async function today(view) {
  const tok = view.__tok = (view.__tok || 0) + 1;
  if (store.settings().level === 'A0') setTitle('Мій день · 10 хв');   // рівень «Старт» (Pre-A1) — коротший план (коротка назва — вміщається на 320 px)
  view.replaceChildren(skeletonPage());
  const plan = await buildPlan();
  if (view.__tok !== tok) return;
  render(view, plan);
  // повернулися на вкладку (наприклад, після голосу в іншій вкладці) — план міг змінитися
  const onVis = () => { if (!document.hidden && view.isConnected) buildPlan().then(p => { if (view.isConnected && view.__tok === tok) render(view, p); }); };
  document.addEventListener('visibilitychange', onVis);
  return () => document.removeEventListener('visibilitychange', onVis);
}

function header() {
  const date = new Date().toLocaleDateString(loc(), { weekday: 'long', day: 'numeric', month: 'long' });
  // назва сторінки вже в шапці — тут лише дата (заголовок — для читачів екрана)
  return h('header.td-head',
    h('h1.sr-only', 'Мій день'),
    h('span.tx-label.td-date', date.charAt(0).toUpperCase() + date.slice(1)));
}

function skeletonPage() {
  return h('div.stack-lg.td', { role: 'status', 'aria-label': 'Завантаження плану' },
    header(),
    h('section.tx.td-summary.td-static', skel({ w: '112px', ht: 112, r: '50%' }), h('div.grow.stack', { style: { gap: '10px' } }, skel({ w: '70%', ht: 18 }), skelLines(2))),
    skel({ ht: 64, r: '16px' }),
    h('div.tx-rows', [0, 1, 2].map(() => h('div.tx-row', skel({ w: '34px', ht: 34, r: '10px' }), h('div.grow.stack', { style: { gap: '8px' } }, skel({ w: '45%', ht: 14 }), skel({ w: '80%', ht: 10 }))))));
}

function render(view, plan) {
  const pct = Math.round((plan.dayProgress ?? plan.progress) * 100);
  const goalOnly = plan.goalMet && !plan.allDone;   // мету дня за часом виконано, кроки плану — за бажанням
  const counted = plan.steps.filter(s => !s.skipped && !s.bonus);
  const doneN = counted.filter(s => s.done).length;
  const leftMin = Math.max(0, Math.ceil(plan.totalMin - plan.doneMin));
  const label = plan.allDone || goalOnly
    ? h('span.td-ring-label', ic('check', { size: 36 }), h('span.sr-only', 'Виконано'))
    : pct ? h('span.td-ring-label', h('b.num', `${pct}%`), h('span.xs', Math.round(plan.doneMin) ? `${Math.round(plan.doneMin)} з ${Math.round(plan.totalMin)} хв` : `${Math.round(plan.totalMin)} хв на сьогодні`))
    // на старті дня — довжина плану замість «0% · 0 з 11 хв»
    : h('span.td-ring-label', h('b.num', String(Math.round(plan.totalMin))), h('span.xs', 'хв на сьогодні'));

  const summary = h('section.tx.td-summary.td-static' + (plan.allDone || goalOnly ? '.is-done' : ''),
    planRing(pct, { size: innerWidth < 360 ? 92 : 116, stroke: innerWidth < 360 ? 9 : 10, label, done: plan.allDone || goalOnly }),
    h('div.grow.stack', { style: { gap: '6px' } },
      goalOnly
        ? [h('h2.td-title', 'Мету дня виконано'), h('p.small.dim', `${Math.round(todaySeconds() / 60)} хв практики · кроки нижче — за бажанням`)]
        : plan.allDone
        ? [h('h2.td-title', 'День зараховано'), h('p.small.dim', `${Math.round(todaySeconds() / 60)} хв практики сьогодні · ${streakText()}`)]
        : [h('h2.td-title', counted.length ? (doneN ? `Готово ${doneN} з ${counted.length}` : `${counted.length} ${plural(counted.length, 'крок', 'кроки', 'кроків')} на сьогодні`) : 'План дня'),
          h('p.small.dim', leftMin ? `Залишилось ≈${leftMin} ${plural(leftMin, 'хвилина', 'хвилини', 'хвилин')}` : 'Майже готово')]));

  let n = 0;
  // кроки, що потребують входу, не показуємо заблокованими — внизу один тихий рядок «Увійти» (2026-11-08)
  const steps = h('ol.tx-rows.td-steps', plan.steps.filter(s => !s.skipped).map(s => {
    const state = s.skipped ? 'skipped' : s.done ? 'done' : s === plan.next ? 'next' : 'later';
    if (!s.skipped && !s.bonus) n++;
    const min = `${s.id === 'voice' && !s.bonus ? '5–7' : s.id === 'voice' ? '2–3' : s.minutes} хв`;
    const pill = s.done ? { text: 'готово', tone: 'good' } : s.skipped ? { text: 'після входу' } : s.bonus ? { text: `бонус · ${min}` } : state === 'next' ? { text: `Далі · ${min}`, tone: 'accent' } : { text: min };
    const row = txRow({
      ...(s.done ? { icon: 'check' } : s.skipped ? { icon: 'user' } : s.bonus ? { icon: s.icon } : { no: n }),
      label: s.title, sub: s.desc, pill, href: s.done ? (doneHref(s) || s.href) : s.href, on: state === 'next', cls: 'td-step-row.' + state, chevron: !s.done || !!doneHref(s),
      onclick: s.skipped ? null : () => markStarted(),
      attrs: { 'aria-current': state === 'next' ? 'step' : null },
    });
    if (!s.done && !s.skipped && s.progress > 0) {
      const bar = txBar(s.progress, true);
      bar.setAttribute('role', 'progressbar');
      bar.removeAttribute('aria-label');
      Object.entries({ 'aria-label': `${s.title}: виконано`, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(s.progress * 100) }).forEach(([a, v]) => bar.setAttribute(a, String(v)));
      row.querySelector('.tx-body')?.append(bar);
    }
    return h('li.td-step.' + state, row);
  }));

  // одна головна дія — одразу під підсумком; далі кроки; рідкісне — компактним рядком унизу
  const blocks = [header(), summary];
  if (!plan.allDone && plan.next) {
    const lbl = startLabel(plan);
    blocks.push(txPrimary({ icon: plan.next.icon === 'microphone' ? 'microphone' : 'play', label: lbl,
      sub: lbl.startsWith('Почати') ? `Перший крок: ${plan.next.title}` : null, onclick: () => startNext(plan), cls: 'td-go' }));
  } else if (!plan.allDone) {
    // усі кроки, що лишились, потребують входу
    blocks.push(txLogin('Увійдіть, щоб поговорити з вчителем', 'Розмова голосом — після входу'));
  }
  blocks.push(txGroup('Кроки', steps));
  if (plan.allDone) {
    blocks.push(txGroup('Хочеться ще?', txGrid([
      tx({ icon: 'chat-circle-dots', label: 'Розмова з вчителем', sub: 'будь-яка тема', href: '#/tutor' }),
      tx({ icon: 'book-open', label: 'Читання', sub: 'текст вашого рівня', href: '#/reading' }),
      tx({ icon: 'game-controller', label: 'Ігри', sub: 'слово дня й інші', href: '#/games' }),
    ])));
  }
  blocks.push(txRow({ icon: 'list', label: 'Кероване заняття', sub: 'усі кроки на одному екрані', href: '#/session', cls: 'td-alt' }));
  if (plan.next && plan.steps.some(s => s.skipped)) blocks.push(txRow({ icon: 'key', label: 'Розмова голосом — після входу', sub: 'Увійдіть, і вчитель додасть її в план', href: '#/auth', cls: 'td-alt' }));

  const wasDone = view.querySelector('.td-summary.is-done');
  view.replaceChildren(h('div.stack-lg.td', blocks));
  // свято — лише в момент, коли день щойно зараховано (не при кожному відкритті)
  if (plan.allDone && !wasDone && !reduced()) celebrate(view.querySelector('.td-summary'));
  if (plan.allDone && !wasDone) maybeAskReview();   // оцінка в App Store — у позитивний момент (js/apprating.js)
}

function streakText() { const k = streak(); return `стрік ${k} ${plural(k, 'день', 'дні', 'днів')}`; }

/** Легке «конфеті» навколо кільця: кілька крапок розлітаються й зникають (лише раз за день) */
function celebrate(box) {
  if (!box) return;
  const k = `me:daily-cheer:${new Date().toDateString()}`;
  try { if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch { /* */ }
  box.classList.add('cheer');
  const burst = h('div.td-burst', { 'aria-hidden': 'true' });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const d = 70 + (i % 3) * 18;
    burst.append(h('i', { style: `--x:${Math.round(Math.cos(a) * d)}px;--y:${Math.round(Math.sin(a) * d)}px;--d:${(i % 4) * 40}ms` }));
  }
  box.querySelector('.plan-ring')?.append(burst);
  setTimeout(() => { burst.remove(); box.classList.remove('cheer'); }, 1400);
}
