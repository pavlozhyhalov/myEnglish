// Щоденник: щоденний запис про свій день (голосом або текстом) → виправлення, природніша версія, помилки, корисні слова.
// Записи зберігаються в tutor_chats (mode 'diary'): синхронізація, історія і deleteChat (час і помилки) — як у розмов.
// Текст запису й результат лежать у summary (messages сервер чистить через 30 днів, summary — ні).
import { h, ic, emo, fmtMin, aiBadge } from '../ui/dom.js';
import { S, plural } from '../strings.js';
import * as store from '../store.js';
import * as srs from '../srs.js';
import { md } from '../ui/md.js';
import { tutor, aiErrorText } from '../ai.js';
import { user } from '../supa.js';
import { speak, recognize, canRecognize, recordAndTranscribe } from '../speech.js';
import { activityTimer, addMistake, deleteChat, dayKey } from '../stats.js';
import { confirmSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { setTitle } from '../ui/shell.js';
import { go } from '../router.js';
import { myLevel, pickOfDay, lvLabel } from '../level.js';
import { tx, txPrimary, txGroup, txRow, txRows, txKpis, txPill, txLogin, txResult } from '../ui/tiles.js';
import { loc } from '../i18n.js';

const DRAFT_KEY = 'me:diary:draft';
/** Орієнтовна довжина запису (слів) — так само в _shared/prompts.ts (DIARY_WORDS) */
const WORDS = { A0: [5, 25], A1: [20, 50], A2: [40, 80], B1: [70, 130], B2: [110, 180], C1: [150, 250] };

/** Питання дня: загальні життєві теми, мова — за рівнем. Персоналізує відповідь лише сервер (профіль). */
export const PROMPTS = {
  // A0 (Pre-A1): 2–3 найпростіші речення за зразком «I am… / I like… / I have…»
  A0: [
    'What is your name? Where are you from?', 'What do you like? (I like…)', 'What is in your bag? (I have…)', 'What colour is your phone?',
    'Who is in your family? (I have a…)', 'What do you eat for breakfast?', 'How are you today? (I am…)', 'What is your favourite food?',
    'What can you see in your room?', 'What day is it today?', 'What do you drink in the morning?', 'Where do you live? (I live in…)',
  ],
  A1: [
    'What did you do today?', 'What did you eat today?', 'Where are you now? What can you see?', 'Who did you talk to today?',
    'What is the weather like today?', 'What do you usually do in the evening?', 'What is your favourite day of the week? Why?',
    'Describe your room.', 'What did you buy this week?', 'What do you like doing at the weekend?', 'Tell me about a friend.',
    'What time did you get up today? What did you do next?',
  ],
  A2: [
    'What was the best part of your day?', 'What did you do last weekend?', 'Describe your morning routine.', 'What are your plans for tomorrow?',
    'Tell me about a meal you enjoyed recently.', 'What did you do yesterday evening?', 'Describe a place in your town you like.',
    'What was the last film or series you watched? Did you like it?', 'Did anything make you laugh today?', 'What are you going to do this weekend?',
    'Tell me about a person you saw today.', 'What did you learn today?',
  ],
  B1: [
    'What was the most interesting thing that happened to you today?', 'Has anything surprised you this week? What happened?',
    'What is something you are looking forward to, and why?', 'Describe a small problem you had today and how you dealt with it.',
    'If you could change one thing about today, what would it be?', 'What have you been reading, watching or listening to lately?',
    'Tell me about a conversation you had recently.', 'What made you feel good today?', 'What is a habit you would like to start or stop?',
    'Describe your perfect day off.', 'Have you tried anything new recently? How was it?', 'What did you spend most of your time on today?',
  ],
  B2: [
    'What is something you changed your mind about recently, and what made you reconsider?', 'Describe a moment today when you felt really focused or completely distracted.',
    'What would you tell your younger self about a situation you faced this week?', 'What is a piece of news that caught your attention lately, and how do you feel about it?',
    'Which of your everyday habits would you like to get rid of, and what stops you?', 'Describe someone who has influenced the way you think, and how.',
    'If you had an extra hour every day, how would you spend it and why?', 'What has been the biggest challenge of your week so far?',
    'Tell me about a decision you made recently. Are you happy with it?', 'What is something people often get wrong about where you live?',
    'Describe a place that means a lot to you.', 'What did today teach you about yourself?',
  ],
  C1: [
    'Reflect on a recent experience that challenged one of your assumptions.', 'What does a genuinely well-spent day look like to you, and how close was today?',
    'Describe a conversation that stayed with you, and explain why it struck a chord.', 'Which trend in everyday life do you find hard to get used to, and why?',
    'Write about a small, ordinary moment today that you might otherwise forget.', 'How has the way you spend your free time changed over the past few years?',
    'What is a skill you are quietly proud of, and how did you develop it?', 'Weigh up a choice you are facing at the moment: what are the trade-offs?',
    'Describe the mood of your day as if it were the weather.', 'What would you like to be remembered for by the people around you?',
    'Is there anything you have been putting off lately? What lies behind it?', 'What have you noticed about yourself this week?',
  ],
};

const entries = () => store.all('tutor_chats').filter(c => c.mode === 'diary').sort((a, b) => b.created_at.localeCompare(a.created_at));
const wordCount = (t) => (t.trim() ? t.trim().split(/\s+/).length : 0);
const fmtDate = (iso, opts = { day: 'numeric', month: 'long' }) => new Date(iso).toLocaleDateString(loc(), opts);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export default function diary(view, r) {
  if (r.parts[0]) return entryView(view, r.parts[0]);
  return editor(view);
}

// ---------- Новий запис ----------
function editor(view) {
  const lvl = myLevel();
  const list = PROMPTS[lvl] || PROMPTS.B1;
  const base = list.indexOf(pickOfDay(list, 'diary'));
  let shift = 0;
  const question = () => list[(base + shift) % list.length];
  const [lo, hi] = WORDS[lvl] || WORDS.B1;
  const timer = activityTimer('diary');
  let saved = '';
  try { saved = localStorage.getItem(DRAFT_KEY) || ''; } catch { /* */ }

  const qText = h('div.dy-qt', { lang: 'en' }, question());
  const qBtns = h('div.dy-qacts',
    h('button.icon-btn.soft', { type: 'button', 'aria-label': 'Прослухати питання', onclick: () => speak(question()) }, ic('speaker-high', { size: 18 })),
    h('button.icon-btn.soft', { type: 'button', 'aria-label': 'Інше питання', onclick: () => { shift = (shift + 1) % list.length; qText.textContent = question(); } }, ic('arrow-clockwise', { size: 18 })));
  const ta = h('textarea.pp-ta', { rows: 7, placeholder: 'Today I…', 'aria-label': 'Ваш запис англійською', value: saved, spellcheck: 'true', lang: 'en', maxlength: 6000 });
  const info = h('span.pp-wc.grow');
  const clock = h('span.pp-wc.num', { 'aria-hidden': 'true' });
  const status = h('div.small.dim.dy-status', { role: 'status', 'aria-live': 'polite' });
  const upd = () => {
    const n = wordCount(ta.value);
    info.textContent = `${n} з ${lo}–${hi} слів`;
    info.title = `Для ${lvLabel(lvl)} — приблизно ${lo}–${hi} слів`;
    try { localStorage.setItem(DRAFT_KEY, ta.value); } catch { /* */ }
  };
  ta.addEventListener('input', upd); upd();
  const tick = setInterval(() => { clock.textContent = mmss(timer.seconds()); }, 1000);
  clock.textContent = mmss(0);

  // ---- диктування: Web Speech API фразами, поки не зупините; інакше — запис і транскрипція на сервері ----
  let rec = null;   // { stop(), done }
  const micBtn = h('button.btn.sm.soft', { type: 'button', 'aria-pressed': 'false', onclick: () => (rec ? rec.stop() : dictate()) }, ic('microphone'), 'Надиктувати');
  const setMic = (on) => {
    micBtn.setAttribute('aria-pressed', String(on));
    micBtn.replaceChildren(ic(on ? 'stop-circle' : 'microphone'), on ? 'Зупинити' : 'Надиктувати');
    micBtn.classList.toggle('danger', on); micBtn.classList.toggle('soft', !on);
  };
  const append = (t) => {
    t = (t || '').trim();
    if (!t) return;
    const sep = ta.value && !/\s$/.test(ta.value) ? ' ' : '';
    ta.value += sep + t.charAt(0).toUpperCase() + t.slice(1);
    ta.dispatchEvent(new Event('input'));
  };
  async function dictate() {
    timer.poke();
    const ctrl = new AbortController();
    let active = true;
    let finish;
    rec = { stop() { active = false; ctrl.abort(); }, done: new Promise(r => { finish = r; }) };
    setMic(true);
    try {
      if (canRecognize()) {
        status.textContent = 'Слухаю… Говоріть англійською, паузи не страшні.';
        while (active) {
          const res = await recognize({ signal: ctrl.signal, onInterim: (t) => { status.textContent = t ? `… ${t}` : 'Слухаю…'; } });
          if (res.text) { const t = res.text.trim(); append(/[.?!]$/.test(t) ? t : t + '.'); }
          // кілька порожніх фраз поспіль (тиша) — не крутимося безкінечно
          if (!res.text) { if ((rec.empty = (rec.empty || 0) + 1) >= 3) break; } else rec.empty = 0;
        }
      } else if (user() && typeof MediaRecorder !== 'undefined') {
        status.textContent = 'Запис іде (до 3 хвилин). Торкніться «Зупинити», коли закінчите.';
        const res = await recordAndTranscribe({ maxMs: 180000, signal: ctrl.signal });
        status.textContent = 'Розпізнаю…';
        append(res.text);
      } else {
        toast(user() ? S.err.speechUnsupported : 'Цей браузер не розпізнає мовлення. Запис голосом працює після входу.');
      }
    } catch (e) {
      toast(e?.code === 'mic' || e?.name === 'NotAllowedError' ? S.err.mic : e?.name === 'NotFoundError' ? S.err.micMissing : (aiErrorText(e) || S.err.generic), { kind: 'bad' });
    } finally {
      finish(); rec = null; setMic(false); status.textContent = '';
      ta.focus({ preventScroll: true });
    }
  }

  // ---- перевірка / збереження ----
  let abort = null;
  const checkBtn = txPrimary({ icon: 'sparkle', label: 'Перевірити у вчителя', sub: 'Виправлення, природніша версія і корисні слова', onclick: () => submit(true) });
  const setCheck = (busy) => { checkBtn.querySelector('.tx-sq').replaceChildren(ic(busy ? 'hourglass' : 'sparkle', { size: 20, fill: true })); checkBtn.querySelector('.tx-l').textContent = busy ? 'Вчитель перевіряє…' : 'Перевірити у вчителя'; };
  const saveBtn = h('button.btn.ghost.block', { type: 'button', onclick: () => submit(false) }, 'Зберегти без перевірки');
  async function submit(check) {
    // остання фраза диктування ще розпізнається — дочекатися її, щоб не загубити і не лишити в чернетці вже збережений текст
    if (rec) { const d = rec.done; rec.stop(); await d; if (!view.isConnected) return; }
    const text = ta.value.trim();
    if (wordCount(text) < 3) { toast('Напишіть хоча б кілька речень'); ta.focus(); return; }
    if (check && !user()) { toast(S.err.needLogin); return; }
    let res = null;
    if (check) {
      checkBtn.disabled = saveBtn.disabled = true;
      setCheck(true);
      abort = new AbortController();
      try { res = await tutor('diary', { text, question: question() }, { signal: abort.signal }); }
      catch (e) {
        const msg = aiErrorText(e);
        if (msg) toast(msg, { kind: 'bad' });
        if (!view.isConnected) return;
        checkBtn.disabled = saveBtn.disabled = false;
        setCheck(false);
        return;
      }
    }
    const row = saveEntry({ text, question: question(), res, seconds: Math.round(timer.seconds()) });
    timer.setRef(row.id);
    // вжиті слова (тут і в попередніх розмовах/записах) — «вивчено»
    import('../usage.js').then(m => m.markUsedWords({ onlyChat: row.id })).then(list => {
      if (list?.length) toast(`Вивчено (ви їх уже вживаєте): ${list.slice(0, 4).map(u => u.en).join(', ')}${list.length > 4 ? ` і ще ${list.length - 4}` : ''}`, { ms: 5000 });
    }).catch(e => console.warn('used words', e));
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* */ }
    go(`/diary/${encodeURIComponent(row.id)}`);
  }

  const today = entries().filter(c => dayKey(new Date(c.created_at)) === dayKey());
  view.replaceChildren(h('div.stack-lg.dy',
    today.length ? txRow({ icon: 'check-circle', on: true, label: 'Сьогоднішній запис уже є', sub: 'Відкрити розбір — або напишіть ще один нижче', href: `#/diary/${encodeURIComponent(today[0].id)}` }) : '',
    txGroup(`Питання дня · рівень ${lvLabel(lvl)}`, h('section.pp-compose.dy-compose',
      h('div.dy-q', qText, qBtns),
      ta,
      h('div.pp-compose-foot', micBtn, info, h('span.sr-only', 'Час запису'), clock),
      status)),
    // без входу — одна плитка «Увійти» замість перевірки; зберегти можна й так
    user() ? checkBtn : txLogin('Перевірка вчителем — після входу', 'Запис можна зберегти й перевірити пізніше'),
    saveBtn,
    historyBox()));
  return () => { clearInterval(tick); rec?.stop(); abort?.abort(); timer.stop(); };
}

