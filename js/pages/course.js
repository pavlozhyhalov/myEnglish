// «Курс Pre-A1» (#/course): розділи з прогресом → розділ → заняття крок за кроком («Далі» — лише кнопкою, без таймерів),
// тест після розділу (#/course/test/<розділ>) і підсумковий «Готові до A1?» (#/course/test/final) → перехід на A1.
// Кроки відкривають наявні сторінки (урок граматики, текст, діалог, сценарій, письмо, «Алфавіт і звуки»); слова й вправа — тут же.
// Логіка й зміст — js/course.js, «готово» — js/done.js. Гість бачить курс у режимі перегляду (дії — шторка «Зареєструйтеся»).
import { h, ic } from '../ui/dom.js';
import { plural } from '../strings.js';
import * as store from '../store.js';
import * as srs from '../srs.js';
import { user } from '../supa.js';
import { speak, stop as stopSpeech } from '../speech.js';
import { setTitle, setFocus } from '../ui/shell.js';
import { toast } from '../ui/toast.js';
import { onLeave, go } from '../router.js';
import { activityTimer, addMistake } from '../stats.js';
import { myLevel, setLevel, lvLabel } from '../level.js';
import { runExercises, mistakeCard, cappedRows } from '../ui/exercises.js';
import { tx, txPrimary, txGroup, txRow, txRows, txBar, txResult, txKpis, txPill, txLogin } from '../ui/tiles.js';
import {
  loadCourse, STEP, findLesson, unitOfLesson, currentLesson, lessonDone, lessonProgress, firstOpenStep, stepDone, markStep, finishLesson,
  unitLessonsDone, unitTestPassed, unitDone, saveTest, testResult, allLessons, practiceSet, unitTestSet, finalSet, wordQuestions,
} from '../course.js';

const TITLE = 'Курс Pre-A1';
const nLessons = (n) => `${n} ${plural(n, 'заняття', 'заняття', 'занять')}`;
const nWords = (n) => `${n} ${plural(n, 'слово', 'слова', 'слів')}`;
const nQuestions = (n) => `${n} ${plural(n, 'питання', 'питання', 'питань')}`;

export default async function course(view, r) {
  setTitle(TITLE);
  let c;
  try { c = await loadCourse(); } catch (e) {
    console.warn('course', e);
    view.replaceChildren(h('div.empty', { role: 'status' }, h('p', 'Курс не вдалося завантажити. Перевірте з\'єднання й спробуйте ще раз.')));
    return;
  }
  const [a, b] = r.parts;
  if (a === 'lesson') {
    const l = findLesson(c, b);
    if (!l) { go('/course', { replace: true }); return; }
    return lessonPage(view, c, l, r.query.step != null ? Number(r.query.step) : null);
  }
  if (a === 'test') return testPage(view, c, b === 'final' ? null : c.units.find(u => u.id === b) || null, b === 'final');
  if (a) {
    const u = c.units.find(x => x.id === a);
    if (!u) { go('/course', { replace: true }); return; }
    return unitPage(view, c, u);
  }
  return overview(view, c);
}

