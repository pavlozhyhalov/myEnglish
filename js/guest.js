// Гість лише переглядає — «режим перегляду», як режим читача в Resonance (рішення власника 2026-11-29, docs/decisions/platform.md):
// без входу видно справжні сторінки (уроки, тексти, колоди, вчитель), але будь-яка дія — кнопка, поле, вправа — відкриває шторку
// «Зареєструйтеся» (initGuestReader); знизу — плашка «Режим перегляду». Сторінки, де без акаунта показувати нічого (друзі, профіль,
// звернення, Premium, знайомство), — синя картка замість сторінки (сторож маршрутів js/router.js → guestGate). Підключення — js/app.js.
// Без входу сторінки показують приклад учня (js/demo.js, лише в пам'яті) з позначкою «Приклад»; новому гостю — екскурсія (js/tour.js).
import { h, ic } from './ui/dom.js';
import { user } from './supa.js';
import { SUPABASE_URL, SUPABASE_KEY, APP_STORE_URL } from './config.js';
import { demoActive } from './store.js';
import { nativeApp } from './strings.js';

// Без акаунта на цих сторінках нічого показати — замість них картка-запрошення
const HARD = new Set(['friends', 'profile', 'feedback', 'premium', 'welcome', 'lab', 'session']);
// Тут гість може й натискати (налаштування, вхід, документи)
const FREE = new Set(['settings', 'auth', 'about', 'support', 'admin']);

/** Чи закритий маршрут для гостя (правило, незалежно від того, хто зараз увійшов) */
export function guestRule(r) { return HARD.has(r.name); }
/** Чи закрито цей маршрут зараз (гість і правило) */
export const guestBlocked = (r) => !user() && guestRule(r);

// Розділ → іконка, назва, одна фраза (без цифр лімітів — рішення власника)
const SECTIONS = {
  course: ['graduation-cap', 'Курс Pre-A1', 'З нуля до A1: 10 розділів — слова, правила, слухання й розмова'],
  today: ['sun-horizon', 'Мій день', 'План на день за вашим рівнем: слова, правила й розмова'],
  tutor: ['chalkboard-teacher', 'AI-вчитель', 'Розмова голосом і в чаті з виправленнями наживо'],
  cards: ['cards', 'Слова', 'Інтервальне повторення: слова запам\'ятовуються надовго'],
  vocab: ['cards', 'Слова', 'Інтервальне повторення: слова запам\'ятовуються надовго'],
  wordtrain: ['cards', 'Слова', 'Інтервальне повторення: слова запам\'ятовуються надовго'],
  grammar: ['book-open-text', 'Граматика', 'Короткі уроки з вправами й повторенням слабких місць'],
  exercises: ['book-open-text', 'Граматика', 'Короткі уроки з вправами й повторенням слабких місць'],
  tests: ['exam', 'Тести', 'Чесна оцінка рівня — від Pre-A1 до C1'],
  levelexam: ['exam', 'Тести', 'Чесна оцінка рівня — від Pre-A1 до C1'],
  listening: ['headphones', 'Аудіювання', 'Діалоги живими голосами з перекладом дотиком'],
  'listen-go': ['headphones', 'Аудіювання', 'Діалоги живими голосами з перекладом дотиком'],
  pronunciation: ['waveform', 'Вимова', 'Звуки й слова з оцінкою вашої вимови'],
  abc: ['waveform', 'Вимова', 'Звуки й слова з оцінкою вашої вимови'],
  reading: ['book-open', 'Читання', 'Тексти й книги за рівнем, переклад дотиком'],
  writing: ['pencil-line', 'Письмо', 'Вчитель перевіряє текст і пояснює кожну помилку'],
  diary: ['notebook', 'Щоденник', 'Кілька речень щодня — вчитель виправить'],
  scenarios: ['chat-centered-text', 'Ситуації', 'Розмови з життя: кав\'ярня, лікар, подорож'],
  phrases: ['chat-centered-text', 'Ситуації', 'Розмови з життя: кав\'ярня, лікар, подорож'],
  games: ['game-controller', 'Ігри', 'Слова й граматика в грі'],
  fluency: ['lightning', 'Плавність', 'Говоріть швидше й упевненіше'],
  mistakes: ['target', 'Мої помилки', 'Правила саме для ваших помилок'],
  progress: ['chart-line-up', 'Прогрес', 'Час, рівень і аналіз з планом на 14 днів'],
  analysis: ['chart-line-up', 'Прогрес', 'Час, рівень і аналіз з планом на 14 днів'],
  report: ['chart-line-up', 'Прогрес', 'Час, рівень і аналіз з планом на 14 днів'],
  friends: ['users-three', 'Друзі', 'Переписка англійською з друзями й групи з вчителем'],
  premium: ['star', 'Premium', 'Більше практики з AI-вчителем'],
};
const DEFAULT = ['sparkle', 'Speakavo', 'Англійська для життя з AI-вчителем'];

