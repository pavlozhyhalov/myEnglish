// Курс Pre-A1 (рішення власника 2026-11-30 і 2026-12-05, docs/plans/pre-a1-course.md): 10 розділів, у кожному заняття з кроків.
// Зміст — data/course/a0.json: крок посилається на наявний зміст за id (колода й зріз слів, урок граматики, текст, діалог,
// сценарій, письмо). Крок без id — автопідбір: зміст з полем `unit` (або `courseUnit` у граматиці) = id розділу, якого ще
// не взяли інші кроки. Посилання на зміст, якого ще немає, — теж автопідбір, а немає й такого — крок пропускається.
// Незадіяний зміст розділу — «Ще для практики» на сторінці розділу.
// Прогрес — у профілі (`course.a0`, читання — js/done.js); тести розділів і «Готові до A1?» — js/pages/course.js.
import * as store from './store.js';
import { json, deckIndex, withCards, grammarIndex, lesson as loadLesson, scenarios as loadScenarios, writingTasks, listening as loadListening } from './data.js';
import { courseLessonDone, courseLessonDoneToday, courseStepDone, courseTestPassed, courseFinalPassed, courseFinalToday } from './done.js';
import * as srs from './srs.js';
import { plural } from './strings.js';

export const COURSE_LEVEL = 'A0';
const KEY = 'a0';
const WORDS_N = 8;

/** Розділ змісту: `courseUnit` або `unit` у вигляді id розділу (u5-home); `unit` граматики — назва теми, не розділ */
export const unitOf = (x) => x?.courseUnit || (typeof x?.unit === 'string' && /^u\d+-/.test(x.unit) ? x.unit : null);

export const STEP = {
  abc: { icon: 'text-aa', label: 'Алфавіт і звуки', min: 3 },
  sounds: { icon: 'ear', label: 'Вимова', min: 3 },
  words: { icon: 'cards', label: 'Слова', min: 3 },
  grammar: { icon: 'puzzle-piece', label: 'Правило', min: 4 },
  read: { icon: 'book-open', label: 'Читання', min: 3 },
  listen: { icon: 'headphones', label: 'Аудіювання', min: 3 },
  talk: { icon: 'microphone', label: 'Розмова голосом', min: 4 },
  write: { icon: 'pencil-line', label: 'Письмо', min: 4 },
  practice: { icon: 'lightning', label: 'Вправа', min: 2 },
};
const ABC = { letters: 'Алфавіт', sounds: 'Звуки', read: 'Читаємо', spell: 'Спелінг' };

// збій окремого файлу — курс збирається без нього, але не кешується (інакше кроки зникли б до кінця сесії)
let degraded = false;
const safe = (p, d = []) => p.catch(e => { console.warn('course data', e); degraded = true; return d; });

let built = null;
/** Курс з розв'язаними кроками (кешується на сесію: зміст статичний) */
export function loadCourse() {
  if (built) return built;
  degraded = false;
  const p = build().then(r => { if (degraded && built === p) built = null; return r; }).catch(e => { if (built === p) built = null; throw e; });
  built = p;
  return p;
}

