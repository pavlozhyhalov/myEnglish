// «Слухати в дорозі» (#/listen-go): аудіосесія без рук — для прогулянки чи дороги.
// Кожен пункт: англійською → пауза → українською → пауза → англійською повільніше (0,85×) → наступний.
// Джерела: мої слова (до повтору / ті, що вчаться), фрази фразника, відкриті помилки (правильний варіант).
// Картки НЕ оцінюються (прослуховування — не повтор FSRS); «Знаю — пропустити» лише прибирає пункт з цієї сесії.
import { h, ic } from '../ui/dom.js';
import { plural, S } from '../strings.js';
import * as store from '../store.js';
import { decks } from '../srs.js';
import { isPhrase } from '../phrases.js';
import { audioUrl, speakBrowser, unlockSpeech, stop as stopSpeech } from '../speech.js';
import { logSession } from '../stats.js';
import { sessionPlayback } from '../audiosession.js';
import { user } from '../supa.js';
import { setFocus } from '../ui/shell.js';
import { keepAwake } from '../ui/wakelock.js';
import { onLeave } from '../router.js';
import { tx, txPrimary, txGroup, txGrid, txKpis, txRow, txRows, txBar, txPill, txResult } from '../ui/tiles.js';
import { loc, lang, t as tr } from '../i18n.js';

const PREFS_KEY = 'me:listengo';
const SOURCES = [
  { id: 'words', label: 'Мої слова', icon: 'cards', kind: 'Слово', hint: 'до повтору й ті, що вчите' },
  { id: 'phrases', label: 'Фрази', icon: 'quotes', kind: 'Фраза', hint: 'з фразника' },
  { id: 'fixes', label: 'Мої виправлення', icon: 'warning-circle', kind: 'Виправлення', hint: 'правильні варіанти' },
];
const DURATIONS = [5, 10, 15];
const PAUSE_MS = 1500, AFTER_MS = 900, SLOW = 0.85;
const PER_SOURCE = 40;

const synth = window.speechSynthesis;

function readPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
    if (p && typeof p === 'object') return { src: { words: true, phrases: true, fixes: true, ...(p.src || {}) }, min: DURATIONS.includes(p.min) ? p.min : 10 };
  } catch { /* приватний режим */ }
  return { src: { words: true, phrases: true, fixes: true }, min: 10 };
}
function savePrefs(p) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* */ } }

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const key = (s) => String(s || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim().replace(/[.!?…]+$/, '');
/** Коротке пояснення для озвучення: перше речення, до 140 символів */
function shortUk(t) {
  const s = String(t || '').replace(/[*_`#>~]/g, '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const first = s.match(/^.+?[.!?](\s|$)/)?.[0]?.trim() || s;
  return first.length > 140 ? first.slice(0, 137).replace(/\s+\S*$/, '') + '…' : first;
}

/** Пункти кожного джерела (найважливіші першими) */
async function collect() {
  const now = Date.now();
  const enabled = new Set((await decks()).filter(d => d.enabled).map(d => d.id));
  const cards = store.all('cards').filter(c => c.en && c.uk);
  const dueAt = (c) => (c.due ? new Date(c.due).getTime() : Infinity);
  // слова: до повтору → у процесі вивчення (етапи навчання FSRS або стабільність < 21 дн.)
  const words = cards
    .filter(c => !isPhrase(c) && enabled.has(c.deck_id) && c.reps > 0 && !c.extra?.known
      && (dueAt(c) <= now || c.state === 1 || c.state === 3 || (c.stability || 0) < 21))
    .sort((a, b) => (dueAt(a) <= now ? 0 : 1) - (dueAt(b) <= now ? 0 : 1) || (a.stability || 0) - (b.stability || 0))
    .slice(0, PER_SOURCE)
    .map(c => ({ src: 'words', id: c.id, en: c.en, uk: c.uk }));
  // фрази: ще не вивчені першими
  const phrases = cards.filter(isPhrase)
    .sort((a, b) => (a.stability || 0) - (b.stability || 0))
    .slice(0, PER_SOURCE)
    .map(c => ({ src: 'phrases', id: c.id, en: c.en, uk: c.uk }));
  // відкриті помилки: правильний варіант англійською, коротке пояснення українською
  const fixes = store.all('mistakes').filter(m => !m.resolved && m.right && m.wrong && m.wrong !== '—' && m.type !== 'pronunciation')
    .sort((a, b) => (b.count || 1) - (a.count || 1))
    .slice(0, PER_SOURCE)
    .map(m => ({ src: 'fixes', id: m.id, en: m.right, uk: shortUk(m.explanation_uk), wrong: m.wrong }));
  return { words, phrases, fixes };
}

/** Черга: джерела чергуються, без повторів англійського тексту */
function buildQueue(pool, src) {
  const lists = SOURCES.filter(s => src[s.id]).map(s => shuffle(pool[s.id].slice()));
  const out = [], seen = new Set();
  for (let i = 0; lists.some(l => i < l.length); i++) {
    for (const l of lists) {
      const it = l[i];
      if (!it || seen.has(key(it.en))) continue;
      seen.add(key(it.en)); out.push(it);
    }
  }
  return out;
}

// ---------- Звук ----------
// Фон на iPhone (2026-11-29, власник: «щоб грало й із заблокованим екраном»): iOS призупиняє сторінку, щойно вона замовкає, —
// таймери (setTimeout) у фоні спиняються, а speechSynthesis при заблокованому екрані обривається. Тому все звучить через ОДИН
// елемент <audio>: англійською — записи Kokoro (або Gemini TTS), українською — Gemini TTS, паузи — файли тиші; наступний
// фрагмент вмикається подією `ended`, без таймерів. Голос браузера — лише запасний і лише з відкритим екраном.
let ukVoice = null;
function findUkVoice() {
  if (!synth) return null;
  // переклад звучить мовою інтерфейсу (на екрані він теж перекладений)
  const re = new RegExp(`^${lang()}([-_]|$)`, 'i');
  const vs = synth.getVoices().filter(v => re.test(v.lang));
  const score = (v) => (/natural|neural|online|google|siri|premium|enhanced/i.test(v.name) ? 0 : 1);
  return vs.sort((a, b) => score(a) - score(b))[0] || null;
}
if (synth) { ukVoice = findUkVoice(); synth.addEventListener?.('voiceschanged', () => { ukVoice = findUkVoice(); }); }

/** Скільки чекати кінця репліки голосом браузера, перш ніж вважати синтез завислим */
const budget = (text, rate) => Math.min(30000, 4000 + String(text).length * 95 / Math.max(0.5, rate));
function guarded(p, ms) {
  let t;
  return Promise.race([p, new Promise(res => { t = setTimeout(() => { unstick(); res(); }, ms); })]).finally(() => clearTimeout(t));
}
function unstick() {
  try { synth?.cancel(); synth?.resume(); } catch { /* */ }
}
function speakUk(text, rate) {
  if (!synth || !ukVoice || !text) return null;
  try { if (synth.paused) synth.resume(); synth.cancel(); } catch { /* */ }
  const p = new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = ukVoice.lang || loc();
    try { u.voice = ukVoice; } catch { /* */ }
    u.rate = rate;
    u.onend = u.onerror = () => resolve();
    synth.speak(u);
  });
  return guarded(p, budget(text, rate));
}
function speakEnBrowser(text, rate) {
  try { if (synth?.paused) synth.resume(); } catch { /* */ }
  return guarded(speakBrowser(text, { rate, accent: store.settings().accent }), budget(text, rate));
}

/** Тиша заданої тривалості — WAV у пам'яті (8 кГц, моно): паузи між фрагментами без таймерів */
const silences = new Map();
function silence(ms) {
  ms = Math.max(100, Math.round(ms / 100) * 100);
  if (!silences.has(ms)) {
    const rate = 8000, n = Math.round(rate * ms / 1000), buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    silences.set(ms, URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })));
  }
  return silences.get(ms);
}
// ---------- Сторінка ----------
export default async function listenGo(view) {
  const prefs = readPrefs();
  let pool = await collect();
  let session = null;      // активний програвач
  let gone = false;

  const cleanup = () => {
    if (gone) return;
    gone = true;
    session?.destroy();
    session = null;
    setFocus(false);
  };
  onLeave(view, cleanup);

  setup();
  return cleanup;

  // ----- Екран вибору -----
  function setup() {
    setFocus(false);
    const st = store.settings();
    const counts = Object.fromEntries(SOURCES.map(s => [s.id, pool[s.id].length]));
    const total = SOURCES.reduce((a, s) => a + counts[s.id], 0);
    if (!total) {
      view.replaceChildren(h('div.stack-lg.lg',
        h('section.tx-group', txResult({ icon: 'headphones', tone: 'accent', label: 'Слухати в дорозі', title: 'Поки нічого слухати',
          sub: 'Тут звучатимуть ваші слова, фрази й виправлення з розмов' })),
        txGroup('З чого почати', txGrid([
          tx({ icon: 'cards', label: 'Картки', sub: 'Вивчити перші слова', href: '#/cards' }),
          tx({ icon: 'quotes', label: 'Фразник', sub: 'Зберегти фрази', href: '#/phrases' }),
          tx({ icon: 'chat-circle-dots', label: 'Вчитель', sub: 'Поговорити', href: '#/tutor' }),
        ]))));
      return;
    }
    const queueSize = () => buildQueue(pool, prefs.src).length;
    const primary = h('div');
    const drawPrimary = () => {
      const n = queueSize();
      primary.replaceChildren(txPrimary({
        icon: 'play', label: 'Почати слухати',
        sub: n ? `${prefs.min} хв · ${n} ${plural(n, 'пункт', 'пункти', 'пунктів')} по колу` : 'Оберіть, що слухати',
        onclick: n ? () => start() : null, disabled: !n, cls: n ? null : 'lg-off',
      }));
    };
    const tick = (on) => h('span.lg-tick' + (on ? '.on' : ''), { 'aria-hidden': 'true' }, ic(on ? 'check-circle' : 'circle', { size: 22, fill: on }));
    const srcRow = (s) => {
      const n = counts[s.id];
      const on = () => !!(prefs.src[s.id] && n);
      const el = txRow({
        icon: s.icon, label: s.label, sub: n ? `${n} · ${s.hint}` : 'Поки немає', on: on(), chevron: false, end: n ? tick(on()) : null,
        onclick: n ? () => {
          prefs.src[s.id] = !prefs.src[s.id]; savePrefs(prefs);
          el.classList.toggle('on', on());
          el.querySelector('.tx-sq')?.replaceChildren(ic(s.icon, { size: 18, fill: on() }));
          el.querySelector('.lg-tick')?.replaceWith(tick(on()));
          el.setAttribute('aria-pressed', String(on()));
          drawPrimary();
        } : null,
        attrs: n ? { 'aria-pressed': String(on()) } : { 'aria-disabled': 'true' },
        cls: n ? 'lg-src' : 'lg-src.lg-off',
      });
      return el;
    };
    drawPrimary();
    const durSeg = h('div.seg', { role: 'group', 'aria-label': 'Тривалість' }, DURATIONS.map(m => h('button', {
      type: 'button', 'aria-pressed': String(m === prefs.min),
      onclick: (e) => {
        prefs.min = m; savePrefs(prefs);
        durSeg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
        drawPrimary();
      },
    }, `${m} хв`)));
    const voiceInfo = `Швидкість ${String(st.rate ?? 1).replace('.', ',')}× · вимова ${st.accent === 'UK' ? 'UK' : 'US'}`;
    view.replaceChildren(h('div.stack-lg.lg',
      primary,
      txGroup('Що слухати', txRows(SOURCES.map(srcRow))),
      txGroup('Тривалість', durSeg),
      txRows([txRow({ icon: 'gear-six', label: voiceInfo, sub: ukVoice || ((st.ttsEngine || 'gemini') === 'gemini' && user()) ? 'Переклад звучить українською' : 'Переклад — на екрані (немає українського голосу)', href: '#/settings', cls: 'lg-set' })])));
  }

  // ----- Програвач -----
  function start() {
    const queue = buildQueue(pool, prefs.src);
    if (!queue.length) return;
    session?.destroy();
    unlockSpeech();          // запасний голос браузера дозволено лише з дотику (iOS)
    session = player(queue, prefs.min);
  }

  function player(queue, minutes) {
    const st = store.settings();
    const rate = Number(st.rate) || 1;
    const target = minutes * 60000;
    let idx = 0, round = 1;
    let running = false, token = 0;
    let played = 0, runFrom = 0, logged = 0;
    let done = 0, skipped = 0;
    const heard = new Set();
    let phase = 0;            // 0 англ., 1 укр., 2 англ. повільніше
    let ticker = null, ended = false;
    // стан звуку: segs — фрагменти поточного пункту, si — номер фрагмента; mode 'wait' — тиша, поки готується озвучка пункту
    let segs = null, si = 0, mode = 'wait', waitN = 0, sayId = 0, selfPause = false, errRun = 0, skipRun = 0, wantRate = 1;
    const plans = new Map();   // пункт → { done, v: { en, uk } } — адреси озвучки (готуються наперед)
    const blobs = new Map();   // адреса запису → Promise<blob: URL> (запис уже на пристрої — у фоні не чекаємо мережі)

    setFocus(true);
    keepAwake(true);
    stopSpeech();

    const audio = document.createElement('audio');
    audio.preload = 'auto';
    audio.hidden = true;
    audio.setAttribute('playsinline', '');
    audio.setAttribute('aria-hidden', 'true');
    document.body.append(audio);

    // розмітка
    const elBar = h('div.lg-bar');
    const elTime = h('span.lg-time');
    const elCount = h('span.lg-count');
    const elKind = h('div.lg-kind');
    const elEn = h('div.lg-en', { lang: 'en' });
    const elWrong = h('div.lg-wrong');
    const elUk = h('div.lg-uk', { lang: 'uk' });
    const elNote = h('div.lg-wrong', { role: 'status', hidden: true });
    const steps = ['English', 'Українською', 'Повільніше'].map(t => h('span.lg-step', t));
    const btnPlay = h('button.lg-play', { type: 'button', onclick: () => (running ? pause() : play()) });
    const btnPrev = h('button.lg-nav', { type: 'button', 'aria-label': 'Попередня', onclick: () => jump(-1) }, ic('caret-left', { size: 26 }));
    const btnNext = h('button.lg-nav', { type: 'button', 'aria-label': 'Наступна', onclick: () => jump(1) }, ic('caret-right', { size: 26 }));
    const live = h('div.sr-only', { 'aria-live': 'polite' });

    view.replaceChildren(h('div.lg-player',
      h('div.lg-top',
        h('div.lg-meta', elTime, elCount),
        h('button.lg-end', { type: 'button', onclick: () => finish() }, 'Завершити')),
      elBar,
      h('section.lg-now', { 'aria-label': 'Зараз звучить' },
        elKind, elEn, elWrong, elUk,
        h('div.lg-steps', { 'aria-hidden': 'true' }, steps)),
      elNote,
      h('div.lg-ctrl', btnPrev, btnPlay, btnNext),
      tx({ wide: true, icon: 'check', label: 'Знаю — пропустити', sub: 'Більше не звучатиме в цій сесії', onclick: () => skip(), cls: 'lg-skip', end: '' }),
      live));

    const cur = () => queue[idx];

    function fmt(ms) { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
    function elapsed() { return played + (running ? Date.now() - runFrom : 0); }
    function drawProgress() {
      const e = Math.min(elapsed(), target);
      elBar.replaceChildren(txBar(e / target, true));
      elTime.textContent = `${fmt(e)} з ${fmt(target)}`;
    }
    function drawItem() {
      const it = cur();
      const s = SOURCES.find(x => x.id === it.src);
      elKind.replaceChildren(txPill(s.kind + (round > 1 ? ` · коло ${round}` : ''), it.src === 'fixes' ? 'warn' : 'accent'));
      elEn.textContent = it.en;
      elWrong.replaceChildren(...(it.wrong ? [h('span', 'замість '), h('s', { lang: 'en' }, it.wrong)] : []));
      elWrong.hidden = !it.wrong;
      elUk.textContent = it.uk || '';
      elUk.hidden = !it.uk;
      elCount.textContent = `${idx + 1} з ${queue.length}`;
      drawPhase();
      media(it);
    }
    function drawPhase() {
      steps.forEach((el, k) => el.classList.toggle('on', running && k === phase));
      elEn.classList.toggle('lit', running && phase !== 1);
      elUk.classList.toggle('lit', running && phase === 1);
    }
    function drawPlay() {
      btnPlay.replaceChildren(ic(running ? 'pause' : 'play', { size: 34, fill: true }));
      btnPlay.setAttribute('aria-label', running ? 'Пауза' : 'Слухати');
      btnPlay.classList.toggle('on', running);
      if ('mediaSession' in navigator) try { navigator.mediaSession.playbackState = running ? 'playing' : 'paused'; } catch { /* */ }
      position();
      drawPhase();
    }
    function note(text) { elNote.textContent = text || ''; elNote.hidden = !text; }

    // Media Session: назва на екрані блокування / в авто, кнопки гарнітури, смужка часу сесії
    function media(it) {
      if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: it.en, artist: it.uk || SOURCES.find(x => x.id === it.src).kind, album: 'Speakavo · Слухати в дорозі',
          artwork: [{ src: 'assets/icons/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'assets/icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
        });
      } catch { /* */ }
    }
    function position() {
      if (!navigator.mediaSession?.setPositionState) return;
      try { navigator.mediaSession.setPositionState({ duration: target / 1000, position: Math.min(elapsed(), target) / 1000, playbackRate: 1 }); } catch { /* */ }
    }
    // перемотування в межах сесії не має сенсу — лише попередній/наступний пункт (iOS тоді показує ⏮ ⏭, а не ±10 с)
    const handlers = { play: () => play(), pause: () => pause(), stop: () => pause(), nexttrack: () => jump(1), previoustrack: () => jump(-1), seekbackward: null, seekforward: null, seekto: null };
    function bindMedia(on) {
      if (!('mediaSession' in navigator)) return;
      for (const [a, fn] of Object.entries(handlers)) { try { navigator.mediaSession.setActionHandler(a, on ? fn : null); } catch { /* дія не підтримується */ } }
      if (!on) { try { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; } catch { /* */ } }
    }
    bindMedia(true);

    // ----- озвучка пункту: адреси готуються наперед (поточний + 2 наступні) -----
    function own(url) {
      if (!url || url.startsWith('blob:') || url.startsWith('data:')) return Promise.resolve(url);
      if (!blobs.has(url)) blobs.set(url, fetch(url).then(r => (r.ok ? r.blob() : Promise.reject(new Error(r.status))))
        .then(b => URL.createObjectURL(b)).catch(() => url));   // не вдалось (CORS у застосунку) — грає за адресою
      return blobs.get(url);
    }
    function plan(it) {
      let e = plans.get(it);
      if (!e) {
        e = { done: false, v: null };
        e.p = Promise.all([
          audioUrl(it.en).catch(() => null).then(own),
          it.uk ? audioUrl(tr(it.uk), { kokoro: false }).catch(() => null) : null,
        ]).then(([en, uk]) => ({ en, uk }), () => ({ en: null, uk: null }))
          .then(v => { e.v = v; e.done = true; return v; });
        plans.set(it, e);
      }
      return e;
    }
    function ahead() { for (let k = 1; k <= 2 && k < queue.length; k++) plan(queue[(idx + k) % queue.length]); }

    function segments(it, v) {
      const en = (ph, r) => (v.en ? { ph, url: v.en, rate: r } : { ph, say: 'en', rate: r });
      const out = [en(0, rate), { ph: 0, sil: PAUSE_MS }];
      const ukRate = Math.min(1.2, rate);
      if (v.uk) out.push({ ph: 1, url: v.uk, rate: ukRate });
      else if (it.uk) out.push({ ph: 1, say: 'uk', rate: ukRate, gap: Math.min(3500, 1200 + it.uk.length * 40) });
      else out.push({ ph: 1, sil: 400 });
      out.push({ ph: 1, sil: PAUSE_MS }, en(2, rate * SLOW), { ph: 2, sil: AFTER_MS });
      return out;
    }

    // ----- відтворення: один <audio>, наступний фрагмент — за подією ended -----
    function hush() { if (!audio.paused) { selfPause = true; audio.pause(); } }
    function srcPlay(url, r) {
      sessionPlayback();
      wantRate = r;
      audio.src = url;
      selfPause = false;   // нове джерело скасовує ще не доставлені події старого (і нашу «паузу»)
      audio.defaultPlaybackRate = r;
      audio.playbackRate = r;
      audio.play().catch((e) => { if (e?.name === 'NotAllowedError' && running) pause(); });   // без дотику не дозволено — чекаємо «Слухати»
    }
    audio.addEventListener('playing', () => { if (audio.playbackRate !== wantRate) audio.playbackRate = wantRate; if (mode === 'seg' && segs?.[si]?.url) { errRun = 0; skipRun = 0; } });
    audio.addEventListener('ended', () => { if (!running || ended) return; if (mode === 'wait') afterWait(); else next(); });
    audio.addEventListener('error', () => {
      if (!running || ended || !audio.getAttribute('src')) return;
      if (++errRun > 6) { pause(); note(S.err.generic); return; }   // звук не відтворюється взагалі — не крутимо по колу
      if (mode === 'wait') afterWait(); else next();
    });
    // пауза не від нас: дзвінок, Siri, вийняли навушники, звук іншого застосунку — показуємо паузу, «Слухати» продовжить
    audio.addEventListener('pause', () => {
      if (selfPause) { selfPause = false; return; }
      if (!running || ended || audio.ended || !audio.paused) return;
      pause();
    });

    function startItem() {
      const t = ++token;
      segs = null; si = 0; waitN = 0;
      drawItem();
      const e = plan(cur());
      ahead();
      if (!running) return;
      if (e.done) begin(t);
      else { mode = 'wait'; srcPlay(silence(300), 1); }   // озвучка ще готується — тиша (аудіосесія не засинає)
    }
    function afterWait() {
      const e = plan(cur());
      if (e.done) return begin(token);
      if (++waitN > 60) return unplayable();   // ~18 с без відповіді мережі — далі
      srcPlay(silence(300), 1);
    }
    function begin(t) {
      if (t !== token || !running) return;
      const it = cur(), v = plans.get(it).v;
      // запису немає (без мережі / власне слово без Gemini): з відкритим екраном — голос браузера, у фоні — пропускаємо
      if (!v.en && document.hidden) return unplayable();
      segs = segments(it, v); si = 0; mode = 'seg';
      live.textContent = it.en;
      playSeg(t);
    }
    function unplayable() {
      if (++skipRun >= queue.length) { pause(); note('У фоні звучать лише слова із записом — відкрийте екран'); return; }
      advance(1);
      startItem();
    }
    function playSeg(t) {
      if (t !== token || !running) return;
      const s = segs[si];
      phase = s.ph; drawPhase(); position();
      if (s.say) return say(s, t);
      srcPlay(s.url || silence(s.sil), s.url ? s.rate : 1);
    }
    function say(s, t) {
      const it = cur();
      if (document.hidden) {   // голос браузера в фоні не працює
        if (s.say === 'en') return unplayable();
        srcPlay(silence(400), 1); return;
      }
      hush();
      const my = ++sayId;
      const p = s.say === 'en' ? speakEnBrowser(it.en, s.rate) : (speakUk(tr(it.uk), s.rate) || null);
      if (!p) { srcPlay(silence(s.gap || 400), 1); return; }   // немає українського голосу — переклад на екрані, час прочитати
      p.then(() => { if (my === sayId && t === token && running) next(); });
    }
    function next() {
      if (!segs) return;
      si++;
      if (si < segs.length) return playSeg(token);
      // пункт прослухано
      const it = cur();
      done++; heard.add(key(it.en));
      if (elapsed() - logged >= 60000) checkpoint();
      if (elapsed() >= target) { finish(); return; }
      advance(1);
      startItem();
    }
    function advance(d) {
      idx += d;
      if (idx >= queue.length) { idx = 0; round++; if (queue.length > 2) { const last = queue[queue.length - 1]; shuffle(queue); if (queue[0] === last) queue.push(queue.shift()); } }
      if (idx < 0) idx = 0;
    }

    /** Час заняття: усе, що прозвучало, і з заблокованим екраном (activityTimer рахує лише видиму сторінку) */
    function checkpoint() {
      const ms = elapsed() - logged;
      if (ms < 5000) return;
      if (logSession('listening', ms / 1000)) { logged += ms; try { store.flush(); } catch { /* */ } }
    }

    function play() {
      if (ended || running) return;
      running = true; runFrom = Date.now();
      errRun = 0; skipRun = 0; note('');
      keepAwake(true);
      drawPlay();
      // продовжити з того самого місця, якщо фрагмент на паузі посередині
      if (mode === 'seg' && segs && !segs[si].say && audio.getAttribute('src') && !audio.ended && audio.currentTime > 0) {
        sessionPlayback();
        audio.play().catch((e) => { if (e?.name === 'NotAllowedError') pause(); else playSeg(token); });
      } else if (mode === 'seg' && segs) playSeg(token);
      else startItem();
    }
    function pause() {
      if (!running) return;
      played += Date.now() - runFrom;
      running = false; token++; sayId++;
      hush(); unstick();
      checkpoint();   // пауза в дорозі може бути довгою — час заняття не йде
      drawPlay(); drawProgress();
    }
    function jump(d) {
      if (ended) return;
      sayId++; hush(); unstick();
      advance(d);
      startItem();
    }
    function skip() {
      if (ended) return;
      const it = cur();
      skipped++;
      sayId++; hush(); unstick();
      for (let i = queue.length - 1; i >= 0; i--) if (key(queue[i].en) === key(it.en)) { queue.splice(i, 1); if (i < idx) idx--; }
      if (!queue.length) { finish(); return; }
      if (idx >= queue.length) { idx = 0; round++; }
      startItem();
    }

    // сховали: час — одразу на диск; голос браузера в фоні обривається — далі файлами. Повернулись: якщо iOS призупинив звук — продовжуємо
    const onVis = () => {
      if (document.hidden) {
        checkpoint();
        if (running && mode === 'seg' && segs?.[si]?.say) { sayId++; unstick(); next(); }
        return;
      }
      if (running && audio.paused && !(mode === 'seg' && segs?.[si]?.say)) {
        if (mode === 'seg' && segs) playSeg(token); else startItem();
      }
      drawProgress(); drawPlay();
    };
    const onHide = () => checkpoint();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onHide);

    function stopAll() {
      if (running) played += Date.now() - runFrom;
      running = false; token++; sayId++;
      hush(); unstick();
      audio.removeAttribute('src'); try { audio.load(); } catch { /* */ }
      audio.remove();
      clearInterval(ticker);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onHide);
      bindMedia(false);
      checkpoint();
      for (const p of blobs.values()) p.then(u => { if (u?.startsWith('blob:')) URL.revokeObjectURL(u); });
      blobs.clear(); plans.clear();
    }
    function finish() {
      if (ended) return;
      ended = true;
      stopAll();
      session = null;
      result({ done, distinct: heard.size, skipped, ms: played });
    }

    ticker = setInterval(() => { drawProgress(); if (running && !document.hidden) position(); }, 1000);
    drawItem(); drawProgress(); drawPlay();
    // старт — у тому самому дотику: iOS дозволяє звук лише з жесту, далі той самий <audio> грає й у фоні
    play();

    return { destroy() { if (!ended) { ended = true; stopAll(); } } };
  }
  // ----- Підсумок -----
  function result({ done, distinct, skipped, ms }) {
    setFocus(false);
    const min = ms / 60000;
    const minLabel = min < 1 ? '<1' : String(Math.round(min));
    const good = done >= 5;
    view.replaceChildren(h('div.stack-lg.lg',
      h('section.tx-group',
        txResult({ icon: good ? 'headphones' : 'clock', tone: good ? 'good' : 'accent', label: 'Слухати в дорозі',
          title: good ? 'Добре послухали — так слова й фрази закріплюються' : 'Сесію завершено',
          sub: distinct && distinct < done ? `${distinct} різних — повтори по колу закріплюють` : null }),
        txKpis([
          { value: done, label: 'прослухано', tone: done ? 'accent' : null },
          { value: minLabel, unit: 'хв', label: 'слухання' },
          skipped ? { value: skipped, label: 'уже знаю' } : { value: distinct, label: 'різних' },
        ])),
      h('section.tx-group',
        txPrimary({ icon: 'arrow-clockwise', label: 'Ще раз', sub: `${prefs.min} хв · та сама добірка`, onclick: () => { window.scrollTo(0, 0); start(); } }),
        tx({ wide: true, icon: 'gear-six', label: 'Змінити добірку', sub: 'Що слухати й скільки', onclick: async () => { pool = await collect(); window.scrollTo(0, 0); if (!gone) setup(); } }))));
  }
}
