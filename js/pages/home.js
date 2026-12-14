// Головна в мові плиток: синя картка «Сьогодні» (кільце «Мого дня», кроки-плитки, одна головна кнопка),
// рівень, правила тижня, чотири завдання дня — лише головне (розвантажено за проханням власника 2026-11-07)
import { guestHomeCard } from '../guest.js';
import { h, ic } from '../ui/dom.js';
import { S, plural } from '../strings.js';
import * as store from '../store.js';
import { user } from '../supa.js';
import { grammarIndex, scenarios as loadScenarios, listening as loadListening } from '../data.js';
import { todaySeconds, streak, mistakesByType, lessonsToReview, lessonDone, today, dayKey } from '../stats.js';
import { buildPlan, markStarted } from '../daily.js';
import { weeklyFocus, focusProgress, closedEarlier, canAddRule, addFocusRule, daysLeftInWeek } from '../focus.js';
import { planRing, startNext } from './today.js';
import { skel, skelCard, skelRow } from '../ui/skeleton.js';
import { toast } from '../ui/toast.js';
import { greetName } from './profile.js';
import { tx, txGrid, txGroup, txBar, txDots } from '../ui/tiles.js';
import { startDay, startPlan, finishStart, goalPicks, goalTags } from '../start.js';
import { scenarioOfDay, scenarioDoneToday } from '../done.js';
import { myLevel, LEVEL_NAME, nextLessonByLevel, byFit, diff, levelProgress, nextLevel, filterByLevel, pickOfDay, setLevel, LEVELS as LEVEL_ORDER, levelPlan, lvLabel } from '../level.js';
import { loc } from '../i18n.js';

const nMistakes = (n) => `${n} ${plural(n, 'помилка', 'помилки', 'помилок')}`;