async function build() {
  const raw = await json('data/course/a0.json');
  const [dIdx, gIdx, reading, lis, scen, writing] = await Promise.all([
    safe(deckIndex()), safe(grammarIndex()), safe(json('data/reading.json')), safe(loadListening(), { dialogues: [] }), safe(loadScenarios()), safe(writingTasks()),
  ]);
  const wList = Array.isArray(writing) ? writing : Object.values(writing || {}).flat();
  const dialogues = (lis?.dialogues || []).map((d, i) => ({ ...d, _n: i + 1 }));
  const unitIds = new Set(raw.units.map(u => u.id));
  const steps = raw.units.flatMap(u => u.lessons.flatMap(l => l.steps));

  // колоди: згадані в курсі й позначені розділом курсу
  const deckIds = new Set(steps.filter(s => s.type === 'words' && s.deck).map(s => s.deck));
  const deckMetas = dIdx.filter(d => deckIds.has(d.id) || unitIds.has(unitOf(d)));
  const decks = new Map((await safe(withCards(deckMetas))).map(d => [d.id, d]));

  // явні посилання — не потрапляють в автопідбір
  const explicit = { grammar: new Set(), read: new Set(), listen: new Set(), talk: new Set(), write: new Set(), words: deckIds };
  for (const s of steps) {
    if (s.type === 'grammar' && s.id) explicit.grammar.add(s.id);
    if (s.type === 'read' && s.id) explicit.read.add(s.id);
    if (s.type === 'listen' && (s.n || s.id)) explicit.listen.add(String(s.n || s.id));
    if (s.type === 'talk' && s.scenario) explicit.talk.add(s.scenario);
    if (s.type === 'write' && s.id) explicit.write.add(s.id);
  }
  const has = {
    grammar: new Map(gIdx.map(g => [g.id, g])),
    read: new Map(reading.map(t => [t.id, t])),
    listen: new Map(dialogues.flatMap(d => [[String(d._n), d], ...(d.id ? [[String(d.id), d]] : [])])),
    talk: new Map(scen.map(s => [s.id, s])),
    write: new Map(wList.map(w => [w.id, w])),
  };
  const listenKey = (d) => String(d.id || d._n);
  const poolOf = (u) => ({
    grammar: gIdx.filter(g => unitOf(g) === u && !explicit.grammar.has(g.id)),
    read: reading.filter(t => unitOf(t) === u && !explicit.read.has(t.id)),
    listen: dialogues.filter(d => unitOf(d) === u && !explicit.listen.has(String(d._n)) && !(d.id && explicit.listen.has(String(d.id)))),
    talk: scen.filter(s => unitOf(s) === u && !explicit.talk.has(s.id)),
    write: wList.filter(w => unitOf(w) === u && !explicit.write.has(w.id)),
    words: dIdx.filter(d => unitOf(d) === u && !deckIds.has(d.id)).flatMap(d => (decks.get(d.id)?.cards || []).map(c => ({ deck: d.id, c }))),
  });

  const units = raw.units.map((u, ui) => {
    const pool = poolOf(u.id);
    const take = (type, id) => (id && has[type].get(String(id))) || pool[type].shift() || null;
    const lessons = u.lessons.map((l, li) => {
      const out = [];
      for (const s of l.steps) {
        const r = resolve(s, take, decks, pool, listenKey, l);
        if (r) out.push(r);
      }
      // вправа — лише коли є з чого (слова або правило заняття)
      const steps = out.filter(s => s.type !== 'practice' || out.some(x => x.type === 'words' || x.type === 'grammar'));
      return { ...l, unitId: u.id, unitNo: ui + 1, no: li + 1, steps, minutes: steps.reduce((a, s) => a + s.minutes, 0) };
    }).filter(l => l.steps.length);
    const extra = [
      ...pool.read.map(t => ({ type: 'read', title: t.titleUk || t.title, sub: t.title, href: `#/reading/${t.id}` })),
      ...pool.listen.map(d => ({ type: 'listen', title: d.title, sub: d.lines?.[0]?.text || '', href: `#/listening/dialogue/${d._n}` })),
      ...pool.talk.map(s => ({ type: 'talk', title: s.title, sub: s.short || '', href: `#/scenarios/${s.id}` })),
      ...pool.write.map(w => ({ type: 'write', title: w.title, sub: w.kindLabel || '', href: `#/writing/${w.id}` })),
      ...pool.grammar.map(g => ({ type: 'grammar', title: g.title, sub: g.titleEn || '', href: `#/grammar/${g.id}` })),
    ];
    return { id: u.id, no: ui + 1, title: u.title, goal: u.goal, icon: u.icon || 'graduation-cap', lessons, extra };
  }).filter(u => u.lessons.length);
  return { title: raw.title, level: raw.level || COURSE_LEVEL, units, test: raw.test || { perUnit: 12, pass: 70 }, final: raw.final || { id: 'a0-final', questions: 24, pass: 80 } };
}

