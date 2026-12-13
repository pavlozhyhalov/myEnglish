// AI-вчитель: режими, текстовий чат зі стрімінгом, підсумок сесії, історія
import { skelCard } from '../ui/skeleton.js';
import { h, ic, emo, fmtMin, aiBadge } from '../ui/dom.js';
import { S, plural } from '../strings.js';
import * as store from '../store.js';
import * as srs from '../srs.js';
import { md, mdInline } from '../ui/md.js';
import { tappable, lookupDeck } from '../ui/wordtap.js';
import { ai, tutor, tutorStream, pron, aiErrorText, AiError } from '../ai.js';
import { user } from '../supa.js';
import { speak, stop as stopSpeech, recognize, canRecognize } from '../speech.js';
import { activityTimer, addMistake, deleteChat, mistakeClose, ruleHit, disputeFix, isDisputed, today as localDay } from '../stats.js';
import { ruleLabel } from '../rules.js';
import { confirmSheet } from '../ui/sheet.js';
import { reportAi } from '../ui/ai-report.js';
import { scenarios as loadScenarios } from '../data.js';
import { runExercises } from '../ui/exercises.js';
import { toast } from '../ui/toast.js';
import { setTitle, setFocus } from '../ui/shell.js';
import { go } from '../router.js';
import { about, rememberFacts, undoRemember } from './profile.js';
import { tx, txPrimary, txGrid, txGroup, txRows, txRow, txKpis, txPill, txDots, txResult, txLogin } from '../ui/tiles.js';
import { aiMeter } from '../ui/aimeter.js';
import { PREMIUM } from '../premium.js';
import { savePhrases, guessSituation, hasPhrase, situation as phraseSit } from '../phrases.js';
import { markUsedWords, MIN_CHATS } from '../usage.js';
import { redoItems, redoSub, redoPage } from '../redo.js';
import { loadTopics, topicChips, defaultPick, logTopic, parsePickParam, pickById } from '../topics.js';
import { lvLabel } from '../level.js';
import { loc, t } from '../i18n.js';

export const MODES = [
  { id: 'chat', emoji: 'speech', icon: 'chat-circle-dots', title: 'Вільна розмова', desc: 'Текстом, на будь-яку тему' },
  { id: 'voice', emoji: 'mic', icon: 'microphone', title: 'Голосова розмова', desc: 'У реальному часі' },
  { id: 'scenario', emoji: 'theater', icon: 'users-three', title: 'Сценарій', desc: 'Рольова гра', href: '#/scenarios' },
  { id: 'check', emoji: 'writing', icon: 'pencil-line', title: 'Перевір мій текст', desc: 'Лист → виправлення' },
  { id: 'explain', emoji: 'bulb', icon: 'lightbulb', title: 'Поясни', desc: 'Правило + 5 вправ' },
  { id: 'drill', emoji: 'target', icon: 'target', title: 'Слабке місце', desc: 'Міні-урок на помилку' },
];

// Консультація про власні результати (режим 'coach'): розділи, вступ і перші питання (без запиту до AI)
const COACH_SECTIONS = { overview: 'загальний прогрес', placement: 'рівень за навичками', speaking: 'говоріння', writing: 'письмо', vocabulary: 'слова', grammar: 'граматика', mistakes: 'помилки', habits: 'звички й час' };
const COACH_INTRO = {
  overview: 'Я бачу ваші результати в застосунку: тест, розмови, картки, уроки, помилки й час. Запитайте, що вас цікавить, — відповім за вашими даними.',
  placement: 'Поговорімо про рівень ваших навичок за тестом: чому він саме такий і як підтягнути найслабшу навичку.',
  speaking: 'Поговорімо про ваше говоріння: оцінки після розмов, критерії CEFR і що їх стримує.',
  writing: 'Поговорімо про ваше письмо: щоденник, перевірені тексти й типові помилки.',
  vocabulary: 'Поговорімо про ваші слова: скільки запам\'ятовується, що забувається і як повторювати ефективніше.',
  grammar: 'Поговорімо про граматику: пройдені уроки, бали й прогалини.',
  mistakes: 'Поговорімо про ваші помилки: що повторюється, що вже виправлено і як позбутися решти.',
  habits: 'Поговорімо про ваші звички: скільки й коли ви вчитеся і як зробити заняття регулярнішими.',
};
const COACH_STARTERS = {
  overview: ['Що в мене виходить найкраще?', 'Що найбільше стримує мій прогрес?', 'Який план на тиждень мені підійде?'],
  placement: ['Чому в мене саме такий рівень?', 'Яка навичка найслабша і що з нею робити?', 'Коли варто перепройти тест?'],
  speaking: ['Чому моє говоріння оцінено саме так?', 'Який критерій найслабший?', 'Як підготуватися до наступного рівня?'],
  writing: ['Які помилки я роблю в письмі найчастіше?', 'Як писати складніше для свого рівня?', 'Скільки писати на тиждень?'],
  vocabulary: ['Чи добре я запам\'ятовую слова?', 'Скільки нових слів мені брати на день?', 'Що робити зі словами, які забуваю?'],
  grammar: ['Які теми мені варто повторити?', 'Де в мене прогалини нижче мого рівня?', 'Який урок пройти наступним?'],
  mistakes: ['Яка моя найчастіша помилка?', 'Чому я повторюю ті самі помилки?', 'Що потренувати першим?'],
  habits: ['Чи достатньо я займаюся?', 'Як не пропускати дні?', 'Скільки хвилин на день мені треба?'],
};

export default async function tutorPage(view, r) {
  const q = r.query;
  // місія з життя: сценарій без id, лежить у sessionStorage (див. missionsBlock)
  const mission = q.mission ? readMission() : null;
  if (q.mission && !mission) {
    view.replaceChildren(stateScreen({ icon: 'flag', label: 'Місія', title: 'Місію не знайдено', sub: 'Складіть нові місії на сторінці вчителя.' },
      txPrimary({ icon: 'chalkboard-teacher', label: 'До вчителя', href: '#/tutor' })));
    return;
  }
  // «Скажи ще раз»: речення з помилками розмови — вимовити правильно (js/redo.js)
  if (r.parts?.[0] === 'redo') return redoPage(view, q.chat);
  // підсумок розмови за посиланням (сюди повертає «Скажи ще раз» і перезавантаження сторінки підсумку)
  if (q.chat && q.view === 'summary') {
    const row = store.get('tutor_chats', q.chat);
    // back — звідки прийшли (результат заняття, «Мій день»): кнопка «Назад» повертає туди, а не в нову розмову
    const back = typeof q.back === 'string' && /^#\/[a-z]/.test(q.back) ? q.back : null;
    // підсумок є — показуємо; ще немає (розмову перервано) — екран «Зробити підсумок», а не сам діалог
    if (row && row.mode !== 'check' && row.mode !== 'diary' && (row.messages || []).some(m => m.role === 'user')) return summaryView(view, row, { back });
  }
  if (q.mode === 'voice') {
    const { voiceSession } = await import('../live/voice.js');
    return voiceSession(view, { scenario: q.scenario, topic: q.topic, label: q.label, pick: q.pick, mission });
  }
  if (q.chat) return openChat(view, q.chat);
  if (q.mode === 'check') return checkMode(view, q);
  if (q.mode || q.ask || q.scenario) return chat(view, { mode: q.mode || (q.scenario ? 'scenario' : 'chat'), scenario: q.scenario, type: q.type, ask: q.ask, topic: q.topic, pick: q.pick, section: q.section, mission });
  return overview(view);
}

// ---------- Місії з життя: 3 рольові ігри з профілю учня (дія mission) ----------
const MISSION_KEY = 'me:mission', MISSIONS_KEY = 'me:missions';
const ssGet = (k) => { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch { return null; } };
const ssSet = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* приватний режим */ } };
/** Місія у формі сценарію (без id) або null, якщо дані неповні */
export function cleanMission(m) {
  if (!m || typeof m !== 'object') return null;
  const t = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const x = { id: null, title: t(m.title, 80), why_uk: t(m.why_uk, 240), situation: t(m.situation, 600), myRole: t(m.myRole, 120), tutorRole: t(m.tutorRole, 120), goal: t(m.goal, 300),
    phrases: (Array.isArray(m.phrases) ? m.phrases : []).map(p => t(p, 160)).filter(Boolean).slice(0, 8) };
  return x.title && x.situation && x.myRole && x.tutorRole && x.goal ? x : null;
}
function readMission() { return cleanMission(ssGet(MISSION_KEY)); }
function startMission(m, how) {
  ssSet(MISSION_KEY, m);
  go(how === 'voice' ? '/tutor?mode=voice&mission=1' : '/tutor?mode=scenario&mission=1');
}

function missionsBlock() {
  const list = h('div.mission-list');
  const status = h('div.mission-status', { 'aria-live': 'polite' });
  // плитка-кнопка (не синя: головна дія сторінки — голосова розмова)
  const btn = tx({ icon: 'sparkle', label: 'Скласти місії', sub: ' ', wide: true, onclick: load, cls: 'mission-btn' });
  const paintBtn = (busy, has) => {
    btn.disabled = busy;
    btn.querySelector('.tx-sq').replaceChildren(ic(busy ? 'hourglass' : has ? 'arrow-clockwise' : 'flag', { size: 20 }));
    btn.querySelector('.tx-l').textContent = busy ? 'Складаю місії…' : has ? 'Інші місії' : 'Скласти місії';
    btn.querySelector('.tx-s').textContent = has ? 'нові 3 ситуації' : '3 рольові ігри з вашого профілю й планів';
  };
  const render = (missions) => {
    list.replaceChildren(...missions.map(missionCard));
    paintBtn(false, missions.length > 0);
  };
  async function load() {
    if (!user()) { toast(S.err.needLogin); return; }
    paintBtn(true, false);
    status.textContent = 'Вчитель переглядає ваш профіль і плани — це займе кілька секунд.';
    try {
      const res = await tutor('mission', {});
      const missions = (res?.missions || []).map(cleanMission).filter(Boolean).slice(0, 3);
      if (!missions.length) throw new AiError('empty', S.err.aiFailed);
      ssSet(MISSIONS_KEY, { ts: Date.now(), missions });
      status.textContent = '';
      render(missions);
    } catch (e) {
      status.textContent = aiErrorText(e) || S.err.generic;
      const cached = ssGet(MISSIONS_KEY);
      paintBtn(false, !!cached?.missions?.length);
    }
  }
  const cached = ssGet(MISSIONS_KEY);
  const missions = (cached?.missions || []).map(cleanMission).filter(Boolean);
  render(missions);
  return txGroup('Місії з вашого життя', [list, status, btn]);
}

function missionCard(m) {
  return fold({ icon: 'flag', label: m.title, sub: m.why_uk, cls: 'tu-mfold' },
    h('div.mission-sit', m.situation),
    h('div.tu-facts',
      tuFact('user', 'Ви', m.myRole),
      tuFact('chalkboard-teacher', 'Співрозмовник', m.tutorRole),
      tuFact('target', 'Мета', m.goal)),
    m.phrases.length ? h('details.mission-phrases',
      h('summary', h('span.tx-sq', ic('chat-centered-text', { size: 16 })), h('span.grow', `Корисні фрази · ${m.phrases.length}`), ic('caret-down', { size: 16 })),
      h('ul', { lang: 'en' }, m.phrases.map(p => h('li', h('button.mission-phrase', { type: 'button', 'aria-label': `Прослухати: ${p}`, onclick: () => speak(p) }, ic('speaker-high', { size: 14 }), h('span', p)))))) : null,
    m.phrases.length ? missionSaveBtn(m) : null,
    h('div.tx-grid.c2.mission-acts',
      tx({ icon: 'microphone', label: 'Голосом', sub: 'у реальному часі', onclick: () => startMission(m, 'voice') }),
      tx({ icon: 'chat-circle-dots', label: 'Текстом', sub: 'у чаті', onclick: () => startMission(m, 'text') })));
}
/** Рядок факту в плитці (роль, мета): іконка в квадратику + підпис великими літерами + текст */
export const tuFact = (icon, label, text) => h('div.tu-fact', h('span.tx-sq', ic(icon, { size: 16 })),
  h('div.tx-body', h('span.tu-fact-k', label), h('span.tu-fact-v', text)));

/** «У фразник»: фрази місії — у фразник (ситуація — за назвою й описом місії) */
function missionSaveBtn(m) {
  const b = h('button.tx-row.mission-save', { type: 'button' });
  const paint = (busy = false) => {
    const all = m.phrases.every(hasPhrase);
    b.disabled = busy || all;
    b.replaceChildren(h('span.tx-sq', ic(busy ? 'hourglass' : all ? 'check' : 'plus', { size: 18 })), h('span.tx-l', busy ? 'Зберігаю…' : all ? 'Фрази у фразнику' : `У фразник · ${m.phrases.length}`));
  };
  paint();
  b.addEventListener('click', async () => {
    const sit = guessSituation(`${m.title} ${m.situation} ${m.goal}`);
    paint(true);
    const r = await savePhrases(m.phrases.map(en => ({ en })), { situation: sit, source: 'mission' }).catch(() => null);
    paint();
    phraseSaved(r, sit);
  });
  return b;
}
/** Сповіщення після збереження у фразник: з переходом до ситуації */
export function phraseSaved(r, sit) {
  if (!r) { toast('Не вдалося зберегти фрази'); return; }
  toast(r.added ? `У фразнику: +${r.added} · ${phraseSit(sit).uk}` : 'Ці фрази вже є у ваших картках',
    { action: 'Відкрити', onAction: () => go(`/phrases/${sit}`) });
}

function needLoginCard() {
  if (user()) return null;
  return txLogin('Увійдіть, щоб говорити з вчителем', 'Текст і голос — після входу');
}

/** Екран стану (не знайдено, помилка, очікування): спільна шапка txResult + дії */
function stateScreen(head, ...acts) {
  return h('div.stack-lg.tu-state', txResult(head), ...acts.filter(Boolean));
}
/** Згорнута плитка-розділ (стиль .pg-fold): рядок з іконкою, назвою, підписом і стрілкою; вміст — під ним */
function fold(o, ...content) {
  return h('details.pg-fold' + (o.cls ? '.' + o.cls : ''), o.open ? { open: true } : null,
    h('summary', h('span.tx-sq', ic(o.icon, { size: 18 })), h('span.tx-body', h('span.tx-l', o.label), o.sub ? h('span.tx-s', o.sub) : null), o.pill || null),
    h('div.pg-fold-b', ...content.flat().filter(Boolean)));
}
const backToTutor = () => tx({ icon: 'chalkboard-teacher', label: 'До вчителя', href: '#/tutor', wide: true });