export default async function home(view) {
  // токен рендеру: швидкі перемикання рівня — показується лише останній рендер
  const tok = view.__tok = (view.__tok || 0) + 1;
  const lvl = myLevel();
  const st = store.settings();
  const prof = store.prof();
  const firstRun = !prof.placementDone && !prof.levelSource && store.count('sessions') === 0;
  // перший показ — одразу каркас зі скелетами (дані плану й колод дочитуються)
  if (!view.firstChild) view.replaceChildren(h('div.stack-lg.hm', greeting(), h('section.plan-hero.hm-hero', heroSkeleton()), skelCard({ rows: 1 }), skelCard({ rows: 2 })));
  const gIdx = await grammarIndex();
  if (view.__tok !== tok) return;

  const sec = todaySeconds();
  const blocks = [greeting()];
  // гість лише переглядає (2026-11-29): запрошення зареєструватися — першим
  const invite = guestHomeCard();
  if (invite) blocks.push(invite);

  // ---- «Старт» (перші 7 днів після знайомства, js/start.js): одна дія на день замість «Сьогодні» ----
  const sDay = startDay();
  const hero = h('section.plan-hero.hm-hero' + (sDay ? '.st-hero' : ''), { 'aria-label': sDay ? `Старт, день ${sDay} з 7` : 'Сьогодні', 'data-tour': 'plan' }, heroSkeleton());
  // гість: план дня — після входу (одна головна дія — «Зареєструватися»); hero будується, але не показується
  if (!invite) blocks.push(hero);
  // рівень A0 (Pre-A1): курс з нуля — плитка з поточним розділом і заняттям (js/course.js)
  if (lvl === 'A0') {
    const slot = document.createComment('course');
    blocks.push(slot);
    import('../course.js').then(m => m.summary()).then(sm => { if (slot.parentNode) slot.replaceWith(courseTile(sm)); }).catch(() => slot.remove?.());
  }
  if (sDay) {
    startPlan().then(sp => {
      if (view.__tok !== tok) return;
      if (!sp) { home(view); return; }
      hero.replaceChildren(...startContent(sp, () => home(view)));
    }).catch(e => { console.warn('start', e); hero.replaceChildren(...heroFallback(sec, st)); });
  } else {
    // ---- «Сьогодні»: кільце «Мого дня», хвилини й стрік, кроки-плитки, одна головна кнопка ----
    const fillHero = (plan) => { if (view.__tok === tok) hero.replaceChildren(...heroContent(plan, sec, st)); };
    buildPlan().then(fillHero).catch(e => { console.warn('plan', e); hero.replaceChildren(...heroFallback(sec, st)); });
  }

  // ---- кінець пробного тижня (власник 2026-12-14: «в сповіщення чи банер на головному екрані») — за ≤ 2 доби, до вибору тарифу ----
  if (user()) {
    const slot = document.createComment('trial-end');
    blocks.push(slot);
    import('../premium.js').then(async (m) => {
      const end = await m.trialEnding();
      if (!slot.parentNode) return;
      if (!end) { slot.remove(); return; }
      slot.replaceWith(tx({ wide: true, icon: 'hourglass', href: '#/premium', cls: 'hm-trial', label: m.trialEndLabel(end), sub: m.TRIAL_END_SUB }));
    }).catch(() => slot.remove?.());
  }

  // ---- нагадування (2026-11-09, власник: «щоб PWA робило сповіщення»): картка, доки на цьому пристрої їх не ввімкнено ----
  // у перший тиждень — лише після першої завершеної розмови голосом (тоді «вчитель нагадає продовжити»), і не в день «Старту» з тим самим кроком
  const talked = store.all('tutor_chats').some(c => c.mode === 'voice' && c.summary);
  if (user() && (!sDay || (talked && sDay !== 2))) blocks.push(notifyCard({ afterTalk: talked && !!sDay }));

  if (firstRun) {
    blocks.push(h('section.tx-group',
      h('div.tx-label-row', h('h2.tx-label', 'Почніть тут'),
        h('button.tx-more.hm-skip', { type: 'button', onclick: () => { store.setProf({ placementDone: 'skipped' }); home(view); } }, 'Пропустити')),
      tx({ wide: true, icon: 'lightning', href: '#/tests/placement?quick=1', label: 'Визначити мій рівень',
        sub: 'Швидкий тест · ≈ 10 хв · план підлаштується під вас' })));
  }

  // ---- рівень: поточний → наступний, опанування, рівень у розмовах, швидка зміна ----
  blocks.push(levelGroup(view, gIdx, lvl));

  // ---- правила тижня: 3 правила замість усіх помилок одразу ----
  const wf = weekFocusGroup(view);
  if (wf) blocks.push(wf);
  else if (user() && !store.syncedOnce()) {
    // правила нового тижня обираються після першої синхронізації — тоді й показуємо групу
    const slot = document.createComment('week-focus');
    blocks.push(slot);
    // слот вставляється синхронно нижче; сторінку покинули або перемалювали — слухач більше не потрібен
    const off = store.on((t) => {
      if (!slot.isConnected) { off(); return; }
      if (t !== 'synced') return;
      off();
      const c = weekFocusGroup(view);
      if (c) slot.replaceWith(c);
    });
  }

  // ---- звіт за минулий місяць: перші 7 днів місяця, якщо тоді були заняття (модуль аналізу — лише тоді) ----
  const now = new Date();
  if (now.getDate() <= 7) {
    const pm = new Date(now.getFullYear(), now.getMonth() - 1, 15);
    const pym = `${pm.getFullYear()}-${String(pm.getMonth() + 1).padStart(2, '0')}`;
    if (store.all('sessions').some(s => s.day?.startsWith(pym) && s.seconds > 0)) {
      const slot = document.createComment('month-report');
      blocks.push(slot);
      import('../analysis.js').then(({ MONTH_ACC }) => {
        if (!slot.parentNode) return;
        slot.replaceWith(tx({ wide: true, icon: 'calendar-blank', href: `#/report?m=${pym}`, cls: 'rp-link',
          label: `Ваш звіт за ${MONTH_ACC[pm.getMonth()]} готовий`, sub: 'Хвилини, рівень у розмовах, закриті помилки й ваш голос — тоді й зараз' }));
      }).catch(() => slot.remove());
    }
  }

  // ---- завдання рівня на сьогодні (з уроком дня) (змінюються щодня і зі зміною рівня) ----
  const tasksBox = h('section.tx-group', tasksHead(lvl), h('div.list', skelRow(), skelRow(), skelRow()));
  blocks.push(tasksBox);
  fillLevelTasks(tasksBox, lvl, lessonRow(gIdx)).catch(() => tasksBox.remove());

  // ---- «Для вашої цілі»: до 3 пропозицій під цілі зі «Знайомства» — після тижня «Старту» (тоді Старт веде сам) ----
  if (!sDay && goalTags().length) {
    const slot = document.createComment('goal-picks');
    blocks.push(slot);
    goalPicks(3).then(list => {
      if (!slot.parentNode || !list.length) { slot.remove?.(); return; }
      slot.replaceWith(txGroup('Для вашої цілі', txGrid(list.map(p => tx({ icon: p.done ? 'check' : p.icon, label: p.label, sub: p.done ? `${p.sub} · готово` : p.sub, href: p.href, tone: p.done ? 'good' : null, cls: 'hm-goal-t' }))), { label: 'Змінити', href: '#/profile' }));
    }).catch(() => slot.remove?.());
  }

  // решта (тиждень, слово дня, останні розмови, швидкий старт) — у «Прогресі», меню й нижній панелі: головна лише про сьогодні

  if (view.__tok !== tok) return;
  view.replaceChildren(h('div.stack-lg.hm', blocks));
}