/** Зберегти запис (з результатом перевірки або без) і додати помилки в «Мої помилки» */
function saveEntry({ text, question, res, seconds }) {
  const row = store.put('tutor_chats', {
    mode: 'diary', scenario: null, title: `Щоденник · ${fmtDate(new Date().toISOString())}`,
    messages: [{ role: 'user', text }], seconds: seconds || 0,
    summary: { kind: 'diary', question, entry: text, checked: !!res, ...(res || {}) },
  });
  if (res) applyMistakes(row);
  return row;
}
function applyMistakes(row) {
  for (const m of row.summary?.mistakes || []) addMistake({ ...m, source: 'diary', ref: row.id });
}

// ---------- Історія ----------
function historyBox() {
  const box = h('section.tx-group');
  let open = false;
  const draw = () => {
    const list = entries();
    box.hidden = !list.length;   // порожня історія — без групи й пояснення
    if (!list.length) { box.replaceChildren(); return; }
    const weekAgo = Date.now() - 7 * 864e5;
    const week = list.filter(c => Date.parse(c.created_at) >= weekAgo).length;
    box.replaceChildren(
      h('div.tx-label-row', h('h2.tx-label', `Мої записи · ${list.length}`), h('span.xs.dim', `за 7 днів: ${week}`)),
      txRows([...list.slice(0, open ? 60 : 6).map(c => {
        const s = c.summary || {};
        const text = s.entry || c.messages?.[0]?.text || '';
        const n = (s.mistakes || []).length;
        const state = s.checked ? (n ? `${n} ${plural(n, 'виправлення', 'виправлення', 'виправлень')}` : 'без помилок') : 'не перевірено';
        return h('div.tx-row.pp-hrow',
          h('a.pp-hlink', { href: `#/diary/${encodeURIComponent(c.id)}` },
            h('span.tx-sq', ic(s.checked ? (n ? 'pencil-line' : 'check-circle') : 'notebook', { size: 18 })),
            h('span.tx-body',
              h('span.tx-l', fmtDate(c.created_at, { weekday: 'short', day: 'numeric', month: 'short' })),
              h('span.tx-s.dy-peek', text.slice(0, 120)),
              h('span.tx-s', `${state} · ${fmtMin(c.seconds || 0)}`))),
          h('button.icon-btn', { type: 'button', 'aria-label': `Видалити запис за ${fmtDate(c.created_at)}`, onclick: async () => { if (await removeEntry(c.id)) draw(); } }, ic('trash', { size: 20 })));
      }), !open && list.length > 6 ? txRow({ icon: 'caret-down', label: `Показати всі · ${list.length}`, chevron: false, cls: 'tx-showall', onclick: () => { open = true; draw(); } }) : null]));
  };
  draw();
  return box;
}
async function removeEntry(id) {
  const ok = await confirmSheet('Видалити запис?', 'Разом із записом зі статистики приберуться його час і помилки з розбору. Слова, які ви додали в картки, залишаться.', 'Видалити', { danger: true });
  if (!ok) return false;
  deleteChat(id);
  toast('Запис видалено');
  return true;
}