// ---------- Огляд: поточне заняття, розділи, «Готові до A1?» ----------
function overview(view, c) {
  const all = allLessons(c);
  const doneN = all.filter(lessonDone).length;
  const cur = currentLesson(c);
  const curUnit = cur ? unitOfLesson(c, cur) : null;
  const final = testResult(null);
  const blocks = [];
  // курс для тих, хто починає з нуля: учню іншого рівня — тиха примітка, курс усе одно відкритий
  if (myLevel() !== c.level) blocks.push(tx({ wide: true, icon: 'info', cls: 'cs-note', label: `Ваш рівень — ${lvLabel(myLevel())}`, sub: 'Курс Pre-A1 — для тих, хто починає з нуля. Його можна пройти й для повторення.' }));
  blocks.push(h('div.cs-head',
    h('span.tx-label', doneN ? `Пройдено ${doneN} з ${all.length}` : `${nLessons(all.length)} · ${c.units.length} розділів`),
    h('h1.sr-only', TITLE),
    h('p.small.dim', 'З нуля до рівня, з якого впевнено починають A1'),
    doneN ? txBar(doneN / all.length, true) : null));
  if (cur) {
    const p = lessonProgress(cur);
    blocks.push(txPrimary({ icon: 'play', label: doneN || p ? `Продовжити: ${cur.title}` : `Почати: ${cur.title}`,
      sub: `Розділ ${curUnit.no} · ${curUnit.title} · ≈ ${cur.minutes} хв`, href: `#/course/lesson/${cur.id}`, cls: 'cs-go' }));
  } else if (!final?.passed) {
    const u = c.units.find(x => !unitTestPassed(x));
    blocks.push(u
      ? txPrimary({ icon: 'exam', label: `Тест розділу ${u.no}`, sub: u.title, href: `#/course/test/${u.id}`, cls: 'cs-go' })
      : txPrimary({ icon: 'seal-check', label: 'Готові до A1?', sub: 'Підсумковий тест курсу', href: '#/course/test/final', cls: 'cs-go' }));
  }

  // розділи: на виду — до 6 навколо поточного, решта — «Показати всі»
  const curIdx = curUnit ? c.units.indexOf(curUnit) : c.units.length - 1;
  const start = Math.max(0, Math.min(curIdx - 1, c.units.length - 6));
  const rows = c.units.map((u, i) => {
    const done = unitLessonsDone(u), passed = unitTestPassed(u);
    const full = done === u.lessons.length && passed;
    const sub = full ? `${nLessons(u.lessons.length)} · тест складено` : done ? `${done} з ${u.lessons.length} · ${u.goal}` : `${nLessons(u.lessons.length)} · ${u.goal}`;
    const row = txRow({ ...(full ? { icon: 'check' } : { no: u.no }), label: u.title, sub, href: `#/course/${u.id}`, on: u === curUnit,
      pill: full ? { text: 'готово', tone: 'good' } : u === curUnit ? { text: 'зараз', tone: 'accent' } : null, cls: 'cs-unit' + (full ? '.done' : '') });
    if (i < start || i >= start + 6) row.hidden = true;
    return row;
  });
  const list = txRows(rows);
  if (rows.some(x => x.hidden)) {
    const more = txRow({ icon: 'caret-down', label: `Показати всі · ${rows.length}`, cls: 'gx-more', chevron: false, attrs: { 'aria-expanded': 'false' },
      onclick: () => { rows.forEach(x => { x.hidden = false; }); more.remove(); } });
    list.append(more);
  }
  blocks.push(txGroup('Розділи', list));

  // підсумковий тест — завжди видно (хто вже щось знає, може перевірити себе раніше)
  blocks.push(tx({ wide: true, icon: final?.passed ? 'seal-check' : 'exam', tone: final?.passed ? 'good' : null, href: '#/course/test/final', cls: 'cs-final',
    label: 'Готові до A1?', sub: final?.passed ? `Складено · ${final.best}%` : final ? `Найкраще ${final.best}% · прохідний бал ${c.final.pass}%` : `${nQuestions(c.final.questions)} з усього курсу · прохідний бал ${c.final.pass}%` }));
  view.replaceChildren(h('div.stack-lg.cs', blocks));
}

