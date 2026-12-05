// Єдине джерело «пройдено / готово сьогодні» для плиток-завдань (2026-11-23, власник: «щоб в майбутньому у всіх все працювало коректно» —
// сценарій дня на головній не ставав зеленим, бо кожен екран рахував «виконано» по-своєму або не рахував зовсім).
// Нова плитка, що веде на завдання (сценарій, розмова на тему), бере «готово» звідси, а не пише власну перевірку.
import * as store from './store.js';
import { dayKey, today } from './stats.js';
import { pickOfDay } from './level.js';

/** Скільки власних (не службових) реплік учня в розмові */
export const ownLines = (c) => (Array.isArray(c?.messages) ? c.messages : [])
  .filter(m => m && m.role === 'user' && !m.cue && !m.hidden && String(m.text || '').trim()).length;
/** Розмова справді відбулась: щонайменше 2 власні репліки (відкрив і вийшов — не рахується) */
export const spoke = (c, min = 2) => ownLines(c) >= min;
const isToday = (c) => dayKey(c.created_at || c.updated_at || '') === today();
const chats = () => store.all('tutor_chats').filter(c => !c.deleted);

/** Сценарій зіграно колись (голосом чи текстом) */
export const scenarioPlayed = (id) => !!id && chats().some(c => c.scenario === id && spoke(c));
/** Сценарій зіграно сьогодні */
export const scenarioDoneToday = (id) => !!id && chats().some(c => c.scenario === id && isToday(c) && spoke(c));
/** Голосова розмова на тему з підписом (`#/tutor?mode=voice&label=…` → назва «Голос: …») сьогодні */
export const talkDoneToday = (label) => !!label && chats().some(c => c.title === `Голос: ${label}` && isToday(c) && spoke(c));

/** Завдання «Письма» перевірено вчителем (`summary.writing` = id завдання) колись / сьогодні */
const writingChats = (id) => chats().filter(c => c.mode === 'check' && c.summary?.writing === id);
export const writingWritten = (id) => !!id && writingChats(id).length > 0;
export const writingDoneToday = (id) => !!id && writingChats(id).some(isToday);

/**
 * Сценарій дня з набору: зіграний сьогодні лишається (показується зеленим «готово»), інакше — непройдений
 * (пройдене не пропонується знову, як діалоги й тексти з 2026-11-19), а коли пройдено все — будь-який. Стабільний протягом дня.
 */
export function scenarioOfDay(items, salt = '') {
  return taskOfDay(items, salt, scenarioPlayed, scenarioDoneToday);
}

/** Те саме для будь-якого набору завдань: played(id) — пройдено колись, doneToday(id) — сьогодні */
export function taskOfDay(items, salt, played, doneToday) {
  if (!items?.length) return null;
  const doneNow = items.find(x => doneToday(x.id));
  if (doneNow) return doneNow;
  // вибір дня запам'ятовується: сценарій, зіграний деінде, не підміняє плитку посеред дня
  const key = `me:day-pick:${salt}`;
  let memo = null;
  try { memo = JSON.parse(localStorage.getItem(key) || 'null'); } catch { /* */ }
  const kept = memo?.day === today() && items.find(x => x.id === memo.id);
  if (kept) return kept;
  const fresh = items.filter(x => !played(x.id));
  const pick = pickOfDay(fresh.length ? fresh : items, salt);
  // гість бачить приклад учня — вибір дня з чужої історії не запам'ятовуємо (після входу — свій)
  try { if (pick && !store.demoActive()) localStorage.setItem(key, JSON.stringify({ day: today(), id: pick.id })); } catch { /* */ }
  return pick;
}

// ---------- Курс Pre-A1 (#/course, js/course.js) ----------
// Прогрес курсу — у профілі: profiles.data.course.a0 = { steps: { заняття: [ключі кроків] }, done: { заняття: час },
// tests: { розділ: { best, last, passed, at } }, final: { best, last, passed, at } } — синхронізується з профілем, без нових таблиць.
const courseSt = () => store.prof().course?.a0 || {};
/** Заняття курсу пройдено (колись) */
export const courseLessonDone = (id) => !!id && !!courseSt().done?.[id];
/** Заняття курсу пройдено сьогодні; без id — будь-яке (повертає id заняття або null) */
export function courseLessonDoneToday(id = null) {
  const done = courseSt().done || {};
  if (id) return !!done[id] && dayKey(done[id]) === today();
  return Object.keys(done).filter(k => dayKey(done[k]) === today()).sort((a, b) => String(done[b]).localeCompare(String(done[a])))[0] || null;
}
/** Тест розділу складено (колись) / сьогодні; підсумковий «Готові до A1?» — courseFinalPassed */
export const courseTestPassed = (unitId) => !!courseSt().tests?.[unitId]?.passed;
export const courseTestToday = (unitId) => { const t = courseSt().tests?.[unitId]; return !!t?.at && dayKey(t.at) === today(); };
export const courseFinalPassed = () => !!courseSt().final?.passed;
export const courseFinalToday = () => { const t = courseSt().final; return !!t?.at && dayKey(t.at) === today(); };

/** Позначка «Далі» на кроці заняття */
const stepMarked = (lessonId, key) => !!(courseSt().steps?.[lessonId] || []).includes(key);
const visited = (k) => { try { return !!JSON.parse(localStorage.getItem('me:visited') || '{}')?.[k]; } catch { return false; } };
/**
 * Крок заняття виконано: учень натиснув «Далі» на кроці або вже зробив це завдання в розділі
 * (урок граматики, текст, діалог, сценарій, письмо, «Алфавіт і звуки»). step — розв'язаний крок з js/course.js.
 */
export function courseStepDone(lessonId, step) {
  if (!step) return false;
  if (stepMarked(lessonId, step.key)) return true;
  switch (step.type) {
    case 'grammar': { const p = store.get('lessons_progress', step.ref); return !!(p?.completed_at || (p?.attempts || 0) > 0); }
    case 'read': return !!store.prof().reading?.[step.ref];
    case 'listen': return !!(step.title && store.prof().listening?.[step.title]);
    case 'talk': return step.scenario ? scenarioPlayed(step.scenario) : !!step.label && chats().some(c => c.title === `Голос: ${step.label}` && spoke(c));
    case 'write': return writingWritten(step.ref);
    case 'abc': return visited('abc');
    default: return false;
  }
}
