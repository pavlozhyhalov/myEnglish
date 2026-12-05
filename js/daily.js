// «Мій день за 15 хвилин»: три кроки (слова → правила → розмова голосом), що рахуються з локальних даних.
// План обчислюється щоразу заново, але цілі дня фіксуються під час першої побудови за день
// (localStorage 'me:daily' = { day, targets, started }), щоб виконані картки не зменшували ціль.
import * as store from './store.js';
import * as srs from './srs.js';
import * as stats from './stats.js';
import { RULES, ruleLabel } from './rules.js';
import { weeklyFocus, focusProgress } from './focus.js';
import { user } from './supa.js';
import { plural } from './strings.js';
import { loadTopics, topicLog, factAllowed, defaultPick, pickById, pickParam } from './topics.js';
import { deckIndex, withCards } from './data.js';

const KEY = 'me:daily';
export const WORDS_MAX = 12;
const RULES_MAX = 5;
const VOICE_SEC = 300;
// Рівень A0 (Pre-A1, «Старт з нуля», 2026-11-15): ~10 хв — алфавіт і звуки (поки не відкривали), 5 нових слів + повтор,
// фраза дня з колоди фраз A0, правила (якщо є), «Повтори за вчителем» 2–3 хв — за бажанням (bonus)
export const A0_NEW = 5;
const A0_WORDS = 10;
const A0_VOICE_SEC = 150;
const A0_VOICE_TOPIC = 'Repeat after me, about 3 minutes, for an absolute beginner (Pre-A1). Speak slowly; explain briefly in Ukrainian. Take 3–4 very short everyday phrases (greetings, please/thank you, numbers, colours, food), say each one, ask the student to repeat, praise every attempt, then ask one tiny question that uses it.';
const isA0 = () => store.settings().level === 'A0';
/** Коли учень відкривав «Алфавіт і звуки» (позначка з js/start.js → localStorage 'me:visited') */
function abcVisitedAt() { try { return JSON.parse(localStorage.getItem('me:visited') || '{}')?.abc || null; } catch { return null; } }

/** Фраза дня для A0: перша ще не вивчена фраза колоди фраз рівня A0 (id колоди містить «phrases»); null — колоди немає */
async function phraseOfDay(st) {
  try {
    const metas = (await deckIndex()).filter(d => d.level === 'A0' && /phrase/.test(d.id));
    if (!metas.length) return null;
    const decks = await withCards(metas);
    const all = decks.flatMap(d => d.cards.map(c => ({ id: srs.starterId(d.id, c.en), en: c.en, uk: c.uk })));
    if (st.phrase) { const f = all.find(x => x.id === st.phrase); if (f) return f; }
    const known = (x) => (store.get('cards', x.id)?.reps || 0) > 0;
    const pick = all.find(x => !known(x)) || all[Math.floor(Date.parse(`${stats.today()}T12:00:00Z`) / 864e5) % all.length];
    if (pick) st.phrase = pick.id;
    return pick || null;
  } catch (e) { console.warn('phrase of day', e); return null; }
}

function readState() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.day === stats.today()) return { targets: {}, ...s };
  } catch { /* приватний режим або зіпсований запис */ }
  return { day: stats.today(), targets: {}, started: false };
}
function writeState(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* */ } }

/** Ціль дня: перше значення за день; нуль може зрости (з'явилось що робити), ненульова — не змінюється */
function freeze(st, k, v) {
  const cur = st.targets[k];
  if (cur == null || (cur === 0 && v > 0)) { st.targets[k] = v; return v; }
  return cur;
}

/** Користувач натиснув «Почати» — після цього з'являється плашка «Далі за планом» */
export function markStarted() { const s = readState(); if (!s.started) { s.started = true; s.startedAt = new Date().toISOString(); writeState(s); } }
export function isStarted() { return readState().started === true; }
/** Плашку «Далі за планом» сховано до завтра (хрестик на плашці) */
export function hideBarToday() { const s = readState(); s.barHidden = true; writeState(s); }
export function barHiddenToday() { return readState().barHidden === true; }

