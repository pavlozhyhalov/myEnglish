// Екскурсія для гостя (2026-11-29, як «guided tour» у Resonance): підсвічування елемента (затемнення довкола),
// картка з кроком, «Далі» / «Пропустити», лічильник. Сама стартує один раз для нового гостя на головній (js/guest.js),
// знову — кнопкою «?» на плашці «Режим перегляду». Цілі — атрибути data-tour (головна, нижня панель, меню).
// iPhone: safe-area, visualViewport (динамічна висота, масштаб), поворот, прокрутка цілі в поле зору; prefers-reduced-motion;
// доступність: role=dialog, фокус лише в картці, Escape — закрити, стрілки — кроки, крок оголошується (aria-live).
import { h, ic } from './ui/dom.js';
import { user, onAuth } from './supa.js';
import { signupOpen } from './guest.js';

const DONE_KEY = 'me:tour-done';
export function tourDone() { try { return localStorage.getItem(DONE_KEY) === '1'; } catch { return false; } }
function markDone() { try { localStorage.setItem(DONE_KEY, '1'); } catch { /* приватний режим — покажемо ще раз, не біда */ } }

// sel — кілька варіантів цілі: перший видимий; pad/radius — рамка підсвічування
const STEPS = [
  { sel: ['[data-tour="plan"]', '#view .gg-card'], icon: 'sun-horizon', title: 'Мій день', pad: 6, radius: 30,
    text: 'План на сьогодні за вашим рівнем: слова, правила й розмова. Одна кнопка веде далі.' },
  { sel: ['[data-tour="qb-tutor"]'], icon: 'chalkboard-teacher', title: 'AI-вчитель', pad: 2, radius: 20,
    text: 'Говоріть голосом або пишіть — вчитель виправляє одразу й пояснює простими словами.' },
  { sel: ['[data-tour="qb-cards"]', '[data-tour="drawer"] a[href="#/cards"]'], icon: 'cards', title: 'Слова', pad: 2, radius: 20,
    text: 'Інтервальне повторення: слово повертається саме тоді, коли починає забуватися.' },
  { sel: ['[data-tour="qb-progress"]', '.app-header .streak-chip'], icon: 'chart-line-up', title: 'Прогрес', pad: 2, radius: 20,
    text: 'Хвилини, серія днів, рівень і помилки. Зараз тут приклад учня — після входу буде ваш.' },
  { sel: ['.app-header .btn-menu', '[data-tour="drawer"]'], icon: 'list', title: 'Меню', pad: -6, radius: 14,   // -6: кнопка 44 px впритул до «UA» — рамка не наїжджає (13.12)
    text: 'Граматика, читання, аудіювання, ігри й тести — усі розділи тут.' },
  { sel: ['.gg-bar-cta', '.gg-bar'], icon: 'key', title: 'Готові почати?', pad: 4, radius: 999, final: true,
    text: 'Увійдіть, щоб займатися, говорити з вчителем і зберігати прогрес.' },
];

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const raf = () => new Promise(r => requestAnimationFrame(() => r()));
const wait = (ms) => new Promise(r => setTimeout(r, ms));

/** Видимий на екрані елемент (не прихований, не за межами екрана, не в закритій шухляді) */
function visible(el) {
  if (!el || !el.isConnected) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return false;
  const cs = getComputedStyle(el);
  if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false;
  if (el.closest('[hidden], [aria-hidden="true"], [inert]')) return false;
  return r.right > 0 && r.left < innerWidth;
}
const findTarget = (step) => { for (const s of step.sel) { const el = [...document.querySelectorAll(s)].find(visible); if (el) return el; } return null; };