/** Плитка «Курс Pre-A1»: розділ, наступне заняття, пройдені заняття (без нулів) */
function courseTile(sm) {
  return tx({ wide: true, icon: 'graduation-cap', href: '#/course', cls: 'hm-course',
    label: sm.finished ? 'Курс Pre-A1 пройдено' : `Курс Pre-A1 · розділ ${sm.unit.no}`,
    sub: sm.finished ? (sm.passed ? 'Підсумковий тест складено' : 'Готові до A1? — підсумковий тест') : `Далі: ${sm.lesson.title}`,
    extra: sm.done && !sm.finished ? txBar(sm.done / sm.total, true) : null,
    end: sm.done && !sm.finished ? h('span.tx-pill', `${sm.done}/${sm.total}`) : undefined });
}

function greeting() {
  const date = new Date().toLocaleDateString(loc(), { weekday: 'long', day: 'numeric', month: 'long' });
  const name = greetName();
  const hour = new Date().getHours();
  return h('div.greet',
    h('span.date', date.charAt(0).toUpperCase() + date.slice(1)),
    h('h1', name ? `${S.greet(hour)}, ${name}` : S.greet(hour)));
}

function heroSkeleton() {
  return [
    h('div.row', h('div.grow.stack', { style: { gap: '8px' } }, skel({ w: '30%', ht: 12, cls: 'on-hero' }), skel({ w: '45%', ht: 28, cls: 'on-hero' }), skel({ w: '55%', ht: 12, cls: 'on-hero' })),
      skel({ w: '72px', ht: 72, r: '50%', cls: 'on-hero' })),
    h('div.hm-steps', [0, 1, 2].map(() => skel({ ht: 64, r: '13px', cls: 'on-hero' }))),
    skel({ ht: 48, r: '14px', cls: 'on-hero' }),
  ];
}

