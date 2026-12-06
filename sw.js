// Service worker: офлайн-кеш оболонки й контенту. AI і Supabase — завжди мережа.
const BUILD = '20261206183438';
const CACHE = `myenglish-${BUILD}`;
importScripts(`precache-list.js?v=${BUILD}`);

// self.PRECACHE: { './шлях': 'хеш вмісту' } (scripts/bump.sh). Старий формат — масив шляхів без хешів.
const LIST = Array.isArray(self.PRECACHE) ? Object.fromEntries(self.PRECACHE.map(u => [u, ''])) : (self.PRECACHE || {});
const HASH = 'x-me-hash';          // заголовок кешованої відповіді: хеш вмісту, з яким її збережено
// оболонка: без цих файлів застосунок не запуститься — встановлення без них не завершується (лишається стара версія)
const critical = (u) => u === './' || u === './index.html' || /^\.\/(js|css|vendor)\//.test(u);
// не потрібні для оболонки: шрифти для рідкісних символів (unicode-range) — кешуються під час першого використання
const lazy = (u) => /^\.\/fonts\/.*(latin-ext|greek)/.test(u);
const keyOf = (url) => { const p = new URL(url, self.registration.scope); return './' + p.pathname.slice(new URL(self.registration.scope).pathname.length); };

async function sha12(buf) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
  return [...d.slice(0, 6)].map(b => b.toString(16).padStart(2, '0')).join('');
}
/** Відповідь із позначкою хешу фактичного вмісту */
async function stamped(res) {
  const buf = await res.arrayBuffer();
  const headers = new Headers(res.headers);
  headers.set(HASH, await sha12(buf));
  return new Response(buf, { status: res.status, statusText: res.statusText, headers });
}
async function download(u, mode) {
  const res = await fetch(new Request(u, { cache: mode }));
  if (!res.ok || res.type !== 'basic') throw new Error(`${u}: ${res.status}`);
  return stamped(res);
}
/** Наші кеші: поточний першим, далі старіші версії (новіші першими) */
let cacheP = null;                  // відкритий поточний кеш (один раз на життя SW)
const current = () => (cacheP ||= caches.open(CACHE));
async function ourCaches() {
  const keys = (await caches.keys()).filter(k => k.startsWith('myenglish-'));
  return [CACHE, ...keys.filter(k => k !== CACHE).reverse()];
}
async function matchOurs(req, opts) {
  for (const k of await ourCaches()) {
    const hit = await (await caches.open(k)).match(req, opts);
    if (hit) return hit;
  }
  return undefined;
}

