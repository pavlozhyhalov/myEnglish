// Локальний стан (IndexedDB) + синхронізація з Supabase (last-write-wins за updated_at).
// Локальна копія — кеш і черга офлайн-змін; Supabase — джерело правди після входу.
import { DEFAULTS, LIMITS } from './config.js';

export const TABLES = ['decks', 'cards', 'reviews', 'lessons_progress', 'mistakes', 'sessions', 'tutor_chats', 'tests'];

// Колонки таблиць у БД — на сервер відправляємо лише їх
const COLUMNS = {
  decks: ['id', 'name', 'enabled', 'builtin', 'updated_at', 'deleted'],
  cards: ['id', 'deck_id', 'en', 'uk', 'ipa', 'pos', 'examples', 'tags', 'extra', 'due', 'stability', 'difficulty',
    'elapsed_days', 'scheduled_days', 'learning_steps', 'reps', 'lapses', 'state', 'last_review', 'created_at', 'updated_at', 'deleted'],
  reviews: ['id', 'card_id', 'rating', 'state', 'ts', 'elapsed', 'updated_at', 'deleted'],
  lessons_progress: ['id', 'best', 'last_score', 'attempts', 'completed_at', 'next_review', 'review_stage', 'updated_at', 'deleted'],
  mistakes: ['id', 'wrong', 'right', 'type', 'rule', 'explanation_uk', 'source', 'count', 'streak', 'resolved', 'ref', 'created_at', 'updated_at', 'deleted'],
  sessions: ['id', 'type', 'seconds', 'xp', 'day', 'ts', 'ref', 'updated_at', 'deleted'],
  tutor_chats: ['id', 'mode', 'scenario', 'title', 'messages', 'summary', 'seconds', 'created_at', 'updated_at', 'deleted'],
  tests: ['id', 'type', 'ref', 'scores', 'details', 'created_at', 'updated_at', 'deleted'],
};
// Скільки днів історії тримати локально (решта — лише на сервері)
const LOCAL_KEEP_DAYS = { reviews: 120, sessions: 400 };

const data = Object.fromEntries(TABLES.map(t => [t, new Map()]));
let profile = { data: {}, updated_at: null };
let dirty = new Set();            // "table|id" або "profile"
// lastPull — курсор за серверним synced_at (v: 2); старі курсори за updated_at скидаються
let meta = { lastPull: {}, userId: null, v: 2 };
const listeners = new Set();

// ---------- Безкоштовний рівень: прогрес не зберігається (власник 2026-12-08) ----------
// «Зберігся на пробному, а потім не зберігається без према; купив прем — все продовжується». У цьому режимі заняття працюють,
// але зміни живуть лише в пам'яті до перезапуску: без IndexedDB, черги й відправки (сервер теж відкидає — міграція 0063).
// Те, що вже збережено (пробний період), читається як завжди; профіль і налаштування зберігаються. Вмикає js/freeze.js за рівнем.
let frozen = false;
export const frozenActive = () => frozen;
/** Увімкнути/вимкнути «заморожений» режим. Вимкнення (купив Premium) — таблиці заново з пристрою (без змін цієї сесії) і синхронізація */
export async function setFrozen(v) {
  v = !!v;
  if (v === frozen) return;
  frozen = v;
  if (v) { emit('frozen'); return; }
  const [m, ...tables] = await Promise.all([kvGet('meta'), ...TABLES.map(t => kvGet('t:' + t))]);
  if (m) meta = { lastPull: {}, ...m, v: 2 };
  TABLES.forEach((t, i) => { data[t].clear(); for (const row of tables[i] || []) data[t].set(row.id, row); });
  TABLES.forEach(emit); emit('frozen');
  queueSync(100);
}