/** Вміст синьої картки «Сьогодні» */
function heroContent(plan, sec, st) {
  const pct = Math.round((plan.dayProgress ?? plan.progress) * 100);
  const mins = Math.round(sec / 60);
  const dayDone = plan.allDone || plan.goalMet;
  const n = streak();
  // ще нічого не зроблено — показуємо мету дня, а не «0 хв» і «0%» (преміальний порожній стан, 2026-11-08)
  const fresh0 = mins === 0 && pct === 0 && !plan.allDone;
  const top = h('div.row.hm-top',
    h('div.grow.stack', { style: { gap: '4px' } },
      h('a.label.hm-label', { href: '#/today' }, 'Мій день', ic('caret-right', { size: 14 })),
      fresh0
        ? h('span.big', String(Math.round(plan.totalMin) || st.dailyGoal), h('small', ' хв — план на сьогодні'))
        : h('span.big', String(mins), h('small', ` з ${st.dailyGoal} хв`)),
      h('span.sub.hm-streak', ic('fire', { size: 14, fill: n > 0 }), n ? `${n} ${plural(n, 'день', 'дні', 'днів')} поспіль` : 'Перший день серії — сьогодні', plan.goalMet && !plan.allDone ? ' · мету виконано' : '')),
    planRing(pct, { size: 72, stroke: 6, label: dayDone ? ic('check', { size: 26 }) : pct === 0 ? ic('sun-horizon', { size: 26 }) : h('b.num.hm-pct', `${pct}%`), done: dayDone }));
  // кроки — маленькі плитки в ряд; кроки, недоступні без входу, не показуємо (вхід — одна кнопка нижче)
  const shown = plan.steps.filter(s => !s.skipped && !s.bonus);   // бонусний «Слух» — лише на сторінці «Мій день»
  const steps = shown.length < 2 ? null : h('div.hm-steps', { style: { gridTemplateColumns: `repeat(${shown.length},minmax(0,1fr))` } }, shown.map(s => {
    const state = s.done ? 'done' : s.skipped ? 'skipped' : s === plan.next ? 'next' : 'later';
    const meta = s.done ? 'готово' : s.skipped ? 'після входу' : `${s.id === 'voice' ? '5–7' : s.minutes} хв`;
    const part = !s.done && !s.skipped && s.progress > 0 ? Math.round(s.progress * 100) : 0;
    return h('a.hm-st.' + state, { href: s.href, onclick: s.skipped ? null : () => markStarted(), 'aria-label': `${s.title}: ${state === 'done' ? 'готово' : state === 'skipped' ? 'після входу' : state === 'next' ? `далі, ${meta}` : meta}`, 'aria-current': state === 'next' ? 'step' : null },
      h('span.hm-st-ico', ic(s.done ? 'check' : s.skipped ? 'user' : (s.icon || 'circle'), { size: 16, fill: state === 'next' && !s.done })),
      h('span.hm-st-t', s.title),
      h('span.hm-st-m', meta),
      part ? h('span.hm-st-bar', { 'aria-hidden': 'true' }, h('i', { style: { width: `${part}%` } })) : null);
  }));
  let btn;
  if (plan.allDone) btn = h('a.btn.start.block.hm-start', { href: '#/today' }, ic('seal-check', { size: 20, fill: true }), 'Готово на сьогодні');
  else if (plan.next) {
    const fresh = !plan.started && !plan.steps.some(s => !s.skipped && s.progress > 0);
    btn = h('button.btn.start.block.hm-start', { type: 'button', onclick: () => startNext(plan) },
      ic(plan.next.icon === 'microphone' ? 'microphone' : 'play', { fill: true, size: 18 }), fresh ? `Почати день · ${Math.round(plan.totalMin)} хв` : `Продовжити: ${plan.next.title}`);
  } else btn = h('a.btn.start.block.hm-start', { href: '#/auth' }, 'Увійти, щоб поговорити з вчителем');
  const login = !user() && plan.steps.some(s => s.skipped) && !plan.allDone && plan.next
    ? h('a.hm-login', { href: '#/auth' }, ic('key', { size: 14 }), 'Увійдіть — і вчитель додасть розмову голосом') : null;
  return [top, steps, btn, login].filter(Boolean);
}