// ---------- Розділ: заняття, тест розділу, ще для практики ----------
function unitPage(view, c, u) {
  const cur = u.lessons.find(l => !lessonDone(l));
  const tr = testResult(u.id);
  const kinds = (l) => [...new Set(l.steps.filter(s => s.type !== 'practice').map(s => s.kind))].join(' · ');
  const rows = u.lessons.map(l => {
    const done = lessonDone(l), p = lessonProgress(l);
    const started = !done && p > 0;
    return txRow({ ...(done ? { icon: 'check' } : { no: l.no }), label: l.title,
      sub: started ? `${Math.round(p * l.steps.length)} з ${l.steps.length} кроків · ${kinds(l)}` : kinds(l), href: `#/course/lesson/${l.id}`, on: l === cur,
      pill: done ? { text: 'готово', tone: 'good' } : l === cur ? { text: `Далі · ${l.minutes} хв`, tone: 'accent' } : { text: `${l.minutes} хв` }, cls: 'cs-lesson' });
  });
  const allDone = unitDone(u);
  const next = c.units[c.units.indexOf(u) + 1] || null;
  const blocks = [
    txResult({ icon: u.icon, tone: allDone && tr?.passed ? 'good' : 'accent', label: `Розділ ${u.no} з ${c.units.length}`, title: u.title, sub: u.goal }),
  ];
  if (cur) blocks.push(txPrimary({ icon: 'play', label: lessonProgress(cur) ? `Продовжити: ${cur.title}` : `Заняття ${cur.no}: ${cur.title}`, sub: `≈ ${cur.minutes} хв`, href: `#/course/lesson/${cur.id}` }));
  else if (!tr?.passed) blocks.push(txPrimary({ icon: 'exam', label: 'Тест розділу', sub: `${nQuestions(c.test.perUnit)} · прохідний бал ${c.test.pass}%`, href: `#/course/test/${u.id}` }));
  else if (next) blocks.push(txPrimary({ icon: 'arrow-right', label: `Розділ ${next.no}: ${next.title}`, sub: next.goal, href: `#/course/${next.id}` }));
  blocks.push(txGroup('Заняття', txRows(rows)));
  blocks.push(tx({ wide: true, icon: tr?.passed ? 'seal-check' : 'exam', tone: tr?.passed ? 'good' : null, href: `#/course/test/${u.id}`, cls: 'cs-test',
    label: 'Тест розділу', sub: tr?.passed ? `Складено · ${tr.best}%` : tr ? `Найкраще ${tr.best}% · прохідний бал ${c.test.pass}%` : allDone ? `${nQuestions(c.test.perUnit)} · прохідний бал ${c.test.pass}%` : `${nQuestions(c.test.perUnit)} · після занять розділу` }));
  if (u.extra.length) {
    blocks.push(txGroup('Ще для практики', cappedRows(u.extra.map(x => txRow({ icon: STEP[x.type]?.icon || 'play', label: x.title, sub: x.sub || STEP[x.type]?.label, href: x.href })))));
  }
  blocks.push(txRow({ icon: 'arrow-left', label: 'Усі розділи', href: '#/course', cls: 'cs-back' }));
  view.replaceChildren(h('div.stack-lg.cs', blocks));
}

