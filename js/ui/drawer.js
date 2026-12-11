// Бокове меню (сендвіч)
import { h, ic, clear } from './dom.js';
import { byId, TOP, MENU, menuItemOf } from '../nav.js';
import { S } from '../strings.js';
import * as store from '../store.js';
import { weekSeconds } from '../stats.js';
import { user, signOut } from '../supa.js';
import { go } from '../router.js';
import { pushModal } from './modal.js';
import { markVisited, newMenuKeys } from '../start.js';
import { tierNow, TIER_NAME } from '../freeze.js';
import { t } from '../i18n.js';

let drawer, scrim, list, profileBox, current = 'home', listLevel = null;
const COURSE_ITEM = { id: 'course', label: 'Курс Pre-A1', icon: 'graduation-cap', href: '#/course', ids: ['course'] };

export function initDrawer() {
  scrim = h('div.scrim', { onclick: close });
  list = h('nav', { 'aria-label': S.menu });
  profileBox = h('div.profile');
  drawer = h('aside.drawer#drawer', { 'data-tour': 'drawer', 'aria-label': S.menu, 'aria-hidden': 'true', tabindex: '-1' },
    h('div.brand', h('div.logo', 'S'), h('span.wordmark', h('b', 'Speak'), 'avo')), list, profileBox);
  document.body.append(scrim, drawer);
  renderList();
  renderProfile();
  store.on(t => { if (t === 'sessions' || t === 'profile') renderProfile(); if ((t === 'profile' || t === 'synced') && store.settings().level !== listLevel) renderList(); });

  // відкривається кнопкою; закривається тапом по фону, пунктом, Esc або свайпом уліво (лише вліво — вправо не тягнеться)
  scrim.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  swipeToClose(drawer);
  pressFeedback(drawer);
  swipeToClose(scrim);

  if (store.settings().pinDrawer !== false) document.body.classList.add('drawer-pinned');
  // доступність: закрите меню поза екраном — inert (не в Tab-порядку), закріплене на широкому екрані — видиме для читачів екрана
  // перехід «назад» (жест iOS) при відкритому меню — закриваємо, інакше сторінка лишається заблокованою
  addEventListener('hashchange', () => close());
  wide.addEventListener('change', syncA11y);
  new MutationObserver(syncA11y).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  syncA11y();
}

const wide = matchMedia('(min-width:1100px)');
function syncA11y() {
  if (!drawer) return;
  const visible = drawer.classList.contains('open') || (wide.matches && document.body.classList.contains('drawer-pinned'));
  drawer.inert = !visible;
  if (visible) drawer.removeAttribute('aria-hidden'); else drawer.setAttribute('aria-hidden', 'true');
}

