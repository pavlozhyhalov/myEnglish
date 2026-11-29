// Приклад учня для гостя (рішення власника 2026-11-29: гість лише переглядає, як режим читача в Resonance —
// прогрес, аналіз, помилки й «Мій день» мають виглядати живими, а не порожніми).
// Учень вигаданий і без імені: рівень B1, серія ~3 тижні, ~60 днів занять, картки FSRS зі справжніх колод, уроки граматики
// з індексу, помилки — за правилами js/rules.js (англійські речення без пояснень — нового тексту інтерфейсу немає).
// Дані будуються детерміновано (той самий день — той самий учень) і живуть лише в пам'яті: js/store.js (setDemo) читає їх
// замість справжніх, запис іде туди ж; IndexedDB, журнал і черга синхронізації їх не бачать. Після входу демо вимикається.
import * as store from './store.js';
import { user, onAuth } from './supa.js';
import { deckIndex, withCards, grammarIndex, slug } from './data.js';
import { RULES } from './rules.js';

const DAY = 864e5;
const LEVEL = 'B1';

/** Детермінований генератор (mulberry32): однаковий приклад при кожному відкритті */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Локальний час дня (offset днів тому, година, хвилина) */
function at(daysAgo, hh, mm) { const d = new Date(); d.setHours(hh, mm, 0, 0); d.setDate(d.getDate() - daysAgo); return d; }
const iso = (d) => d.toISOString();

// ---------- Сесії: ~60 днів, серія 21 день (сьогодні вже 12 хв з 20) ----------
const TYPES = [['cards', 5], ['grammar', 3], ['voice', 3], ['listening', 2], ['reading', 2], ['mistakes', 1], ['game', 1], ['writing', 1], ['tutor', 1]];
function pickType(r) {
  const sum = TYPES.reduce((a, [, w]) => a + w, 0);
  let x = r() * sum;
  for (const [t, w] of TYPES) { if ((x -= w) < 0) return t; }
  return 'cards';
}
function sessions(r) {
  const out = [];
  const now = new Date();
  for (let i = 59; i >= 0; i--) {
    let min;
    if (i === 0) min = now.getHours() >= 1 ? 12 : 0;               // сьогодні — у процесі (кільце «Мого дня» не порожнє й не повне)
    else if (i <= 20) min = 9 + Math.round(r() * 22) + ([0, 6].includes(at(i, 12, 0).getDay()) ? 8 : 0);
    else if (i <= 22) min = 0;                                          // два пропущені дні — початок поточної серії
    else min = r() < 0.72 ? 6 + Math.round(r() * 24) : 0;
    if (!min) continue;
    const parts = min >= 24 ? 3 : min >= 12 ? 2 : 1;
    let left = min * 60;
    for (let p = 0; p < parts; p++) {
      const sec = p === parts - 1 ? left : Math.round(left * (0.35 + r() * 0.3));
      left -= sec;
      let ts = at(i, [8, 13, 20][p], Math.floor(r() * 50));
      if (i === 0) ts = new Date(Math.max(at(0, 0, 5 + p * 5).getTime(), now.getTime() - (parts - p) * 25 * 60e3));
      const type = i === 0 ? ['cards', 'grammar', 'listening'][p] : pickType(r);
      out.push({ id: `demo-s-${i}-${p}`, type, seconds: sec, xp: 0, day: dayKey(ts), ts: iso(ts), ref: null, updated_at: iso(ts) });
    }
  }
  return out;
}

// ---------- Помилки: правила з js/rules.js, англійські речення ----------
// [правило, як сказав учень, як правильно, днів тому, повторів, відкрита?]
const MISTAKES = [
  ['third-person-s', 'She work in a bank.', 'She works in a bank.', 2, 3, true],
  ['articles-the', 'I left my keys in car.', 'I left my keys in the car.', 1, 2, true],
  ['perfect-vs-past', 'I have seen him yesterday.', 'I saw him yesterday.', 3, 4, true],
  ['perfect-duration', 'I live here since 2020.', 'I have lived here since 2020.', 5, 2, true],
  ['prep-time', 'See you in Monday.', 'See you on Monday.', 4, 1, true],
  ['gerund-infinitive', 'I enjoy to cook at weekends.', 'I enjoy cooking at weekends.', 6, 2, true],
  ['questions', 'Where you are going?', 'Where are you going?', 8, 2, true],
  ['countable', 'Can you give me an advice?', 'Can you give me some advice?', 9, 1, true],
  ['word-choice', 'I made a photo of the sea.', 'I took a photo of the sea.', 11, 3, true],
  ['prep-place', 'We arrived to London at night.', 'We arrived in London at night.', 12, 1, true],
  ['articles-a', 'He is engineer.', 'He is an engineer.', 16, 2, false],
  ['irregular-verbs', 'We buyed new chairs.', 'We bought new chairs.', 18, 2, false],
  ['comparatives', 'This road is more long.', 'This road is longer.', 20, 1, false],
  ['collocations', 'She did a mistake.', 'She made a mistake.', 24, 3, false],
  ['stative-verbs', 'I am knowing the answer.', 'I know the answer.', 27, 1, false],
];
function mistakes() {
  return MISTAKES.filter(([rule]) => RULES[rule]).map(([rule, wrong, right, ago, count, open], i) => {
    const born = at(ago, 19, 10 + i);
    // закриті: два — цього тижня (видно «виправлено»), решта — раніше
    const touched = open ? at(Math.max(0, ago - 1), 20, 5) : at(i < 12 ? 2 + (i - 10) * 2 : ago - 9, 18, 30);
    return { id: `demo-m-${i}`, wrong, right, type: RULES[rule].type, rule, explanation_uk: '', source: i % 3 ? 'tutor' : 'exercise',
      count, streak: open ? (i % 4 === 0 ? 1 : 0) : 2, resolved: !open, ref: null, created_at: iso(born), updated_at: iso(touched) };
  });
}