// ---------- IndexedDB (key-value) ----------
let dbp = null;
function idb() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const rq = indexedDB.open('myenglish', 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
  return dbp;
}
async function kvGet(key) {
  try {
    const db = await idb();
    return await new Promise((res, rej) => {
      const rq = db.transaction('kv').objectStore('kv').get(key);
      rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
    });
  } catch { try { return JSON.parse(localStorage.getItem('me:' + key)); } catch { return undefined; } }
}
const pendingSave = new Set();
let saveTimer = null;
function scheduleSave(key) {
  // безкоштовний рівень: прогрес (таблиці й курсор синхронізації) на пристрій не пишеться — лише профіль і черга
  if (frozen && key !== 'profile' && key !== 'dirty') return;
  pendingSave.add(key);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 100);
}
// Усі відкладені ключі — одним readwrite-транзакцією, викликаною синхронно (без await між put):
// при закритті вкладки (pagehide) чекати не можна, а окремі транзакції могли зберегти t:cards без dirty
// (зміна лишалася локально, але не синхронізувалась).
let dbHandle = null;
idb().then(db => { dbHandle = db; }, () => {});
function snapshot(k) {
  if (k === 'profile') return profile;
  if (k === 'dirty') return [...dirty];
  if (k === 'meta') return meta;
  return [...data[k].values()];
}
const storeKey = (k) => (k === 'profile' || k === 'dirty' || k === 'meta') ? k : 't:' + k;
export function flush() {
  clearTimeout(saveTimer);
  const keys = [...pendingSave]; pendingSave.clear();
  if (!keys.length) return Promise.resolve();
  const entries = keys.map(k => [storeKey(k), snapshot(k)]);
  const journaled = [...journalRows.keys()];
  const fallback = () => { for (const [key, val] of entries) { try { localStorage.setItem('me:' + key, JSON.stringify(val)); } catch { /* квота */ } } };
  const write = (db) => new Promise((res) => {
    try {
      const tx = db.transaction('kv', 'readwrite');
      const os = tx.objectStore('kv');
      for (const [key, val] of entries) os.put(val, key);
      tx.oncomplete = () => { for (const k of journaled) journalRows.delete(k); if (!journalRows.size) clearJournal(); res(); };
      tx.onerror = tx.onabort = () => { fallback(); res(); };
    } catch { fallback(); res(); }
  });
  if (dbHandle) return write(dbHandle);
  return idb().then(write, () => fallback());
}
// Журнал: браузер не завжди встигає завершити транзакцію IndexedDB під час закриття/перезавантаження,
// тому змінені, ще не збережені рядки синхронно дублюються в localStorage і відновлюються під час load().
const journalRows = new Map();   // "table|id" → рядок
const JOURNAL = 'me:journal';
function clearJournal() { try { localStorage.removeItem(JOURNAL); } catch { /* недоступно */ } }
function writeJournal() {
  if (!journalRows.size && !pendingSave.has('profile')) return;
  try {
    localStorage.setItem(JOURNAL, JSON.stringify({ userId: meta.userId, rows: [...journalRows].map(([k, r]) => [k.split('|')[0], r]), profile: pendingSave.has('profile') ? profile : null }));
  } catch { /* квота — лишається звичайне збереження */ }
}
function saveNow() { writeJournal(); flush(); }
window.addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });

// ---------- Завантаження ----------
export async function load() {
  const [p, d, m, ...tables] = await Promise.all([kvGet('profile'), kvGet('dirty'), kvGet('meta'), ...TABLES.map(t => kvGet('t:' + t))]);
  if (p) profile = p;
  if (d) dirty = new Set(d);
  if (m) meta = { lastPull: {}, ...m };
  if (meta.v !== 2) meta = { ...meta, lastPull: {}, v: 2 };
  TABLES.forEach((t, i) => { for (const row of tables[i] || []) data[t].set(row.id, row); });
  applyJournal();
  housekeeping();
  // гість (без входу): приклад учня лише в пам'яті (js/demo.js) — до першого рендера, щоб шапка й сторінки вже були «живі»
  try { await (await import('./demo.js')).initDemo(); } catch (e) { console.warn('demo', e); }
}

function applyJournal() {
  let j = null;
  try { j = JSON.parse(localStorage.getItem(JOURNAL)); } catch { /* пошкоджений */ }
  if (!j || (j.userId || null) !== (meta.userId || null)) { clearJournal(); return; }
  for (const [t, r] of j.rows || []) {
    if (!data[t] || !r?.id) continue;
    const cur = data[t].get(r.id);
    if (cur && cur.updated_at && r.updated_at && cur.updated_at > r.updated_at) continue;
    data[t].set(r.id, r); dirty.add(t + '|' + r.id); journalRows.set(t + '|' + r.id, r); scheduleSave(t);
  }
  if (j.profile && (!profile.updated_at || (j.profile.updated_at || '') > profile.updated_at)) { profile = j.profile; dirty.add('profile'); scheduleSave('profile'); }
  scheduleSave('dirty');
}