function overview(view) {
  const st = store.settings();
  const chats = store.all('tutor_chats').filter(c => c.mode !== 'diary').sort((a, b) => b.created_at.localeCompare(a.created_at));
  const voice = MODES.find(m => m.id === 'voice');
  view.replaceChildren(h('div.stack-lg.tt-home',
    needLoginCard(),
    // шкала «Сили вчителя» без цифр (власник 2026-11-30)
    user() ? aiMeter({ premiumOn: PREMIUM.enabled }) : null,
    txGroup(`${st.tutorName} · ваш AI-вчитель`, [
      txPrimary({ icon: voice.icon, label: 'Розмова голосом', sub: 'У реальному часі — вчитель слухає й відповідає', href: '#/tutor?mode=voice' }),
      Object.assign(txGrid(MODES.filter(m => m.id !== 'voice').map(m => tx({ icon: m.icon, label: m.title, sub: m.desc, href: m.href || `#/tutor?mode=${m.id}` }))), { className: 'tx-grid tt-modes' }),
    ]),
    missionsBlock(),
    history(view, chats)));
}

/** Історія розмов: відкрити, видалити одну або кілька (разом із часом і помилками в статистиці) */
function history(view, chats) {
  const box = h('section.tx-group.tt-hist');
  let selecting = false, all = false;
  const picked = new Set();
  const SHOW = 5;
  const modeIcon = (c) => c.mode === 'voice' ? 'microphone' : c.mode === 'check' ? 'pencil-line' : c.mode === 'scenario' ? 'users-three' : c.mode === 'coach' ? 'chart-pie-slice' : 'chat-circle-dots';
  const draw = () => {
    const list = store.all('tutor_chats').filter(c => c.mode !== 'diary').sort((a, b) => b.created_at.localeCompare(a.created_at));
    const head = h('div.tx-label-row', h('h2.tx-label', `Історія${list.length ? ` · ${list.length}` : ''}`),
      list.length ? h('button.tx-more', { type: 'button', onclick: () => { selecting = !selecting; picked.clear(); draw(); } }, selecting ? 'Скасувати' : 'Вибрати') : null);
    if (!list.length) { box.replaceChildren(head, h('div.tx-row.tt-empty', h('span.tx-sq', ic('chat-circle-dots', { size: 18 })), h('span.tx-body', h('span.tx-s', 'Поки що розмов немає. Почніть з вільної або голосової розмови.')))); return; }
    const shown = selecting || all ? list.slice(0, 60) : list.slice(0, SHOW);
    const rows = shown.map(c => {
      const title = c.title || 'Розмова';
      const sub = `${new Date(c.created_at).toLocaleDateString(loc(), { day: 'numeric', month: 'short' })}${c.mode === 'coach' ? ' · консультація' : ` · ${fmtMin(c.seconds || 0)}${c.summary && !c.summary.partial ? '' : ' · без підсумку'}`}`;
      const sq = h('span.tx-sq', ic(modeIcon(c), { size: 18 }));
      const body = h('span.tx-body', h('span.tx-l', title), h('span.tx-s', sub));
      if (selecting) {
        const cb = h('input.check', { type: 'checkbox', checked: picked.has(c.id), 'aria-label': `Вибрати: ${title}`, onchange: (e) => { e.target.checked ? picked.add(c.id) : picked.delete(c.id); draw(); } });
        return h('label.tx-row' + (picked.has(c.id) ? '.on' : ''), cb, sq, body);
      }
      return h('div.tx-row.pp-hrow',
        h('a.pp-hlink', { href: `#/tutor?chat=${encodeURIComponent(c.id)}` }, sq, body),
        h('button.icon-btn', { type: 'button', 'aria-label': `Видалити: ${title}`, onclick: () => remove([c.id]) }, ic('trash', { size: 20 })));
    });
    const more = !selecting && list.length > SHOW
      ? h('button.tx-more.tt-all', { type: 'button', 'aria-expanded': String(all), onclick: () => { all = !all; draw(); } }, all ? 'Згорнути' : `Показати всі · ${Math.min(60, list.length)}`)
      : null;
    // replaceChildren(null) вставив би текст «null» — лише наявні вузли
    box.replaceChildren(...[head, txRows(rows), more,
      selecting ? h('div.row',
        h('button.btn.soft.grow', { type: 'button', onclick: () => { list.forEach(c => picked.add(c.id)); draw(); } }, 'Вибрати всі'),
        h('button.btn.danger.grow', { type: 'button', disabled: !picked.size, onclick: () => remove([...picked]) }, ic('trash', { size: 18 }), `Видалити (${picked.size})`)) : null].filter(Boolean));
  };
  async function remove(ids) {
    const n = ids.length;
    const ok = await confirmSheet(n > 1 ? `Видалити ${n} ${plural(n, 'розмову', 'розмови', 'розмов')}?` : 'Видалити розмову?',
      n > 1 ? 'Разом із ними зі статистики приберуться їхній час і помилки з підсумків. Слова, які ви додали в картки, залишаться.'
        : 'Разом із розмовою зі статистики приберуться її час і помилки з її підсумку. Слова, які ви додали в картки, залишаться.', 'Видалити', { danger: true });
    if (!ok) return;
    ids.forEach(deleteChat);
    selecting = false; picked.clear();
    toast(n > 1 ? `Видалено розмов: ${n}` : 'Розмову видалено');
    draw();
  }
  draw();
  return box;
}

// ---------- Розбір відповіді: текст + блок виправлень ----------
const FIX = '---FIX---';
export function parseReply(text) {
  const i = text.indexOf(FIX);
  if (i < 0) {
    // під час стрімінгу ховаємо початок маркера
    const tail = text.match(/\n?-{1,3}F?I?X?-{0,3}$/);
    return { body: tail ? text.slice(0, tail.index) : text, fixes: [] };
  }
  const body = text.slice(0, i).trim();
  const fixes = text.slice(i + FIX.length).split('\n').map(l => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean)
    .map(l => {
      const m = l.match(/^(.*?)\s*(?:→|->)\s*(.*?)(?:\s+[—–-]\s+(.*))?$/);
      return m ? { wrong: m[1].replace(/^["«]|["»]$/g, ''), right: m[2].replace(/^["«]|["»]$/g, ''), why: m[3] || '' } : { wrong: '', right: l, why: '' };
    }).filter(f => f.right && !/^(none|no corrections?)\.?$/i.test(f.right) && !/^-+$/.test(f.right));
  return { body, fixes };
}

/** meta з останньої SSE-події: обрізані рядки, обмежена кількість, сміття відкинуте (старий сервер meta не шле — усе порожнє) */
export function cleanMeta(meta) {
  const m = meta && typeof meta === 'object' ? meta : {};
  const s = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const arr = (v) => Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\n+/) : v ? [v] : [];
  const txt = (x) => typeof x === 'string' ? x : x?.text || x?.step || '';
  return {
    suggestions: arr(m.suggestions).map(x => s(txt(x), 160).replace(/^\d+[.)]\s*/, '')).filter(Boolean).slice(0, 3),
    words: arr(m.words).map(w => ({ en: s(w?.en, 80), uk: s(w?.uk, 120), example: s(w?.example, 200) })).filter(w => w.en && w.uk && /[A-Za-z]/.test(w.en)).slice(0, 3),
    memory: arr(m.memory).map(x => s(txt(x), 120)).filter(x => x.length >= 3).slice(0, 3),
    plan: arr(m.plan).map(x => s(txt(x), 160).replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '')).filter(Boolean).slice(0, 5),
  };
}