// ---------- Розбір запису ----------
function entryView(view, id) {
  const row = store.get('tutor_chats', id);
  if (!row || row.mode !== 'diary') {
    view.replaceChildren(h('div.empty', emo('magnifier', 'xl'), h('p', 'Запис не знайдено'), h('a.btn.soft', { href: '#/diary' }, 'До щоденника')));
    return;
  }
  setTitle(S.nav.diary);   // дата запису — один раз, у шапці сторінки нижче
  const timer = activityTimer('diary');
  timer.setRef(row.id);
  let abort = null;
  const draw = () => {
    const s = row.summary || {};
    const text = s.entry || row.messages?.[0]?.text || '';
    const nMis = (s.mistakes || []).length;
    const blocks = [
      h('div.gx-lhead', h('a.icon-btn', { href: '#/diary', 'aria-label': 'До щоденника' }, ic('arrow-left')),
        h('div.grow', h('div.tx-label.gx-eyebrow', s.checked ? 'Запис із розбором' : 'Запис щоденника'), h('h2.gx-lh1', fmtDate(row.created_at, { weekday: 'long', day: 'numeric', month: 'long' }))),
        h('button.icon-btn', { type: 'button', 'aria-label': 'Видалити запис', onclick: async () => { if (await removeEntry(row.id)) go('/diary', { replace: true }); } }, ic('trash'))),
      s.question ? txGroup('Питання дня', h('section.gx-card.dy-qcard', { lang: 'en' }, s.question)) : '',
    ];
    if (!s.checked) {
      const btn = txPrimary({ icon: 'sparkle', label: 'Перевірити у вчителя', sub: 'Виправлення, природніша версія і корисні слова', onclick: check });
      const setBtn = (busy) => { btn.disabled = busy; btn.querySelector('.tx-sq').replaceChildren(ic(busy ? 'hourglass' : 'sparkle', { size: 20, fill: true })); btn.querySelector('.tx-l').textContent = busy ? 'Вчитель перевіряє…' : 'Перевірити у вчителя'; };
      async function check() {
        if (!user()) { toast(S.err.needLogin); return; }
        setBtn(true);
        abort = new AbortController();
        try {
          const res = await tutor('diary', { text, question: s.question || '' }, { signal: abort.signal });
          row.summary = { ...s, ...res, checked: true };
          store.put('tutor_chats', row);
          applyMistakes(row);
          if (view.isConnected) draw();
        } catch (e) {
          const msg = aiErrorText(e); if (msg) toast(msg, { kind: 'bad' });
          setBtn(false);
        }
      }
      blocks.push(txGroup(`Ваш запис · ${wordCount(text)} ${plural(wordCount(text), 'слово', 'слова', 'слів')}`, h('section.gx-card.dy-text', { lang: 'en' }, text)), btn);
      view.replaceChildren(h('div.stack-lg.dy', blocks));
      return;
    }
    const nW = (s.words || []).length;
    blocks.push(h('section.tx-group',
      txResult({ icon: nMis ? 'pencil-line' : 'check-circle', tone: nMis ? 'warn' : 'good', label: 'Розбір запису',
        title: nMis ? `${nMis} ${plural(nMis, 'виправлення', 'виправлення', 'виправлень')} — розбір нижче` : 'Без помилок — чудово!' }),
      txKpis([
        { value: wordCount(text), label: plural(wordCount(text), 'слово', 'слова', 'слів') },
        { value: nMis, label: plural(nMis, 'помилка', 'помилки', 'помилок'), tone: nMis ? 'warn' : 'good' },
        { value: fmtMin(row.seconds || 0), label: 'на запис' },
      ])));
    if (s.feedback_uk) blocks.push(txGroup('Відгук вчителя', h('section.gx-card.dy-fb', { 'data-ai': 'generated' }, aiBadge(), md(s.feedback_uk))));
    blocks.push(correctionCard(text, s.corrected || text, nMis));
    if (s.natural) blocks.push(txGroup('Як написав би носій мови', h('section.gx-card.dy-nat',
      h('div.grow.dy-pre', { lang: 'en' }, s.natural),
      h('button.icon-btn.soft', { type: 'button', 'aria-label': 'Прослухати', onclick: () => speak(s.natural) }, ic('speaker-high', { size: 20 })))));
    if (nMis) blocks.push(txGroup(`Помилки · ${nMis}`, [
      txRows(s.mistakes.map(m => h('div.tx-row.dy-mis',
        h('span.tx-sq', ic('warning-circle', { size: 18 })),
        h('span.tx-body',
          h('span.tx-l', { lang: 'en' }, h('s.bad', m.wrong), ' → ', h('b.good', m.right)),
          m.explanation_uk ? h('span.tx-s', m.explanation_uk) : null,
          h('span.tx-s', S.mistakeTypes[m.type] || m.type))))),
      tx({ icon: 'target', wide: true, label: 'Мої помилки', sub: 'Помилки вже там — їх можна потренувати', href: '#/mistakes' })], null));
    if (nW) blocks.push(wordsCard(s.words));
    blocks.push(txPrimary({ icon: 'notebook', label: 'До щоденника', sub: 'Новий запис і всі попередні', href: '#/diary' }));
    view.replaceChildren(h('div.stack-lg.dy', blocks));
  };
  draw();
  return () => { abort?.abort(); timer.stop(); };
}