// ---------- Заняття: кроки по черзі ----------
function lessonPage(view, c, lesson, startAt) {
  const unit = unitOfLesson(c, lesson);
  const n = lesson.steps.length;
  let cur = Number.isInteger(startAt) && startAt >= 0 && startAt < n ? startAt : (lessonDone(lesson) ? 0 : firstOpenStep(lesson));
  let cleanup = null;
  const stopInline = () => { try { cleanup?.(); } catch { /* */ } cleanup = null; stopSpeech(); setFocus(false); };
  onLeave(view, stopInline);
  // повернулись з кроку (інша вкладка, голос) — стан міг змінитися
  let finishedShown = false;   // після «Заняття пройдено» повернення у вкладку не перемальовує сторінку заняття
  const onVis = () => { if (!document.hidden && view.isConnected && !cleanup && !finishedShown) draw(); };
  document.addEventListener('visibilitychange', onVis);
  onLeave(view, () => document.removeEventListener('visibilitychange', onVis));

  function draw() {
    const doneN = lesson.steps.filter(s => stepDone(lesson, s)).length;
    const step = lesson.steps[cur];
    const rows = lesson.steps.map((s, i) => {
      const d = stepDone(lesson, s);
      return txRow({ ...(d ? { icon: 'check' } : { no: i + 1 }), label: s.kind, sub: s.title, on: i === cur, chevron: false, cls: 'cs-srow' + (d ? '.done' : ''),
        attrs: { 'aria-current': i === cur ? 'step' : null, 'data-guest-ok': '' }, onclick: () => { cur = i; draw(); window.scrollTo({ top: 0 }); } });
    });
    const bar = txBar(doneN / n, true);
    view.replaceChildren(h('div.stack-lg.cs.cs-lesson-page',
      txResult({ icon: unit.icon, tone: lessonDone(lesson) ? 'good' : 'accent', label: `Розділ ${unit.no} · заняття ${lesson.no}`, title: lesson.title,
        sub: lessonDone(lesson) ? 'Заняття пройдено — можна повторити будь-який крок' : `Крок ${cur + 1} з ${n} · ≈ ${lesson.minutes} хв` }),
      doneN ? bar : null,
      stepCard(step),
      txGroup('Кроки', txRows(rows)),
      txRow({ icon: 'arrow-left', label: `Розділ ${unit.no}: ${unit.title}`, href: `#/course/${unit.id}`, cls: 'cs-back' })));
  }

  /** «Далі»: позначити крок, перейти до наступного; останній — заняття пройдено */
  function next(step) {
    markStep(lesson, step);
    const open = lesson.steps.findIndex((s, i) => i > cur && !stepDone(lesson, s));
    if (open >= 0) { cur = open; draw(); window.scrollTo({ top: 0 }); return; }
    const anyOpen = lesson.steps.findIndex(s => !stepDone(lesson, s));
    if (anyOpen >= 0) { cur = anyOpen; draw(); window.scrollTo({ top: 0 }); return; }
    finishLesson(lesson);
    finishedShown = true;
    finished(view, c, lesson);
  }

  function stepCard(step) {
    const done = stepDone(lesson, step);
    const last = !lesson.steps.some((s, i) => i !== cur && !stepDone(lesson, s));
    const nextLabel = last ? 'Завершити заняття' : 'Далі';
    const nextBtn = (primary) => h('button.btn.block.cs-next' + (primary ? '.primary' : '.soft'), { type: 'button', onclick: () => next(step) }, nextLabel, ic('arrow-right', { size: 18 }));
    const card = h('div.gx-card.cs-step-card',
      h('span.tx-sq', ic(step.icon, { size: 22 })),
      h('div.cs-step-b', h('div.cs-step-t', step.title), step.sub ? h('div.tx-s', step.sub) : null),
      done ? txPill('готово', 'good') : null);
    const acts = [];
    if (step.type === 'words' || step.type === 'practice') {
      acts.push(done
        ? [nextBtn(true), tx({ wide: true, icon: 'arrow-clockwise', label: 'Пройти ще раз', onclick: () => runInline(step) })]
        : txPrimary({ icon: 'play', label: step.type === 'words' ? `Вивчити ${nWords(step.cards.length)}` : 'Почати вправу', sub: `≈ ${step.minutes} хв`, onclick: () => runInline(step) }));
    } else if (step.login && !user()) {
      acts.push(txLogin('Увійдіть, щоб займатися з вчителем', 'Цей крок — після входу; його можна пропустити'), nextBtn(false));
    } else {
      const open = { icon: step.icon, label: done ? 'Відкрити ще раз' : openLabel(step), sub: done ? null : `≈ ${step.minutes} хв`, href: step.href, onclick: () => remember() };
      acts.push(done ? [nextBtn(true), tx({ wide: true, ...open })] : [txPrimary(open), nextBtn(false)]);
    }
    return h('section.tx-group.cs-step', { 'aria-label': `Крок ${cur + 1}: ${step.kind}` },
      h('h2.tx-label', `Крок ${cur + 1} · ${step.kind}`), card, h('div.stack.cs-acts', acts.flat()));
  }

  /** Перейшли на сторінку кроку: «Мій день» вважається розпочатим — плашка «Далі за планом» поверне в заняття */
  function remember() { import('../daily.js').then(m => m.markStarted()).catch(() => {}); }

  /** Слова й вправа — тут же, у картці заняття */
  async function runInline(step) {
    stopInline();
    const box = h('div.cs-inline');
    view.replaceChildren(h('div.stack-lg.cs', box));
    window.scrollTo({ top: 0 });
    setFocus(true);
    const back = () => { stopInline(); draw(); };
    const done = (summaryNode) => {
      setFocus(false);
      box.replaceChildren(h('div.stack-lg', summaryNode, h('button.btn.primary.lg.block.cs-next', { type: 'button', onclick: () => { stopInline(); next(step); } },
        lesson.steps.some((s, i) => i !== cur && !stepDone(lesson, s)) ? 'Далі' : 'Завершити заняття', ic('arrow-right', { size: 18 }))));
      box.querySelector('.cs-next')?.focus({ preventScroll: true });
    };
    if (step.type === 'words') cleanup = wordsStep(box, c, step, done, back);
    else cleanup = await practiceStep(box, c, lesson, done);
  }

  draw();
}

const openLabel = (s) => ({ grammar: 'Відкрити правило', read: 'Читати текст', listen: 'Слухати діалог', talk: s.scenario ? 'Почати розмову' : 'Говорити з вчителем',
  write: 'Написати', abc: 'Відкрити', sounds: 'Слухати й повторювати' }[s.type] || 'Відкрити');