function housekeeping() {
  const now = Date.now();
  for (const [t, days] of Object.entries(LOCAL_KEEP_DAYS)) {
    const cut = now - days * 864e5;
    for (const [id, r] of data[t]) if (Date.parse(r.ts) < cut && !dirty.has(t + '|' + id)) data[t].delete(id);
  }
  // Повний текст розмов — 30 днів, далі лише підсумок
  const cut = now - LIMITS.chatRetentionDays * 864e5;
  // лише локально, без позначки «змінено»: сервер чистить сам (purge_old_chats), а touch() міг би воскресити розмову, видалену на іншому пристрої
  for (const r of data.tutor_chats.values()) {
    if (r.messages && !r.deleted && Date.parse(r.created_at) < cut) { r.messages = null; scheduleSave('tutor_chats'); }
  }
}

// ---------- Події ----------
export function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(table) { listeners.forEach(fn => { try { fn(table); } catch (e) { console.error(e); } }); }

// ---------- Демо для гостя (js/demo.js, рішення власника 2026-11-29) ----------
// Поки ніхто не ввійшов, сторінки читають приклад учня з пам'яті, а будь-який запис іде туди ж. Справжні дані (data, profile),
// черга dirty, журнал і IndexedDB демо не бачать; після входу демо вимикається (setDemo(null)) і далі все як завжди.
let demo = null;                   // { data: { table: Map }, prof: {}, settings: {} }
const demoObjs = new WeakSet();    // рядки демо: якщо сторінка допише такий рядок уже після входу — він не потрапить у справжні дані
export const demoActive = () => !!demo;
/** Увімкнути (знімок з js/demo.js) або вимкнути (null) демо; сторінки отримують події всіх таблиць */
export function setDemo(snap) {
  if (snap) {
    const d = Object.fromEntries(TABLES.map(t => [t, new Map()]));
    for (const t of TABLES) for (const r of snap[t] || []) { demoObjs.add(r); d[t].set(r.id, r); }
    demo = { data: d, prof: { ...(snap.profile || {}) }, settings: { ...(snap.settings || {}) } };
    demoProfSettings();
  } else if (!demo) return;
  else demo = null;
  TABLES.forEach(emit); emit('profile');
}
/** prof().settings у демо — налаштування гостя (тема, мова…) поверх налаштувань прикладу */
function demoProfSettings() { if (demo) demo.prof.settings = { ...demo.settings, ...(profile.data.settings || {}) }; }
const rows = (t) => (demo ? demo.data[t] : data[t]);
function demoPut(table, row) {
  if (!row.id) row.id = uid();
  const now = nowIso();
  if (!row.created_at && COLUMNS[table].includes('created_at')) row.created_at = now;
  row.updated_at = now;
  demoObjs.add(row);
  demo.data[table].set(row.id, row);
}
/** Запис рядка з демо після входу — відкидаємо (справжні дані й синхронізація прикладу не отримують) */
const staleDemo = (row) => !demo && row && demoObjs.has(row);

// ---------- CRUD ----------
const T = (s) => (s ? Date.parse(s) || 0 : 0);
export const nowIso = () => new Date().toISOString();
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export function get(table, id) { const r = rows(table).get(id); return r && !r.deleted ? r : undefined; }
export function all(table) { return [...rows(table).values()].filter(r => !r.deleted); }
export function count(table) { let n = 0; for (const r of rows(table).values()) if (!r.deleted) n++; return n; }

function touch(table, row) {
  row.updated_at = nowIso();
  data[table].set(row.id, row);
  if (frozen) return;
  dirty.add(table + '|' + row.id);
  journalRows.set(table + '|' + row.id, row);
  scheduleSave(table); scheduleSave('dirty');
}