// Меню: три головні плитки, три групи плиток по дві в ряд (MENU у js/nav.js) — усе на одному екрані, без розкривання.
// Активна плитка — пункт, що містить поточний розділ (Картки й Словник — «Слова»).
function renderList() {
  clear(list);
  listLevel = store.settings().level;
  const tile = (key, { href, icon, label }, cls = '') => h(`a.tile-nav${cls}`, { href, dataset: { key, icon }, onclick: () => { try { markVisited(key); } catch { /* */ } close(); } },
    h('span.tn-ico', ic(icon, { size: 22 })), h('span.tn-label', label));
  list.append(h('div.nav-top', TOP.map(id => {
    const s = byId[id];
    return tile(id, { href: s.href, icon: s.icon, label: id === 'tutor' ? 'Вчитель' : s.label }, '.top');
  })));
  // рівень A0 (Pre-A1): «Курс Pre-A1» — першим у «Вивчати» (js/pages/course.js)
  const a0 = store.settings().level === 'A0';
  for (const g0 of MENU) {
    const g = a0 && g0.id === 'learn' ? { ...g0, items: [COURSE_ITEM, ...g0.items] } : g0;
    list.append(h('section.nav-group', { 'aria-labelledby': `nav-g-${g.id}` },
      h('div.nav-group-label', { id: `nav-g-${g.id}` }, g.label),
      // 3 у ряд; неповний останній ряд розтягується на всю ширину (без «дірок»)
      h('div.nav-grid', g.items.map((it, i) => {
        const rest = g.items.length % 3, wide = rest && i >= g.items.length - rest;
        return tile(it.id, it, wide ? (rest === 1 ? '.wide.full' : '.wide') : '');
      }))));
  }
  paintActive();
}
function paintActive() {
  if (!list) return;
  const key = TOP.includes(current) ? current : /^#\/course(\/|\?|$)/.test(location.hash) ? 'course' : (menuItemOf(current)?.id || '');
  // «Нове» — розділи, яких новий учень ще не відкривав (перші 14 днів після знайомства, до 3 одночасно; js/start.js)
  let fresh = new Set();
  try {
    if (key) markVisited(key);
    if (/^#\/tutor\?(.*&)?mode=voice/.test(location.hash)) markVisited('voice');   // голос — розділ «Вчитель» з параметром
    if (/^#\/abc(\/|\?|$)/.test(location.hash)) markVisited('abc');   // «Алфавіт і звуки» (рівень A0) — для кроку «Мого дня» і «Старту»
    fresh = newMenuKeys();
  } catch { /* */ }
  list.querySelectorAll('a.tile-nav').forEach(a => {
    const on = a.dataset.key === key;
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    a.querySelector('.tn-ico').replaceChildren(ic(a.dataset.icon, { size: 22, fill: on }));
    const badge = a.querySelector('.tn-new');
    if (fresh.has(a.dataset.key)) { if (!badge) a.append(h('span.tn-new', { 'aria-hidden': 'true' }, 'Нове')); }
    else badge?.remove();
    const lbl = a.querySelector('.tn-label')?.textContent || '';
    if (fresh.has(a.dataset.key)) a.setAttribute('aria-label', `${lbl}, нове`); else a.removeAttribute('aria-label');
  });
}

/** Тариф учня — пілюля біля імені (власник 2026-12-09: «щоб видно було, який в тебе тариф») */
function tierPill() {
  const tier = tierNow();
  if (!tier) return null;
  // 2026-12-11 (власник: «щоб тарифний план був легко доступний»): пілюля — посилання на сторінку тарифів
  return h('a.tx-pill.pc-tier' + (tier === 'premium' || tier === 'max' || tier === 'trial' ? '.accent' : ''),
    { href: '#/premium', onclick: close, 'aria-label': `${t('Тариф')}: ${TIER_NAME[tier]}` }, TIER_NAME[tier], ic('caret-right', { size: 10 }));
}
window.addEventListener('me:tier-changed', () => renderProfile());

export function renderProfile() {
  if (!profileBox) return;
  const u = user();
  const name = (store.prof().about?.name || '').trim();
  const mini = (href, icon, label) => h('a.pc-btn', { href, onclick: close, 'aria-label': label, title: label }, ic(icon, { size: 20 }), h('span', label));
  clear(profileBox).append(h('div.profile-card.pc',
    // аватар та ім'я — профіль; пілюля тарифу під ім'ям — окреме посилання на тарифи (вкладені посилання неможливі — тому не один <a>)
    h('div.pc-me',
      h('a.pc-ava', { href: '#/profile', onclick: close, 'aria-label': t('Профіль') }, h('div.level-badge', ic('user', { size: 22 }))),
      h('div.grow', { style: { minWidth: 0 } },
        h('a.pc-name', { href: '#/profile', onclick: close }, name || (u ? (u.email || '').split('@')[0] : 'Гість')),
        tierPill() ? h('div.pc-sub', tierPill()) : h('div.xs.dim.pc-sub', h('span.pc-n', `${S.weekTime}: ${Math.round(weekSeconds() / 60)} хв`)))),
    h('div.pc-row',
      Object.assign(mini('#/friends', 'users', 'Друзі'), { id: 'pc-friends' }),
      mini('#/settings', 'gear-six', 'Налаштування'),
      mini('#/support', 'question', 'Підтримка'),
      u ? h('button.pc-btn', { type: 'button', onclick: async () => { await signOut(); close(); } }, ic('sign-out', { size: 20 }), h('span', S.logout))
        : h('a.pc-btn.accent', { href: '#/auth', onclick: close }, ic('key', { size: 20 }), h('span', S.login)))));
}

export function setActive(id) {
  current = id;
  paintActive();
}

// iOS ігнорує overflow:hidden на body — фіксуємо сторінку і повертаємо прокрутку після закриття
let savedY = 0;
function lockScroll(on) {
  const b = document.body;
  if (on) {
    if (b.classList.contains('drawer-open') || matchMedia('(min-width:1100px)').matches && b.classList.contains('drawer-pinned')) return;
    savedY = window.scrollY;
    b.style.top = `-${savedY}px`;
    b.classList.add('drawer-open');
  } else if (b.classList.contains('drawer-open')) {
    b.classList.remove('drawer-open');
    b.style.top = '';
    window.scrollTo(0, savedY);
  }
}

let popModal = null;
export function open() {
  if (drawer.classList.contains('open')) return;
  drawer.classList.add('open'); scrim.classList.add('open');
  lockScroll(true);
  syncA11y();
  popModal = pushModal([drawer, scrim], close);   // Tab не виходить за меню, Escape закриває лише його
  unreadBadge();
  // фокус на саму панель (без видимої рамки), щоб не обводити пункт меню
  drawer.focus({ preventScroll: true, focusVisible: false });
}
export function close() {
  if (!drawer?.classList.contains('open')) return;
  drawer.classList.remove('open'); scrim.classList.remove('open');
  lockScroll(false);
  popModal?.(); popModal = null;
  syncA11y();
  // фокус на кнопку меню повертаємо лише при роботі з клавіатури; після дотику — без обведення кнопки
  // режим клавіатури — клас html.kbd (js/app.js)
  if (document.documentElement.classList.contains('kbd')) document.querySelector('.btn-menu')?.focus({ preventScroll: true });
  else if (drawer.contains(document.activeElement)) document.activeElement.blur();
}
/** Свайп уліво по відкритому меню: панель їде за пальцем, відпускання далі 30% ширини або швидкий змах — закриває */
function swipeToClose(el) {
  let x0 = 0, y0 = 0, t0 = 0, dx = 0, mode = null;
  const reset = () => { drawer.style.transition = drawer.style.transform = scrim.style.transition = scrim.style.opacity = ''; };
  el.addEventListener('touchstart', (e) => {
    if (!drawer.classList.contains('open') || e.touches.length > 1) { mode = 'none'; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); dx = 0; mode = null;
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (mode === 'none' || mode === 'v') return;
    const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
    if (!mode) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      mode = Math.abs(mx) > Math.abs(my) ? 'h' : 'v';  // фіксуємо напрямок: вертикальний — прокрутка списку
      if (mode === 'v') return;
      drawer.style.transition = scrim.style.transition = 'none';
    }
    if (e.cancelable) e.preventDefault();
    dx = Math.min(0, mx);
    const w = drawer.offsetWidth;
    drawer.style.transform = `translateX(${dx}px)`;
    scrim.style.opacity = String(1 + dx / w);
  }, { passive: false });
  const end = () => {
    if (mode !== 'h') { mode = null; return; }
    mode = null;
    const w = drawer.offsetWidth, v = dx / Math.max(1, Date.now() - t0);
    reset();
    if (dx < -w * 0.3 || (dx < -20 && v < -0.4)) close();
  };
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', () => { mode = null; reset(); });
}

export function toggle() { drawer.classList.contains('open') ? close() : open(); }

/**
 * Відгук на дотик у меню: пункт під пальцем підсвічений, поки палець тримається (а не лише «моргає»);
 * якщо палець поїхав (прокрутка/свайп) — підсвітку знімаємо. На сенсорі — touch-події (iOS скасовує pointer-події
 * під час довгого утримання), мишею — pointer-події.
 */
function pressFeedback(root) {
  const SEL = 'a.tile-nav, .profile-card a, .pc-btn';
  let el = null, x0 = 0, y0 = 0, t = 0;
  const press = (target, x, y) => { clearTimeout(t); if (el && el !== target) el.classList.remove('pressed'); el = target; x0 = x; y0 = y; el.classList.add('pressed'); };
  const drop = () => { if (el) { el.classList.remove('pressed'); el = null; } };
  const release = () => { clearTimeout(t); if (el) { const e = el; el = null; t = setTimeout(() => e.classList.remove('pressed'), 120); } };
  const moved = (x, y) => { if (el && Math.hypot(x - x0, y - y0) > 10) drop(); };
  root.addEventListener('touchstart', (e) => { const tg = e.target.closest(SEL); if (tg && e.touches.length === 1) press(tg, e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
  root.addEventListener('touchmove', (e) => moved(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
  root.addEventListener('touchend', release, { passive: true });
  root.addEventListener('touchcancel', drop, { passive: true });
  root.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') { const tg = e.target.closest(SEL); if (tg) press(tg, e.clientX, e.clientY); } }, { passive: true });
  root.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') moved(e.clientX, e.clientY); }, { passive: true });
  root.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') release(); }, { passive: true });
  root.addEventListener('scroll', drop, { passive: true, capture: true });
  // довге утримання не відкриває системне меню посилання (iOS) — інакше воно забирає дотик
  root.addEventListener('contextmenu', (e) => { if (e.target.closest(SEL)) e.preventDefault(); });
}

/** Нові повідомлення друзів — цифра на «Друзі» в картці профілю (чати — лише після входу; модуль чатів вантажиться лише тут) */
let badgeAt = 0;
function unreadBadge() {
  if (!user() || Date.now() - badgeAt < 30000) return;
  badgeAt = Date.now();
  import('../chat.js').then(m => m.listChats()).then((rows) => {
    const n = (rows || []).reduce((a, c) => a + (c.muted ? 0 : c.unread || 0), 0);
    const btn = document.getElementById('pc-friends');
    if (!btn) return;
    btn.querySelector('.pc-badge')?.remove();
    btn.setAttribute('href', n ? '#/friends/chats' : '#/friends');
    btn.setAttribute('aria-label', n ? `Друзі: ${n} нових повідомлень` : 'Друзі');
    if (n) btn.append(h('span.pc-badge', { 'aria-hidden': 'true' }, n > 99 ? '99+' : String(n)));
  }).catch(() => {});
}