/** Слова заняття: знайомство (слово, вимова, переклад, приклад) → перевірка вибором → картки в інтервальне повторення */
function wordsStep(box, c, step, done, back) {
  const timer = activityTimer('cards');
  const cards = step.cards;
  let i = 0;
  const show = (say) => {
    const w = cards[i];
    const ex = w.ex ? h('div.cs-ex', h('div', { lang: 'en' }, w.ex), w.exUk ? h('div.tx-s', w.exUk) : null) : null;
    box.replaceChildren(h('div.stack',
      h('div.ex-head', h('div.ex-head-t', h('h2.tx-label', 'Нові слова'), txPill(`${i + 1}/${cards.length}`, 'accent')), h('span.tx-bar.accent', h('i', { style: { width: `${Math.round((i + 1) / cards.length * 100)}%` } }))),
      h('div.card.lx-word.cs-word',
        h('div.lx-en', { lang: 'en' }, w.en),
        w.ipa ? h('div.ipa.small', w.ipa) : null,
        h('button.icon-btn.lx-say', { type: 'button', 'aria-label': 'Прослухати', onclick: () => speak(w.en) }, ic('speaker-high', { size: 22 })),
        h('div.cs-uk', w.uk),
        ex),
      h('button.btn.primary.lg.block.cs-wnext', { type: 'button', onclick: () => { timer.poke?.(); if (i + 1 < cards.length) { i++; show(true); } else startQuiz(); } },
        i + 1 < cards.length ? 'Далі' : 'Перевірити себе', ic('arrow-right', { size: 18 })),
      h('button.btn.ghost.block', { type: 'button', onclick: back }, 'До кроків заняття')));
    if (say) Promise.resolve(speak(w.en)).catch(() => {});
  };
  const startQuiz = () => {
    const qs = wordQuestions(cards, allLessons(c).flatMap(l => l.steps.filter(s => s.type === 'words').flatMap(s => s.cards)), cards.length, { reverse: 0.3 });
    runExercises(box, qs, { title: 'Перевірте себе', onDone: (res) => {
      timer.stop();
      // нові слова — в інтервальне повторення: правильно — «Добре», помилка — «Знову»
      let fresh = 0;
      for (const r of res.results) {
        const card = r.ex._card;
        const row = srs.rowForStarter(card.deck, card);   // те саме слово з іншої колоди — спільний прогрес
        if (row.reps) continue;
        srs.grade(row, r.ok ? srs.Rating.Good : srs.Rating.Again);
        fresh++;
      }
      const wrong = res.results.filter(r => !r.ok);
      done(h('div.stack-lg',
        txResult({ icon: res.score >= 80 ? 'check-circle' : 'barbell', tone: res.score >= 80 ? 'good' : 'warn', label: 'Слова заняття',
          title: res.score >= 80 ? 'Слова запам\'ятовуються' : 'Ці слова ще повторимо', sub: fresh ? `${nWords(fresh)} — у ваших картках: застосунок нагадає повторити` : `${res.correct} з ${res.total} правильно` }),
        wrong.length ? txGroup(`Розбір · ${wrong.length}`, cappedRows(wrong.map(r => mistakeCard(r)))) : null));
      return false;
    } });
  };
  show(false);
  return () => { timer.stop(); stopSpeech(); };
}

/** Коротка вправа заняття: правила й слова заняття */
async function practiceStep(box, c, lesson, done) {
  const qs = await practiceSet(c, lesson);
  // пішли зі сторінки, поки вправа завантажувалась — таймер не запускаємо (інакше він рахував би час без кінця)
  if (!box.isConnected) return () => {};
  const timer = activityTimer('grammar');
  if (!qs.length) { timer.stop(); done(txResult({ icon: 'check-circle', tone: 'good', label: 'Вправа', title: 'Тут поки немає завдань' })); return () => {}; }
  runExercises(box, qs, { title: 'Закріплення', onDone: (res) => {
    timer.stop();
    const wrong = res.results.filter(r => !r.ok);
    done(h('div.stack-lg',
      txResult({ icon: res.score >= 80 ? 'trophy' : 'thumbs-up', tone: res.score >= 80 ? 'good' : 'warn', label: 'Вправа', title: res.score >= 80 ? 'Чудово!' : 'Непогано — розбір нижче', sub: `${res.correct} з ${res.total} правильно` }),
      wrong.length ? txGroup(`Розбір · ${wrong.length}`, cappedRows(wrong.map(r => mistakeCard(r)))) : null));
    return false;
  } });
  return () => timer.stop();
}

