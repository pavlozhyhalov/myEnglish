// Гість лише переглядає (рішення власника 2026-11-29, docs/decisions/platform.md): без входу відкриті головна, меню, списки розділів,
// налаштування й документи; будь-яке заняття — екран «Зареєструйтеся» з назвою розділу, перевагами й кнопками.
// Сторож маршрутів — js/router.js (setGuard), підключення — js/app.js.
import { h, ic } from './ui/dom.js';
import { user, getSupa } from './supa.js';

// Відкрито без входу: перегляд і службові сторінки
const OPEN = new Set(['home', 'settings', 'about', 'support', 'auth', 'admin']);
// Розділи, де відкритий лише список (сам урок, текст, гра, завдання — після входу)
const LIST_ONLY = new Set(['grammar', 'reading', 'writing', 'scenarios', 'games']);

/** Чи закритий маршрут для гостя (правило, незалежно від того, хто зараз увійшов) */
export function guestRule(r) {
  if (OPEN.has(r.name)) return false;
  if (LIST_ONLY.has(r.name)) return !(r.parts.length === 0 || (r.name === 'reading' && r.parts.length === 1 && r.parts[0] === 'library'));
  return true;
}
/** Чи закрито цей маршрут зараз (гість і правило) */
export const guestBlocked = (r) => !user() && guestRule(r);

// Розділ → іконка, назва, одна фраза (без цифр лімітів — рішення власника)
const SECTIONS = {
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
  ['arrow-clockwise', 'Прогрес на всіх пристроях', 'iPhone, Android і браузер — усе синхронізується'],
];

let openP = null;
/** Чи відкрита реєстрація (R4: до платного Gemini закрита) — один запит на сесію */
function signupOpen() {
  openP ||= getSupa().then(c => c.rpc('signup_open')).then(({ data }) => data !== false).catch(() => true);
  return openP;
}

/** Картка-запрошення (синя, як план дня): назва розділу, переваги, кнопки */
function inviteCard([icon, title, pitch], { compact = false } = {}) {
  const primary = h('a.btn.gg-cta', { href: '#/auth?tab=up' }, ic('user-plus', { size: 18 }), h('span', 'Створити акаунт'));
  const second = h('a.gg-link', { href: '#/auth' }, h('span', 'У мене вже є акаунт'), ' · ', h('b', 'Увійти'));
  const note = h('p.gg-note', { hidden: true }, 'Реєстрацію нових учнів скоро відкриємо');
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

/** Головна для гостя: коротка картка-запрошення зверху */
export function guestHomeCard() {
  return user() ? null : inviteCard(['sparkle', 'Англійська з AI-вчителем', 'Зареєструйтеся, щоб почати: план дня, слова, граматика й розмова з вчителем'], { compact: true });
}