/** Відповідь дії hint («1) … 2) … 3) …») → варіанти реплік */
export function parseHint(text) {
  return String(text || '').split('\n').map(l => l.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').replace(/^["«]|["»]$/g, '').replace(/\*\*/g, '').trim())
    .filter(l => l && /[A-Za-z]/.test(l)).slice(0, 3);
}

// ---------- Слова в картки (той самий шлях, що й у wordtap: слово ввімкненої колоди — та сама картка, без дубля) ----------
const wnorm = (s) => String(s || '').toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ').trim().replace(/^to /, '');
export const wordKnown = (en) => { const k = wnorm(en); return store.all('cards').some(c => wnorm(c.en) === k); };
/**
 * Слово в картки. Повертає 'created' | 'starter' | 'exists'.
 * opts.tags — додаткові теги картки (напр. 'auto'); opts.out — сюди записується id картки (щоб її можна було прибрати).
 */
export async function addWord(w, { tags = [], out = null } = {}) {
  if (wordKnown(w.en)) return 'exists';
  const extraTags = (Array.isArray(tags) ? tags : []).filter(t => typeof t === 'string' && t);
  try {
    const { hit } = await lookupDeck(w.en);
    if (hit?.deckId && hit.card && wnorm(hit.en) === wnorm(w.en)) {
      const id = srs.starterId(hit.deckId, hit.card.en);
      if (store.get('cards', id)) return 'exists';
      const deck = (await srs.decks()).find(d => d.id === hit.deckId);
      if (deck?.enabled) {
        const rowS = srs.rowFromStarter(hit.deckId, hit.card);
        if (extraTags.length) rowS.tags = [...new Set([...(rowS.tags || []), ...extraTags])];
        store.put('cards', rowS);
        if (out) out.id = rowS.id;
        return 'starter';
      }
    }
  } catch { /* колоди не завантажились — додаємо власну картку */ }
  const r = srs.addCard({ en: w.en, uk: w.uk, examples: w.example ? [{ en: w.example, uk: '' }] : [], tags: ['tutor', ...extraTags], extra: { source: 'tutor' } });
  if (out && r.created) out.id = r.row.id;
  return r.created ? 'created' : 'exists';
}

// ---------- Слова з розмов — у картки автоматично ----------
// Після підсумку голосової, текстової розмови чи сценарію до 5 найкращих нових слів одразу йдуть у картки (тег 'auto'),
// не більше 10 на день (лічильник — localStorage 'me:auto-words' = { day, n }). Що саме додано — summary.auto_words (синхронізується з розмовою),
// тож «Прибрати» на екрані підсумку видаляє лише картки, створені автододаванням.
const AUTO_MODES = new Set(['voice', 'chat', 'scenario']);
// слова, про які учень сам питав (asked: true — точно незнайомі), додаються першими й понад звичайний ліміт: до 10 за розмову, 20 на день
const AUTO_PER_CHAT = 5, AUTO_PER_DAY = 10, ASKED_PER_CHAT = 10, ASKED_PER_DAY = 20, AUTO_KEY = 'me:auto-words';
let autoMem = null;
function autoToday() {
  try {
    const v = JSON.parse(localStorage.getItem(AUTO_KEY) || 'null');
    if (v && v.day === localDay()) return Number(v.n) || 0;
    if (v) return 0;
  } catch { /* приватний режим */ }
  return autoMem && autoMem.day === localDay() ? autoMem.n : 0;
}
function autoCount(n) {
  autoMem = { day: localDay(), n };
  try { localStorage.setItem(AUTO_KEY, JSON.stringify(autoMem)); } catch { /* лишається в пам'яті */ }
}
/** Найкращі кандидати: слово чи коротка фраза (≤ 4 слів) з перекладом; з прикладом — вище; порядок сервера — за важливістю */
export function pickAutoWords(words, n = AUTO_PER_CHAT) {
  const seen = new Set();
  return (Array.isArray(words) ? words : [])
    .map((w, i) => ({ w, i }))
    .filter(({ w }) => {
      const en = String(w?.en || '').trim(), uk = String(w?.uk || '').trim();
      if (!en || !uk || !/[a-z]/i.test(en) || en.split(/\s+/).length > 4 || en.length > 60) return false;
      const k = wnorm(en);
      if (seen.has(k) || wordKnown(en)) return false;
      seen.add(k); return true;
    })
    .sort((a, b) => (b.w.asked ? 1 : 0) - (a.w.asked ? 1 : 0) || (b.w.example ? 1 : 0) - (a.w.example ? 1 : 0) || a.i - b.i)
    .slice(0, n).map(x => x.w);
}
/** Додати слова з підсумку в картки (одна розмова — не більше 5 за всі її підсумки). Повертає список доданих або null, якщо вимкнено */
async function autoAddWords(row) {
  const s = row.summary;
  if (!s || !AUTO_MODES.has(row.mode) || store.settings().autoWords === false) return null;
  const prev = Array.isArray(s.auto_words) ? s.auto_words : [];
  const room = Math.min(AUTO_PER_CHAT - prev.length, AUTO_PER_DAY - autoToday());
  const askedRoom = Math.min(ASKED_PER_CHAT - prev.length, ASKED_PER_DAY - autoToday());
  const asked = pickAutoWords((s.new_words || []).filter(w => w?.asked), Math.max(0, askedRoom));
  const added = [];
  if (room > 0 || asked.length) {
    const rest = room > asked.length ? pickAutoWords((s.new_words || []).filter(w => !w?.asked), room - asked.length) : [];
    for (const w of [...asked, ...rest]) {
      const out = {};
      const r = await addWord(w, { tags: ['auto'], out }).catch(() => 'error');
      if ((r === 'created' || r === 'starter') && out.id) added.push({ en: String(w.en).trim(), id: out.id, at: new Date().toISOString() });
    }
    if (added.length) autoCount(autoToday() + added.length);
  }
  s.auto_words = [...prev, ...added];
  // ліміт дня вичерпано, а цікаві слова лишились — підсумок про це скаже
  s.auto_limit = s.auto_words.length < AUTO_PER_CHAT && autoToday() >= AUTO_PER_DAY && pickAutoWords(s.new_words, 1).length > 0;
  return s.auto_words;
}
const wordsBlock = (words) => h('div.msg-words', h('div.tx-label', 'Корисні слова — у картки дотиком'), h('div.tu-wrows', words.map(wordChip)));
/** Кнопка «+ слово»: стан «уже в картках» перевіряється при показі */
function wordChip(w) {
  const b = h('button.word-chip.tu-wrow', { type: 'button' });
  const paint = (on) => { b.disabled = on; b.classList.toggle('is-on', on); b.setAttribute('aria-label', on ? `${w.en} — уже в картках` : `Додати в картки: ${w.en} — ${w.uk}`); b.replaceChildren(h('span.tu-wsq', ic(on ? 'check' : 'plus', { size: 14 })), h('span.tu-wt', h('b', { lang: 'en' }, w.en), h('span.dim', w.uk))); };
  paint(wordKnown(w.en));
  b.addEventListener('click', async () => {
    b.disabled = true;
    const r = await addWord(w).catch(() => 'error');
    if (r === 'error') { toast('Не вдалося додати слово'); paint(false); return; }
    toast(r === 'exists' ? 'Таке слово вже є в картках' : r === 'starter' ? 'Слово є у ваших колодах — додано першим серед нових' : `Додано в картки: ${w.en}`);
    paint(true);
  });
  return b;
}

// ---------- Переклад повідомлення ----------
// Дія translate — нова на сервері; поки її немає (старий сервер відповідає 400 «Unknown action» до списання ліміту), перекладаємо через chat без стрімінгу
// Відповідь «немає такої дії» запам'ятовуємо на добу, щоб не питати сервер щоразу
const TR_KEY = 'me:tr-none';
let hasTranslate = (() => { try { return Date.now() - Number(localStorage.getItem(TR_KEY) || 0) < 864e5 ? false : null; } catch { return null; } })();
async function translateText(text) {
  if (hasTranslate !== false) {
    try {
      const r = await tutor('translate', { text, to: 'uk' });
      const uk = String(r?.uk || r?.text || '').trim();
      if (uk) { hasTranslate = true; return uk; }
    } catch (e) {
      if (e?.code !== 'bad_request' || !/unknown action/i.test(e?.message || '')) throw e;
      hasTranslate = false;
      try { localStorage.setItem(TR_KEY, String(Date.now())); } catch { /* */ }
    }
  }
  const r = await ai('tutor', 'chat', { stream: false, meta: false, mode: 'chat', messages: [{ role: 'user', cue: true, text: `(App request, not a chat turn.) Translate the English text below into natural literary Ukrainian. Reply with the Ukrainian translation only: no English, no comments, no corrections block.\n\n${text}` }] });
  return parseReply(String(r?.text || '')).body.trim();
}

function stripForSpeech(t) { return t.replace(/[*_`#>~]/g, '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim(); }

/** «Запитати вчителя» зі слова в чаті: питання підставляється в поле вводу (не надсилається і не витрачає ліміт AI без згоди) */
function askInChat(word) {
  const ta = document.querySelector('.composer textarea');
  if (!ta) { location.hash = `#/tutor?ask=${encodeURIComponent(word)}`; return; }
  const q = `What does "${word}" mean here?`;
  ta.value = ta.value.trim() ? `${ta.value.trimEnd()}\n${q}` : q;   // чернетку не затираємо
  ta.dispatchEvent(new Event('input'));
  ta.focus();
}

/** Тема «мої помилки» — для тексту й голосу (≤300 символів: сервер обрізає тему) */
export const MISTAKES_TOPIC = { label: 'Мої помилки', topic: 'Work on the student\'s own mistakes: name 2 of their most frequent recent mistakes (wrong → right), then keep a natural conversation that makes them use the correct forms; notice when they get it right.' };
export const focusTopic = (focus) => ({ label: 'Порада вчителя', topic: `Focus recommended after the last session (practise it naturally in conversation): ${focus}`.slice(0, 300) });

/**
 * Ідеї тем для старту (плитки «Про що поговоримо?» у чаті й голосі): свіжі теми з банку (js/topics.js — рівень, інтереси,
 * цілі, без тем останніх розмов, формат чергується) + одна з інтересів профілю. Банк має бути завантажений (loadTopics);
 * без нього — короткий запасний набір.
 */
export function topicIdeas(n = 6) {
  const chips = topicChips(n);
  if (chips.length) return chips;
  const st = store.settings();
  return [
    { label: 'Мій день', topic: 'The student\'s day: what they did today and their plans for tomorrow.' },
    { label: 'Вихідні', topic: 'Weekends: how the student usually spends them and their plans for the next one.' },
    { label: 'Подорожі', topic: 'Travel: places the student has been to or would like to visit.' },
    { label: 'Їжа й готування', topic: 'Food and cooking: favourite dishes, eating out, cooking at home.' },
    { label: 'Фільми й серіали', topic: 'Films and TV series the student has watched recently or likes.' },
    st.workFocus ? { label: 'Робота', topic: 'The student\'s work: their tasks, colleagues and a typical working day.' } : null,
  ].filter(Boolean).slice(0, n);
}

/** Запис теми, з якої почалась розмова, у журнал тем (profiles.data.topicLog); підсумок потім уточнить запис */
export function noteTopicStart(row, t, mode) {
  if (!t) return;
  row.meta = row.meta || {};
  row.meta.tkey ||= store.uid();
  const pick = { id: t.id || (t === MISTAKES_TOPIC ? 'mistakes' : t.label === 'Порада вчителя' ? 'focus' : null), fmt: t.fmt || null, mem: t.mem || null, tags: t.tags || null, en: t.en || null };
  row.meta.pick = pick;
  logTopic({ key: row.meta.tkey, id: pick.id, topic: t.en || t.label, tags: t.tags, mode, fmt: t.fmt, mem: t.mem });
}

/** Іконка теми розмови (плитки «Про що поговоримо?» у чаті й голосі) */
const TOPIC_ICON = { 'Мої помилки': 'warning-circle', 'Порада вчителя': 'target', 'Мій день': 'sun', 'Вихідні': 'calendar-blank', 'Подорожі': 'airplane-tilt', 'Їжа й готування': 'fork-knife', 'Фільми й серіали': 'play', 'Робота': 'briefcase' };
export const topicIcon = (t) => t?.icon || TOPIC_ICON[t?.label] || 'heart';

// ---------- Текстовий чат ----------
async function chat(view, opts) {
  let scenario = null;
  if (opts.mission) scenario = opts.mission;
  else if (opts.scenario) scenario = (await loadScenarios()).find(s => s.id === opts.scenario);
  const typeLabel = opts.type ? (S.mistakeTypes[opts.type] || opts.type) : null;
  if (opts.mode === 'coach') {
    const section = Object.hasOwn(COACH_SECTIONS, opts.section || '') ? opts.section : 'overview';
    const row = { mode: 'coach', scenario: null, title: `Консультація: ${COACH_SECTIONS[section]}`, messages: [], summary: null, seconds: 0, meta: { section, topicLabel: `Консультація · ${COACH_SECTIONS[section]}` } };
    return chatUI(view, row, {});
  }
  if (opts.mission) {
    const row = { mode: 'scenario', scenario: null, title: `Місія: ${scenario.title}`, messages: [], summary: null, seconds: 0, meta: { type: null, topic: null, mission: opts.mission, topicLabel: `Місія · ${scenario.title}` } };
    return chatUI(view, row, { scenario });
  }
  const title = scenario ? scenario.title : opts.mode === 'drill' ? `Тренування: ${typeLabel || 'слабке місце'}` : opts.mode === 'explain' ? 'Поясни' : opts.ask ? `Слово: ${opts.ask}` : 'Вільна розмова';
  const row = { mode: opts.mode, scenario: opts.scenario || null, title, messages: [], summary: null, seconds: 0, meta: { type: opts.type || null, topic: opts.topic || null } };
  if (row.mode === 'chat') await loadTopics();
  // тема з адреси (план дня, «Порада вчителя»): у журнал тем — щоб наступні розмови її не повторювали
  if (row.mode === 'chat' && opts.topic) {
    const pp = parsePickParam(opts.pick);
    const known = pp?.id && pp.id !== 'mem' ? pickById(pp.id, pp.fmt) : null;
    noteTopicStart(row, known ? { ...known, topic: opts.topic } : { ...(pp || {}), label: title, topic: opts.topic }, 'chat');
  }
  return chatUI(view, row, { scenario, ask: opts.ask, topic: opts.topic });
}

async function openChat(view, id) {
  const row = store.get('tutor_chats', id);
  if (!row) {
    view.replaceChildren(stateScreen({ icon: 'magnifying-glass', label: 'Вчитель', title: 'Розмову не знайдено', sub: 'Можливо, її видалено на іншому пристрої.' },
      txPrimary({ icon: 'chalkboard-teacher', label: 'До вчителя', href: '#/tutor' })));
    return;
  }
  // записи щоденника живуть у tutor_chats (mode 'diary'), але відкриваються на своїй сторінці
  if (row.mode === 'diary') { go('/diary/' + encodeURIComponent(id), { replace: true }); return; }
  if (row.mode === 'check') return checkResultView(view, row);
  // консультація без тексту (повний текст розмов зберігається 30 днів) — підсумку в неї немає
  if (row.mode === 'coach' && !row.messages?.length) {
    view.replaceChildren(stateScreen({ icon: 'chart-pie-slice', label: 'Консультація', title: 'Текст консультації вже не зберігається', sub: 'Повний текст розмов зберігається 30 днів.' },
      txPrimary({ icon: 'chat-circle-dots', label: 'Нова консультація', href: `#/tutor?mode=coach&section=${encodeURIComponent(row.meta?.section || 'overview')}` }), backToTutor()));
    return;
  }
  if (!row.messages?.length) return summaryView(view, row);
  let scenario = null;
  if (row.scenario) scenario = (await loadScenarios()).find(s => s.id === row.scenario);
  // місія (сценарій без id) — з локальної копії розмови (meta не синхронізується)
  if (!scenario && row.meta?.mission) scenario = cleanMission(row.meta.mission);
  return chatUI(view, row, { scenario, topic: row.meta?.topic || null, resumed: true });
}

const mkey = (m) => `${m.wrong}|${m.right}`.toLowerCase().replace(/\s+/g, ' ').trim();
const fmtDay = (iso) => new Date(iso).toLocaleDateString(loc(), { day: 'numeric', month: 'short' });

function chatUI(view, row, { scenario, ask, topic, resumed } = {}) {
  setTitle(row.title);
  const st = store.settings();
  row.meta = row.meta || {};
  // консультація (mode 'coach'): розмова українською про власні результати — без виправлень, перекладу й підказок англійською,
  // час не зараховується як практика англійської; із запитами йде зведення результатів (js/analysis.js, рахується раз на розмову)
  const coach = row.mode === 'coach';
  // meta не синхронізується (немає в COLUMNS) — на іншому пристрої розділ відновлюється з назви розмови
  const section = !coach ? null : Object.hasOwn(COACH_SECTIONS, row.meta.section || '') ? row.meta.section
    : Object.keys(COACH_SECTIONS).find(k => row.title === `Консультація: ${COACH_SECTIONS[k]}`) || 'overview';
  if (coach) row.meta.topicLabel ||= `Консультація · ${COACH_SECTIONS[section]}`;
  let digestP = null;
  const coachDigest = () => (digestP ||= import('../analysis.js').then(m => m.compute().then(A => m.digest(A, section))).catch(() => { digestP = null; return null; }));
  const timer = coach ? { setRef() {}, poke() {}, seconds: () => 0, stop: () => null } : activityTimer('tutor');
  const coarse = matchMedia('(pointer: coarse)').matches;
  const PH = coach ? 'Запитайте про свої результати…' : 'Напишіть англійською…';
  const list = h('div.chat', { 'aria-live': 'polite', 'aria-relevant': 'additions' });
  const ta = h('textarea', { rows: 1, placeholder: PH, 'aria-label': 'Ваше повідомлення', enterkeyhint: coarse ? 'enter' : 'send' });
  // поки вчитель відповідає, кнопка стає «Зупинити»: відповідь можна перервати й одразу написати нову (інакше ввід «зависав»)
  let current = null;
  const sendBtn = h('button.icon-btn.soft', { type: 'button', 'aria-label': 'Надіслати', onclick: () => (busy && current ? current.abort('stop') : send()) }, ic('paper-plane-right', { fill: true }));
  // iPhone: тап по кнопці спершу знімав фокус із поля — клавіатура ховалась, панель з'їжджала, і «click» не потрапляв у кнопку.
  // Не даємо кнопці забрати фокус: клавіатура лишається, натискання спрацьовує завжди.
  sendBtn.addEventListener('pointerdown', (e) => { if (document.activeElement === ta) e.preventDefault(); });
  sendBtn.addEventListener('mousedown', (e) => { if (document.activeElement === ta) e.preventDefault(); });
  const setBusy = (on) => {
    busy = on;
    sendBtn.disabled = false;
    sendBtn.setAttribute('aria-label', on ? 'Зупинити відповідь' : 'Надіслати');
    sendBtn.replaceChildren(ic(on ? 'stop' : 'paper-plane-right', { fill: true }));
  };
  // диктування розпізнає англійську — у консультації (українською) його немає
  const micBtn = canRecognize() && !coach ? h('button.icon-btn', { type: 'button', 'aria-label': 'Надиктувати', onclick: dictate }, ic('microphone')) : null;
  const finishBtn = h('button.btn.sm.soft', { type: 'button', onclick: finish }, 'Завершити');
  const hintBtn = h('button.chip.hint-chip', { type: 'button', onclick: hint }, ic('lightbulb', { size: 16 }), 'Підказка');
  const sugg = h('div.sugg', { role: 'group', 'aria-label': 'Що відповісти' });
  const jumpBtn = h('button.jump', { type: 'button', hidden: true, 'aria-label': 'До нових повідомлень', onclick: () => { pinned = true; jumpBtn.hidden = true; toBottom(true); } }, ic('caret-down', { size: 20 }));
  const dock = h('div.tutor-dock', jumpBtn, sugg, h('div.composer', micBtn, ta, sendBtn));
  const extra = h('div');
  const planBox = h('div');
  let busy = false, startPanel = null, suggestions = [];

  // ---------- чернетка: окремо для кожної розмови (нова — за режимом/сценарієм) ----------
  const saved = () => !!(row.id && store.get('tutor_chats', row.id));
  const draftKey = () => `me:tdraft:${saved() ? row.id : `new:${row.mode}:${row.scenario || ''}:${ask || ''}`}`;
  const lsGet = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
  const lsSet = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* приватний режим */ } };
  ta.value = lsGet(draftKey());
  // чернетки видалених розмов (і тих, що зникли з локальної копії) не накопичуються
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith('me:tdraft:') && !k.startsWith('me:tdraft:new:') && !store.get('tutor_chats', k.slice(10))) localStorage.removeItem(k);
    }
  } catch { /* приватний режим */ }

  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; };
  ta.addEventListener('input', () => { grow(); lsSet(draftKey(), ta.value.trim() ? ta.value : ''); });
  // Enter — надіслати на комп'ютері; на телефоні — новий рядок (надсилає кнопка). Ctrl/⌘+Enter — надіслати будь-де.
  ta.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    if (e.ctrlKey || e.metaKey || (!e.shiftKey && !coarse)) { e.preventDefault(); send(); }
  });

  // ---------- прокрутка: стежимо за новим текстом, лише поки учень унизу ----------
  const se = () => document.scrollingElement || document.documentElement;
  const nearBottom = () => se().scrollHeight - (window.scrollY + window.innerHeight) < 160;
  let pinned = true;
  const toBottom = (smooth) => window.scrollTo({ top: se().scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  const follow = () => { if (pinned) toBottom(false); else jumpBtn.hidden = false; };
  const onScroll = () => { pinned = nearBottom(); if (pinned) jumpBtn.hidden = true; };
  window.addEventListener('scroll', onScroll, { passive: true });

  // ---------- клавіатура iOS: панель вводу над клавіатурою (visualViewport) ----------
  const vv = window.visualViewport;
  const onVV = () => {
    if (cleaned) return;
    const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    document.body.style.setProperty('--kb', kb + 'px');
    const open = kb > 80 && document.activeElement === ta;   // масштабування на комп'ютері/Android без клавіатури — не клавіатура
    if (open !== document.body.classList.contains('kb-open')) { document.body.classList.toggle('kb-open', open); if (open && pinned) requestAnimationFrame(() => toBottom(false)); }
  };
  vv?.addEventListener('resize', onVV); vv?.addEventListener('scroll', onVV);
  if (vv) { ta.addEventListener('focus', onVV); ta.addEventListener('blur', onVV); }

  const intro = scenario ? h('section.tu-intro',
    h('div.tu-mhead', h('span.tx-sq', scenario.emoji ? emo(scenario.emoji) : ic('flag', { size: 20 })), h('div.tx-body', h('span.tx-l', scenario.title), h('span.tx-s', `Ваша роль: ${scenario.myRole}`))),
    h('div.small', scenario.situation), tuFact('target', 'Мета', scenario.goal)) : null;

  view.replaceChildren(h('div.stack.tutor-chat',
    h('div.row.tutor-head', h('a.icon-btn', { href: coach ? '#/analysis' : '#/tutor', 'aria-label': 'Назад' }, ic('arrow-left')),
      h('span.avatar', { 'aria-hidden': 'true' }, (st.tutorName || 'A').charAt(0).toUpperCase()),
      h('div.grow', h('div.name', st.tutorName), h('div.xs.dim', row.meta.topicLabel || MODES.find(m => m.id === row.mode)?.title || 'Розмова')), finishBtn),
    needLoginCard(), intro, planBox, list, extra, dock));
  grow();

  // ---------- повідомлення ----------
  function fixCard(m, open) {
    const added = new Set(row.meta.fixAdded || []);
    const addBtn = (f) => {
      if (!f.wrong) return null;
      const on = added.has(mkey(f));
      return h('button.btn.sm.ghost.fix-add', { type: 'button', disabled: on, onclick: (e) => { recordFix(f); const b = e.currentTarget; b.disabled = true; b.replaceChildren(ic('check', { size: 14 }), 'У помилках'); toast('Додано в «Мої помилки»'); } },
        ic(on ? 'check' : 'plus', { size: 14 }), on ? 'У помилках' : 'У помилки');
    };
    const first = m.fixes[0];
    return h('details.fixcard', { open: !!open },
      h('summary', h('span.tu-fsq', ic('pencil-simple', { size: 16 })), h('span.fix-title', `Виправлення${m.fixes.length > 1 ? ` · ${m.fixes.length}` : ''}`),
        h('span.fix-peek', first.wrong ? [h('s', first.wrong), ' → ', h('b', first.right)] : h('b', first.right)), ic('caret-down', { size: 16 })),
      h('ul', m.fixes.map(f => h('li',
        h('div.fix-line', f.wrong ? [h('s.bad', f.wrong), h('span.arrow', { 'aria-label': 'правильно:' }, ' → '), h('b.good', f.right)] : h('b.good', f.right)),
        f.why ? h('div.xs.dim', mdInline(f.why)) : null,
        h('div.row.wrap.fix-acts', addBtn(f), f.wrong ? h('button.btn.sm.ghost.disagree', { type: 'button', disabled: isDisputed(f.wrong, f.right), onclick: (e) => {
          disputeFix(f, row.summary?.mistakes ? row : null);
          const b = e.currentTarget; b.disabled = true; b.replaceChildren(ic('check', { size: 14 }), 'Більше не виправлятиме');
          b.closest('li')?.classList.add('disputed');
        } }, ic('x-circle', { size: 14 }), isDisputed(f.wrong, f.right) ? 'Більше не виправлятиме' : 'Не згоден') : null)))));
  }
  function recordFix(f) {
    persist(true);
    const m = { wrong: f.wrong, right: f.right, type: 'other', explanation_uk: f.why || '' };
    row.meta.fixAdded = [...new Set([...(row.meta.fixAdded || []), mkey(f)])];
    // помилка потрапляє в список розмови: deleteChat() прибере її разом із розмовою, а підсумок не зарахує вдруге
    if (!row.summary) row.summary = { partial: true, mistakes: [] };
    // та сама помилка з іншої репліки (або вже з підсумку) не рахується вдруге — інакше deleteChat() не зняв би зайве
    if ((row.summary.mistakes || []).some(x => mkey(x) === mkey(m))) { store.put('tutor_chats', row); return; }
    row.summary.mistakes = [...(row.summary.mistakes || []), m];
    addMistake({ ...m, source: 'tutor', ref: row.id });
    store.put('tutor_chats', row);
  }

  let playing = null;
  function actBtn(icon, label, aria, onclick) {
    return h('button.mact', { type: 'button', 'aria-label': aria || label, onclick }, icon ? ic(icon, { size: 16 }) : null, label ? h('span', label) : null);
  }
  function renderModel(m, { actions = true } = {}) {
    const parsed = m.fixes ? { body: m.text, fixes: m.fixes } : parseReply(m.text);
    const out = [];
    if (parsed.fixes.length) out.push(fixCard({ fixes: parsed.fixes }, false));
    // англійські слова відповіді вчителя перекладаються дотиком (лише готові повідомлення, не під час стрімінгу)
    const bubble = h('div.msg.ai', { 'data-ai': 'generated' }, aiBadge(), m.kind === 'simpler' ? h('div.msg-label', ic('text-aa', { size: 14 }), 'Простіше') : null,
      tappable(h('div.msg-body', md(parsed.body)), { onAsk: askInChat }));
    if (m.words?.length) bubble.append(wordsBlock(m.words));
    if (actions && !coach) {
      const text = stripForSpeech(parsed.body);
      let tr = null;
      const listen = (rate) => async (e) => {
        const b = e.currentTarget;
        if (playing === b) { stopSpeech(); return; }
        playing?.setAttribute('aria-pressed', 'false');
        playing = b; b.setAttribute('aria-pressed', 'true');
        try { await speak(text, { rate }); } finally { if (playing === b) { b.setAttribute('aria-pressed', 'false'); playing = null; } }
      };
      const trBtn = actBtn('translate', 'Переклад', null, async () => {
        if (tr) { tr.hidden = !tr.hidden; trBtn.setAttribute('aria-expanded', String(!tr.hidden)); return; }
        if (!user()) { toast(S.err.needLogin); return; }
        tr = h('div.msg-tr', { lang: 'uk' }, h('span.dim', 'Перекладаю…'));
        bubble.insertBefore(tr, acts);
        trBtn.setAttribute('aria-expanded', 'true');
        try {
          if (!m.uk) { m.uk = await translateText(parsed.body); if (row.messages.includes(m)) persist(); }
          tr.replaceChildren(md(m.uk));
        } catch (e) { tr.remove(); tr = null; trBtn.setAttribute('aria-expanded', 'false'); toast(aiErrorText(e) || S.err.generic, { kind: 'bad' }); }
      });
      trBtn.setAttribute('aria-expanded', 'false');
      const acts = h('div.msg-acts', { role: 'group', 'aria-label': 'Дії з повідомленням' },
        actBtn('speaker-high', '', 'Прослухати', listen(undefined)),
        actBtn(null, '0.8×', 'Прослухати повільніше', listen(0.8)),
        trBtn,
        row.messages.includes(m) ? actBtn('text-aa', 'Простіше', 'Сказати простіше', () => simpler(parsed.body)) : null,
        Object.assign(actBtn('flag', '', 'Поскаржитися на відповідь', () => reportAi({ text: parsed.body, id: row.id || '' })), { className: 'mact mact-flag' }));
      bubble.append(acts);
    }
    out.push(bubble);
    return out;
  }
  function render(m) { return m.role === 'user' ? [h('div.msg.me', m.text)] : renderModel(m); }

  function showPlan() {
    const plan = row.meta.plan;
    if (!plan?.length) { planBox.replaceChildren(); return; }
    planBox.replaceChildren(h('details.plan.tu-plan', { open: !resumed },
      h('summary', h('span.tx-sq', ic('target', { size: 18 })), h('span.tx-body', h('span.tx-l', 'План заняття'), h('span.tx-s', `${plan.length} ${plural(plan.length, 'крок', 'кроки', 'кроків')}`)), ic('caret-down', { size: 16 })),
      h('ol', plan.map(p => h('li', mdInline(p))))));
  }

  function setSuggestions(list2) {
    suggestions = list2 || [];
    const chips = suggestions.map(s => h('button.chip.sugg-chip', { type: 'button', lang: coach ? 'uk' : 'en', 'aria-label': coach ? `Підставити питання: ${s}` : `Підставити відповідь: ${s}`, onclick: () => {
      ta.value = s; ta.dispatchEvent(new Event('input')); ta.focus();
      try { ta.setSelectionRange(s.length, s.length); } catch { /* */ }
    } }, s));
    sugg.replaceChildren(...(chips.length ? [h('span.sugg-ic', { 'aria-hidden': 'true' }, ic('lightbulb', { size: 16 })), ...chips] : coach ? [] : [hintBtn]));
    sugg.hidden = busy || (!coach && !row.messages.some(m => m.role === 'model')) || !user() || (coach && !chips.length);
  }

  for (const m of row.messages) if (!m.hidden) list.append(...render(m));
  showPlan();
  setSuggestions([]);
  // продовжена розмова відкривається на останньому повідомленні
  if (row.messages.length > 2) requestAnimationFrame(() => setTimeout(() => toBottom(false), 50));

  function persist(force = false) {
    const before = draftKey();
    // у історію потрапляє лише розмова, де учень щось сказав (не лише привітання вчителя)
    if (force || row.messages.some(m => m.role === 'user' && !m.hidden)) store.put('tutor_chats', row);
    const after = draftKey();
    if (before !== after) { lsSet(after, lsGet(before)); lsSet(before, ''); }
  }

  const streams = new Set();
  async function send(textOverride, { hidden = false, kind = null } = {}) {
    const text = (textOverride ?? ta.value).trim();
    if (busy || (!text && !hidden)) return;
    if (!user()) { toast(S.err.needLogin); return; }
    if (startPanel) { startPanel.remove(); startPanel = null; }
    setBusy(true); sugg.hidden = true; timer.poke();
    if (text && !hidden) {
      row.messages.push({ role: 'user', text }); list.append(h('div.msg.me', text));
      ta.value = ''; grow(); lsSet(draftKey(), '');
      pinned = true;
    }
    // службова репліка застосунку (напр. «Простіше»): іде в історію для моделі, але не показується і не є англійською учня
    if (text && hidden) row.messages.push({ role: 'user', text, hidden: true });
    const bubble = h('div.msg.ai.pending', h('span.typing', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('span.sr-only', 'Вчитель пише…'));
    list.append(bubble); follow();
    const ac = new AbortController();
    streams.add(ac); current = ac;
    // сторож: якщо від сервера нічого не приходить 45 с — перериваємо (зависле з'єднання на мобільному)
    let lastData = Date.now();
    const watchdog = setInterval(() => { if (!done && Date.now() - lastData > 45000) ac.abort('timeout'); }, 5000);
    let done = false, msg = null, els = null, meta = null, metaDone = false;
    // відповідь готова (подія end нового сервера або кінець потоку): показуємо її й розблоковуємо ввід, meta може прийти згодом
    const finalize = (full) => {
      if (done) return;
      const parsed = parseReply(full);
      if (!parsed.body.trim()) return;
      done = true;
      streams.delete(ac);   // відповідь уже є: вихід зі сторінки не скасовує meta (пам'ять, слова)
      msg = { role: 'model', text: parsed.body, fixes: parsed.fixes };
      if (kind) msg.kind = kind;
      row.messages.push(msg);
      els = renderModel(msg);
      bubble.replaceWith(...els);
      persist();
      setBusy(false); current = null;
      setSuggestions([]);
      follow();
      afterReply();
    };
    const applyMeta = () => {
      if (!msg || !meta || metaDone) return;
      metaDone = true;
      const bub = els[els.length - 1];
      if (meta.words.length) {
        msg.words = meta.words; persist();
        bub.insertBefore(wordsBlock(msg.words), bub.querySelector('.msg-acts'));
      }
      if (meta.plan.length && !row.meta.plan) { row.meta.plan = meta.plan; persist(); showPlan(); }
      if (meta.memory.length && user()) {
        const added = rememberFacts(meta.memory);
        if (added.length && !cleaned) bub.after(memNote(added));
      }
      if (cleaned) return;   // учень уже пішов зі сторінки — без підказок і прокрутки
      // підказки — лише якщо учень ще не пішов далі
      if (!busy && row.messages[row.messages.length - 1] === msg) setSuggestions(meta.suggestions);
      follow();
    };
    try {
      const extraP = coach ? { section, coachDigest: await coachDigest() } : {};
      const payload = { ...extraP, mode: row.mode, scenario: row.scenario, scenarioData: scenario || null, drillType: row.meta?.type, topic, messages: row.messages.map(m => (m.hidden ? { role: m.role, text: m.text, cue: true } : { role: m.role, text: m.text })) };
      let lastPaint = 0, body = null;
      const full = await tutorStream(payload, (acc) => {
        lastData = Date.now();
        if (done) return;
        const now = performance.now();
        if (now - lastPaint < 60) return; lastPaint = now;
        const b = parseReply(acc).body;
        if (!b.trim()) return;
        if (!body) { body = h('div.msg-body', { 'aria-hidden': 'true' }); bubble.classList.remove('pending'); bubble.dataset.ai = 'generated'; bubble.replaceChildren(aiBadge(), body, h('span.typing.inline', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))); }
        body.replaceChildren(md(b));
        follow();
      }, { signal: ac.signal, onEnd: finalize, onMeta: (x) => { meta = cleanMeta(x); applyMeta(); } });
      finalize(full);
      if (!done) throw new AiError('empty', S.err.aiFailed);
      applyMeta();
    } catch (e) {
      if (done) return;   // збій уже після відповіді (очікування meta) — відповідь лишається
      if (text && hidden) row.messages.pop();
      const why = ac.signal.reason === 'stop' ? 'Відповідь зупинено.' : ac.signal.reason === 'timeout' ? 'Вчитель не відповідає — перевірте з\'єднання і спробуйте ще раз.' : (aiErrorText(e) || 'Скасовано');
      bubble.replaceWith(h('div.msg.sys', why));
    } finally {
      clearInterval(watchdog);
      streams.delete(ac);
      if (current === ac) current = null;
      if (!done) { setBusy(false); setSuggestions(suggestions); }
    }
  }

  function memNote(added) {
    const note = h('div.mem-note', { role: 'status' }, ic('brain', { size: 14 }),
      h('span.grow', h('span.dim', 'Запам\'ятав: '), added.map(a => a.text).join('; ')));
    note.append(h('button.mem-undo', { type: 'button', onclick: () => { undoRemember(added); note.replaceChildren(ic('brain', { size: 14 }), h('span.grow.dim', 'Гаразд, не запам\'ятовую.')); } }, 'Скасувати'));
    return note;
  }

  function simpler(text) {
    send(`(App cue — the student tapped «Simpler» under this message of yours: «${text.slice(0, 900)}». Say the same again in simpler English: shorter sentences, everyday words, one idea at a time. Keep the meaning; keep any question you asked. This cue is not the student's English — no corrections block.)`, { hidden: true, kind: 'simpler' });
  }

  async function hint() {
    if (busy) return;
    if (!user()) { toast(S.err.needLogin); return; }
    hintBtn.disabled = true; hintBtn.replaceChildren(ic('lightbulb', { size: 16 }), 'Думаю…');
    try {
      const r = await tutor('hint', { messages: row.messages.filter(m => !m.hidden).map(m => ({ role: m.role, text: m.text })) });
      const opts = parseHint(r.text);
      if (!opts.length) throw new AiError('empty', S.err.aiFailed);
      setSuggestions(opts);
    } catch (e) { toast(aiErrorText(e) || S.err.generic, { kind: 'bad' }); }
    finally { hintBtn.disabled = false; hintBtn.replaceChildren(ic('lightbulb', { size: 16 }), 'Підказка'); }
  }

  function afterReply() {
    // кнопка вправ у режимах «Поясни» і «Слабке місце»
    if ((row.mode === 'explain' || row.mode === 'drill') && !extra.firstChild && row.messages.filter(m => m.role === 'model').length >= 1) {
      extra.append(tx({ icon: 'lightning', wide: true, onclick: practice, label: row.mode === 'drill' ? '10 вправ на цю тему' : '5 вправ на це правило', sub: 'Вчитель складе вправи за цією розмовою' }));
    }
  }

  async function practice() {
    const n = row.mode === 'drill' ? 10 : 5;
    extra.replaceChildren(h('div.card.center.dim', 'Вчитель готує вправи…'));
    try {
      const topicText = row.mode === 'drill' ? (S.mistakeTypes[row.meta?.type] || row.meta?.type) : row.messages.find(m => m.role === 'user' && !m.hidden)?.text;
      const examples = row.mode === 'drill' ? store.all('mistakes').filter(m => m.type === row.meta?.type && !m.resolved).slice(0, 8).map(m => ({ wrong: m.wrong, right: m.right })) : [];
      const res = await tutor('exercises', { topic: topicText, count: n, examples });
      const box = h('div.card');
      extra.replaceChildren(box);
      runExercises(box, res.exercises || [], {
        onMistake: (ex, given) => addMistake({ wrong: given, right: ex.answerText || String(Array.isArray(ex.answer) ? ex.answer[0] : (typeof ex.answer === 'number' ? ex.options[ex.answer] : ex.answer)), type: row.meta?.type || ex.mistakeType || 'other', explanation_uk: ex.explanation, source: 'exercise' }),
        onDone: (r) => {
          timer.poke();
          // правильні застосування для групи помилок
          if (row.mode === 'drill' && r.score >= 80) for (const m of store.all('mistakes').filter(m => m.type === row.meta?.type && !m.resolved)) { m.streak = (m.streak || 0) + 1; m.resolved = m.streak >= 3; store.put('mistakes', m); }
        },
      });
    } catch (e) { extra.replaceChildren(h('div.feedback.no', aiErrorText(e))); }
  }

  async function dictate() {
    micBtn.classList.add('active');
    try {
      const res = await recognize({ onInterim: t => { ta.placeholder = t || 'Слухаю…'; } });
      if (res.text) { ta.value = (ta.value ? ta.value + ' ' : '') + res.text; ta.dispatchEvent(new Event('input')); }
    } catch (e) { toast(e.code === 'mic' ? S.err.mic : S.err.speechUnsupported); }
    finally { micBtn.classList.remove('active'); ta.placeholder = PH; }
  }

  async function finish() {
    const userTurns = row.messages.filter(m => m.role === 'user' && !m.hidden).length;
    cleanup();
    if (coach) { go('/analysis', { replace: true }); return; }
    if (userTurns < 1) { go('/tutor', { replace: true }); return; }
    await summarize(view, row);
  }

  let cleaned = false;
  function cleanup() {
    if (cleaned) return; cleaned = true;
    streams.forEach(c => c.abort());
    stopSpeech();
    window.removeEventListener('scroll', onScroll);
    vv?.removeEventListener('resize', onVV); vv?.removeEventListener('scroll', onVV);
    document.body.classList.remove('kb-open'); document.body.style.removeProperty('--kb');
    if (saved()) timer.setRef(row.id);
    const s = timer.stop();
    row.seconds = (row.seconds || 0) + (s?.seconds || 0);
    persist();
  }

  // ---------- старт ----------
  function begin(t) {
    // «Нехай вчитель почне» — теж свіжа тема з банку (а не щоразу «привіт + те, що пам'ятаю»)
    if (!t && row.mode === 'chat') t = defaultPick();
    if (t && row.mode === 'chat') noteTopicStart(row, t, 'chat');
    if (t) {
      topic = t.topic; row.meta.topic = t.topic; row.meta.topicLabel = t.label;
      row.title = `Розмова: ${t.label}`; setTitle(row.title);
      const sub = view.querySelector('.tutor-head .xs.dim'); if (sub) sub.textContent = t.label;
    }
    send('', { hidden: true });
  }
  function buildStart() {
    const prev = store.all('tutor_chats').filter(c => c.mode === 'chat' && c.messages?.some(m => m.role === 'user' && !m.hidden))
      .sort((a, b) => String(b.updated_at || b.created_at).localeCompare(String(a.updated_at || a.created_at)))[0];
    const focus = store.prof().lastFocus;
    const ideas = topicIdeas(5);
    return h('div.stack-lg.tutor-start.tu-start',
      txGroup('Про що поговоримо?', txGrid([MISTAKES_TOPIC, ...ideas].map(t => tx({ icon: topicIcon(t), label: t.label, sub: t.sub, cls: 'tu-topic', onclick: () => begin(t) })))),
      focus ? txGroup('Порада з минулого разу', tx({ icon: 'target', label: focus, wide: true, cls: 'start-focus', onclick: () => begin(focusTopic(focus)) })) : null,
      txPrimary({ icon: 'sparkle', label: 'Нехай вчитель почне', sub: 'Або просто напишіть перше повідомлення внизу', onclick: () => begin(null) }),
      prev ? txRows([txRow({ icon: 'arrow-clockwise', label: 'Продовжити минулу розмову', sub: `${prev.title || 'Розмова'} · ${fmtDay(prev.updated_at || prev.created_at)}`, href: `#/tutor?chat=${encodeURIComponent(prev.id)}`, cls: 'start-prev' })]) : null);
  }
  if (coach && !resumed) {
    list.append(...renderModel({ role: 'model', text: COACH_INTRO[section] }, { actions: false }));
    if (user()) setSuggestions(COACH_STARTERS[section]);
  } else if (!resumed && user()) {
    if (ask) send(`Please explain the word or phrase "${ask}": meaning, how and when to use it in everyday situations, 3 natural examples, common collocations and mistakes Ukrainian speakers make with it.`);
    else if (row.mode === 'explain') list.append(...renderModel({ role: 'model', text: t('Що пояснити? Наприклад: **Чим Present Perfect відрізняється від Past Simple?** Напишіть питання українською або англійською.') }, { actions: false }));
    else if (row.mode === 'chat' && !topic) { startPanel = buildStart(); list.before(startPanel); }
    else send('', { hidden: true });
  }
  return cleanup;
}

// ---------- Підсумок сесії ----------
/** Підсумок розмови без екрана: запит до вчителя, помилки, слова, пам'ять, журнал тем. Спільне для екрана підсумку й фонового доробляння. */
// підсумок, що вже готується (той самий рядок), — спільна обіцянка: повернулись на екран чи фон спрацював одночасно — чекаємо той самий запит
const sumInFlight = new Map();
export function summaryInFlight(row) { return sumInFlight.has(row?.id || row); }
export function makeSummary(row, opts = {}) {
  const key = row.id || row;
  if (sumInFlight.has(key)) return sumInFlight.get(key);
  const p = runSummary(row, opts).finally(() => sumInFlight.delete(key));
  sumInFlight.set(key, p);
  return p;
}
const RETRYABLE_SUM = ['busy', 'overloaded', 'server', 'gemini', 'empty', 'timeout'];
async function runSummary(row, { onRetry } = {}) {
  {
    const prev = row.summary || null;
    const payload = { mode: row.mode, messages: (row.messages || []).filter(m => !m.hidden).map(m => ({ role: m.role, text: m.text })) };
    // виправлення, вже показані під час розмови (картки в чаті, підказки під репліками в голосі), — сервер гарантує їх у підсумку
    const turnFixes = (row.messages || []).flatMap(m => (Array.isArray(m.fixes) ? m.fixes : [])).filter(f => f?.wrong && f?.right)
      .map(f => ({ wrong: f.wrong, right: f.right, why: f.why || f.why_uk || '' })).slice(0, 30);
    if (turnFixes.length) payload.turn_fixes = turnFixes;
    // метрики мовлення голосової сесії (рахує voice.js); без виміряного часу мовлення (режим «рація») — не надсилаємо
    const sp = prev?.speech;
    if (row.mode === 'voice' && sp?.words && sp.speech_sec >= 5) payload.speech = Object.fromEntries(SPEECH_KEYS.map(k => [k, Number(sp[k]) || 0]));
    // сервер зайнятий / модель зависла / обірвався зв'язок — один тихий повтор, а не екран помилки (2026-11-17)
    // 2026-11-17 (рецензія): обрив мережі (TypeError без коду) теж повторюємо; запит не висить вічно (125 с); повторюємо лише швидкі збої —
    // довгий збій сервера (~100 с) іде на екран помилки, а фонове доробляння (autoSummarizePending) візьме розмову пізніше
    const ask = (retry) => tutor('summary', { ...payload, ...(retry ? { retry: true } : {}) }, { signal: AbortSignal.timeout ? AbortSignal.timeout(125_000) : undefined });
    const t0 = Date.now();
    const res = await ask(false).catch((e) => {
      const net = !(e instanceof AiError) && e?.name !== 'AbortError' && e?.name !== 'TimeoutError';
      if (!(net || RETRYABLE_SUM.includes(e?.code)) || Date.now() - t0 > 60_000 || !navigator.onLine) throw e;
      onRetry?.();
      return ask(true);
    });
    // повторний підсумок продовженої розмови (і помилки, вже додані з виправлень) не зараховуються вдруге
    const prevList = prev?.mistakes || [];
    const before = new Set(prevList.map(mkey));
    const mistakes = [...(res.mistakes || [])];
    // помилки, додані з карток виправлень, лишаються в списку розмови (для deleteChat)
    for (const m of prevList) if (!mistakes.some(x => mkey(x) === mkey(m))) mistakes.push(m);
    // засвоєні помилки: правильне вживання зараховується один раз на розмову (повторний підсумок не рахує вдруге)
    const applied = new Set(Array.isArray(prev?.mastered_applied) ? prev.mastered_applied : []);
    const mastered = [...new Set((Array.isArray(res.mastered) ? res.mastered : []).map(String))].slice(0, 15);
    for (const id of mastered) {
      if (applied.has(id)) continue;
      const m = store.get('mistakes', id);
      if (!m || m.deleted) continue;
      // правильно вжито в живій розмові — закрито одразу (картки й вправи — 2 правильні в різні дні)
      mistakeClose(m);
      applied.add(id);
      // правильне вживання правила зараховується й іншим відкритим помилкам цього правила
      const done = new Set([...applied]);
      ruleHit(m.rule, done);
      for (const x of done) applied.add(x);
    }
    const next = { ...res, mistakes, mastered };
    if (applied.size) next.mastered_applied = [...applied];
    if (prev?.speech) next.speech = prev.speech;
    // запис репліки міг завантажитись раніше за підсумок (або завантажиться пізніше — voice.js допише сам)
    if (row.summary?.clip) next.clip = row.summary.clip;
    // слова, вже додані автоматично попереднім підсумком цієї розмови, — лишаються за нею
    if (Array.isArray(prev?.auto_words)) next.auto_words = prev.auto_words;
    row.summary = next;
    await autoAddWords(row).catch(e => console.warn('auto words', e));
    if (Array.isArray(prev?.used_known)) next.used_known = prev.used_known;
    store.put('tutor_chats', row);
    // слова, які учень правильно вжив і в цій, і в попередніх розмовах, — «вивчено» (js/usage.js)
    const used = await markUsedWords({ onlyChat: row.id }).catch(e => { console.warn('used words', e); return []; });
    if (used.length) { row.summary.used_known = [...(row.summary.used_known || []), ...used.map(u => ({ id: u.id, en: u.en, uk: u.uk }))]; store.put('tutor_chats', row); }
    for (const m of res.mistakes || []) if (!before.has(mkey(m))) addMistake({ ...m, source: 'tutor', ref: row.id, fixed: m.self_fixed === true });
    // порада «наступного разу» — лише від найновішої розмови з підсумком (фонове доробляння старішої її не перезаписує)
    const newer = store.all('tutor_chats').some(r => r !== row && !r.deleted && r.summary && !r.summary.partial && Date.parse(r.created_at || 0) > Date.parse(row.created_at || 0));
    if (!newer) store.setProf({ lastFocus: res.next_focus || null });
    // журнал тем: про що була розмова (тема й категорії — з підсумку), чи почалась вона з пам'яті вчителя
    if ((row.mode === 'chat' || row.mode === 'voice') && !row.scenario && !row.meta?.mission) {
      const pick = row.meta?.pick || {};
      logTopic({ key: row.meta?.tkey || row.id, id: pick.id, topic: res.topic || pick.en || row.meta?.topicLabel || row.title, tags: Array.isArray(res.topic_tags) && res.topic_tags.length ? res.topic_tags : pick.tags,
        mode: row.mode, fmt: pick.fmt, mem: pick.mem || (res.opened_with_memory === true ? 'opener' : null) });
    }
    // новий сервер повертає й факти про учня з усієї розмови
    if (Array.isArray(res.memory) && res.memory.length) rememberFacts(res.memory);
  }
}

/**
 * Фонове доробляння підсумків (2026-11-17, власник: «аналіз у кінці не завжди робиться… це ключова фішка»): голосова, текстова чи сценарій за 3 дні,
 * де підсумку немає (вийшли зі сторінки, вимкнувся телефон, сервер не встиг), — підсумок робиться сам при наступному відкритті застосунку.
 * По одній розмові за раз, кожну — не частіше раз на 2 год і не більше 3 спроб (localStorage['me:autosum']).
 */
export async function autoSummarizePending() {
  if (!user() || !navigator.onLine) return null;
  if (!(await import('../aiconsent.js')).hasAiConsent()) return null;   // без згоди на AI фонові підсумки не робимо
  let tries = {}; try { tries = JSON.parse(localStorage.getItem('me:autosum') || '{}') || {}; } catch { /* */ }
  const now = Date.now(), since = now - 3 * 864e5;
  const words = (r) => (r.messages || []).filter(m => m.role === 'user' && !m.hidden).reduce((a, m) => a + (String(m.text || '').match(/[A-Za-z']+/g) || []).length, 0);
  // голос — через 15 хв після кінця (інший пристрій міг ще робити свій підсумок), текст і сценарій — через 30 хв тиші (розмова могла тривати)
  const idleOk = (r) => now - Date.parse(r.updated_at || r.created_at || 0) > (r.mode === 'voice' ? 15 : 30) * 60_000;
  const row = store.all('tutor_chats').filter(r => !r.deleted && ['voice', 'chat', 'scenario'].includes(r.mode) && !r.meta?.guided && !r.summary?.guided && !r.meta?.mission
    && (!r.summary || r.summary.partial) && Date.parse(r.updated_at || r.created_at || 0) > since && idleOk(r)
    && (r.messages || []).filter(m => m.role === 'user' && !m.hidden).length >= 2 && words(r) >= 25
    && !sumInFlight.has(r.id) && (tries[r.id]?.n || 0) < 3 && now - (tries[r.id]?.at || 0) > 2 * 3600e3)
    .sort((a, b) => Date.parse(b.updated_at || 0) - Date.parse(a.updated_at || 0))[0];
  if (!row) return null;
  tries[row.id] = { n: (tries[row.id]?.n || 0) + 1, at: now };
  try { localStorage.setItem('me:autosum', JSON.stringify(Object.fromEntries(Object.entries(tries).slice(-30)))); } catch { /* */ }
  await makeSummary(row);
  return row;
}

// Підсумок рахує Pro-модель — до хвилини: текст очікування змінюється, щоб екран не здавався завислим
const SUMMARY_STEPS = ['Перечитую розмову…', 'Перевіряю ваші репліки…', 'Шукаю помилки, які повторюються…', 'Оцінюю рівень за критеріями CEFR…', 'Добираю нові слова…', 'Готую пораду на наступний раз…', 'Майже готово. Можна вийти — підсумок збережеться сам'];
const SPEECH_KEYS = ['words', 'speech_sec', 'wpm', 'avg_len', 'repeats', 'fillers', 'unique_ratio', 'turns'];

/** opts.voice — голосова сесія; opts.pronTurns — репліки з аудіо для оцінки вимови (лише одразу після голосу, у пам'яті) */
export async function summarize(view, row, { voice = false, pronTurns = null } = {}) {
  setFocus(false);
  const stepEl = h('span.sum-wait', { 'aria-live': 'polite' }, SUMMARY_STEPS[0]);
  view.replaceChildren(stateScreen({ icon: 'hourglass', tone: 'accent', label: 'Підсумок розмови', title: 'Вчитель готує підсумок…', sub: stepEl },
    h('div.sum-wait-bar', { 'aria-hidden': 'true' }, h('i')),
    // контури майбутнього підсумку — екран очікування не порожній
    h('div.stack.sum-wait-skel', { 'aria-hidden': 'true' }, skelCard({ rows: 2 }), skelCard({ rows: 3 }), skelCard({ rows: 1 }))));
  let step = 0;
  const tick = setInterval(() => {
    if (!stepEl.isConnected) { clearInterval(tick); return; }
    step = Math.min(SUMMARY_STEPS.length - 1, step + 1);
    stepEl.textContent = SUMMARY_STEPS[step];
  }, 8000);
  try {
    await makeSummary(row, { onRetry: () => { stepEl.textContent = 'Ще трохи — вчитель перевіряє ще раз…'; } });
  } catch (e) {
    // у журнал помилок (#/admin) — збій ключової функції має бути видно розробнику, а не лише учневі
    import('../errlog.js').then(m => m.report(e, `summary ${row.mode} ${e?.code || e?.name || ''}`.trim())).catch(() => {});
    view.replaceChildren(stateScreen({ icon: 'warning', tone: 'bad', label: 'Підсумок розмови', title: 'Не вдалося зробити підсумок', sub: aiErrorText(e) || S.err.generic, role: 'alert' },
      txPrimary({ icon: 'arrow-clockwise', label: 'Спробувати ще раз', sub: 'розмова збережена', onclick: () => summarize(view, row, { voice, pronTurns }) }), backToTutor()));
    return;
  } finally { clearInterval(tick); }
  return summaryView(view, row, { pronTurns });
}

/** Плитка-дія, яку можна перемалювати (іконка, назва, підпис) — кнопки підсумку змінюють стан після дотику */
function repaintTx(el, icon, label, sub = '') {
  el.querySelector('.tx-sq')?.replaceChildren(ic(icon, { size: 20 }));
  const l = el.querySelector('.tx-l'); if (l) l.textContent = label;
  const s = el.querySelector('.tx-s'); if (s) { s.textContent = sub; s.hidden = !sub; }
}
/** Кнопка «прослухати» у квадратику рядка-плитки */
const sayBtn = (en) => h('button.tx-sq.tu-say', { type: 'button', 'aria-label': `Прослухати: ${en}`, onclick: () => speak(en) }, ic('speaker-high', { size: 18 }));
const fixLine = (m) => h('div.fix-line', h('s.bad', m.wrong), h('span.arrow', { 'aria-label': 'правильно:' }, ' → '), h('b.good', m.right));
const note = (...kids) => h('p.tu-note', ...kids);
/** Markdown-розмітка в підписі плитки (там лише текст): **жирний**, *курсив*, `код` — без зірочок */
const plainMd = (t) => String(t || '').replace(/\*\*|__|[*`~]/g, '').replace(/\s+/g, ' ').trim();

/** Слова, які вчитель позначив вивченими: учень правильно вжив їх у цій і попередніх розмовах */
function usedKnownCard(s) {
  const list = (Array.isArray(s.used_known) ? s.used_known : []).filter(u => u?.id);
  if (!list.length) return null;
  const chip = (u) => {
    const b = h('button.chip', { type: 'button' });
    const paint = () => {
      const c = store.get('cards', u.id);
      const on = !!c && srs.isLearned(c);
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', on ? `${u.en} — вивчено. Повернути до вивчення` : `${u.en} — повернуто до вивчення`);
      b.replaceChildren(ic(on ? 'check-circle' : 'arrow-clockwise', { size: 14, fill: on }), h('b', u.en), u.uk ? h('span.dim', ` · ${u.uk}`) : '');
    };
    b.addEventListener('click', () => {
      const c = store.get('cards', u.id);
      if (!c) return;
      if (srs.isLearned(c)) { srs.relearn(c); toast(`«${u.en}» повернуто до вивчення`); }
      else { srs.markKnown(c, { source: 'usage' }); toast(`«${u.en}» — знову вивчено`); }
      paint();
    });
    paint();
    return b;
  };
  return fold({ icon: 'check-circle', label: `Ви вже вживаєте ці слова · ${list.length}`, sub: `позначено вивченими · дотик — повернути до вивчення` },
    h('div.chips.used-chips', list.map(chip)));
}

export function summaryView(view, row, { pronTurns = null, back = null } = {}) {
  const s = row.summary;
  if ((!s || s.partial) && summaryInFlight(row)) return summarize(view, row, { voice: row.mode === 'voice' });   // уже готується — екран очікування того самого запиту
  if (!s || s.partial) {
    view.replaceChildren(stateScreen({ icon: 'notebook', label: 'Підсумок розмови', title: 'Підсумку ще немає', sub: 'Вчитель розбере розмову: помилки, нові слова, рівень.' },
      txPrimary({ icon: 'sparkle', label: 'Зробити підсумок', onclick: () => summarize(view, row, { voice: row.mode === 'voice' }) }),
      back ? tx({ icon: 'arrow-left', label: back.startsWith('#/session') ? 'До результату заняття' : back.startsWith('#/today') ? 'До плану дня' : 'Назад', href: back, wide: true }) : backToTutor()));
    return;
  }
  const words = (s.new_words || []).filter(w => w?.en);
  const mistakes = s.mistakes || [];
  const turns = (row.messages || []).filter(m => m.role === 'user' && !m.hidden).length;
  // слова, додані автоматично (summary.auto_words): «Прибрати» видаляє лише ці картки
  const autoList = Array.isArray(s.auto_words) ? s.auto_words : [];
  const autoOf = (w) => autoList.find(a => wnorm(a.en) === wnorm(w.en));
  const autoLive = (a) => !!(a && !a.removed && store.get('cards', a.id));
  const addAll = tx({ icon: 'plus', label: ' ', sub: ' ', wide: true, cls: 'sum-addall', onclick: async () => {
    addAll.disabled = true;
    let n = 0;
    for (const w of words) if (!wordKnown(w.en)) { const r = await addWord(w).catch(() => 'error'); if (r === 'created' || r === 'starter') n++; }
    toast(n ? `Додано в картки: ${n}` : 'Ці слова вже є в картках');
    drawWords();
    paintAll();
  } });
  const autoNote = h('div.tx-row.sum-auto');
  const trainBtn = tx({ icon: 'play', label: 'Повторити зараз', sub: 'нові слова — у тренуванні слів', wide: true, href: '#/cards/train', cls: 'sum-train' });
  const paintAll = () => {
    const left = words.filter(w => !wordKnown(w.en)).length;
    const nAuto = autoList.filter(autoLive).length;
    addAll.hidden = !!nAuto && !left;
    addAll.disabled = !left;
    repaintTx(addAll, left ? 'plus' : 'check', left ? (left === words.length ? `Додати всі в картки (${left})` : `Додати решту в картки (${left})`) : 'Усі слова вже в картках');
    autoNote.hidden = !nAuto;
    autoNote.replaceChildren(h('span.tx-sq.tu-accent', ic('sparkle', { size: 18, fill: true })),
      h('div.tx-body', h('span.tx-l.sum-auto-t', `Додано в картки автоматично: ${nAuto}`),
        h('span.tx-s', 'З\'являться серед нових у тренуванні слів. Зайве — «Прибрати».')));
    trainBtn.hidden = !nAuto;
  };
  /** Прибрати автододане слово: м'яке видалення лише картки, створеної автододаванням */
  const removeAuto = (a, w) => {
    const card = store.get('cards', a.id);
    if (card && (card.tags || []).includes('auto')) store.remove('cards', a.id);
    a.removed = true;
    store.put('tutor_chats', row);
    toast(`Прибрано з карток: ${w.en}`);
    drawWords();
    paintAll();
  };
  const wordRow = (w) => {
    const a = autoOf(w);
    const auto = autoLive(a);
    return h('div.tx-row.sum-word' + (auto ? '.is-auto' : ''),
      sayBtn(w.en),
      h('div.tx-body', h('span.tx-l', h('b', { lang: 'en' }, w.en), ' — ', w.uk), w.example ? h('span.tx-s', { lang: 'en' }, w.example) : null),
      auto
        ? h('button.btn.sm.ghost.sum-unadd', { type: 'button', 'aria-label': `Прибрати з карток: ${w.en}`, onclick: () => removeAuto(a, w) }, 'Прибрати')
        : (() => {
          const on = wordKnown(w.en);
          const b = h('button.icon-btn' + (on ? '' : '.soft'), { type: 'button', disabled: on, 'aria-label': on ? `${w.en} — уже в картках` : `Додати в картки: ${w.en}` }, ic(on ? 'check' : 'plus', { size: 18 }));
          b.addEventListener('click', async () => { b.disabled = true; const r = await addWord(w).catch(() => 'error'); toast(r === 'error' ? 'Не вдалося додати слово' : r === 'exists' ? 'Таке слово вже є в картках' : `Додано в картки: ${w.en}`); drawWords(); paintAll(); });
          return b;
        })());
  };
  const SHOW = 6;
  const wordsBox = h('div.tx-rows');
  const wordsMore = words.length > SHOW ? fold({ icon: 'cards', label: `Ще ${words.length - SHOW} ${plural(words.length - SHOW, 'слово', 'слова', 'слів')}` }, h('div.tx-rows.sum-more-w')) : null;
  const drawWords = () => {
    wordsBox.replaceChildren(...words.slice(0, SHOW).map(wordRow));
    wordsMore?.querySelector('.sum-more-w').replaceChildren(...words.slice(SHOW).map(wordRow));
  };
  drawWords();
  paintAll();
  // найчастіший тип помилок розмови → міні-урок на нього
  const byType = {};
  for (const m of mistakes) if (m.type && m.type !== 'other' && S.mistakeTypes[m.type]) byType[m.type] = (byType[m.type] || 0) + 1;
  const topType = Object.keys(byType).sort((a, b) => byType[b] - byType[a])[0];

  const min = Math.round((row.seconds || 0) / 60);
  const lvl = levelLabel(s);
  const kpis = txKpis([
    lvl ? { value: lvl, label: 'рівень у розмові', tone: 'accent' } : { value: turns, label: plural(turns, 'репліка', 'репліки', 'реплік') },
    { value: min || '<1', unit: 'хв', label: 'тривалість', ariaLabel: `Тривалість: ${fmtMin(row.seconds || 0)}` },
    { value: mistakes.length, label: plural(mistakes.length, 'помилка', 'помилки', 'помилок'), tone: mistakes.length ? 'warn' : 'good' },
  ]);
  const mistakeActs = [
    tx({ icon: 'warning-circle', label: 'Мої помилки', sub: 'усі помилки й правила', href: '#/mistakes' }),
    topType ? tx({ icon: 'target', label: 'Міні-урок', sub: S.mistakeTypes[topType] || topType, href: `#/tutor?mode=drill&type=${encodeURIComponent(topType)}` }) : null,
  ].filter(Boolean);
  if (mistakeActs.length === 1) mistakeActs[0].classList.add('wide', 'full');
  const mRow = (m, i) => h('div.tx-row.sum-mistake',
    h('span.tx-no', String(i + 1)),
    h('div.tx-body', fixLine(m),
      m.explanation_uk ? h('span.tx-s', mdInline(m.explanation_uk)) : null,
      h('div.row.wrap.sum-mistake-foot',
        ruleLabel(m.rule) && m.rule !== 'other' ? txPill(ruleLabel(m.rule)) : m.type && S.mistakeTypes[m.type] ? txPill(S.mistakeTypes[m.type]) : null,
        m.self_fixed ? txPill('виправились самі', 'good') : null,
        disagreeBtn(m, row, () => summaryView(view, row, { pronTurns })))));
  const M_SHOW = 5;
  const nextHref = s.next_focus ? `#/tutor?mode=chat&topic=${encodeURIComponent(`Focus recommended after the last session (practise it naturally in conversation): ${s.next_focus}`)}` : null;

  // другорядне — у згорнутих плитках «Детальніше»
  // «Скажи ще раз» — одразу після головного результату: вимовити власні речення з помилками правильно
  const redo = redoItems(row);
  const redoTile = redo.length && row.id ? tx({ icon: 'microphone', label: 'Скажи ще раз', sub: redoSub(redo.length), wide: true, cls: 'tu-redo', href: `#/tutor/redo?chat=${encodeURIComponent(row.id)}` }) : null;
  const more = [assessmentCard(s), practisedCard(s), masteredCard(s), usedKnownCard(s), row.mode === 'voice' ? speechCard(s) : null, pronTurns?.length ? pronCard(pronTurns) : null, phrasesCard(row, s)].filter(Boolean);

  view.replaceChildren(h('div.stack-lg.tutor-summary', { 'data-ai': 'generated' },
    back ? txRow({ icon: 'arrow-left', label: back.startsWith('#/session') ? 'До результату заняття' : back.startsWith('#/today') ? 'До плану дня' : 'Назад', href: back, chevron: false, cls: 'sum-back' }) : null,
    h('div.tu-sumhead', h('span.tx-sq', ic('sparkle', { size: 26, fill: true })),
      h('div.tx-body', h('h1.tu-sumh1', 'Підсумок розмови', ' ', aiBadge()),
        h('span.tx-s', [row.title || '', lvl && turns ? `${turns} ${plural(turns, 'репліка', 'репліки', 'реплік')}` : ''].filter(Boolean).join(' · ')))),
    kpis,
    redoTile,
    nextHref ? txGroup('Наступного разу', txPrimary({ icon: 'arrow-right', label: 'Почати з цього', sub: plainMd(s.next_focus), href: nextHref })) : null,
    mistakes.length ? txGroup(`Помилки · ${mistakes.length}`, [
      txRows(mistakes.slice(0, M_SHOW).map(mRow)),
      mistakes.length > M_SHOW ? fold({ icon: 'warning-circle', label: `Ще ${mistakes.length - M_SHOW} ${plural(mistakes.length - M_SHOW, 'помилка', 'помилки', 'помилок')}` }, txRows(mistakes.slice(M_SHOW).map((m, i) => mRow(m, i + M_SHOW)))) : null,
      txGrid(mistakeActs, 2)])
      : tx({ icon: 'check-circle', tone: 'good', wide: true, label: 'Помилок не помічено', sub: 'Так тримати!' }),
    words.length ? txGroup(`Нові слова · ${words.length}`, [autoNote, wordsBox, wordsMore,
      s.auto_limit && words.some(w => !wordKnown(w.en)) ? note(`Сьогодні вже додано ${AUTO_PER_DAY} слів автоматично — решту можна додати вручну.`) : null,
      trainBtn, addAll]) : null,
    more.length ? txGroup('Детальніше', h('div.pg-folds', more)) : null,
    // головна дія — «Почати з цього» (угорі); без поради на наступний раз — «Нова розмова»
    ...(nextHref ? [txGrid([tx({ icon: 'house', label: 'На головну', href: '#/' }), tx({ icon: 'chat-circle-dots', label: 'Нова розмова', href: '#/tutor' })], 2)]
      : [txPrimary({ icon: 'chat-circle-dots', label: 'Нова розмова', href: '#/tutor' }), tx({ icon: 'house', label: 'На головну', href: '#/', wide: true })]),
    deleteButton(row)));
  // адреса підсумку: «назад» зі «Скажи ще раз» і перезавантаження повертають сюди, а не в нову розмову
  // лише якщо підсумок ще на екрані: запізнілий підсумок (учень уже почав нову розмову) не підміняє адресу нової сторінки
  if (view.isConnected && row.id && store.get('tutor_chats', row.id) && location.hash.startsWith('#/tutor')) {
    const want = `#/tutor?chat=${encodeURIComponent(row.id)}&view=summary${back ? `&back=${encodeURIComponent(back)}` : ''}`;
    if (location.hash !== want) { try { history.replaceState(history.state, '', want); } catch { /* */ } }
  }
}

/** «Що ви практикували»: короткий підсумок, вжиті слова з карток, фокус заняття */
function practisedCard(s) {
  if (!s.summary && !s.practised_words?.length) return null;
  return fold({ icon: 'notebook', label: 'Що ви практикували', sub: s.practised_words?.length ? `${s.practised_words.length} ${plural(s.practised_words.length, 'слово', 'слова', 'слів')} з карток у розмові` : 'короткий підсумок' },
    s.summary ? h('div.tu-md', md(s.summary)) : null,
    s.practised_words?.length ? h('div.chips', s.practised_words.map(w => h('span.tag.good', { lang: 'en' }, w))) : null,
    s.focus_review ? h('div.small', h('b', 'Фокус заняття: '), mdInline(s.focus_review)) : null);
}

/** «Фрази з розмови»: виправлені фрагменти (≥ 2 слів) і нові вирази — у фразник */
function phrasesCard(row, s) {
  const words2 = (t) => String(t || '').trim().split(/\s+/).filter(w => /[a-z]/i.test(w)).length >= 2;
  const seen = new Set();
  const items = [
    ...(s.mistakes || []).filter(m => words2(m.right)).map(m => ({ en: String(m.right).trim(), uk: '', from: 'fix' })),
    ...(s.new_words || []).filter(w => w?.en && words2(w.en)).map(w => ({ en: String(w.en).trim(), uk: String(w.uk || '').trim(), from: 'word' })),
  ].filter(x => { const k = x.en.toLowerCase().replace(/\s+/g, ' ').replace(/[.!?]+$/, ''); return !seen.has(k) && seen.add(k); }).slice(0, 12);
  if (!items.length) return null;
  const scen = row.scenario ? row.title : '';
  const sit = guessSituation([row.meta?.mission?.title, row.meta?.mission?.situation, scen, row.meta?.topicLabel, row.meta?.topic, row.title].filter(Boolean).join(' '));
  const all = tx({ icon: 'plus', label: ' ', wide: true, cls: 'sum-phall', onclick: async () => {
    paintAll(true);
    const r = await savePhrases(items.filter(x => !hasPhrase(x.en)), { situation: sit, source: 'summary' }).catch(() => null);
    phraseSaved(r, sit);
    list.replaceChildren(...items.map(pick));
    paintAll();
  } });
  const paintAll = (busy = false) => {
    const left = items.filter(x => !hasPhrase(x.en)).length;
    all.disabled = busy || !left;
    repaintTx(all, busy ? 'hourglass' : left ? 'plus' : 'check', busy ? 'Зберігаю…' : left ? `Зберегти всі${left < items.length ? ' решту' : ''} (${left})` : 'Усі фрази у фразнику');
  };
  const pick = (x) => {
    const on = hasPhrase(x.en);
    const b = h('button.icon-btn' + (on ? '' : '.soft'), { type: 'button', disabled: on, 'aria-label': on ? `${x.en} — уже у фразнику` : `У фразник: ${x.en}` }, ic(on ? 'check' : 'plus', { size: 18 }));
    b.addEventListener('click', async () => {
      b.disabled = true;
      const r = await savePhrases([x], { situation: sit, source: 'summary' }).catch(() => null);
      phraseSaved(r, sit);
      el.replaceWith(pick(x));
      paintAll();
    });
    const el = h('div.tx-row.ph-pick', sayBtn(x.en),
      h('div.tx-body', h('span.tx-l', { lang: 'en' }, x.en), x.uk ? h('span.tx-s', x.uk) : x.from === 'fix' ? h('span.tx-s', 'виправлений варіант') : null), b);
    return el;
  };
  const list = h('div.tx-rows', items.map(pick));
  paintAll();
  return fold({ icon: 'chat-centered-text', label: `Фрази з розмови · ${items.length}`, sub: `у фразник · ${phraseSit(sit).uk}` }, list, all);
}

/** «Засвоєно»: помилки, які учень цього разу вжив правильно — закрито одразу (2026-11-23) */
function masteredCard(s) {
  const items = (Array.isArray(s.mastered) ? s.mastered : []).map(id => store.get('mistakes', String(id))).filter(m => m && !m.deleted);
  if (!items.length) return null;
  return fold({ icon: 'seal-check', label: `Засвоєно · ${items.length}`, sub: 'раніше помилка — цього разу правильно, закрито' }, [
    txRows(items.map(m => {
      const n = Math.min(3, m.streak || 0);
      return h('div.tx-row.sum-mastered-row', h('span.tx-sq.tu-good', ic('check-circle', { size: 18 })),
        h('div.tx-body', fixLine(m)),
        m.resolved ? txPill('закрито', 'good') : h('span.tu-dots', { role: 'img', 'aria-label': `Правильно поспіль: ${n} з 3` }, txDots(n)));
    }))]);
}

/** Метрики мовлення голосової сесії + порада з плавності */
function speechCard(s) {
  const sp = s.speech && typeof s.speech === 'object' ? s.speech : null;
  // метрики можуть бути неповними (стара версія, «рація») — показуємо лише виміряні числа
  const num = (v) => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) && n >= 0 ? n : null; };
  const words = num(sp?.words), wpm = num(sp?.wpm), avg = num(sp?.avg_len), rep = num(sp?.repeats), uniq = num(sp?.unique_ratio), turns = num(sp?.turns), fillers = num(sp?.fillers);
  const tip = String(s.fluency_tip_uk || '').trim();
  if (!words && !tip) return null;
  const stats = words ? [
    wpm > 0 ? { value: String(Math.round(wpm)), label: 'темп, слів/хв' } : null,
    avg != null ? { value: String(Math.round(avg * 10) / 10), label: 'середня репліка, слів' } : null,
    rep != null ? { value: String(rep), label: 'повтори («I I»)', tone: rep > 5 ? 'warn' : '' } : null,
    uniq != null ? { value: `${Math.round(Math.min(1, uniq) * 100)}%`, label: 'різноманітність словника' } : null,
  ].filter(Boolean) : [];
  const told = words ? `${words} ${plural(words, 'слово', 'слова', 'слів')}${turns ? ` за ${turns} ${plural(turns, 'репліку', 'репліки', 'реплік')}` : ''}${fillers ? ` · «е-е»: ${fillers}` : ''}. ` : '';
  return fold({ icon: 'waveform', label: 'Як ви говорили', sub: words ? `${wpm > 0 ? `${Math.round(wpm)} слів/хв · ` : ''}${words} ${plural(words, 'слово', 'слова', 'слів')}` : 'порада з плавності' }, [
    stats.length ? txKpis(stats, 2) : null,
    words ? note(`${told}Типово для тих, хто вчить мову, — 60–110 слів/хв.`) : null,
    tip ? h('div.tx-row.sum-tip', h('span.tx-sq.tu-accent', ic('lightbulb', { size: 18 })), h('div.tx-body', h('span.tx-l', 'Порада з плавності'), h('span.tx-s', mdInline(tip)))) : null]);
}

/** Вимова у вашій розмові: AI-оцінка кількох реплік (кожна — 1 запит AI, тому за кнопкою) */
function pronCard(turns) {
  let player = null;
  const play = (t) => {
    // власний запис репліки: WAV у пам'яті → тимчасове посилання (звільняється після відтворення)
    let url;
    try {
      const bin = atob(t.audio), u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      url = URL.createObjectURL(new Blob([u8], { type: 'audio/wav' }));
    } catch { return; }
    stopSpeech();
    try { player?.pause(); } catch { /* */ }
    const a = player = new Audio(url);
    const free = () => URL.revokeObjectURL(url);
    a.addEventListener('ended', free, { once: true }); a.addEventListener('error', free, { once: true }); a.addEventListener('pause', free, { once: true });
    a.play().catch(free);
  };
  const rows = turns.map(t => {
    const out = h('div', { 'aria-live': 'polite' });
    const el = h('div.tu-panel.pron-turn',
      h('div.tu-mhead', h('button.tx-sq.tu-say', { type: 'button', 'aria-label': 'Прослухати свій запис', onclick: () => play(t) }, ic('play', { size: 18 })),
        h('div.grow.small', { lang: 'en' }, `«${t.text}»`)),
      out);
    return { t, out, el };
  });
  const btn = tx({ icon: 'waveform', wide: true, label: `Перевірити вимову (${turns.length} ${plural(turns.length, 'репліка', 'репліки', 'реплік')})`, sub: 'по одному запиту AI на репліку', onclick: async () => {
    if (!user()) { toast(S.err.needLogin); return; }
    btn.disabled = true;
    repaintTx(btn, 'hourglass', 'Оцінюю вимову…');
    let renderAssessment = null;
    try { ({ renderAssessment } = await import('./pronunciation.js')); } catch { /* компактний запасний вигляд нижче */ }
    let failed = 0;
    for (const r of rows) {
      if (r.done) continue;
      r.out.replaceChildren(h('div.xs.dim', 'Оцінюю…'));
      try {
        const res = await pron('assess', { text: r.t.text, audio: r.t.audio, mime: 'audio/wav', accent: store.settings().accent === 'US' ? 'US' : 'UK' });
        r.done = true;
        r.out.replaceChildren(renderAssessment ? renderAssessment(res, { compact: true }) : h('div.small', h('b', `${res.score}/100`),
          (res.words || []).filter(w => w.status !== 'ok').length ? ` · слова: ${(res.words || []).filter(w => w.status !== 'ok').map(w => w.word).join(', ')}` : ''));
      } catch (e) {
        failed++;
        r.out.replaceChildren(h('div.xs', { style: { color: 'var(--bad)' } }, aiErrorText(e) || 'Не вдалося оцінити вимову.'));
        if (e?.code === 'quota' || e?.code === 'need_login' || e?.code === 'offline') break;
      }
    }
    if (failed) { btn.disabled = false; repaintTx(btn, 'arrow-clockwise', 'Спробувати ще раз'); }
    else btn.replaceWith(tx({ icon: 'waveform', wide: true, label: 'Тренувати вимову', sub: 'звуки й фрази', href: '#/pronunciation' }));
  } });
  return fold({ icon: 'microphone', label: 'Вимова у вашій розмові', sub: `${turns.length} ${plural(turns.length, 'репліка', 'репліки', 'реплік')} · AI оцінить кожне слово` }, [
    h('div.tx-rows.sum-pron', rows.map(r => r.el)), btn]);
}

/** «Не згоден»: вчитель більше так не виправлятиме, помилка зникає зі статистики */
function disagreeBtn(f, row, onDone) {
  return h('button.btn.sm.ghost.disagree', { type: 'button', title: 'Вчитель помилився — більше так не виправлятиме', onclick: () => {
    disputeFix(f, row);
    toast('Зрозумів: це виправлення більше не з\'явиться');
    onDone?.();
  } }, ic('x-circle', { size: 14 }), 'Не згоден');
}

const CRIT_UK = { range: 'Словник і граматика', accuracy: 'Точність', fluency: 'Плавність', interaction: 'Взаємодія', coherence: 'Зв\'язність' };
const SUB_UK = { low: 'нижня межа', mid: 'середина рівня', high: 'верхня межа' };
const CONF_UK = { low: 'приблизна оцінка', medium: 'досить упевнено', high: 'упевнено' };
const CEFR = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1'];
/** Рівень розмови лише з A0–C1 (A0 = Pre-A1; зіпсований level_signal — true, «b1+», порожньо — не показується) */
function levelOf(v) {
  const l = typeof v === 'string' ? v.trim().toUpperCase().replace(/\+$/, '').replace(/^PRE-?A1$/, 'A0') : '';
  return CEFR.includes(l) ? l : null;
}
function levelLabel(s) {
  const lvl = levelOf(s.level_signal);
  if (!lvl) return null;
  const a = s.level_assessment;
  return a && a.sublevel === 'high' ? `${lvLabel(lvl)}+` : lvLabel(lvl);
}
/** Чому саме такий рівень: критерії CEFR з прикладами з розмови */
function assessmentCard(s) {
  const a = s.level_assessment;
  if (!levelLabel(s) || !a || typeof a !== 'object') return null;
  const criteria = (Array.isArray(a.criteria) ? a.criteria : []).filter(c => c && (CRIT_UK[c.name] || c.name));
  const reasons = (Array.isArray(a.reasons_uk) ? a.reasons_uk : []).filter(r => typeof r === 'string' && r.trim());
  // загальний рівень за останніми розмовами (зважено за обсягом мовлення й упевненістю) — стабільніший за одну розмову
  const rolling = h('div.tx-row.rolling-level', { hidden: true });
  import('../analysis.js').then(({ conversationLevel }) => {
    const r = conversationLevel();
    if (!r || r.sessions < 2 || !rolling.isConnected) return;
    rolling.hidden = false;
    rolling.replaceChildren(h('span.tx-no.tu-lvl', `${lvLabel(r.level)}${r.sublevel === 'high' ? '+' : ''}`),
      h('div.tx-body', h('span.tx-l', 'Ваш рівень у розмовах'), h('span.tx-s', `за останніми ${r.sessions} ${plural(r.sessions, 'розмовою', 'розмовами', 'розмовами')} · ${SUB_UK[r.sublevel]}, ${CONF_UK[r.confidence]}`)));
  }).catch(() => {});
  return fold({ icon: 'target', label: `Оцінка рівня · ${levelLabel(s)}`, sub: [SUB_UK[a.sublevel], CONF_UK[a.confidence]].filter(Boolean).join(' · ') }, [
    h('div.tu-panel.stack.tu-assess',
      h('div.tu-mhead', h('span.tx-no.tu-lvl', levelLabel(s)),
        h('div.tx-body', h('span.tx-l', 'Ця розмова'), h('span.tx-s', `${SUB_UK[a.sublevel] || ''}${a.enough_data ? '' : ' · замало мовлення для точної оцінки — поговоріть довше'}`)),
        CONF_UK[a.confidence] ? txPill(CONF_UK[a.confidence], a.confidence === 'low' ? 'warn' : '') : null),
      criteria.length ? h('div.tu-crit', criteria.map(c => h('div.tu-crit-row',
        h('span.tx-no', levelOf(c.level) || '—'),
        h('div.tx-body', h('span.tx-l', CRIT_UK[c.name] || c.name), c.note_uk ? h('span.tx-s', mdInline(c.note_uk)) : null)))) : null,
      reasons.length ? h('div.stack', { style: { gap: '4px' } }, h('div.tx-label', 'Чому так'), h('ul.small.tu-ul', reasons.map(r => h('li', mdInline(r))))) : null,
      typeof a.to_next_uk === 'string' && a.to_next_uk ? h('div.small', h('b', 'До наступного рівня: '), mdInline(a.to_next_uk)) : null),
    rolling]);
}

/** «Видалити розмову» — на екранах підсумку й перевірки тексту */
function deleteButton(row) {
  return txRow({ icon: 'trash', label: 'Видалити розмову', sub: 'разом з її часом і помилками', cls: 'tu-del', chevron: false, onclick: async () => {
    if (!row.id) { go('/tutor', { replace: true }); return; }
    if (!await confirmSheet('Видалити розмову?', 'Разом із нею зі статистики приберуться її час і помилки з підсумку.', 'Видалити', { danger: true })) return;
    deleteChat(row.id);
    toast('Розмову видалено');
    go('/tutor', { replace: true });
  } });
}

// ---------- Перевір мій текст ----------
const KINDS = [
  ['email', 'Лист'], ['teams', 'Месенджер'], ['report', 'Звіт'], ['other', 'Інше'],
];
function checkMode(view, q) {
  let draft = '';
  try { draft = sessionStorage.getItem('me:draft') || ''; sessionStorage.removeItem('me:draft'); } catch { /* приватний режим */ }
  let kind = q.kind || 'email';
  const ta = h('textarea.input.tu-checkta', { rows: 8, placeholder: 'Вставте лист або текст англійською…', 'aria-label': 'Текст', value: draft });
  const btn = txPrimary({ icon: 'sparkle', label: 'Перевірити', sub: 'граматика, лексика, тон і структура', onclick: run });
  // 3–4 варіанти — сегменти (без чипів, що переносяться в два рядки)
  const chips = h('div.seg.tu-kind', { role: 'group', 'aria-label': 'Що перевіряємо' }, KINDS.filter(([v]) => v !== 'report' || store.settings().workFocus).map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === kind), onclick: (e) => { kind = v; chips.querySelectorAll('button').forEach(c => c.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); } }, t)));
  view.replaceChildren(h('div.stack',
    h('div.gx-lhead', h('a.icon-btn', { href: '#/tutor', 'aria-label': 'До вчителя' }, ic('arrow-left')),
      h('div.grow', h('div.tx-label.gx-eyebrow', 'Вчитель'), h('h1.gx-lh1', 'Перевір мій текст'))),
    needLoginCard(), chips, ta, btn,
    q.task ? h('p.xs.dim', `Завдання: ${q.task}`) : null));
  const timer = activityTimer('writing');
  async function run() {
    const text = ta.value.trim();
    if (text.length < 10) { toast('Додайте текст — хоча б одне речення'); return; }
    btn.disabled = true; repaintTx(btn, 'hourglass', 'Вчитель читає…', 'до пів хвилини');
    try {
      const res = await tutor('check_text', { text, kind, task: q.task || null });
      // завдання «Письма» (wid) — у summary (синхронізується): «написано» / «готово» на сторінці письма (js/done.js)
      const row = store.put('tutor_chats', { mode: 'check', title: `Перевірка: ${text.slice(0, 40)}…`, messages: [{ role: 'user', text }], summary: q.wid ? { ...res, writing: String(q.wid).slice(0, 80) } : res, seconds: Math.round(timer.seconds()) });
      for (const c of res.corrections || []) addMistake({ wrong: c.wrong, right: c.right, type: c.type, rule: c.rule, explanation_uk: c.explanation_uk, source: 'tutor', ref: row.id });
      timer.poke();
      timer.setRef(row.id);
      timer.stop();
      checkResultView(view, row);
    } catch (e) { toast(aiErrorText(e), { kind: 'bad' }); btn.disabled = false; repaintTx(btn, 'sparkle', 'Перевірити', 'граматика, лексика, тон і структура'); }
  }
  return () => timer.stop();
}