/** Виправлення у вигляді різниці по словах: закреслене — ваше, виділене — виправлене */
function correctionCard(orig, fixed, n) {
  const box = h('div.dy-diff', { lang: 'en' });
  let mode = 'diff';
  const seg = h('div.seg', { role: 'group', 'aria-label': 'Показ тексту' });
  const drawSeg = () => seg.replaceChildren(...[['diff', 'Виправлення'], ['orig', 'Ваш текст'], ['fixed', 'Чистовик']].map(([v, t]) =>
    h('button', { type: 'button', 'aria-pressed': String(mode === v), onclick: () => { mode = v; drawSeg(); drawBox(); } }, t)));
  const drawBox = () => {
    if (mode === 'orig') return box.replaceChildren(h('span.dy-pre', orig));
    if (mode === 'fixed') return box.replaceChildren(h('span.dy-pre', fixed));
    box.replaceChildren(...diffNodes(orig, fixed));
  };
  drawSeg(); drawBox();
  return txGroup(n ? 'Виправлений текст' : 'Ваш текст', [
    seg,
    h('section.gx-card.stack', box, n ? h('div.dy-legend', h('span', h('del', 'було')), h('span', h('ins', 'стало'))) : null)]);
}

/** Різниця по словах (LCS). Повертає [{t, op: '=', '-', '+'}]. Для дуже довгих текстів — лише заміна цілком. */
export function wordDiff(a, b) {
  const A = String(a || '').split(/\s+/).filter(Boolean), B = String(b || '').split(/\s+/).filter(Boolean);
  if (A.length * B.length > 2000000) return [...A.map(t => ({ t, op: '-' })), ...B.map(t => ({ t, op: '+' }))];
  const n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { out.push({ t: A[i], op: '=' }); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) out.push({ t: A[i++], op: '-' });
    else out.push({ t: B[j++], op: '+' });
  }
  while (i < n) out.push({ t: A[i++], op: '-' });
  while (j < m) out.push({ t: B[j++], op: '+' });
  // спершу всі видалення, потім вставки в межах одного блоку змін — так читається як «було → стало»
  const res = [];
  for (let k = 0; k < out.length;) {
    if (out[k].op === '=') { res.push(out[k++]); continue; }
    const del = [], ins = [];
    while (k < out.length && out[k].op !== '=') (out[k].op === '-' ? del : ins).push(out[k++]);
    if (del.length) res.push({ t: del.map(x => x.t).join(' '), op: '-' });
    if (ins.length) res.push({ t: ins.map(x => x.t).join(' '), op: '+' });
  }
  return res;
}
function diffNodes(a, b) {
  const nodes = [];
  for (const d of wordDiff(a, b)) {
    if (nodes.length) nodes.push(' ');
    if (d.op === '=') nodes.push(d.t);
    else if (d.op === '-') nodes.push(h('del', { 'aria-label': `було: ${d.t}` }, d.t));
    else nodes.push(h('ins', { 'aria-label': `стало: ${d.t}` }, d.t));
  }
  return nodes;
}