/** Заняття пройдено: що далі — наступне заняття, тест розділу або «Готові до A1?» */
function finished(view, c, lesson) {
  const unit = unitOfLesson(c, lesson);
  const nextL = currentLesson(c);
  const unitFull = unitDone(unit);
  let primary;
  if (unitFull && !unitTestPassed(unit)) primary = txPrimary({ icon: 'exam', label: `Тест розділу ${unit.no}`, sub: `${nQuestions(c.test.perUnit)} · перевірте, що запам'яталось`, href: `#/course/test/${unit.id}` });
  else if (nextL) primary = txPrimary({ icon: 'play', label: `Наступне: ${nextL.title}`, sub: `Розділ ${unitOfLesson(c, nextL).no} · ≈ ${nextL.minutes} хв`, href: `#/course/lesson/${nextL.id}` });
  else primary = txPrimary({ icon: 'seal-check', label: 'Готові до A1?', sub: 'Підсумковий тест курсу', href: '#/course/test/final' });
  const done = unitLessonsDone(unit);
  view.replaceChildren(h('div.stack-lg.cs',
    txResult({ icon: 'check-circle', tone: 'good', label: `Розділ ${unit.no} · ${done} з ${unit.lessons.length}`, title: 'Заняття пройдено', sub: lesson.title }),
    primary,
    txRows([
      myLevel() === 'A0' ? txRow({ icon: 'sun-horizon', label: 'Мій день', sub: 'повтор слів і правил на сьогодні', href: '#/today' }) : null,
      txRow({ icon: 'graduation-cap', label: 'Курс', sub: 'усі розділи', href: '#/course' }),
    ])));
  window.scrollTo({ top: 0 });
}

// ---------- Тест розділу й «Готові до A1?» ----------
function testPage(view, c, unit, isFinal) {
  if (!unit && !isFinal) { go('/course', { replace: true }); return; }
  const pass = isFinal ? c.final.pass : c.test.pass;
  const n = isFinal ? c.final.questions : c.test.perUnit;
  const prev = testResult(isFinal ? null : unit.id);
  const label = isFinal ? 'Підсумковий тест' : `Тест розділу ${unit.no}`;
  const title = isFinal ? 'Готові до A1?' : unit.title;
  const open = isFinal ? allLessons(c).filter(l => !lessonDone(l)).length : unit.lessons.filter(l => !lessonDone(l)).length;
  view.replaceChildren(h('div.stack-lg.cs.gx',
    txResult({ icon: isFinal ? 'seal-check' : 'exam', tone: prev?.passed ? 'good' : 'accent', label, title,
      sub: `${nQuestions(n)} · прохідний бал ${pass}%${isFinal ? ' · склали — переходите на A1' : ''}` }),
    txPrimary({ icon: 'play', label: prev ? 'Скласти ще раз' : 'Почати тест', sub: 'нові питання щоразу', onclick: () => run(view, c, unit, isFinal) }),
    open ? tx({ wide: true, icon: 'info', cls: 'cs-note', label: `Ще не пройдено: ${nLessons(open)}`, sub: 'Тест можна скласти й зараз — але після занять буде легше' }) : null,
    prev ? txGroup('Минулого разу', txRows([txRow({ icon: prev.passed ? 'seal-check' : 'exam', label: prev.passed ? 'Складено' : 'Ще не складено',
      sub: `Найкраще ${prev.best}% · востаннє ${prev.last}%`, pill: { text: `${prev.best}%`, tone: prev.passed ? 'good' : 'warn' } })])) : null,
    txRow({ icon: 'arrow-left', label: isFinal ? 'Усі розділи' : `Розділ ${unit.no}: ${unit.title}`, href: isFinal ? '#/course' : `#/course/${unit.id}`, cls: 'cs-back' })));
}