/** Безпечні відступи (виріз, «чубчик», смужка «додому») — з env() через пробний елемент */
let probe = null;
function insets() {
  if (!probe) {
    probe = h('div', { 'aria-hidden': 'true', style: { position: 'fixed', left: 0, top: 0, width: 0, height: 0, visibility: 'hidden', pointerEvents: 'none',
      paddingTop: 'env(safe-area-inset-top,0px)', paddingRight: 'env(safe-area-inset-right,0px)', paddingBottom: 'env(safe-area-inset-bottom,0px)', paddingLeft: 'env(safe-area-inset-left,0px)' } });
    document.body.append(probe);
  }
  const cs = getComputedStyle(probe);
  return { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
}
/** Видима область (динамічна висота Safari, масштаб) у координатах position:fixed */
function viewport() {
  const vv = window.visualViewport;
  return vv ? { x: vv.offsetLeft, y: vv.offsetTop, w: vv.width, h: vv.height } : { x: 0, y: 0, w: innerWidth, h: innerHeight };
}

let active = null;

/** Запустити екскурсію. auto — перший показ (не починати, якщо вже бачили) */
export async function startTour({ auto = false } = {}) {
  if (active || user() || (auto && tourDone())) return;
  // екскурсія починається з головної
  if (!/^#?\/?(home)?(\?.*)?$/.test(location.hash || '')) {
    location.hash = '#/home';
    await wait(60);
  }
  active = {};
  // головна домальовує план дня (скелет → картка): чекаємо першу ціль, щонайбільше ~3 с
  for (let i = 0; i < 30 && !findTarget(STEPS[0]); i++) await wait(100);
  await wait(auto ? 450 : 120);
  if (user() || !document.body) { active = null; return; }
  open();
}

function open() {
  const steps = STEPS;
  let idx = -1, target = null, ro = null, place = null, closing = false;
  const prevFocus = document.activeElement;

  const hole = h('div.tour-hole', { 'aria-hidden': 'true' });
  const block = h('div.tour-block', { 'aria-hidden': 'true' });
  const live = h('p.sr-only', { 'aria-live': 'polite', 'aria-atomic': 'true' });
  const mark = h('span.tour-mark', { 'aria-hidden': 'true' });
  const count = h('span.tour-count');
  const title = h('h2.tour-title#tour-title');
  const text = h('p.tour-text#tour-text');
  const dots = h('div.tour-dots', { 'aria-hidden': 'true' }, steps.map(() => h('i')));
  const skip = h('button.tour-skip', { type: 'button' });
  const next = h('button.tour-next', { type: 'button' });
  const card = h('div.tour-card', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tour-title', 'aria-describedby': 'tour-text', tabindex: '-1' },
    h('div.tour-glow', { 'aria-hidden': 'true' }),
    h('div.tour-top', mark, h('div.tour-head', count, title)),
    text,
    h('div.tour-foot', dots, h('div.tour-acts', skip, next)));
  const root = h('div.tour.first' + (reduced() ? '.still' : ''), hole, block, card, live);
  document.body.append(root);
  document.documentElement.classList.add('tour-on');

  // дотики й прокрутка під затемненням не доходять до сторінки
  const stopScroll = (e) => { if (!card.contains(e.target)) e.preventDefault(); };
  root.addEventListener('touchmove', stopScroll, { passive: false });
  root.addEventListener('wheel', stopScroll, { passive: false });

  skip.addEventListener('click', () => close(true));
  next.addEventListener('click', () => {
    if (steps[idx]?.final) { const href = next.dataset.href; close(true); if (href) location.hash = href; return; }
    go(idx + 1);
  });
  // клавіатура: Tab — лише в картці, Escape — закрити, стрілки — кроки
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); if (!steps[idx]?.final) go(idx + 1); return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); if (idx > 0) go(idx - 1, -1); return; }
    if (e.key === 'Tab') {
      const f = [skip, next].filter(b => !b.hidden);
      const i = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus();
    }
  };
  document.addEventListener('keydown', onKey, true);
  // фокус не тікає зі сторінки під затемненням (VoiceOver, клавіатура)
  const onFocus = (e) => { if (!card.contains(e.target)) { e.stopPropagation(); next.focus({ preventScroll: true }); } };
  document.addEventListener('focusin', onFocus, true);

  // поворот, зміна висоти Safari (панелі), масштаб, прокрутка — перерахунок у наступному кадрі
  let frame = 0;
  const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => place?.()); };
  const vv = window.visualViewport;
  addEventListener('resize', schedule);
  addEventListener('orientationchange', schedule);
  addEventListener('scroll', schedule, { passive: true });
  vv?.addEventListener('resize', schedule);
  vv?.addEventListener('scroll', schedule);
  const offAuth = onAuth((s) => { if (s) close(false); });
  const onHash = () => { if (!closing) close(false); };
  // перехід сторінкою (кнопка «назад») — екскурсію закриваємо, не позначаючи як переглянуту
  setTimeout(() => addEventListener('hashchange', onHash), 0);

  active = { close };
  go(0);

  /** Чи ціль у полі зору між шапкою й нижньою панеллю */
  function inView(el) {
    const r = el.getBoundingClientRect(), v = viewport();
    if (getComputedStyle(el).position === 'fixed' || el.closest('.quickbar-wrap, .app-header, .gg-bar, .drawer')) return true;
    const top = (document.querySelector('.app-header')?.getBoundingClientRect().bottom || 0) + 8;
    const bottom = v.y + v.h - (document.querySelector('.quickbar-wrap')?.getBoundingClientRect().height || 0) - 8;
    return r.top >= top && r.bottom <= bottom;
  }

  async function go(i, dir = 1) {
    // ціль кроку не видно (інший набір нижньої панелі, широкий екран) — крок пропускаємо
    let j = i;
    while (j >= 0 && j < steps.length && !findTarget(steps[j])) j += dir;
    if (j < 0 || j >= steps.length) { if (dir > 0) close(true); return; }
    idx = j;
    const step = steps[idx];
    target = findTarget(step);
    root.classList.add('moving');
    fill(step);
    // ціль поза екраном — спершу плавно прокрутити, дочекатися зупинки, потім підсвітити (без стрибків)
    if (!inView(target)) {
      target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
      let last = null, still = 0;
      for (let k = 0; k < 60 && still < 3; k++) {
        await raf();
        const y = target.getBoundingClientRect().top;
        still = last !== null && Math.abs(y - last) < 0.5 ? still + 1 : 0;
        last = y;
      }
    }
    if (closing) return;
    ro?.disconnect();
    ro = 'ResizeObserver' in window ? new ResizeObserver(schedule) : null;
    ro?.observe(target); ro?.observe(card);
    place = () => layout(step);
    layout(step);
    root.classList.remove('moving');
    // перший показ — без «виїзду» з кута: позиція одразу, далі кроки плавно
    if (root.classList.contains('first')) { await raf(); await raf(); root.classList.remove('first'); }
    next.focus({ preventScroll: true });
  }

  function fill(step) {
    mark.replaceChildren(ic(step.icon, { size: 22 }));
    count.textContent = `Крок ${idx + 1} з ${steps.length}`;
    title.textContent = step.title;
    text.textContent = step.text;
    [...dots.children].forEach((d, i) => { d.className = i === idx ? 'on' : i < idx ? 'past' : ''; });
    skip.textContent = step.final ? 'Продовжити огляд' : 'Пропустити';
    if (step.final) {
      next.replaceChildren(ic('key', { size: 18 }), h('span', 'Увійти'));
      next.dataset.href = '#/auth';
      signupOpen().then(open => {
        if (!open || !steps[idx]?.final || !card.isConnected) return;
        next.replaceChildren(ic('user-plus', { size: 18 }), h('span', 'Створити акаунт'));
        next.dataset.href = '#/auth?tab=up';
      });
    } else {
      delete next.dataset.href;
      next.replaceChildren(h('span', 'Далі'), ic('arrow-right', { size: 18 }));
    }
    live.replaceChildren(h('span', `Крок ${idx + 1} з ${steps.length}`), '. ', h('span', step.title), '. ', h('span', step.text));
  }

  /** Розмістити підсвічування й картку: над чи під ціллю — де більше місця; усе в межах safe-area */
  function layout(step) {
    if (!target?.isConnected) { const t = findTarget(step); if (!t) return; target = t; }
    const v = viewport(), s = insets();
    const r = target.getBoundingClientRect();
    const pad = step.pad ?? 6;
    // рамка (2 px) і сяйво (ще 4 px) малюються ЗОВНІ отвору — 8 px від краю екрана, щоб не обрізались (13.12, крок «Прогрес»)
    const left = Math.max(v.x + 8, r.left - pad), top = Math.max(v.y + 8, r.top - pad);
    const right = Math.min(v.x + v.w - 8, r.right + pad), bottom = Math.min(v.y + v.h - 8, r.bottom + pad);
    const hw = Math.max(0, right - left), hh = Math.max(0, bottom - top);
    hole.style.width = `${hw}px`;
    hole.style.height = `${hh}px`;
    hole.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    hole.style.borderRadius = `${Math.min(step.radius ?? 20, hw / 2, hh / 2)}px`;

    const gap = 14, side = 16;
    const minX = v.x + side + s.l, maxX = v.x + v.w - side - s.r;
    const cw = Math.min(400, maxX - minX);
    card.style.width = `${cw}px`;
    const ch = card.offsetHeight;
    const minY = v.y + s.t + 12, maxY = v.y + v.h - s.b - 12;
    const below = maxY - (bottom + gap), above = (top - gap) - minY;
    let y;
    if (below >= ch) y = bottom + gap;
    else if (above >= ch) y = top - gap - ch;
    else y = below >= above ? maxY - ch : minY;    // ціль більша за екран — картка поверх її краю
    y = Math.max(minY, Math.min(y, maxY - ch));
    const cx = (left + right) / 2;
    const x = Math.max(minX, Math.min(cx - cw / 2, maxX - cw));
    card.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
    card.dataset.side = y >= bottom ? 'below' : 'above';
  }

  function close(done) {
    if (closing) return;
    closing = true;
    if (done) markDone();
    cancelAnimationFrame(frame);
    ro?.disconnect();
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('focusin', onFocus, true);
    removeEventListener('resize', schedule);
    removeEventListener('orientationchange', schedule);
    removeEventListener('scroll', schedule);
    removeEventListener('hashchange', onHash);
    vv?.removeEventListener('resize', schedule);
    vv?.removeEventListener('scroll', schedule);
    offAuth();
    document.documentElement.classList.remove('tour-on');
    const end = () => { root.remove(); active = null; };
    if (reduced()) end();
    else { root.classList.add('out'); setTimeout(end, 220); }
    // фокус — туди, де був (або на кнопку екскурсії на плашці)
    const back = (prevFocus?.isConnected && prevFocus !== document.body) ? prevFocus : document.querySelector('.gg-bar-help');
    try { back?.focus({ preventScroll: true }); } catch { /* */ }
  }
}

/** Закрити екскурсію, якщо відкрита (вхід, перехід) */
export function closeTour() { active?.close?.(false); }