export function put(table, row) {
  if (demo) { demoPut(table, row); emit(table); return row; }
  if (staleDemo(row)) return row;
  if (!row.id) row.id = uid();
  if (!row.created_at && COLUMNS[table].includes('created_at')) row.created_at = nowIso();
  touch(table, row);
  emit(table);
  if (!frozen) queueSync();
  return row;
}
export function putMany(table, rows) {
  if (demo) { for (const row of rows) demoPut(table, row); emit(table); return; }
  rows = rows.filter(r => !staleDemo(r));
  for (const row of rows) {
    if (!row.id) row.id = uid();
    if (!row.created_at && COLUMNS[table].includes('created_at')) row.created_at = nowIso();
    touch(table, row);
  }
  emit(table); if (!frozen) queueSync();
}
export function remove(table, id) {
  if (demo) { const d = demo.data[table].get(id); if (d) { d.deleted = true; d.updated_at = nowIso(); emit(table); } return; }
  const r = data[table].get(id);
  if (!r) return;
  if (frozen) { r.deleted = true; emit(table); return; }
  if (COLUMNS[table].includes('deleted')) { r.deleted = true; touch(table, r); }
  else { data[table].delete(id); dirty.add(table + '|' + id + '|del'); scheduleSave(table); scheduleSave('dirty'); }
  emit(table); queueSync();
}

// ---------- Профіль і налаштування ----------
export function prof() { return demo ? demo.prof : profile.data; }
export function setProf(patch) {
  if (demo) {
    // демо: зміст профілю — у пам'ять прикладу; на пристрій (як і раніше для гостя) — лише налаштування: тема, мова, озвучка
    const { settings: s, ...rest } = patch || {};
    Object.assign(demo.prof, rest);
    if (s === undefined || s === null) { emit('profile'); return; }
    const own = { ...s };
    // значення прикладу (рівень B1…), скопійовані зі settings(), — не налаштування гостя
    for (const [k, v] of Object.entries(demo.settings)) if (own[k] === v && !(k in (profile.data.settings || {}))) delete own[k];
    patch = { settings: own };
  }
  Object.assign(profile.data, patch);
  profile.updated_at = nowIso();
  dirty.add('profile');
  scheduleSave('profile'); scheduleSave('dirty');
  demoProfSettings();
  emit('profile'); queueSync();
}
export function settings() { return { ...DEFAULTS, ...(demo?.settings || {}), ...(profile.data.settings || {}) }; }
export function setSetting(k, v) { setProf({ settings: { ...(profile.data.settings || {}), [k]: v } }); }

// ---------- Синхронізація ----------
let supa = null, syncing = false, syncAgain = false, syncTimer = null;
export function attachSupabase(client) { supa = client; }
export function pendingCount() { return dirty.size; }
/** Чи завершилась синхронізація в цьому запуску (дані з інших пристроїв уже отримано) */
let syncedThisSession = false;
export function syncedOnce() { return syncedThisSession; }

export function queueSync(delay = 1500) {
  if (!supa) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => sync().catch(e => console.warn('sync', e)), delay);
}

export async function sync() {
  if (!supa || !navigator.onLine) return false;
  const { data: { session } } = await supa.auth.getSession();
  if (!session) return false;
  if (syncing) { syncAgain = true; return false; }
  syncing = true;
  try {
    const userId = session.user.id;
    if (meta.userId && meta.userId !== userId) {
      // інший акаунт на цьому пристрої: дані попереднього (вони вже в його хмарі) не показуємо й не відправляємо в новий —
      // очищаємо локальну копію і тягнемо все заново
      await wipeLocal();
      TABLES.forEach(emit); emit('profile');
    }
    const firstLink = !meta.userId;
    meta.userId = userId;
    // Перший вхід акаунта на цьому пристрої (новий браузер, нова адреса сайту): профіль, створений до входу
    // («Знайомство», «Старт»), не перезаписує хмарний. 2026-11-29: після переїзду на speakavo.com двом учням
    // «Старт · день 1» і onboarded.partial записались поверх акаунтів з історією.
    if (firstLink && dirty.has('profile')) await adoptServerProfile();
    // збій однієї таблиці не блокує решту і не зупиняє отримання змін
    const pushErr = await push(userId).then(() => null, (e) => e);
    if (pushErr) console.warn('sync push', pushErr);
    const changed = await pull();
    if (!syncedThisSession) { syncedThisSession = true; emit('synced'); }
    scheduleSave('meta'); await flush();
    if (changed.length) changed.forEach(emit);
    return true;
  } finally {
    syncing = false;
    if (syncAgain) { syncAgain = false; queueSync(200); }
  }
}

/** Хмарний профіль — головний: локальні ключі лишаються лише там, де в хмарі нічого немає; якщо акаунт уже пройшов
 *  знайомство — локальні «новачкові» позначки (onboarded, start) відкидаються. Налаштування й «Про вас» — на рівень глибше. */