const PERKS = [
  ['microphone', 'AI-вчитель голосом і в чаті', 'Виправляє одразу й пояснює простими словами'],
  ['chart-line-up', 'Ваш рівень і план', 'Від Pre-A1 до C1 — без зайвого й без повторів'],
  // у застосунку iOS — без назв інших платформ (App Review 2.3.10)
  ['arrow-clockwise', 'Прогрес на всіх пристроях', nativeApp() ? 'Увійдіть на іншому пристрої — продовжите з того ж місця' : 'iPhone, Android і браузер — усе синхронізується'],
];

let openP = null;
/** Чи відкрита реєстрація — один запит на сесію; у застосунку й на сайті — окремі перемикачі (міграція 0068) */
export function signupOpen() {
  // прямий запит до REST (без клієнта Supabase ~220 КБ — гостю він не потрібен)
  openP ||= fetch(`${SUPABASE_URL}/rest/v1/rpc/${nativeApp() ? 'signup_open_app' : 'signup_open'}`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: '{}' })
    .then(r => (r.ok ? r.json() : true)).then(v => v !== false).catch(() => true);
  return openP;
}

/** Картка-запрошення (синя, як план дня): назва розділу, переваги, кнопки */
function inviteCard([icon, title, pitch], { compact = false } = {}) {
  const primary = h('a.btn.gg-cta', { href: '#/auth?tab=up' }, ic('user-plus', { size: 18 }), h('span', 'Створити акаунт'));
  const second = h('a.gg-link', { href: '#/auth' }, h('span', 'У мене вже є акаунт'), ' · ', h('b', 'Увійти'));
  // сайт: реєстрація відкриється з оплатою на сайті (рішення 2026-12-13); зараз акаунт створюють у застосунку iPhone
  const note = nativeApp() ? h('p.gg-note', { hidden: true }, 'Нові акаунти — поки за запрошенням')
    : h('a.gg-note', { hidden: true, href: APP_STORE_URL, target: '_blank', rel: 'noopener' }, 'Новий акаунт — у застосунку Speakavo для iPhone (App Store)');
  signupOpen().then(open => {
    if (open) return;
    // реєстрація закрита — головна дія «Увійти», чесна примітка замість «Створити акаунт»
    primary.href = '#/auth';
    primary.replaceChildren(ic('key', { size: 18 }), h('span', 'Увійти'));
    second.hidden = true;
    note.hidden = false;
  });
  return h('section.gg-card' + (compact ? '.compact' : ''), { 'aria-label': title },
    h('div.gg-glow', { 'aria-hidden': 'true' }),
    h('div.gg-top',
      h('span.gg-mark', ic(icon, { size: compact ? 22 : 26 })),
      h('div.gg-head', h('div.gg-kicker', 'Speakavo'), h('h2.gg-title', title))),
    h('p.gg-pitch', pitch),
    compact ? null : h('ul.gg-perks', PERKS.map(([i, l, s]) => h('li', h('span.gg-pi', ic(i, { size: 18 })), h('span', h('b', l), h('small', s))))),
    h('div.gg-actions', primary, second, note));
}