/** Вміст картки «Старт · день N з 7»: крапки семи днів, заголовок дня, 1–2 кроки, одна головна кнопка */
function startContent(sp, rerender) {
  const top = h('div.st-top',
    h('a.label.hm-label', { href: '#/today', 'aria-label': `Старт, день ${sp.day} з 7` }, `Старт · день ${sp.day}`),
    h('span.st-days', { role: 'img', 'aria-label': `Виконано днів: ${sp.days.filter(Boolean).length} з 7` },
      sp.days.map((d, i) => h('i' + (d ? '.on' : '') + (i + 1 === sp.day ? '.today' : ''), d ? ic('check', { size: 12 }) : null))));
  const head = h('div', h('h2.st-title', sp.title), sp.sub ? h('p.st-sub', sp.sub) : null);
  const stepEl = (s) => {
    const state = s.done ? 'done' : s === sp.next ? 'next' : 'later';
    const meta = s.done ? 'готово' : s.login ? 'після входу' : s.minutes ? `${s.minutes} хв` : 'один дотик';
    const attrs = { 'aria-label': `${s.title}: ${s.done ? 'готово' : meta}`, 'aria-current': state === 'next' ? 'step' : null };
    const kids = [h('span.hm-st-ico', ic(s.done ? 'check' : s.login ? 'user' : s.icon, { size: 16, fill: state === 'next' })), h('span.hm-st-t', s.title), h('span.hm-st-m', meta)];
    const act = actionFor(s, rerender);
    return act.href ? h('a.hm-st.' + state, { href: act.href, ...attrs }, kids) : h('button.hm-st.' + state, { type: 'button', onclick: act.onclick, ...attrs }, kids);
  };
  const steps = sp.steps.length > 1 ? h('div.hm-steps', { style: { gridTemplateColumns: `repeat(${sp.steps.length},minmax(0,1fr))` } }, sp.steps.map(stepEl)) : null;
  const kpis = sp.totals && (sp.totals.minutes || sp.totals.words || sp.totals.talks) ? h('div.st-kpis',
    [[sp.totals.minutes, 'хвилин'], [sp.totals.words, plural(sp.totals.words, 'нове слово', 'нові слова', 'нових слів')], [sp.totals.talks, plural(sp.totals.talks, 'розмова', 'розмови', 'розмов')]]
      .filter(([n]) => n > 0).map(([n, l]) => h('div.st-kpi', h('b', String(n)), h('span', l)))) : null;   // без нулів
  let btn;
  if (sp.day === 7) btn = h('button.btn.start.block.hm-start', { type: 'button', onclick: () => { finishStart(); toast('Старт пройдено! Далі — звичайний план дня'); rerender(); } }, ic('seal-check', { size: 20, fill: true }), 'Завершити старт');
  else if (sp.next) {
    const act = actionFor(sp.next, rerender);
    const label = sp.next.login ? [ic('key', { size: 18 }), 'Увійти, щоб поговорити з вчителем']
      : [ic(sp.next.icon === 'microphone' ? 'microphone' : 'play', { fill: true, size: 18 }), sp.next.id === 'remind' ? 'Увімкнути нагадування' : `${sp.next.title}${sp.next.minutes ? ` · ${sp.next.minutes} хв` : ''}`];
    btn = act.href ? h('a.btn.start.block.hm-start', { href: act.href }, label) : h('button.btn.start.block.hm-start', { type: 'button', onclick: act.onclick }, label);
  } else btn = h('a.btn.start.block.hm-start', { href: '#/today' }, ic('seal-check', { size: 20, fill: true }), 'День виконано · ще план дня');
  // без входу — один тихий рядок входу (як у «Сьогодні»), інакше — посилання на звичайний план дня
  const login = sp.next && !sp.next.login && sp.steps.some(x => x.login) ? h('a.hm-login', { href: '#/auth?tab=up' }, ic('key', { size: 14 }), 'Увійдіть — і вчитель поговорить з вами голосом') : null;
  const plan = !login && (sp.next || sp.day === 7) ? h('a.st-plan', { href: '#/today' }, ic('sun-horizon', { size: 14 }), 'Звичайний план дня') : null;
  return [top, head, kpis, steps, btn, login, plan].filter(Boolean);
}

/** Дія кроку «Старту»: нагадування вмикаються одним дотиком, решта — перехід */
function actionFor(s, rerender) {
  if (s.id !== 'remind' || s.done || s.remind !== 'ok') return { href: s.href };
  return { onclick: async () => {
    const P = await import('../push.js');
    try { await P.enable(); toast(`Нагадування ввімкнено · ${P.reminderPrefs().time}`); rerender(); }
    catch (e) { toast(P.pushErrorText(e), { kind: 'bad', ms: 6000 }); }
  } };
}

/** Запасний вміст (план не вдалося обчислити): хвилини й посилання на «Мій день» */
function heroFallback(sec, st) {
  return [h('div.stack', { style: { gap: '4px' } }, h('span.label', 'Сьогодні'), h('span.big', String(Math.round(sec / 60)), h('small', ` / ${st.dailyGoal} хв`))),
    h('a.btn.start.block.hm-start', { href: '#/today' }, ic('play', { fill: true, size: 18 }), 'Мій день')];
}