async function adoptServerProfile() {
  const { data: rows, error } = await supa.from('profiles').select('data, updated_at').limit(1);
  if (error || !rows?.[0]?.data) return;
  const server = rows[0].data, local = { ...profile.data };
  if (server.onboarded && !server.onboarded.partial) { delete local.onboarded; delete local.start; }
  const merged = { ...local, ...server };
  for (const k of ['settings', 'about']) if (local[k] || server[k]) merged[k] = { ...(local[k] || {}), ...(server[k] || {}) };
  if (server.onboarded && !server.onboarded.partial && server.start === undefined && local.start) merged.start = null;
  profile = { data: merged, updated_at: nowIso() };
  scheduleSave('profile');
  emit('profile');
}

async function push(userId) {
  // безкоштовний рівень — лише профіль; старі незбережені зміни (з пробного) чекають у черзі до покупки
  const items = [...dirty].filter(k => !frozen || k === 'profile');
  if (!items.length) return;
  const byTable = {};
  const deletes = {};
  for (const key of items) {
    if (key === 'profile') continue;
    const [t, id, del] = key.split('|');
    if (del) { (deletes[t] ||= []).push(id); continue; }
    const r = data[t]?.get(id);
    if (!r) { dirty.delete(key); continue; }
    const row = { user_id: userId };
    for (const c of COLUMNS[t]) if (r[c] !== undefined) row[c] = r[c];
    // числові поля FSRS у БД NOT NULL: null (напр., відновлений стан нової картки) → 0, інакше падає вся пачка
    if (t === 'cards') for (const c of CARD_NUM) if (row[c] === null) row[c] = 0;
    (byTable[t] ||= []).push({ key, row });
  }
  let firstErr = null;
  if (dirty.has('profile')) {
    const pu = profile.updated_at || nowIso();
    const { error } = await supa.from('profiles').upsert({ user_id: userId, data: profile.data, updated_at: pu });
    if (error) firstErr ||= error;
    // зміна профілю під час запиту лишається брудною
    else if ((profile.updated_at || pu) === pu) dirty.delete('profile');
  }
  for (const [t, list] of Object.entries(byTable)) {
    for (let i = 0; i < list.length; i += 400) {
      const chunk = list.slice(i, i + 400);
      // defaultToNull: false — відсутні в рядку колонки беруть DEFAULT, а не NULL (рядки в пакеті мають різні набори полів)
      const done = (c) => {
        // якщо за час запиту запис змінився ще раз — лишаємо брудним
        const cur = data[t].get(c.row.id);
        if (!cur || cur.updated_at === c.row.updated_at) dirty.delete(c.key);
      };
      const { error } = await supa.from(t).upsert(chunk.map(c => c.row), { onConflict: 'user_id,id', defaultToNull: false });
      if (!error) { chunk.forEach(done); continue; }
      firstErr ||= error;
      reportSync(t, error);
      // один «поганий» рядок не блокує решту: пакет не пройшов — відправляємо поштучно (мережеві збої — не дробимо)
      if (chunk.length < 2 || /fetch|network|timeout|Failed/i.test(String(error.message || ''))) break;
      for (const c of chunk) {
        const { error: e1 } = await supa.from(t).upsert([c.row], { onConflict: 'user_id,id', defaultToNull: false });
        if (!e1) done(c);
      }
    }
  }
  for (const [t, ids] of Object.entries(deletes)) {
    const { error } = await supa.from(t).delete().in('id', ids);
    if (error) { firstErr ||= error; continue; }
    ids.forEach(id => dirty.delete(t + '|' + id + '|del'));
  }
  scheduleSave('dirty');
  if (firstErr) throw firstErr;
}

const CARD_NUM = ['stability', 'difficulty', 'elapsed_days', 'scheduled_days', 'learning_steps', 'reps', 'lapses', 'state'];
/** Збій синхронізації таблиці — у журнал помилок (раз на таблицю за запуск), щоб автомонітор його бачив */
const syncReported = new Set();
function reportSync(table, error) {
  if (syncReported.has(table)) return;
  // обрив мережі (iOS «Load failed», «Failed to fetch») — не збій застосунку: синхронізація повториться сама
  const msg = String(error?.message || error || '');
  if (!navigator.onLine || /load failed|failed to fetch|networkerror|network request failed/i.test(msg)) return;
  syncReported.add(table);
  import('./errlog.js').then(m => m.report(new Error(`${error.code || ''} ${error.message || error}`.trim()), `sync ${table}`)).catch(() => {});
}