/** Один крок data/course → розв'язаний крок { key, type, ref, title, sub, icon, href, minutes, … } або null (змісту немає) */
function resolve(s, take, decks, pool, listenKey, lesson) {
  const meta = STEP[s.type];
  if (!meta) return null;
  const base = { type: s.type, icon: meta.icon, kind: meta.label, minutes: meta.min };
  switch (s.type) {
    case 'abc': {
      const part = ABC[s.part] ? s.part : null;
      return { ...base, key: `abc:${part || 'all'}`, ref: part, title: part ? ABC[part] : 'Алфавіт і звуки', sub: 'Літери, звуки й читання перших слів', href: part ? `#/abc/${part}` : '#/abc' };
    }
    case 'sounds':
      return { ...base, key: 'sounds', title: 'Звуки, важкі для українців', sub: 'Послухайте й повторіть', href: '#/pronunciation/sounds' };
    case 'words': {
      const n = Math.max(1, s.n || WORDS_N);
      let cards = (decks.get(s.deck)?.cards || []).slice(s.from || 0, (s.from || 0) + n).map(c => ({ deck: s.deck, c }));
      if (!cards.length) cards = pool.words.splice(0, n);
      if (!cards.length) return null;
      const rows = cards.map(({ deck, c }) => ({ ...c, id: srs.starterId(deck, c.en), deck }));
      return { ...base, key: `words:${rows[0].id}`, ref: rows[0].deck, cards: rows, title: `${rows.length} ${plural(rows.length, 'нове слово', 'нові слова', 'нових слів')}`, sub: rows.slice(0, 4).map(c => c.en).join(', ') + (rows.length > 4 ? '…' : ''), minutes: Math.max(2, Math.round(rows.length * 0.4)) };
    }
    case 'grammar': {
      const g = take('grammar', s.id);
      return g && { ...base, key: `grammar:${g.id}`, ref: g.id, title: g.title, sub: g.titleEn || g.summary || '', href: `#/grammar/${g.id}` };
    }
    case 'read': {
      const t = take('read', s.id);
      return t && { ...base, key: `read:${t.id}`, ref: t.id, title: t.titleUk || t.title, sub: t.title, href: `#/reading/${t.id}` };
    }
    case 'listen': {
      const d = take('listen', s.id || s.n);
      return d && { ...base, key: `listen:${listenKey(d)}`, ref: listenKey(d), title: d.title, sub: d.lines?.[0]?.text || '', href: `#/listening/dialogue/${d._n}` };
    }
    case 'talk': {
      if (s.topic) {
        const label = `Курс: ${lesson.title}`;
        return { ...base, key: 'talk:topic', label, title: 'Повторіть за вчителем', sub: '2–3 хв голосом: слухаєте й повторюєте', login: true,
          href: `#/tutor?mode=voice&topic=${encodeURIComponent(String(s.topic).slice(0, 600))}&label=${encodeURIComponent(label)}` };
      }
      const sc = take('talk', s.scenario);
      return sc && { ...base, key: `talk:${sc.id}`, ref: sc.id, scenario: sc.id, title: sc.title, sub: sc.short || '', login: true, href: `#/scenarios/${sc.id}` };
    }
    case 'write': {
      const w = take('write', s.id);
      return w && { ...base, key: `write:${w.id}`, ref: w.id, title: w.title, sub: w.kindLabel || '', login: true, href: `#/writing/${w.id}` };
    }
    case 'practice':
      return { ...base, key: 'practice', title: 'Закріплення', sub: 'Кілька коротких завдань з цього заняття' };
    default: return null;
  }
}