// ---------- Тести ----------
function tests(lessons) {
  const out = [{ id: 'demo-t-placement', type: 'placement', ref: null, created_at: iso(at(41, 19, 0)), updated_at: iso(at(41, 19, 0)), details: [],
    scores: { overall: 'B1', level: 'B1', grammar: 'B1', vocabulary: 'B1', reading: 'B2', listening: 'A2', writing: 'B1' } }];
  [[13, 78], [6, 86]].forEach(([ago, score], i) => out.push({ id: `demo-t-week-${i}`, type: 'weekly', ref: dayKey(at(ago, 12, 0)), scores: { score }, details: [], created_at: iso(at(ago, 20, 15)), updated_at: iso(at(ago, 20, 15)) }));
  lessons.filter(l => l.completed_at).slice(-3).forEach((l, i) => out.push({ id: `demo-t-lesson-${i}`, type: 'lesson', ref: l.id, scores: { score: [90, 70, 100][i] }, details: [], created_at: l.completed_at, updated_at: l.completed_at }));
  return out;
}

// ---------- Уроки граматики: A1 і A2 пройдено, B1 — майже половина ----------
function lessons(idx, r) {
  const pick = [...idx.filter(l => l.level === 'A1' || l.level === 'A2')];
  const b1 = idx.filter(l => l.level === LEVEL);
  pick.push(...b1.slice(0, Math.round(b1.length * 0.48)));
  const n = pick.length;
  return pick.map((l, i) => {
    // старші рівні — давно, B1 — за останні тижні (по уроку на 2–3 дні)
    const ago = Math.max(1, Math.round(58 - (i / Math.max(1, n - 1)) * 57));
    const done = at(ago, 19, 40);
    const best = 80 + Math.round(r() * 20);
    const stage = ago > 30 ? 2 : 1;
    const next = new Date(done.getTime() + [7, 30, 90][stage] * DAY);
    // два уроки чекають повторення сьогодні
    const due = i === 3 || i === 9;
    return { id: l.id, best, last_score: Math.max(70, best - Math.round(r() * 12)), attempts: 1 + Math.floor(r() * 3), completed_at: iso(done),
      next_review: iso(due ? at(0, 0, 30) : next), review_stage: stage, updated_at: iso(done) };
  });
}

// ---------- Картки: справжні слова колод зі станом FSRS ----------
const DECKS = { A1: ['basics', 'verbs-a1'], A2: ['everyday', 'smalltalk', 'hobbies', 'travel-a2'], B1: ['travel', 'city', 'opinions', 'phrasal', 'feelings-b1'] };
async function cards(r) {
  const idx = await deckIndex();
  const want = Object.values(DECKS).flat();
  const metas = idx.filter(d => want.includes(d.id));
  const decks = await withCards(metas);
  const out = [], seen = new Set();
  const now = Date.now();
  let dueLeft = 14;
  for (const d of decks) {
    const share = d.level === LEVEL ? 0.55 : d.level === 'A2' ? 0.9 : 1;
    const list = d.cards.slice(0, Math.round(d.cards.length * share));
    list.forEach((c, i) => {
      const k = String(c.en).toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      // стабільність: давні рівні — вивчені (≥ 21 дн.), B1 — ще закріплюються
      const young = d.level === LEVEL;
      const stab = young ? 2 + r() * (i < list.length * 0.5 ? 30 : 12) : 22 + r() * 90;
      const reps = young ? 2 + Math.floor(r() * 4) : 4 + Math.floor(r() * 6);
      const lapses = r() < 0.15 ? 1 : 0;
      const sched = Math.max(1, Math.round(stab * (0.8 + r() * 0.4)));
      let due = now + (r() * sched - sched * 0.15) * DAY;
      if (due <= now) { if (dueLeft > 0) { dueLeft--; due = now - (1 + r() * 20) * 3600e3; } else due = now + (1 + r() * sched) * DAY; }
      const last = due - sched * DAY;
      out.push({ id: `${d.id}:${slug(c.en)}`, deck_id: d.id, en: c.en, uk: c.uk, ipa: c.ipa || null, pos: c.pos || null,
        examples: c.ex ? [{ en: c.ex, uk: c.exUk || '' }] : [], tags: c.tags || [], extra: {},
        due: new Date(due).toISOString(), stability: +stab.toFixed(2), difficulty: +(3 + r() * 4).toFixed(2), elapsed_days: Math.round((now - last) / DAY),
        scheduled_days: sched, learning_steps: 0, reps, lapses, state: 2, last_review: new Date(Math.min(last, now - 3600e3)).toISOString(),
        created_at: new Date(last - reps * 3 * DAY).toISOString(), updated_at: new Date(Math.min(last, now)).toISOString(), deleted: false });
    });
  }
  return out;
}