/** Скільки різних карток повторено сьогодні */
export function reviewedToday() {
  const d = stats.today(), ids = new Set();
  for (const r of store.all('reviews')) if (r.ts && stats.dayKey(r.ts) === d) ids.add(r.card_id);
  return ids.size;
}

/** Ціль слів на сьогодні (для тренування з ?daily=1): зафіксована або стандартна */
export function wordsTarget() { return readState().targets.words || WORDS_MAX; }

/** Секунди розмови з вчителем (текст і голос) сьогодні */
export function talkSecondsToday() {
  const d = stats.today();
  return store.all('sessions').filter(s => s.day === d && (s.type === 'voice' || s.type === 'tutor' || s.type === 'fluency')).reduce((a, s) => a + (s.seconds || 0), 0);
}

// ---------- Тема розмови ----------
const MONTHS_EN = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTHS_UK = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const WEEKDAYS_EN = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
// «неділ» не в «понеділок»; «серед» і «четвер» — лише як назви днів: не «серед друзів», не «четверо»
const WEEKDAYS_UK = ['(?<!по)неділ', 'понеділ', 'вівтор', 'серед[аиу](?![а-яіїєґ])', 'четвер(?:га|гу|ги)?(?![а-яіїєґ])', 'п\'ятниц', 'субот'];
const DAY_MS = 864e5;
const noonOf = (d) => { const t = new Date(d); t.setHours(12, 0, 0, 0); return t; };
const monthIdx = (w) => {
  // точна назва або англійське скорочення (Nov, Sept) — «3 marathons» не стає березнем
  const s = w.toLowerCase().replace(/\.$/, '');
  let i = MONTHS_EN.findIndex(m => s === m || (s.length >= 3 && s.length <= 4 && m.startsWith(s)));
  if (i < 0) i = MONTHS_UK.indexOf(s);
  return i;
};

/**
 * Дата події, згаданої у факті пам'яті (відносно часу, коли факт записано): ISO, «5 November», «November 5», «5 листопада»,
 * «tomorrow/завтра», «yesterday/вчора», «today/сьогодні», «this weekend/вихідні», «next week», назви днів тижня. null — дати немає.
 */