// ---------- Стан ----------
const st = () => store.prof().course?.[KEY] || {};
function save(patch) {
  const all = store.prof().course || {};
  store.setProf({ course: { ...all, [KEY]: { ...(all[KEY] || {}), ...patch } } });
}
export const stepDone = (lesson, step) => courseStepDone(lesson.id, step);
/** Позначити крок виконаним («Далі») */
export function markStep(lesson, step) {
  const steps = { ...(st().steps || {}) };
  const list = steps[lesson.id] || [];
  if (list.includes(step.key)) return;
  steps[lesson.id] = [...list, step.key];
  save({ steps });
}
/** Заняття пройдено (останній «Далі») */
export function finishLesson(lesson) {
  if (courseLessonDone(lesson.id)) return;
  save({ done: { ...(st().done || {}), [lesson.id]: new Date().toISOString() } });
}
/** Результат тесту розділу (unitId) або підсумкового (unitId = null) */
export function saveTest(unitId, score, pass) {
  const prev = unitId ? st().tests?.[unitId] : st().final;
  const rec = { best: Math.max(prev?.best || 0, score), last: score, passed: !!prev?.passed || score >= pass, n: (prev?.n || 0) + 1, at: new Date().toISOString() };
  if (unitId) save({ tests: { ...(st().tests || {}), [unitId]: rec } });
  else save({ final: rec });
  return rec;
}
export const testResult = (unitId) => (unitId ? st().tests?.[unitId] : st().final) || null;

export const lessonDone = (l) => courseLessonDone(l.id) || (l.steps.length > 0 && l.steps.every(s => stepDone(l, s)));
export const lessonProgress = (l) => (l.steps.length ? l.steps.filter(s => stepDone(l, s)).length / l.steps.length : 0);
/** Перший непройдений крок заняття (індекс) */
export const firstOpenStep = (l) => Math.max(0, l.steps.findIndex(s => !stepDone(l, s)));
export const allLessons = (c) => c.units.flatMap(u => u.lessons);
export const findLesson = (c, id) => allLessons(c).find(l => l.id === id) || null;
export const unitOfLesson = (c, l) => c.units.find(u => u.id === l.unitId) || null;
/** Поточне заняття: перше непройдене по порядку; усе пройдено — null */
export const currentLesson = (c) => allLessons(c).find(l => !lessonDone(l)) || null;
export const unitDone = (u) => u.lessons.every(lessonDone);
export const unitTestPassed = (u) => courseTestPassed(u.id);
/** Пройдені заняття розділу */
export const unitLessonsDone = (u) => u.lessons.filter(lessonDone).length;

/**
 * Крок «Мого дня» для рівня A0: наступне заняття курсу (пройдене сьогодні — зелене), усе пройдено — «Готові до A1?».
 * null — курс недоступний або вже складено підсумковий тест (тоді «Мій день» як раніше).
 */
export async function dayStep() {
  const c = await loadCourse();
  const todayId = courseLessonDoneToday();
  const lToday = todayId && findLesson(c, todayId);
  const base = { id: 'course', icon: 'graduation-cap', skipped: false };
  if (lToday) {
    return { ...base, title: 'Заняття курсу', desc: `${lToday.title} · пройдено`, minutes: clampMin(lToday.minutes), href: `#/course/lesson/${lToday.id}`, done: true, progress: 1, lesson: lToday.id };
  }
  const cur = currentLesson(c);
  if (cur) {
    const u = unitOfLesson(c, cur);
    const p = lessonProgress(cur);
    return { ...base, title: 'Заняття курсу', desc: `Розділ ${u.no} · ${cur.title}`, minutes: clampMin(cur.minutes), href: `#/course/lesson/${cur.id}`, done: false, progress: p, lesson: cur.id };
  }
  // розділ без складеного тесту — спершу він
  const u = c.units.find(x => !unitTestPassed(x));
  if (u) return { ...base, icon: 'exam', title: 'Тест розділу', desc: `Розділ ${u.no} · ${u.title}`, minutes: 5, href: `#/course/test/${u.id}`, done: false, progress: 0 };
  if (courseFinalPassed()) return courseFinalToday() ? { ...base, icon: 'seal-check', title: 'Готові до A1?', desc: 'Складено', minutes: 8, href: '#/course/test/final', done: true, progress: 1 } : null;
  return { ...base, icon: 'seal-check', title: 'Готові до A1?', desc: 'Підсумковий тест курсу', minutes: 8, href: '#/course/test/final', done: false, progress: 0 };
}
const clampMin = (m) => Math.max(5, Math.min(15, Math.round(m || 10)));