async function run(view, c, unit, isFinal) {
  const timer = activityTimer('test');
  setFocus(true);
  onLeave(view, () => { timer.stop(); setFocus(false); stopSpeech(); });
  const box = h('div');
  view.replaceChildren(h('div.stack-lg.cs', box));
  const qs = isFinal ? await finalSet(c) : await unitTestSet(c, unit);
  if (!qs.length) { setFocus(false); timer.stop(); box.replaceChildren(h('div.empty', h('p', 'Питань для тесту поки немає.'))); return; }
  const pass = isFinal ? c.final.pass : c.test.pass;
  runExercises(box, qs, { title: isFinal ? 'Готові до A1?' : `Тест розділу ${unit.no}`, onDone: (res) => {
    timer.stop(); setFocus(false);
    // помилки в правилах — у «Мої помилки»; слова з помилкою — знову на вивчення
    for (const r of res.results) {
      if (r.ok) continue;
      if (r.ex._card) { const row = srs.rowForStarter(r.ex._card.deck, r.ex._card); if (row?.reps) srs.relearn(row); continue; }
      const right = Array.isArray(r.ex.answer) ? r.ex.answer[0] : typeof r.ex.answer === 'number' ? r.ex.options?.[r.ex.answer] : r.ex.answer;
      if (right && r.given) addMistake({ wrong: String(r.given), right: String(right), type: r.ex.mistakeType || 'other', explanation_uk: r.ex.explanation || '', source: 'test' });
    }
    const rec = saveTest(isFinal ? null : unit.id, res.score, pass);
    const ok = res.score >= pass;
    if (isFinal && ok) store.setProf({ levelExam: { ...(store.prof().levelExam || {}), A0: new Date().toISOString() } });
    result(view, c, unit, isFinal, res, ok, rec);
    return false;
  } });
}

function result(view, c, unit, isFinal, res, ok, rec) {
  const wrong = res.results.filter(r => !r.ok);
  const nextU = unit ? c.units[c.units.indexOf(unit) + 1] : null;
  const pass = isFinal ? c.final.pass : c.test.pass;
  let primary;
  if (isFinal && ok && myLevel() === c.level) {
    primary = txPrimary({ icon: 'rocket-launch', label: 'Перейти на A1', sub: 'уроки дня, нові слова й мова вчителя — під новий рівень',
      onclick: () => { setLevel('A1', 'course'); toast('Рівень A1: план і завдання оновлено'); location.hash = '#/'; } });
  } else if (ok && !isFinal) {
    const nl = nextU?.lessons[0];
    primary = nl ? txPrimary({ icon: 'play', label: `Розділ ${nextU.no}: ${nextU.title}`, sub: nl.title, href: `#/course/lesson/${nl.id}` })
      : txPrimary({ icon: 'seal-check', label: 'Готові до A1?', sub: 'Підсумковий тест курсу', href: '#/course/test/final' });
  } else if (!ok) {
    primary = txPrimary({ icon: 'arrow-clockwise', label: 'Скласти ще раз', sub: 'нові питання', onclick: () => run(view, c, unit, isFinal) });
  }
  view.replaceChildren(h('div.stack-lg.cs.gx',
    txResult({ icon: ok ? 'seal-check' : 'exam', tone: ok ? 'good' : res.score >= pass - 15 ? 'warn' : 'bad', label: isFinal ? 'Готові до A1?' : `Тест розділу ${unit.no}`,
      title: ok ? (isFinal ? 'Ви готові до A1!' : 'Тест складено') : 'Ще трохи потренуватися', sub: ok ? (isFinal ? 'Можна переходити на рівень A1' : unit.title) : `Прохідний бал — ${pass}%` }),
    txKpis([
      { value: res.score, unit: '%', label: 'результат', tone: ok ? 'good' : 'warn' },
      { value: res.correct, unit: `/${res.total}`, label: 'правильно', ariaLabel: `${res.correct} з ${res.total} правильно` },
      rec.best > res.score ? { value: rec.best, unit: '%', label: 'найкраще' } : null,
    ].filter(Boolean), rec.best > res.score ? 3 : 2),
    primary,
    wrong.length ? txGroup(`Розбір помилок · ${wrong.length}`, cappedRows(wrong.map(r => mistakeCard(r)))) : null,
    !ok && unit ? txRow({ icon: 'arrow-left', label: `Повторити розділ ${unit.no}`, href: `#/course/${unit.id}`, cls: 'cs-back' }) : txRow({ icon: 'arrow-left', label: 'Усі розділи', href: '#/course', cls: 'cs-back' })));
  window.scrollTo({ top: 0 });
}