export function factDate(text, at) {
  const t = String(text || '');
  const base = noonOf(at ? new Date(at) : new Date());
  if (Number.isNaN(base.getTime())) return null;
  let m = t.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);
  if (m) return noonOf(new Date(+m[1], +m[2] - 1, +m[3]));
  const withYear = (mon, day) => {
    const d = noonOf(new Date(base.getFullYear(), mon, day));
    // «5 January», записане в грудні, — наступного року
    if (d - base < -180 * DAY_MS) d.setFullYear(d.getFullYear() + 1);
    return d;
  };
  // усі збіги, а не лише перший: «3 marathons on 5 November» — дата друга
  for (const x of t.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([A-Za-zА-Яа-яІіЇїЄєҐґ']{3,})/g)) {
    if (monthIdx(x[2]) >= 0 && +x[1] >= 1 && +x[1] <= 31) return withYear(monthIdx(x[2]), +x[1]);
  }
  for (const x of t.matchAll(/\b([A-Za-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/g)) {
    if (monthIdx(x[1]) >= 0 && +x[2] >= 1 && +x[2] <= 31) return withYear(monthIdx(x[1]), +x[2]);
  }
  const low = t.toLowerCase();
  const plus = (n) => new Date(base.getTime() + n * DAY_MS);
  if (/\btomorrow\b|завтра/.test(low)) return plus(1);
  if (/\byesterday\b|вчора|учора/.test(low)) return plus(-1);
  if (/\btoday\b|\btonight\b|сьогодні/.test(low)) return plus(0);
  if (/\bweekend\b|вихідн/.test(low)) return plus((6 - base.getDay() + 7) % 7);
  if (/\bnext week\b|наступного тижня/.test(low)) return plus(7);
  for (let i = 0; i < 7; i++) {
    const re = new RegExp(`\\b(?:on |this |next )?${WEEKDAYS_EN[i]}\\b|${WEEKDAYS_UK[i]}`);
    if (re.test(low)) { const ahead = ((i - base.getDay()) + 7) % 7 || 7; return plus(/\blast\b|минул/.test(low) ? ahead - 7 : ahead); }
  }
  return null;
}

/**
 * Тема розмови на сьогодні (2026-11-14, власник: «щоб вчитель не говорив постійно на одні й ті самі теми»):
 * 1) подія з пам'яті вчителя з датою в межах ±7 днів — лише якщо за 7 днів розмова ще не починалась з пам'яті,
 *    минула розмова — не з пам'яті, і цей факт ще не брали (або подія вже минула — тоді один раз «як усе пройшло»);
 * 2) свіжа тема з банку (js/topics.js): рівень, інтереси, цілі, без тем останніх 5 розмов, формат чергується;
 *    правила тижня й порада з минулого разу сервер і так вплітає в кожну розмову (focusBlock, TODAY'S FOCUS);
 * 3) без банку (офлайн, збій) — як раніше: порада → найчастіше правило → «Мій день».
 * frozen — тема, вже обрана сьогодні ({ mem } або { id, fmt }): план перебудовується часто, тема — ні.
 */
export function voiceTopic(now = new Date(), frozen = null) {
  const facts = [...(store.prof().memory?.facts || [])].filter(f => f?.text).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  const today = noonOf(now);
  const log = topicLog();
  const eventTopic = (f, d) => {
    const days = Math.round((d - today) / DAY_MS);
    const when = days > 0 ? 'coming up soon' : days < 0 ? 'that happened recently' : 'happening today';
    return {
      kind: 'event', label: 'Подія з вашого життя', note: f.text, pick: { id: 'mem', mem: f.id || 'event', tags: ['memory'] },
      topic: `An event in the student's life ${when} (from your memory): «${String(f.text).slice(0, 140)}». Ask about it naturally — plans, feelings, details — then let the conversation move on to related topics.`.slice(0, 300),
    };
  };
  if (frozen?.mem) {
    const f = facts.find(x => x.id === frozen.mem);
    const d = f && factDate(f.text, f.at);
    if (f && d) return eventTopic(f, d);
  } else if (frozen?.id) {
    const p = pickById(frozen.id, frozen.fmt);
    if (p) return { kind: 'topic', label: `Тема: ${p.label}`, note: p.sub, topic: p.topic, pick: p };
  }
  for (const f of facts) {
    const d = factDate(f.text, f.at);
    if (!d) continue;
    const days = Math.round((d - today) / DAY_MS);
    if (Math.abs(days) > 7) continue;
    if (!factAllowed(log, f.id || 'event', d, now)) continue;
    return eventTopic(f, d);
  }
  const p = safe(() => defaultPick({ seed: `${stats.today()}:${log.length}` }));
  if (p) return { kind: 'topic', label: `Тема: ${p.label}`, note: p.sub, topic: p.topic, pick: p };
  const focus = store.prof().lastFocus;
  if (focus) {
    return { kind: 'focus', label: 'Порада з минулої розмови', note: String(focus), topic: `Focus recommended after the last session (practise it naturally in conversation): ${focus}`.slice(0, 300) };
  }
  const byRule = new Map();
  for (const m of store.all('mistakes')) {
    if (m.resolved || !m.rule || m.rule === 'other' || !RULES[m.rule]) continue;
    byRule.set(m.rule, (byRule.get(m.rule) || 0) + (m.count || 1));
  }
  // правило тижня, ще не закрите, — перше; інакше найчастіше
  const fr = safe(() => focusProgress(weeklyFocus(now)).find(p => !p.done)?.rule);
  const top = fr && RULES[fr] ? [fr, byRule.get(fr) || 0] : [...byRule.entries()].sort((a, b) => b[1] - a[1])[0];
  if (top) {
    const lbl = ruleLabel(top[0]);
    return {
      kind: 'mistakes', label: top[0] === fr ? `Правило тижня: ${lbl}` : `Мої помилки: ${lbl}`, note: null,
      topic: `Work on the student's most frequent mistake pattern «${top[0]}» (${lbl}): briefly show one of their real mistakes (wrong → right), then keep a natural conversation that makes them use the correct form; notice when they get it right.`.slice(0, 300),
    };
  }
  return { kind: 'day', label: 'Мій день', note: null, topic: 'The student\'s day: what they did today and their plans for tomorrow.' };
}

const shortTopic = (s, n = 70) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };

/**
 * План дня.
 * Повертає { day, steps, totalMin, doneMin, progress (0..1), allDone, started, next }.
 * Крок: { id, title, desc, minutes, href, done, progress (0..1), skipped, note }.
 */
export async function buildPlan() {
  const st = readState();
  const steps = [];
  const a0 = isA0();

  // ---- A0: заняття курсу Pre-A1 (js/course.js, 2026-12-05) веде день — нові слова, правило, слухання й розмова всередині заняття;
  //      немає курсу (офлайн без кешу, збій) або підсумковий тест уже складено — план як раніше ----
  const course = a0 ? await import('./course.js').then(m => m.dayStep()).catch(e => { console.warn('course', e); return null; }) : null;
  if (course) steps.push(course);

  // ---- A0: алфавіт і звуки — доки учень не відкривав #/abc (і в день першого відкриття — як виконаний); з курсом — у першому розділі ----
  if (a0 && !course) {
    const at = abcVisitedAt();
    if (!at || stats.dayKey(at) === stats.today()) {
      steps.push({ id: 'abc', icon: 'text-aa', title: 'Алфавіт і звуки', desc: at ? 'Відкрито — повертайтесь до звуків будь-коли' : 'Літери, звуки й читання перших слів',
        minutes: 3, href: '#/abc', done: !!at, progress: at ? 1 : 0, skipped: false });
    }
  }

  // ---- а) Слова ----
  // з курсом нові слова приходять у заняттях (по розділах), тут — лише повтор
  const [due, fresh] = await Promise.all([srs.dueCards(), course ? [] : srs.newCards(a0 ? A0_NEW : undefined)]);
  const reviewed = reviewedToday();
  const avail = due.length + fresh.length;
  const wTarget = freeze(st, 'words', Math.min(a0 ? A0_WORDS : WORDS_MAX, avail + reviewed));
  // з курсом без карток на повтор — крок «Слова» не показуємо (інакше «Повторено 0 слів · готово» із замороженої цілі)
  if ((wTarget > 0 && (avail > 0 || !course)) || reviewed > 0) {
    const target = Math.max(1, wTarget);
    const done = reviewed >= target || avail === 0;
    const left = Math.max(0, target - reviewed);
    steps.push({
      id: 'words', icon: 'cards', title: 'Слова',
      desc: done ? `Повторено ${reviewed} ${plural(reviewed, 'слово', 'слова', 'слів')}` : course ? `${left} ${plural(left, 'слово', 'слова', 'слів')} на повтор` : a0 ? `${left} ${plural(left, 'слово', 'слова', 'слів')}: до ${A0_NEW} нових і повтор` : `${left} ${plural(left, 'слово', 'слова', 'слів')}: повтор і нові за рівнем`,
      minutes: a0 ? Math.max(2, Math.min(4, Math.round(target * 0.4))) : Math.max(3, Math.min(6, Math.round(target * 0.45))),
      href: '#/cards/train?daily=1', done, progress: done ? 1 : Math.min(1, reviewed / target), skipped: false,
    });
  }

  // ---- A0: фраза дня (колода фраз A0; немає колоди — кроку немає); з курсом фрази — у заняттях ----
  if (a0 && !course) {
    const ph = await phraseOfDay(st);
    if (ph) {
      const d = stats.today();
      const pDone = store.all('reviews').some(r => r.card_id === ph.id && r.ts && stats.dayKey(r.ts) === d);
      steps.push({ id: 'phrase', icon: 'quotes', title: 'Фраза дня', desc: `${ph.en} — ${ph.uk}`, minutes: 1,
        href: `#/cards/train?daily=1&phrase=${encodeURIComponent(ph.id)}`, done: pDone, progress: pDone ? 1 : 0, skipped: false });
    }
  }

  // ---- б) Правила (контракт js/stats.js: dueRuleMistakes, rulePracticeToday); правила тижня — першими ----
  const focus = safe(() => weeklyFocus());
  const focusOpen = focus ? (safe(() => focusProgress(focus)) || []).filter(p => !p.done) : [];
  const dueRules = typeof stats.dueRuleMistakes === 'function' ? (safe(() => stats.dueRuleMistakes(RULES_MAX)) || []) : [];
  const practised = typeof stats.rulePracticeToday === 'function' ? (Number(safe(() => stats.rulePracticeToday())) || 0) : 0;
  const rTarget = freeze(st, 'rules', Math.min(RULES_MAX, dueRules.length + practised));
  if (rTarget > 0 || practised > 0) {
    const target = Math.max(1, rTarget);
    // нічого не чекає на повтор (помилки закрито в розмові чи вправах) — крок виконано, як і в словах
    const done = practised >= target || dueRules.length === 0;
    const left = Math.max(0, target - practised);
    steps.push({
      id: 'rules', icon: 'warning-circle', title: 'Правила',
      desc: done && !practised ? 'Сьогодні нічого не чекає на повтор' : done ? `Відпрацьовано ${practised} ${plural(practised, 'помилку', 'помилки', 'помилок')}`
        : focusOpen.length && dueRules.some(m => focusOpen.some(p => p.rule === m.rule))
          ? shortTopic(`Правила тижня: ${focusOpen.map(p => p.label).join(', ')}`, 96)
          : `${left} ${plural(left, 'помилка', 'помилки', 'помилок')} з ваших розмов — закріпити правило`,
      focus: focusOpen.map(p => p.rule),
      minutes: 3, href: '#/mistakes?practice=due', done, progress: done ? 1 : Math.min(1, practised / target), skipped: false,
    });
  }

  // ---- в) Розмова голосом ----
  const talk = talkSecondsToday();
  const vDone = talk >= (a0 ? A0_VOICE_SEC : VOICE_SEC);
  const logged = !!user();
  await loadTopics();
  if (a0) {
    // «Повтори за вчителем» — коротко й за бажанням: не входить у мету дня (bonus)
    steps.push({
      id: 'voice', bonus: true, icon: 'microphone', title: 'Повтори за вчителем',
      desc: vDone ? `Поговорили ${Math.max(1, Math.round(talk / 60))} хв` : !logged ? 'Після входу: вчитель працює в акаунті' : '2–3 хв: короткі фрази голосом — слухаєте й повторюєте',
      minutes: 3, href: logged ? `#/tutor?mode=voice&topic=${encodeURIComponent(A0_VOICE_TOPIC)}&label=${encodeURIComponent('Повтори за вчителем')}` : '#/auth',
      done: vDone, progress: vDone ? 1 : Math.min(1, talk / A0_VOICE_SEC), skipped: !logged && !vDone,
    });
  } else {
    const t = voiceTopic(new Date(), st.voicePick);
    if (!st.voicePick && t.pick) st.voicePick = t.pick.mem ? { mem: t.pick.mem } : { id: t.pick.id, fmt: t.pick.fmt };
    steps.push({
      id: 'voice', icon: 'microphone', title: 'Розмова голосом',
      desc: vDone ? `Поговорили ${Math.round(talk / 60)} хв` : !logged ? 'Потрібен вхід: вчитель працює після входу в акаунт' : `${t.label}${t.note ? ` · ${shortTopic(t.note)}` : ''}`,
      minutes: 6, href: logged ? `#/tutor?mode=voice&topic=${encodeURIComponent(t.topic.slice(0, 600))}&label=${encodeURIComponent('Мій день')}${t.pick ? `&pick=${encodeURIComponent(pickParam(t.pick))}` : ''}` : '#/auth',
      done: vDone, progress: vDone ? 1 : Math.min(1, talk / VOICE_SEC), skipped: !logged && !vDone, topic: t,
    });
  }

  // ---- г) Слух — бонус на 2 хв (2026-11-09: аудіювання й вимова були на нулі); чергується щодня: диктант → діалог → вимова.
  //      Не входить у мету дня й «Готово на сьогодні» (bonus: true); виконано — ≥ 2 хв аудіювання чи вимови сьогодні ----
  const dayNo = Math.floor(Date.parse(`${stats.today()}T12:00:00Z`) / 864e5);
  const EAR = [
    { title: 'Слух · диктант', desc: '2 хв: почути речення й записати', href: '#/listening', icon: 'headphones' },
    { title: 'Слух · діалог', desc: '2 хв: діалог вашого рівня', href: '#/listening?tab=dialogues', icon: 'headphones' },
    { title: 'Вимова', desc: '2 хв: звуки, які важкі для українців', href: '#/pronunciation/sounds', icon: 'waveform' },
  ][a0 ? 2 : dayNo % 3];   // A0: диктант і діалоги ще зарано — звуки
  const earSec = store.all('sessions').filter(x => x.day === stats.today() && ['listening', 'pronunciation'].includes(x.type)).reduce((a, x) => a + (x.seconds || 0), 0);
  const earDone = earSec >= 120;
  steps.push({ id: 'ear', bonus: true, icon: EAR.icon, title: EAR.title, desc: earDone ? `Готово · ${Math.round(earSec / 60)} хв` : EAR.desc,
    minutes: 2, href: EAR.href, done: earDone, progress: earDone ? 1 : Math.min(1, earSec / 120), skipped: false });

  // цілі дописуються до свіжого стану: «Почати», натиснуте під час побудови плану, не губиться
  const latest = readState();
  for (const [k, v] of Object.entries(st.targets)) freeze(latest, k, v);
  if (st.voicePick && !latest.voicePick) latest.voicePick = st.voicePick;
  writeState(latest);
  const counted = steps.filter(s => !s.skipped && !s.bonus);
  const totalMin = counted.reduce((a, s) => a + s.minutes, 0);
  const doneMin = counted.reduce((a, s) => a + s.minutes * s.progress, 0);
  const allDone = counted.length > 0 && counted.every(s => s.done);
  // денна мета за часом (2026-11-09, власник: «по часу я закрив, а кружок не заповнений»): кільце дня — більше з двох,
  // виконані кроки плану або хвилини від мети; мету виконано — кільце повне, кроки, що лишились, — за бажанням
  const goal = Math.max(1, Number(store.settings().dailyGoal) || 20);
  const todayMin = stats.todaySeconds() / 60;
  const progress = totalMin ? doneMin / totalMin : 0;
  const goalMet = todayMin >= goal;
  return {
    day: st.day, steps, totalMin, doneMin, progress,
    dayProgress: goalMet || allDone ? 1 : Math.max(progress, Math.min(1, todayMin / goal)), goalMet,
    allDone, started: !!latest.started, next: counted.find(s => !s.done) || null,
  };
}

function safe(fn) { try { return fn(); } catch (e) { console.warn('daily', e); return null; } }