/** Короткий підсумок курсу для плиток (головна, меню): { unit, lesson, done, total } */
export async function summary() {
  const c = await loadCourse();
  const all = allLessons(c);
  const cur = currentLesson(c);
  return { course: c, lesson: cur, unit: cur ? unitOfLesson(c, cur) : null, done: all.filter(lessonDone).length, total: all.length, finished: !cur, passed: courseFinalPassed() };
}

// ---------- Питання для вправ і тестів ----------
const shuffle = (a) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
const EX_TYPES = new Set(['choice', 'input', 'order', 'error']);
const firstUk = (s) => String(s || '').split(/[;(]/)[0].trim();

/** Слова → питання «вибрати переклад» (англ. → рідна) або навпаки; варіанти — з пулу слів курсу */
export function wordQuestions(cards, pool, n, { reverse = 0.4 } = {}) {
  const uniq = (arr) => [...new Set(arr)];
  return shuffle(cards).slice(0, n).map(c => {
    const rev = Math.random() < reverse;
    const right = rev ? c.en : firstUk(c.uk);
    const others = uniq(shuffle(pool.filter(p => p.en !== c.en && firstUk(p.uk) !== firstUk(c.uk))).map(p => (rev ? p.en : firstUk(p.uk))).filter(v => v && v !== right)).slice(0, 3);
    return { type: 'choice', id: `w:${c.id}:${rev ? 'r' : 'f'}`, prompt: rev ? firstUk(c.uk) : c.en, options: shuffle([right, ...others]), answer: right,
      explanation: `${c.en} — ${firstUk(c.uk)}`, _card: c };
  });
}
/** Вправи уроків граматики (локальні, без AI): по per з кожного уроку */
export async function grammarQuestions(ids, per) {
  const lessons = await Promise.all([...new Set(ids)].map(id => loadLesson(id).catch(() => null)));
  return lessons.filter(Boolean).flatMap(l => shuffle((l.exercises || []).filter(e => EX_TYPES.has(e.type))).slice(0, per).map(e => ({ ...e, mistakeType: e.mistakeType || l.mistakeType, _lesson: l.id })));
}
const wordPool = (c) => allLessons(c).flatMap(l => l.steps.filter(s => s.type === 'words').flatMap(s => s.cards));

/** Вправа заняття: 2 правила + слова заняття (разом ≈ 5–6) */
export async function practiceSet(c, lesson) {
  const words = lesson.steps.filter(s => s.type === 'words').flatMap(s => s.cards);
  const gIds = lesson.steps.filter(s => s.type === 'grammar').map(s => s.ref);
  const g = await grammarQuestions(gIds, 3);
  const w = wordQuestions(words, wordPool(c), Math.max(2, 6 - g.length), { reverse: 0.6 });
  return shuffle([...g, ...w]).slice(0, 6);
}
/** Тест розділу: слова й правила всього розділу (≈ половина на половину) */
export async function unitTestSet(c, unit) {
  const n = c.test.perUnit || 12;
  const ls = unit.lessons;
  const words = ls.flatMap(l => l.steps.filter(s => s.type === 'words').flatMap(s => s.cards));
  const gIds = ls.flatMap(l => l.steps.filter(s => s.type === 'grammar').map(s => s.ref));
  const g = shuffle(await grammarQuestions(gIds, 2)).slice(0, Math.ceil(n / 2));
  const w = wordQuestions(words, wordPool(c), n - g.length);
  return shuffle([...g, ...w]);
}
/** «Готові до A1?»: з кожного розділу — слова й правила */
export async function finalSet(c) {
  const n = c.final.questions || 24;
  const perUnit = Math.max(2, Math.ceil(n / Math.max(1, c.units.length)));
  const pool = wordPool(c);
  const parts = await Promise.all(c.units.map(async u => {
    const gIds = u.lessons.flatMap(l => l.steps.filter(s => s.type === 'grammar').map(s => s.ref));
    const words = u.lessons.flatMap(l => l.steps.filter(s => s.type === 'words').flatMap(s => s.cards));
    const g = shuffle(await grammarQuestions(gIds, 1)).slice(0, Math.ceil(perUnit / 2));
    return [...g, ...wordQuestions(words, pool, perUnit - g.length)];
  }));
  return shuffle(parts.flat()).slice(0, n);
}