/** Корисні слова → «Мої слова» (srs.addCard, як у розборі розмови) */
function wordsCard(words) {
  const has = (en) => store.all('cards').some(c => c.en.trim().toLowerCase() === en.trim().toLowerCase());
  const box = h('section.tx-group');
  const draw = () => {
    const left = words.filter(w => !has(w.en));
    box.replaceChildren(
      h('div.tx-label-row', h('h2.tx-label', `Корисні слова · ${words.length}`),
        left.length > 1 ? h('button.tx-more', { type: 'button', onclick: () => { let n = 0; for (const w of left) if (srs.addCard({ en: w.en, uk: w.uk, tags: ['diary'] }).created) n++; toast(`Додано в картки: ${n}`); draw(); } }, 'Додати всі') : null),
      txRows(words.map(w => h('div.tx-row.dy-word',
        h('button.tx-sq.dy-spk', { type: 'button', 'aria-label': `Прослухати: ${w.en}`, onclick: () => speak(w.en) }, ic('speaker-high', { size: 18 })),
        h('span.tx-body', h('span.tx-l', { lang: 'en' }, w.en), h('span.tx-s', w.uk)),
        has(w.en) ? txPill('у картках', 'good')
          : h('button.btn.sm.soft', { type: 'button', 'aria-label': `Додати в картки: ${w.en}`, onclick: () => { srs.addCard({ en: w.en, uk: w.uk, tags: ['diary'] }); toast('Додано в «Мої слова»'); draw(); } }, ic('plus', { size: 16 }), 'У картки')))));
  };
  draw();
  return box;
}