/** JSON з відсортованими ключами — порівняння профілю незалежно від порядку ключів у jsonb */
const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)) ? Object.fromEntries(Object.keys(x).sort().map(n => [n, x[n]])) : x);

async function pull() {
  const changed = [];
  // профіль
  {
    const { data: rows, error } = await supa.from('profiles').select('*').limit(1);
    if (error) throw error;
    const r = rows?.[0];
    if (r) delete r.synced_at;
    // Сервер ЗЛИВАЄ профіль (тригер profiles_zmerge, 0021), а updated_at лишає той, що надіслав пристрій. Тому однаковий час
    // ще не означає однакові дані: після push пристрій має забрати злиту хмарну версію (2026-11-29: на новій адресі телефон
    // власника тримав «новачковий» профіль — «Старт · день 1», рівень не той, — хоча в хмарі все було ціле).
    const newer = r && (T(r.updated_at) > T(profile.updated_at) || (T(r.updated_at) === T(profile.updated_at) && stable(r.data || {}) !== stable(profile.data)));
    if (r && !dirty.has('profile') && newer) {
      profile = { data: r.data || {}, updated_at: r.updated_at };
      scheduleSave('profile'); changed.push('profile');
    }
  }
  for (const t of TABLES) {
    let since = meta.lastPull[t];
    if (!since && LOCAL_KEEP_DAYS[t]) since = new Date(Date.now() - LOCAL_KEEP_DAYS[t] * 864e5).toISOString();
    // курсор — серверний synced_at; порядок (synced_at, id) стабільний між сторінками
    let from = 0, maxTs = meta.lastPull[t] || null, got = false;
    for (;;) {
      let q = supa.from(t).select('*').order('synced_at', { ascending: true }).order('id', { ascending: true }).range(from, from + 999);
      if (since) q = q.gt('synced_at', since);
      const { data: rows, error } = await q;
      if (error) throw error;
      for (const r of rows) {
        const st = r.synced_at;
        delete r.user_id; delete r.synced_at;
        const local = data[t].get(r.id);
        const isDirty = dirty.has(t + '|' + r.id);
        if (!local || T(r.updated_at) > T(local.updated_at)) {
          data[t].set(r.id, r);
          if (isDirty) dirty.delete(t + '|' + r.id);
          got = true;
        }
        if (!maxTs || T(st) > T(maxTs)) maxTs = st;
      }
      if (rows.length < 1000) break;
      from += 1000;
    }
    if (maxTs) meta.lastPull[t] = maxTs;
    if (got) { scheduleSave(t); changed.push(t); }
  }
  return changed;
}

// ---------- Експорт / імпорт ----------
export function exportJson() {
  return {
    app: 'Speakavo', version: 1, exported_at: nowIso(),
    profile: profile.data,
    ...Object.fromEntries(TABLES.map(t => [t, [...data[t].values()]])),
  };
}
export async function importJson(obj) {
  if (!obj || !['Speakavo', 'myEnglish'].includes(obj.app)) throw new Error('Це не файл експорту Speakavo');   // myEnglish — давня назва застосунку
  if (obj.profile) setProf(obj.profile);
  for (const t of TABLES) {
    for (const r of obj[t] || []) {
      const local = data[t].get(r.id);
      if (!local || T(r.updated_at) >= T(local.updated_at)) { data[t].set(r.id, r); dirty.add(t + '|' + r.id); }
    }
    scheduleSave(t);
  }
  scheduleSave('dirty'); await flush();
  TABLES.forEach(emit); queueSync(100);
}
export async function wipeLocal() {
  const fz = frozen; frozen = false;   // очищення пристрою (інший акаунт) — завжди записується
  TABLES.forEach(t => data[t].clear());
  profile = { data: {}, updated_at: null }; dirty.clear(); journalRows.clear(); meta = { lastPull: {}, userId: null, v: 2 };
  ['profile', 'dirty', 'meta', ...TABLES].forEach(scheduleSave);
  await flush();
  frozen = fz;
  // чернетки письма, лог голосу та інші локальні дрібниці
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('me:')) localStorage.removeItem(k); } catch { /* */ }
  try { for (const k of Object.keys(sessionStorage)) if (k.startsWith('me:')) sessionStorage.removeItem(k); } catch { /* */ }
}