self.addEventListener('install', (e) => {
  // нова версія активується одразу, не чекаючи закриття всіх вкладок
  self.skipWaiting();
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const olds = await Promise.all((await ourCaches()).slice(1).map(k => caches.open(k)));
    const fromOld = async (u, hash) => {
      for (const o of olds) { const r = await o.match(u); if (r && (hash == null || r.headers.get(HASH) === hash)) return r; }
      return null;
    };
    const stats = { copied: 0, fetched: 0, lazy: 0, stale: 0 };
    const one = async (u, hash) => {
      // уже є (повторне встановлення тієї ж збірки) або незмінений файл зі старого кешу — без мережі
      const have = await c.match(u);
      if (have && hash && have.headers.get(HASH) === hash) return;
      const old = hash ? await fromOld(u, hash) : null;
      if (old) { await c.put(u, old); stats.copied++; return; }
      if (lazy(u)) { stats.lazy++; return; }
      try {
        // no-cache: умовний запит (304, якщо HTTP-кеш актуальний); вміст не той, що у списку (CDN ще не оновився) — ще раз повз HTTP-кеш
        let res = await download(u, 'no-cache').catch(() => download(u, 'reload'));
        if (hash && res.headers.get(HASH) !== hash) res = await download(u, 'reload').catch(() => res);
        // 2026-11-28: CDN ще віддає стару версію — не кладемо її в нову збірку (інакше старий модуль поруч із новими:
        // «Importing binding name … is not found»); файл оболонки → встановлення не завершується, браузер повторить оновлення пізніше
        // відмовляємось лише від гарантовано старого вмісту (такий самий уже лежить у попередньому кеші) — незнайомий вміст приймаємо, щоб оновлення не зависло
        if (hash && res.headers.get(HASH) !== hash && critical(u) && await fromOld(u, res.headers.get(HASH))) throw new Error(`${u}: stale content`);
        await c.put(u, res); stats.fetched++;
      } catch (err) {
        if (critical(u)) throw err;
        // необов'язковий файл: лишаємо попередню версію (з іншим хешем — наступне оновлення спробує знову)
        const stale = await fromOld(u, null);
        if (stale) { await c.put(u, stale); stats.stale++; }
      }
    };
    // невеликими партіями: не забиваємо повільний канал сотнею паралельних запитів
    const queue = Object.entries(LIST);
    const worker = async () => { while (queue.length) { const [u, hash] = queue.shift(); await one(u, hash); } };
    await Promise.all(Array.from({ length: 6 }, worker));
    console.info('sw install', BUILD, stats);
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('myenglish-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

const shell = async () => (await matchOurs('./index.html')) || (await matchOurs('./'));
/** Швидкий шлях: файл зі списку — точний ключ у поточному кеші (без ignoreSearch, що перебирає весь кеш) */
async function fromCurrent(req) {
  const k = keyOf(req.url);
  if (!(k in LIST)) return undefined;
  return (await current()).match(k);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;           // Supabase, Gemini — мимо кешу
  // записи озвучки (audio/*.m4a): Safari вантажить звук частинами (Range → 206) — віддаємо браузеру напряму, без кешу SW
  if (/\/audio\//.test(url.pathname) || /\.(m4a|mp3|wav)$/.test(url.pathname)) return;
  e.respondWith((async () => {
    // сторінка (index.html) — одразу з кешу цієї збірки: старт без очікування мережі (iPhone у метро, слабкий LTE).
    // Нова збірка приходить через оновлення SW (sw.js перевіряється при кожному відкритті): встановлення кладе в новий кеш
    // її index.html, активація → controllerchange → app.js перезавантажує сторінку один раз (як і раніше).
    // index.html з мережі в цей кеш не пишемо: інакше новий HTML поєднувався б зі старими js/css цієї збірки.
    if (req.mode === 'navigate') {
      // інші адреси (файл, відкритий напряму) — мережа, офлайн — оболонка
      const app = ['./', './index.html'].includes(keyOf(req.url));
      const cached = app ? await shell() : null;
      if (cached) return cached;
      try {
        const res = await fetch(req, { cache: 'no-store' });
        // кешу ще немає (перше відкриття до кінця встановлення) — зберігаємо, щоб наступний старт був офлайн-готовим
        if (app && res.ok && res.type === 'basic') e.waitUntil(stamped(res.clone()).then(async r => (await current()).put('./index.html', r)).catch(() => {}));
        return res;
      } catch { return (await shell()) || Response.error(); }
    }
    // решта — з кешу (поточна збірка, інакше попередні), інакше з мережі
    const hit = (await fromCurrent(req)) || await matchOurs(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    const k = keyOf(req.url);
    if (res.ok && res.type === 'basic') {
      // файли зі списку (зокрема «ліниві» шрифти) — з хешем, щоб наступна збірка взяла їх зі старого кешу
      const put = (k in LIST ? stamped(res.clone()) : Promise.resolve(res.clone())).then(async r => (await current()).put(k in LIST ? k : req, r));
      e.waitUntil(put.catch(() => {}));
    }
    return res;
  })());
});

// ---------- Web Push: нагадування (функція push, міграція 0011) ----------
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  const url = typeof d.url === 'string' && d.url.startsWith('#/') ? d.url : '#/';
  const tag = d.tag || 'myenglish-reminder';
  e.waitUntil(self.registration.showNotification(d.title || 'Speakavo', {
    body: d.body || '',
    tag,
    renotify: tag !== 'myenglish-reminder',   // нове повідомлення в тому ж чаті — знову звук/вібрація
    icon: 'assets/icons/icon-192.png',
    badge: 'assets/icons/badge-96.png',   // Android: дрібний значок у рядку стану — одноколірна бульбашка з «S» на прозорому (кольоровий там стає білим квадратом)
    lang: 'uk',
    data: { url },
  }).then(syncBadge));
});

// цифра на іконці застосунку (iOS 16.4+ на екрані «Додому», Android, комп'ютер).
// 2026-11-21 (власник: «на іконці 8, а заходжу — 1»): раніше бралась кількість сповіщень у Центрі сповіщень — туди накопичувались і вже прочитані.
// Тепер: цифра дзвіночка з останнього відкриття застосунку (застосунок надсилає її сюди й прибирає старі сповіщення) + нові сповіщення після того.
const BADGE_KEY = '/__badge';
async function badgeBase() {
  try { const r = await (await caches.open('me-badge')).match(BADGE_KEY); return r ? Number(await r.text()) || 0 : 0; } catch { return 0; }
}
async function syncBadge() {
  try {
    // цифра на іконці без дозволу сповіщень не показується (iOS, Android) — не чіпаємо (безголовий Chromium на цьому падав)
    if (!self.navigator.setAppBadge || (self.Notification && self.Notification.permission !== 'granted')) return;
    const n = (await badgeBase()) + (await self.registration.getNotifications()).length;
    n ? await self.navigator.setAppBadge(n) : await self.navigator.clearAppBadge();
  } catch { /* без підтримки — нічого */ }
}
self.addEventListener('message', (e) => {
  if (e.data?.type !== 'badge') return;
  const n = Math.max(0, Math.min(999, Number(e.data.n) || 0));
  e.waitUntil(caches.open('me-badge').then(c => c.put(BADGE_KEY, new Response(String(n)))).then(syncBadge).catch(() => {}));
});

// Браузер сам оновив підписку (Android/iOS після оновлення системи чи браузера): підписуємось знову з тими самими параметрами;
// новий endpoint застосунок запише на сервер під час наступного відкриття (ensurePush у js/push.js), старий сервер прибере за 410
self.addEventListener('pushsubscriptionchange', (e) => {
  const opts = e.oldSubscription?.options;
  if (!opts?.applicationServerKey) return;
  e.waitUntil(self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: opts.applicationServerKey }).catch(() => {}));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  syncBadge();
  const hash = e.notification.data?.url || '#/';
  const target = new URL(hash, self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = wins.find(c => c.url.startsWith(self.registration.scope));
    if (win) {
      // відкритий застосунок: переходимо за адресою (лише зміна #) і показуємо вікно
      const c = await win.navigate(target).catch(() => null);
      return (c || win).focus();
    }
    return self.clients.openWindow(target);
  })());
});