/** Екран закритого розділу для гостя (рендерить сторож маршрутів замість сторінки) */
export function guestGate(view, r) {
  view.replaceChildren(h('div.stack-lg.gg-page',
    inviteCard(SECTIONS[r.name] || DEFAULT),
    h('a.gg-back', { href: '#/home' }, ic('arrow-left', { size: 16 }), h('span', 'Подивитися розділи'))));
}

// ---------- Режим перегляду: дії → шторка «Зареєструйтеся» ----------
const ACTIVE = 'button, input, textarea, select, [role="button"], [role="slider"], [role="checkbox"], [role="switch"], [contenteditable=""], [contenteditable="true"], label';
let curRoute = null, nudgeOpen = false;

/** Чи дію гостя треба зупинити: лише на сторінках розділів (#view), не на посиланнях-переходах і не на «розгорнути» */
function stopFor(target) {
  if (user() || !curRoute || FREE.has(curRoute.name)) return null;
  const view = document.getElementById('view');
  if (!view || !target?.closest || !view.contains(target)) return null;
  // перегляд: фільтри рівня, вкладки, «Показати всі», пошук — це не заняття (рецензія 2026-11-29)
  if (target.closest('[data-guest-ok], summary, .sheet, [aria-pressed], [aria-selected], [role="tab"], .tx-showall, input[type="search"]')) return null;
  const el = target.closest(ACTIVE);
  if (!el) return null;
  // перемикачі «показати всі / розгорнути» — це теж перегляд
  if (el.hasAttribute('aria-expanded') || el.hasAttribute('aria-controls')) return null;
  return el;
}

/** Шторка «Це режим перегляду»: картка-запрошення розділу й «Продовжити огляд» */
export async function guestNudge() {
  if (nudgeOpen) return;
  nudgeOpen = true;
  const { sheet } = await import('./ui/sheet.js');
  const r = curRoute || { name: 'home' };
  const [icon, title] = SECTIONS[r.name] || DEFAULT;
  let s = null;
  const card = inviteCard([icon, title, 'Тут можна все роздивитися. Щоб займатися, говорити з вчителем і зберігати прогрес, — увійдіть в акаунт.'], { compact: true });
  card.querySelectorAll('a').forEach(a => a.addEventListener('click', () => s?.close()));
  s = sheet('Режим перегляду', h('div.stack.gg-nudge', card,
    h('button.btn.block.gg-more', { type: 'button', 'data-guest-ok': '', onclick: () => s.close() }, 'Продовжити огляд')),
  { onClose: () => { nudgeOpen = false; } });
}

/** Плашка «Режим перегляду» над нижньою панеллю: «?» — екскурсія, праворуч — вхід */
let bar = null;
function paintBar() {
  const show = !user() && curRoute && curRoute.name !== 'auth';
  if (!show) { bar?.remove(); bar = null; document.body.classList.remove('gg-reader'); return; }
  if (!bar) {
    const cta = h('a.gg-bar-cta', { href: '#/auth?tab=up' }, 'Зареєструватися');
    signupOpen().then(open => { if (!open) { cta.href = '#/auth'; cta.textContent = 'Увійти'; } });
    const help = h('button.gg-bar-help', { type: 'button', 'aria-label': 'Екскурсія застосунком', title: 'Екскурсія застосунком',
      onclick: () => import('./tour.js').then(m => m.startTour()).catch(e => console.warn('tour', e)) }, ic('question', { size: 18 }));
    bar = h('div.gg-bar', { role: 'group', 'aria-label': 'Режим перегляду' }, h('span.gg-bar-ic', ic('eye', { size: 16 })), h('span.gg-bar-t', 'Режим перегляду'), help, cta);
    document.body.append(bar);
  }
  document.body.classList.add('gg-reader');
}

