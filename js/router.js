// Hash-роутер: #/cards, #/tutor?mode=voice, #/grammar/present-perfect
const routes = new Map();
let current = null;     // { name, cleanup }
let notFound = null;
const listeners = new Set();

const STALE_ERR = /binding|does not provide an export|not found|dynamically imported module|Importing a module script failed|error loading dynamically/i;
/** Перезавантаження через застарілі модулі — не частіше ніж раз на 30 с (інакше справжня помилка зациклила б перезавантаження) */
function staleReload() {
  try {
    const last = Number(sessionStorage.getItem('me:stale-reload')) || 0;
    // уже перезавантажували, а модуль знову старий — він у кеші Service Worker: очищаємо кеш і SW, беремо все з мережі (раз на 10 хв)
    if (Date.now() - last < 30000) {
      const purged = Number(sessionStorage.getItem('me:stale-purge')) || 0;
      if (Date.now() - purged < 600000 || !('caches' in window)) return false;
      sessionStorage.setItem('me:stale-purge', String(Date.now()));
      window.__meReloading = true;
      Promise.all([
        caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('myenglish-')).map(k => caches.delete(k)))),
        navigator.serviceWorker?.getRegistrations?.().then(rs => Promise.all(rs.map(r => r.unregister()))),
      ]).catch(() => {}).finally(() => location.reload());
      return true;
    }
    sessionStorage.setItem('me:stale-reload', String(Date.now()));
  } catch { /* без sessionStorage — пробуємо один раз */ if (window.__meReloading) return false; }
  window.__meReloading = true;
  location.reload();
  return true;
}
export function route(name, loader) { routes.set(name, loader); }
// Сторож маршрутів (js/guest.js): (r) → чи закрито; закритий маршрут рендерить gate замість сторінки
let guard = null;
export function setGuard(blocked, gate) { guard = { blocked, gate }; }
export function fallback(fn) { notFound = fn; }
export function onRoute(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function parse(hash = location.hash) {
  const raw = hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const name = parts[0] || 'home';
  return { name, parts: parts.slice(1), query: Object.fromEntries(new URLSearchParams(qs || '')), path: '/' + parts.join('/') };
}

export function go(path, { replace = false } = {}) {
  const h = '#' + (path.startsWith('/') ? path : '/' + path);
  if (location.hash === h) { render(); return; }
  if (replace) { history.replaceState(null, '', h); render(); }
  else location.hash = h;
}

let navCount = 0;
export function back(fallbackPath = '/') {
  if (navCount > 1) history.back();
  else go(fallbackPath, { replace: true });
}

/**
 * Зареєструвати прибирання для сторінки, яка ще рендериться (напр. голосова сесія чекає тапу).
 * view — контейнер сторінки; якщо користувач уже пішов (контейнер від'єднано), fn виконується одразу.
 */
export function onLeave(view, fn) {
  if (!view?.isConnected) { try { fn(); } catch (e) { console.error(e); } return; }
  const host = view.closest('[data-page]') || view;
  (host.__leave ||= []).push(fn);
}
function leave(host) {
  for (const fn of host?.__leave || []) { try { fn(); } catch (e) { console.error(e); } }
  if (host) host.__leave = [];
}

// Позиція прокрутки списків: «назад» повертає туди, де користувач був
// Кожен запис історії отримує номер (час створення): менший номер при переході = «назад»
const scrollPos = new Map();
let lastHash = location.hash, curIdx = 0;

let renderSeq = 0;
export async function render() {
  navCount++;
  const r = parse();
  const seq = ++renderSeq;
  scrollPos.set(lastHash, window.scrollY);
  lastHash = location.hash;
  let idx = history.state?.idx;
  // номер = час створення запису: працює й після перезавантаження сторінки
  if (idx == null) { idx = Date.now(); try { history.replaceState({ idx }, ''); } catch { /* */ } }
  const isBack = idx < curIdx;
  curIdx = idx;
  const restoreY = isBack ? scrollPos.get(location.hash) || 0 : 0;
  if (current?.cleanup) { try { current.cleanup(); } catch (e) { console.error(e); } }
  leave(current?.host);
  // стара сторінка вже прибрана — поки вантажиться нова, вона не реагує на дотики
  if (current?.host) current.host.inert = true;
  current = null;
  const loader = routes.get(r.name);
  const view = document.getElementById('view');
  // кожна сторінка рендериться у власний контейнер: запізнілий async-рендер попередньої сторінки
  // пише у від'єднаний вузол і не перекриває нову сторінку
  const host = document.createElement('div');
  host.dataset.page = r.name;
  if (!loader) { view.replaceChildren(host); current = { name: r.name, cleanup: null, host }; listeners.forEach(fn => fn(r)); notFound?.(host, r); return; }
  if (guard?.blocked(r)) { view.replaceChildren(host); current = { name: r.name, cleanup: null, host }; window.scrollTo(0, 0); listeners.forEach(fn => fn(r)); guard.gate(host, r); return; }
  // перше відкриття розділу (модуль іще не завантажено) або повільні дані сторінки — легка заглушка через 150 мс
  // нова збірка вже керує сторінкою (controllerchange), а в пам'яті — модулі старої: нову сторінку не вантажимо поверх них, а перезавантажуємо застосунок
  if (window.__meStale && staleReload()) return;
  const ph = placeholder(view, host, seq);
  try {
    const mod = await loader();
    if (seq !== renderSeq) return;            // користувач вже пішов далі
    if (host.parentNode !== view || view.childNodes.length !== 1) view.replaceChildren(host);
    current = { name: r.name, cleanup: null, host };
    view.className = '';
    // анімація входу — на новому контейнері сторінки: вона стартує сама, без примусового перерахунку розмітки
    // клас знімається після анімації: інакше (iOS Safari) контейнер лишається стековим контекстом і «базою» для position:fixed —
    // повноекранні вікна (голос, тест) опиняються під шапкою й стискаються
    host.className = 'page-enter';
    const done = () => host.classList.remove('page-enter');
    host.addEventListener('animationend', done, { once: true });
    host.addEventListener('animationcancel', done, { once: true });
    setTimeout(done, 400);
    window.scrollTo(0, 0);
    listeners.forEach(fn => fn(r));
    const cleanup = await mod.default(host, r);
    if (seq !== renderSeq) { try { cleanup?.(); } catch (e) { console.error(e); } return; }
    current.cleanup = cleanup;
    if (restoreY) requestAnimationFrame(() => window.scrollTo(0, restoreY));
  } catch (e) {
    console.error(e);
    // модуль нової збірки не зв'язався зі старими в пам'яті («Importing binding name … is not found», 2026-11-16) або файл недоступний — один раз перезавантажуємо
    if (STALE_ERR.test(String(e?.message || e)) && staleReload()) return;
    if (seq === renderSeq) { if (host.parentNode !== view) view.replaceChildren(host); host.textContent = 'Помилка завантаження сторінки: ' + e.message; }
  } finally {
    ph.done();
  }
}

/**
 * Заглушка «Завантаження…»: з'являється, лише якщо за 150 мс сторінка нічого не показала.
 * Поки модуль вантажиться — займає місце старої сторінки; далі зникає, щойно сторінка додасть свій вміст.
 */
function placeholder(view, host, seq) {
  let el = null, mo = null;
  const t = setTimeout(() => {
    if (seq !== renderSeq || host.childNodes.length) return;
    el = document.createElement('div');
    el.className = 'empty';
    el.style.minHeight = '60vh';
    el.setAttribute('role', 'status');
    const p = document.createElement('p');
    p.textContent = 'Завантаження…';
    el.append(p);
    host.append(el);
    if (host.parentNode !== view) view.replaceChildren(host);
    mo = new MutationObserver(() => { if (host.childNodes.length > 1 || !el.isConnected) done(); });
    mo.observe(host, { childList: true });
  }, 150);
  function done() {
    clearTimeout(t);
    mo?.disconnect();
    if (el?.parentNode === host) el.remove();
  }
  return { done };
}

export function start() {
  window.addEventListener('hashchange', render);
  render();
}