/** Журнал оцінок: 30 днів, по 8–24 на день; сьогодні — 4 нові слова й кілька повторів */
function reviews(cardRows, sess, r) {
  if (!cardRows.length) return [];
  const active = new Set(sess.map(s => s.day));
  const out = [];
  for (let i = 29; i >= 0; i--) {
    const d = at(i, 8, 30);
    if (!active.has(dayKey(d))) continue;
    const n = i === 0 ? 9 : 8 + Math.floor(r() * 17);
    for (let j = 0; j < n; j++) {
      const c = cardRows[Math.floor(r() * cardRows.length)];
      const fresh = i === 0 ? j < 4 : r() < 0.2;
      const ts = i === 0 ? new Date(Date.now() - (n - j) * 90e3 - 40 * 60e3) : new Date(d.getTime() + j * 70e3);
      if (i === 0 && dayKey(ts) !== dayKey(new Date())) continue;
      const g = r();
      out.push({ id: `demo-r-${i}-${j}`, card_id: c.id, rating: g < 0.1 ? 1 : g < 0.25 ? 2 : g < 0.9 ? 3 : 4, state: fresh ? 0 : 2,
        ts: iso(ts), elapsed: 2500 + Math.round(r() * 6000), updated_at: iso(ts) });
    }
  }
  return out;
}

/** Знімок для store.setDemo; без колод (мережа повільна) — спершу без карток */
function snapshot({ idx = [], cardRows = [] } = {}) {
  const r = rng(20261129);
  const sess = sessions(r);
  const less = lessons(idx, r);
  const placedAt = iso(at(41, 19, 0));
  return {
    settings: { level: LEVEL },
    profile: { level: LEVEL, levelSource: 'placement', levelSetAt: placedAt, placementDone: true, onboarded: { at: placedAt, v: 1 } },
    sessions: sess,
    mistakes: mistakes(),
    lessons_progress: less,
    tests: tests(less),
    cards: cardRows,
    reviews: reviews(cardRows, sess, rng(7)),
  };
}

let wired = false, building = null;
/** Зібрати приклад (уроки й колоди — з кешу data.js; повільна мережа не тримає перший екран довше ~1,5 с) */
async function activate() {
  if (user()) return;
  building ||= (async () => {
    const full = Promise.all([grammarIndex().catch(() => []), cards(rng(3)).catch(() => [])])
      .then(([idx, cardRows]) => snapshot({ idx, cardRows }));
    const quick = await Promise.race([full, new Promise(res => setTimeout(() => res(null), 1500))]);
    if (user()) return;
    if (quick) { store.setDemo(quick); return; }
    store.setDemo(snapshot());
    full.then(s => { if (!user() && store.demoActive()) store.setDemo(s); }).catch(() => {});
  })().finally(() => { building = null; });
  return building;
}

/** Сторінку, що вже показана, перемалювати з новими даними (вхід / вихід) */
function rerender() {
  import('./router.js').then(m => {
    const name = m.parse().name;
    if (name === 'auth') return;     // сторінка входу сама веде далі (afterLogin)
    m.render();
  }).catch(() => {});
}

/** js/store.js → load(): гість — увімкнути приклад; вхід — вимкнути (синхронно, до записів нового акаунта), вихід — знову приклад */
export async function initDemo() {
  if (!wired) {
    wired = true;
    onAuth((s) => {
      if (s) { if (store.demoActive()) { store.setDemo(null); rerender(); } }
      else if (!store.demoActive()) activate().then(() => { if (store.demoActive()) rerender(); });
    });
  }
  await activate();
}