function checkResultView(view, row) {
  const r = row.summary || {};
  const sc = r.scores || {};
  const label = { grammar: 'Граматика', vocabulary: 'Лексика', tone: 'Тон', structure: 'Структура' };
  const fixes = (Array.isArray(r.corrections) ? r.corrections : []).filter(c => c?.wrong || c?.right);
  const nums = Object.keys(label).map(k => Number(sc[k])).filter(Number.isFinite);
  const avg = nums.length ? nums.reduce((x, y) => x + y, 0) / nums.length : null;
  const tone = !fixes.length && (avg == null || avg >= 8) ? 'good' : avg != null && avg < 5 ? 'warn' : 'accent';
  view.replaceChildren(h('div.stack-lg.tu-check',
    txResult({ icon: tone === 'good' ? 'check-circle' : 'pencil-line', tone, label: 'Перевір мій текст', title: 'Результат перевірки',
      sub: fixes.length ? `${fixes.length} ${plural(fixes.length, 'виправлення', 'виправлення', 'виправлень')} — уже в «Моїх помилках»` : 'Виправлень немає — текст написано добре' }),
    txKpis(Object.keys(label).map(k => {
      const v = Number(sc[k]), ok = sc[k] != null && Number.isFinite(v);
      return { value: ok ? v : '—', unit: '/10', label: label[k], tone: ok && v >= 8 ? 'good' : ok && v < 5 ? 'warn' : '' };
    }), 2),
    r.comment_uk ? txGroup('Коментар вчителя', h('div.tu-panel.tu-md', { 'data-ai': 'generated' }, aiBadge(), md(r.comment_uk))) : null,
    fixes.length ? txGroup(`Виправлення · ${fixes.length}`, txRows(fixes.map((c, i) => h('div.tx-row.sum-mistake',
      h('span.tx-no', String(i + 1)),
      h('div.tx-body', fixLine(c), c.explanation_uk ? h('span.tx-s', mdInline(c.explanation_uk)) : null))))) : null,
    r.improved ? txGroup('Покращена версія', [
      h('div.tu-panel.tu-improved', { lang: 'en', 'data-ai': 'generated' }, aiBadge(), ' ', r.improved),
      txRows([txRow({ icon: 'copy', label: 'Копіювати', sub: 'покращений текст — у буфер обміну', chevron: false, onclick: () => { navigator.clipboard?.writeText(r.improved); toast('Скопійовано'); } })])]) : null,
    row.messages?.[0] ? h('details.card.tu-orig', h('summary.small.dim', 'Оригінал'), h('div.small', { style: { whiteSpace: 'pre-wrap', marginTop: '8px' } }, row.messages[0].text)) : null,
    txPrimary({ icon: 'pencil-line', label: 'Перевірити інший текст', href: '#/tutor?mode=check', onclick: (e) => { e.preventDefault(); go('/tutor?mode=check'); } }),
    txRows([txRow({ icon: 'chalkboard-teacher', label: 'До вчителя', href: '#/tutor' }), deleteButton(row)])));
}