/** Рівень: плитка «B1 → B2» з опануванням, рівень у розмовах, швидка зміна рівня (згорнута) */
function levelGroup(view, gIdx, lvl) {
  const nxt = nextLevel();
  const lpInfo = h('span.tx-s', ' ');
  const lpPct = h('span.num.hm-level-pct', '—');
  const lpBar = txBar(0, true);
  lpBar.setAttribute('role', 'progressbar');
  lpBar.removeAttribute('aria-label');
  Object.entries({ 'aria-label': 'Опанування рівня', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': 0 }).forEach(([k, v]) => lpBar.setAttribute(k, String(v)));
  const convInfo = h('span');
  // одна пропозиція «Іспит рівня» (2026-11-09, власник: «здав тест — готовий перейти»): з'являється, коли рівень майже опановано
  // або розмови впевнено показують вищий; іспит уже складено — одразу «Перейти на …». «Не зараз» — на 14 днів
  const suggest = h('div.hm-lvsug', { hidden: true });
  const why = { ready: false, conv: null };
  const drawSuggest = () => {
    if (lvl === nxt || (!why.ready && !why.conv)) return;
    const dis = store.prof().levelSuggestOff;
    if (dis && dis.level === lvl && Date.now() - Date.parse(dis.at) < 14 * 864e5) return;
    const passed = !!store.prof().levelExam?.[lvl];
    const tile = passed
      ? tx({ wide: true, icon: 'rocket-launch', cls: 'hm-lvsug-t', label: `Іспит ${lvLabel(lvl)} складено — перейти на ${nxt}?`, sub: 'уроки дня й нові слова стануть під новий рівень',
        onclick: () => { setLevel(nxt, 'exam'); toast(`Рівень ${nxt}: план і завдання оновлено`); home(view); }, end: h('span.tx-pill.accent', 'Перейти') })
      : tx({ wide: true, icon: 'seal-check', cls: 'hm-lvsug-t', href: '#/tests/level',
        label: why.conv ? `Розмови показують ${why.conv} — закрийте ${lvLabel(lvl)} іспитом` : `Ви майже опанували ${lvLabel(lvl)} — скласти іспит?`,
        sub: `≈ 10 хв · склали — переходите на ${nxt}`, end: h('span.tx-pill.accent', 'Іспит') });
    suggest.replaceChildren(tile,
      h('button.tx-more.hm-lvsug-x', { type: 'button', onclick: () => { store.setProf({ levelSuggestOff: { level: lvl, at: new Date().toISOString() } }); suggest.hidden = true; } }, 'Не зараз'));
    suggest.hidden = false;
  };
  levelProgress(gIdx, lvl).then(lp => {
    // ще нічого не опановано — без «0%» і «0/23»: лише назва рівня (порожні стани без нулів)
    if (!lp.grammar.done && !lp.words.done) { lpPct.remove(); lpBar.remove(); lpInfo.remove(); return; }
    lpInfo.textContent = `Уроки ${lp.grammar.done}/${lp.grammar.total} · слова ${lp.words.done}/${lp.words.total}${!lp.ready && lvl !== nxt ? ` · ≈ ${levelPlan(lp).weeks} тиж.` : ''}`;
    lpPct.textContent = lp.pct ? `${lp.pct}%` : '<1%';
    lpBar.firstChild.style.width = `${lp.pct}%`;
    lpBar.setAttribute('aria-valuenow', String(lp.pct));
    if (lp.ready) {
      why.ready = true; drawSuggest();
      // сигнал для листа «Іспит рівня» (функція mail, сценарій 9): рівень опановано ≥ 80% — один раз на рівень
      if (store.prof().levelReady?.level !== lvl) store.setProf({ levelReady: { level: lvl, at: new Date().toISOString() } });
    }
  }).catch(e => console.warn('level', e));
  // рівень у розмовах — лише коли є ≥2 оцінені розмови (модуль аналізу вантажиться окремо)
  import('../analysis.js').then(({ conversationLevel }) => {
    const cl = conversationLevel();
    if (!cl || cl.sessions < 2) return;
    const sub = cl.sublevel === 'high' ? '+' : cl.sublevel === 'low' ? '−' : '';
    convInfo.textContent = ` · у розмовах ${lvLabel(cl.level)}${sub}`;
    if (LEVEL_ORDER.indexOf(cl.level) > LEVEL_ORDER.indexOf(lvl) && cl.sessions >= 3 && cl.confidence !== 'low' && cl.sublevel !== 'low') { why.conv = cl.level; drawSuggest(); }
  }).catch(() => {});
  const levelTile = tx({ wide: true, href: '#/progress', cls: 'hm-level',
    icon: null, label: lvl !== nxt ? `Рівень ${lvLabel(lvl)} → ${nxt}` : `Рівень ${lvl}`, sub: LEVEL_NAME[lvl],
    extra: h('span.hm-level-extra', lpBar, h('span.tx-s', lpInfo, convInfo)), end: lpPct });
  levelTile.prepend(h('span.tx-sq.hm-level-badge' + (lvl === 'A0' ? '.lv-pre' : ''), { 'aria-hidden': 'true' }, lvLabel(lvl)));
  // зміна рівня — у «Налаштуваннях», тестом або пропозицією за розмовами
  return h('div.stack.hm-lvwrap', levelTile, suggest);
}

/** Перенос довгих назв правил після «/» (am/is/are/was/were), а не посеред слова */
const soft = (t) => String(t).replace(/\//g, '/\u200b');

/** «Правила тижня»: до 3 правил з найбільшою вагою помилок — рядки з крапками засвоєння; усе закрито — свято й «Взяти ще правило» */
function weekFocusGroup(view) {
  let f = null, pr = [];
  try { f = weeklyFocus(); pr = f ? focusProgress(f) : []; } catch (e) { console.warn('focus', e); return null; }
  if (!f || !pr.length) return null;
  const doneN = pr.filter(p => p.done).length;
  const won = doneN === pr.length;
  const earlier = closedEarlier(f);
  const left = daysLeftInWeek();
  // плитки як у меню: по 3 в ряд — правило, кількість помилок, крапки засвоєння
  const rows = txGrid(pr.map((p, i) => tx(p.done
    ? { icon: 'check', tone: 'good', cls: 'hm-wf-tile', label: soft(p.label), sub: p.closedThisWeek ? `закрито · ${nMistakes(p.closedThisWeek)}` : 'закрито',
      href: '#/mistakes', attrs: { 'aria-label': `Правило ${i + 1}: ${p.label}, закрито` } }
    : { icon: 'target', cls: 'hm-wf-tile', label: soft(p.label), sub: `${nMistakes(p.openNow)}${p.closedThisWeek ? ` · закрито ${p.closedThisWeek}` : ''}`,
      extra: h('span.hm-dots', h('span.sr-only', 'засвоєння '), txDots(p.streakMin, 3)),
      href: '#/mistakes?practice=due&focus=1', attrs: { 'aria-label': `Правило ${i + 1}: ${p.label}, ${nMistakes(p.openNow)}, засвоєння ${p.streakMin} з 3` } })));
  const more = canAddRule(f);
  const content = [
    won
      ? tx({ wide: true, tone: 'good', icon: 'trophy', label: 'Правила тижня закрито', sub: 'Чудова робота! Усі правила закрито ще до кінця тижня.', cls: 'hm-static' })
      : h('p.hm-note', `${left === 1 ? 'Останній день тижня' : `Ще ${left} ${plural(left, 'день', 'дні', 'днів')}`}${doneN ? ` · закрито ${doneN} з ${pr.length}` : ''}`),
    rows,
    earlier.length ? h('p.hm-note.hm-earlier', ic('check-circle', { size: 14 }), `Також закрито: ${earlier.map(x => x.label).join(', ')}`) : null,
    won
      ? (more ? tx({ wide: true, icon: 'plus', label: 'Взяти ще правило', onclick: () => { if (addFocusRule()) { toast('Нове правило тижня — вчитель уже знає'); home(view); } } }) : null)
      : null,
  ];
  const g = txGroup(won ? 'Правила тижня · закрито' : 'Правила тижня', content, { label: 'Усі помилки', href: '#/mistakes' });
  g.setAttribute('aria-label', 'Правила тижня');
  g.classList.add('hm-wf');
  return g;
}

/** Урок дня (як у старому плані): зарахований сьогодні — показуємо його з позначкою; інакше наступний за рівнем */
function lessonRow(gIdx) {
  const todayK = today();
  const passedToday = store.all('lessons_progress').filter(p => p.updated_at && dayKey(p.updated_at) === todayK && (p.last_score ?? 0) >= 80)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  const passedMeta = passedToday && gIdx.find(l => l.id === passedToday.id);
  if (passedMeta) return { icon: 'puzzle-piece', kind: 'Урок дня · зараховано', title: passedMeta.title, href: `#/grammar/${passedMeta.id}`, done: true };
  const l = pickLesson(gIdx);
  return l ? { icon: 'puzzle-piece', kind: l.review ? 'Повторити урок' : 'Урок дня · граматика', title: l.title, href: `#/grammar/${l.id}` } : null;
}

const tasksHead = (lvl) => h('div.tx-label-row', h('h2.tx-label', `Завдання рівня ${lvLabel(lvl)} на сьогодні`), h('span.hm-more-dim', 'нові щодня'));

async function fillLevelTasks(box, lvl, lesson) {
  const [scen, lis, rdMod, lsMod] = await Promise.all([loadScenarios(), loadListening(), import('./reading.js'), import('./listening.js')]);
  const rd = rdMod.textOfDay(await rdMod.readingTexts());
  const rdDone = rd && rdMod.readToday?.(rd.id);
  const sc = scenarioOfDay(filterByLevel(scen.filter(x => x.group !== 'work'), 'mine').items, 'scen');
  const scDone = sc && scenarioDoneToday(sc.id);   // js/done.js — те саме «готово», що й скрізь
  const dlPick = lsMod.dialogueOfDay(lis.dialogues);
  const dl = dlPick?.d;
  // плитки як у меню: по дві в ряд, тип завдання — підписом, виконане — зелене
  const task = (icon, kind, title, href, done = false) => tx({ icon: done ? 'check' : icon, label: title, sub: done ? `${kind} · готово` : kind, href, tone: done ? 'good' : null, cls: 'hm-task' });
  const rows = [
    lesson && task(lesson.icon, lesson.kind, lesson.title, lesson.href, lesson.done),
    sc && task('users-three', 'Розмова із вчителем', sc.title, `#/scenarios/${sc.id}`, !!scDone),
    dl && task('headphones', 'Аудіювання', dl.title, `#/listening?tab=dialogues&d=${encodeURIComponent(dl.title)}`, dlPick.done),
    rd && task('book-open', 'Читання', rd.title, `#/reading/${rd.id}`, !!rdDone),
  ].filter(Boolean).slice(0, 4);   // головна — лише чотири завдання; решта — у розділах
  if (!rows.length) { box.remove(); return; }
  const grid = txGrid(rows, 2);
  if (rows.length % 2) rows[rows.length - 1].classList.add('full', 'wide');
  box.replaceChildren(tasksHead(lvl), grid);
}

function pickLesson(idx) {
  const rev = lessonsToReview()[0];
  if (rev) { const l = idx.find(x => x.id === rev.id); if (l) return { ...l, review: true }; }
  // слабке місце — урок відповідного типу
  const weak = mistakesByType()[0];
  if (weak && weak.total >= 5 && weak.type !== 'other') {
    const l = byFit(idx.filter(x => x.mistakeType === weak.type && !lessonDone(x.id) && diff(x.level) <= 1))[0];
    if (l) return l;
  }
  return nextLessonByLevel(idx);
}



/** Картка «Увімкнути нагадування»: один дотик (дозвіл і підписка Web Push); на iPhone поза іконкою «Додому» — підказка; «Не зараз» — на 14 днів */
function notifyCard({ afterTalk = false } = {}) {
  const slot = h('div.hm-notify', { hidden: true });
  const OFF = 'me:notify-off';
  try { const t = Date.parse(localStorage.getItem(OFF) || ''); if (t && Date.now() - t < 14 * 864e5) return slot; } catch {}
  import('../push.js').then(async (P) => {
    const st = P.pushSupport();
    if (st === 'unsupported' || st === 'ios-old') return;
    if (await P.remindersOn()) return;
    const deniedTile = () => tx({ wide: true, icon: 'bell', label: 'Сповіщення заборонено', sub: 'Налаштування iPhone → Сповіщення → Speakavo → Дозволити', cls: 'hm-static' });
    const later = h('button.tx-more.hm-lvsug-x', { type: 'button', onclick: () => { try { localStorage.setItem(OFF, new Date().toISOString()); } catch {} slot.hidden = true; } }, 'Не зараз');
    const time = P.reminderPrefs().time;
    let tile;
    if (st === 'ok') {
      tile = tx({ wide: true, icon: 'bell', label: afterTalk ? 'Вчитель нагадає продовжити' : 'Увімкнути нагадування',
        sub: afterTalk ? `щодня о ${time} — тема з вашої розмови` : `щодня о ${time} — якщо є що повторити або стрік під загрозою`, end: h('span.tx-pill.accent', 'Увімкнути'), on: afterTalk,
        onclick: async () => {
          try { await P.enable(); toast(`Нагадування ввімкнено · ${time}. Час можна змінити в Налаштуваннях`); slot.hidden = true; }
          catch (e) { toast(P.pushErrorText(e), { kind: 'bad', ms: 6000 }); if (P.pushSupport() === 'denied') slot.replaceChildren(deniedTile(), later); }
        } });
    } else if (st === 'ios-install') {
      tile = tx({ wide: true, icon: 'bell', label: 'Нагадування на iPhone', sub: 'Працюють, коли Speakavo відкрито з іконки на екрані «Додому»', href: '#/settings' });
    } else if (st === 'denied') {
      tile = deniedTile();
    } else return;
    slot.replaceChildren(tile, later);
    slot.hidden = false;
  }).catch(() => {});
  return slot;
}