// ---------- Позначка «Приклад» на сторінках з даними учня (демо, js/demo.js) ----------
const SAMPLE = new Set(['progress', 'analysis', 'report', 'mistakes', 'today', 'vocab']);
let sampleMo = null;
function paintSample(r) {
  sampleMo?.disconnect(); sampleMo = null;
  if (user() || !demoActive() || !SAMPLE.has(r.name) || r.parts.length) return;
  const host = [...document.querySelectorAll('#view > [data-page]')].pop();
  if (!host || host.dataset.page !== r.name) return;
  const tag = h('div.gg-sample', { 'data-guest-ok': '' }, ic('eye', { size: 14 }), h('span', 'Приклад: так виглядатиме ваш прогрес'));
  // сторінка перемальовує свій контейнер (replaceChildren) — позначка повертається першою; заглушку «Завантаження…» не позначаємо
  const ensure = () => {
    if (!host.isConnected) { sampleMo?.disconnect(); return; }
    const first = host.firstElementChild;
    if (!first || first === tag || (first.classList.contains('empty') && first.getAttribute('role') === 'status')) return;
    host.prepend(tag);
  };
  sampleMo = new MutationObserver(ensure);
  sampleMo.observe(host, { childList: true });
  ensure();
}

/** Перший показ головної новому гостю — екскурсія (один раз, js/tour.js) */
let tourAsked = false;
function maybeTour(r) {
  if (tourAsked || user() || r.name !== 'home') return;
  tourAsked = true;
  import('./tour.js').then(m => { if (!m.tourDone()) m.startTour({ auto: true }); }).catch(e => console.warn('tour', e));
}

/** Увімкнути режим перегляду (js/app.js): перехоплення дій гостя, плашка; onRoute — з роутера */
export function initGuestReader(onRoute, onAuth) {
  // фокус, який сторінка ставить сама (поле вчителя, вправи), — не дія гостя: прибираємо мовчки, шторку — лише після його дотику чи клавіші
  let gestureAt = 0;
  const mark = () => { gestureAt = Date.now(); };
  document.addEventListener('pointerdown', mark, true);
  document.addEventListener('keydown', mark, true);
  const stop = (e) => {
    const el = stopFor(e.target);
    if (!el) return;
    if (e.type === 'focusin') { el.blur?.(); if (Date.now() - gestureAt < 1000) guestNudge(); return; }
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type === 'click') guestNudge();
  };
  // фаза перехоплення: до обробників сторінки; pointerdown/keydown — щоб не стартували жести, свайпи й клавіші вправ
  for (const t of ['click', 'pointerdown', 'submit', 'change', 'input']) document.addEventListener(t, stop, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' || e.key === 'Escape' || e.metaKey || e.ctrlKey) return;
    const el = stopFor(e.target === document.body ? null : e.target);
    if (el) { e.preventDefault(); e.stopImmediatePropagation(); if (e.key === 'Enter' || e.key === ' ') guestNudge(); }
  }, true);
  onRoute((r) => { curRoute = r; paintBar(); paintSample(r); maybeTour(r); });
  onAuth((s) => { paintBar(); if (s) { sampleMo?.disconnect(); document.querySelectorAll('.gg-sample').forEach(e => e.remove()); import('./tour.js').then(m => m.closeTour()).catch(() => {}); } });
}

/** Головна для гостя: коротка картка-запрошення зверху */
export function guestHomeCard() {
  // з прикладом учня гість бачить живий «Мій день» (кільце, серія, кроки); запрошення — на плашці й у кінці екскурсії
  if (user() || demoActive()) return null;
  return inviteCard(['sparkle', 'Англійська з AI-вчителем', 'Зареєструйтеся, щоб почати: план дня, слова, граматика й розмова з вчителем'], { compact: true });
}
