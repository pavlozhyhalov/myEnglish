// #/admin — службова сторінка адміністратора: користувачі, активність, використання AI, помилки клієнтів.
// Дані — edge-функція `admin` (лише агрегати). Хто адміністратор, вирішує сервер (ALLOWED_USERS): 403 → доступу немає.
import { h, ic } from '../ui/dom.js';
import { user } from '../supa.js';
import { ai, aiErrorText } from '../ai.js';
import { tx, txRow, txRows, txKpis, txGrid, txGroup, txPill, txBar } from '../ui/tiles.js';
import { S } from '../strings.js';
import { go } from '../router.js';
import { setTitle } from '../ui/shell.js';
import { lvLabel } from '../level.js';
import { loc, t } from '../i18n.js';
import { mailAdmin } from './adminmail.js';

const CACHE = 'me:admin';
const RECHECK_MS = 12 * 3600e3;

// Ціни платного Gemini, $ за 1 млн токенів (попередні, з оглядів 2026-11; перевірити на ai.google.dev/pricing перед рішенням про ціну):
// [вхід текст, вхід аудіо, вихід текст (і «роздуми»), вихід аудіо]. Перше правило, що підходить за назвою моделі.
const PRICES = [
  [/tts/, [1.0, 1.0, 18, 18]],
  [/live|native-audio/, [0.75, 3.0, 4.5, 12]],
  [/flash-lite/, [0.30, 0.60, 2.5, 2.5]],
  [/./, [1.5, 3.0, 7.5, 7.5]],
];
function tokenCost(model, r) {
  const p = PRICES.find(([re]) => re.test(model))[1];
  return (r.in_text * p[0] + r.in_audio * p[1] + (r.out_text + r.thoughts) * p[2] + r.out_audio * p[3]) / 1e6;
}

let memo = null;   // дані адмінки між сторінками розділів
function cached() {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE) || 'null');
    return c && c.uid === user()?.id ? c : null;
  } catch { return null; }
}
function remember(ok) { try { localStorage.setItem(CACHE, JSON.stringify({ uid: user()?.id, ok, t: Date.now() })); } catch { /* немає сховища */ } }

/** Чи є користувач адміністратором (кеш на 12 год; перевірка — запит до функції) */
export async function checkAdmin({ force = false } = {}) {
  if (!user()) return false;
  const c = cached();
  if (c && !force && Date.now() - c.t < RECHECK_MS) return c.ok;
  try {
    await ai('admin', 'ping');
    remember(true); return true;
  } catch (e) {
    if (e.code === 'not_admin' || e.code === 'not_allowed') { remember(false); return false; }
    return c?.ok || false;   // офлайн чи збій — лишаємо попереднє знання
  }
}

/** Посилання «Адмін» — лише для адміністратора (вставляється в слот на сторінці налаштувань) */
export function adminLink(slot) {
  // «Premium» — лише адміністраторам, доки підписку не запущено (PREMIUM.enabled у js/premium.js)
  const show = (ok) => slot.replaceChildren(...(ok ? [txRow({ icon: 'key', label: 'Адміністрування', sub: 'Користувачі, AI, помилки', href: '#/admin' }),
    txRow({ icon: 'star', label: 'Premium', sub: 'Екран підписки — перевірка вигляду', href: '#/premium' })] : []));
  show(!!cached()?.ok);
  checkAdmin().then(show).catch(() => {});
}

const mask = (email) => {
  if (!email) return '—';
  const [n, d = ''] = String(email).split('@');
  return `${n.slice(0, 2)}${'•'.repeat(Math.max(1, Math.min(6, n.length - 2)))}@${d}`;
};
const dShort = (d) => d ? new Date(d).toLocaleDateString(loc(), { day: 'numeric', month: 'short' }) : '—';
const dtShort = (d) => d ? new Date(d).toLocaleString(loc(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
const mins = (sec) => `${Math.round((sec || 0) / 60)} хв`;
/** 75 хв → «1 год 15 хв» */
const dur = (sec) => {
  const m = Math.round((sec || 0) / 60);
  if (m < 60) return `${m} хв`;
  return `${Math.floor(m / 60)} год${m % 60 ? ` ${m % 60} хв` : ''}`;
};
const typeName = (t) => S.sessionTypes?.[t] || t;

/** Секунди сьогодні: останній день у days7 (сервер віддає 7 днів по зростанню, останній — сьогодні) */
const todaySec = (u) => (Array.isArray(u.days7) && u.days7.length ? Number(u.days7[u.days7.length - 1]) || 0 : 0);
/** Остання активність: «сьогодні», «вчора», «N дн. тому», дата */
function ago(day, today) {
  if (!day) return 'ще без занять';
  const n = Math.round((Date.parse(today) - Date.parse(day)) / 864e5);
  if (n <= 0) return 'сьогодні';
  if (n === 1) return 'вчора';
  if (n < 7) return `${n} дн. тому`;
  return dShort(day);
}

/** Крихітна діаграма 7 днів (хвилини по днях, останній — сьогодні) */
function spark(days) {
  const v = (days || []).map(x => Number(x) || 0);
  const max = Math.max(60, ...v);
  return h('span', {
    role: 'img', 'aria-label': `Хвилини за 7 днів: ${v.map(x => Math.round(x / 60)).join(', ')}`,
    style: { display: 'flex', alignItems: 'flex-end', gap: '3px', height: '26px', flex: 'none' },
  }, v.map((x, i) => h('i', {
    style: {
      display: 'block', width: '5px', borderRadius: '2px',
      height: `${x ? Math.max(4, Math.round(x / max * 26)) : 2}px`,
      background: x ? 'var(--accent-ink)' : 'var(--track)',
      opacity: x ? (i === v.length - 1 ? '1' : '.7') : '1',
    },
  })));
}

/** Рядок «назва — значення» для розгорнутих деталей */
const fact = (k, v) => h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '6px 0', borderTop: '1px solid var(--line)' } },
  h('span.xs.dim', k), h('span.small', { style: { textAlign: 'right', overflowWrap: 'anywhere' } }, v));

const openUsers = new Set();   // розгорнуті рядки переживають перемальовування сторінки

/** Розділ «Користувачі»: зведення + рядок на кожного (дотик — подробиці). Вміст розмов не показується. */
// демо-акаунти для перевірки Apple (appreview.demo / appreview.oliver, 2026-11-26) — не справжні учні: ні в списку, ні в цифрах
const DEMO = new Set(['19da8a4e-952f-4c6c-892e-54e4ae011c89', 'e17898d3-8d63-46aa-8baa-99a84cfd0651']);
// + тестові акаунти автотестів (tutor-eval*, приховані з пошуку міграцією 0033)
const isDemo = (u) => DEMO.has(u?.id) || /^(appreview\.|tutor-eval)/i.test(String(u?.name || ''));
function usersSection(ud, limits = {}, budget = {}) {
  const demo = (ud.users || []).filter(isDemo);
  const sm0 = ud.summary || {};
  const sm = demo.length ? { ...sm0, total: Math.max(0, (sm0.total || 0) - demo.length),
    new7: Math.max(0, (sm0.new7 || 0) - demo.filter(u => Date.now() - Date.parse(u.created_at || 0) < 7 * 864e5).length) } : sm0;
  const a = sm.ai_today || {}, today = ud.today;
  const strongCap = budget.strongCalls || (limits.strongCalls || 8) * 10;
  const strongTone = a.strong >= strongCap ? 'bad' : a.strong >= strongCap * 0.75 ? 'warn' : undefined;
  const open = openUsers;

  const summary = txGroup('Зараз', [
    txKpis([
      { value: sm.active_today ?? 0, label: 'активні сьогодні' },
      { value: sm.active7 ?? 0, label: `активні за 7 днів · з ${sm.total ?? 0}` },
      { value: sm.new7 ?? 0, label: 'нових за тиждень' }]),
    txKpis([
      { value: dur(sm.sec7), label: 'занять за 7 днів' },
      { value: `${a.strong ?? 0}/${strongCap}`, label: 'сильні моделі сьогодні', tone: strongTone }], 2),
    h('section.card.stack.adm-card',
      h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px' } },
        h('span.small', 'Gemini сьогодні, усі разом'), h('span.xs.dim', `з AI: ${a.users ?? 0} ${a.users === 1 ? 'особа' : 'осіб'}`)),
      txBar(Math.min(1, (a.strong || 0) / strongCap), true),
      h('div.xs.dim', `сильні ${a.strong ?? 0} з ≈${strongCap} · текст ${a.text ?? 0} · голос ${mins(a.voice_sec)} · озвучення ${a.tts ?? 0} · Live ${a.live ?? 0}`)),
  ]);

  const details = (u) => {
    const ai = u.ai_today || {};
    const types = (u.by_type || []).filter(t => t.sec >= 60);
    const maxT = Math.max(1, ...types.map(t => t.sec));
    const onb = u.onboarded == null ? '—' : (u.onboarded ? 'так' : 'ні');
    return h('div', { style: { padding: '4px 14px 12px' } },
      txKpis([
        { value: `${u.cards_learned ?? 0}`, unit: `/${u.cards_total ?? 0}`, label: 'слів вивчено' },
        { value: u.lessons_done ?? 0, label: 'уроків пройдено' },
        { value: `${u.mistakes_open ?? 0}`, unit: ` · ${u.mistakes_closed ?? 0}`, label: 'помилок відкр. · закр.' }]),
      h('div', { style: { marginTop: '10px' } },
        fact('Реєстрація', dShort(u.created_at)),
        fact('Тест рівня', u.placement?.level ? `${lvLabel(u.placement.level)} · ${dShort(u.placement.at)}` : 'не проходив'),
        fact('Голосових розмов', `${u.voice7 ?? 0} за 7 дн. · ${u.voice_total ?? 0} усього`),
        fact('Нагадування', u.push ? 'увімкнені' : 'вимкнені'),
        fact('Знайомство пройдено', onb),
        fact('AI сьогодні', `текст ${ai.text ?? 0}/${limits.textCalls ?? '—'} · сильні ${ai.strong ?? 0}/${limits.strongCalls ?? '—'} · голос ${mins(ai.voice_sec)}/${Math.round((limits.voiceSeconds || 0) / 60) || '—'} хв`),
        // видалення адміністратором (неповнолітній, порушник, запит людини) — з причиною в журнал модерації (T1/T15)
        h('button.btn.ghost.sm', { type: 'button', style: { marginTop: '10px', color: 'var(--bad)' }, onclick: async (e) => {
          const reason = prompt('Причина видалення (неповнолітній / порушення правил / запит людини). Дію не скасувати.');
          if (!reason || reason.trim().length < 3) return;
          e.currentTarget.disabled = true;
          try { await ai('admin', 'delete_user', { id: u.id, reason: reason.trim() }); alert('Акаунт видалено.'); location.reload(); }
          catch (err) { alert(aiErrorText(err)); e.currentTarget.disabled = false; }
        } }, 'Видалити акаунт')),
      types.length ? h('div', { style: { marginTop: '10px' } },
        h('div.xs.dim', { style: { marginBottom: '6px' } }, 'Час за видами · 7 днів / усього'),
        ...types.map(t => h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: '2px 10px', alignItems: 'center', marginBottom: '6px' } },
          h('span.small', typeName(t.type)), h('span.xs.dim', `${dur(t.sec7)} / ${dur(t.sec)}`),
          h('span', { style: { gridColumn: '1 / -1' } }, txBar(t.sec / maxT))))) : null);
  };

  const row = (u) => {
    // за 7 днів — лише види від хвилини (не «Тест 0 хв»); без занять за тиждень — підсумок «усього», а не загальний час під виглядом тижневого
    const week = (u.by_type || []).filter(t => (t.sec7 || 0) >= 60).sort((x, y) => y.sec7 - x.sec7);
    const top = (week.length ? ['тиждень: ' + week.slice(0, 3).map(t => `${typeName(t.type)} ${dur(t.sec7)}`).join(' · ')]
      : (u.by_type || []).filter(t => t.sec >= 60).sort((x, y) => y.sec - x.sec).slice(0, 3).map(t => `${typeName(t.type)} ${dur(t.sec)} усього`)).join(' · ');
    const lvl = u.level || u.placement?.level;
    const wrapEl = h('div.adm-user'); // фон і тінь — у обгортки (css/p-misc.css): при натисканні зменшується вся картка, а не лише кнопка всередині
    const draw = () => {
      const on = open.has(u.id);
      const btn = h('button.tx-row', {
        type: 'button', 'aria-expanded': String(on),
        style: { width: '100%', textAlign: 'left' },
        onclick: () => { on ? open.delete(u.id) : open.add(u.id); draw(); },
      },
        h('span.tx-body',
          h('span.tx-l', { style: { display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 } },
            h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, u.name || 'Учень'),
            lvl ? txPill(lvLabel(lvl), 'accent') : null,
            u.push ? ic('bell', { size: 14 }) : null),
          h('span.tx-s', u.sec_total || u.last_active
            // 2026-11-16 (власник: «як у мене сьогодні може бути 4 год?») — «сьогодні · 4 год за 7 дн.» читалось як 4 год сьогодні: кожна цифра з підписом
            ? `${todaySec(u) >= 60 ? `сьогодні ${dur(todaySec(u))}` : (ago(u.last_active, today) === 'сьогодні' ? 'сьогодні < 1 хв' : `був ${ago(u.last_active, today)}`)} · тиждень ${dur(u.sec7)} · усього ${dur(u.sec_total)}${u.voice7 ? ` · голос ×${u.voice7}` : ''}`
            : `ще без занять · реєстрація ${dShort(u.created_at)}`),
          top ? h('span.tx-s', top) : null),
        spark(u.days7),
        ic(on ? 'caret-down' : 'caret-right', { size: 16 }));
      wrapEl.replaceChildren(btn, on ? details(u) : '');
    };
    draw();
    return wrapEl;
  };

  const list = (ud.users || []).filter(u => !isDemo(u));
  return [summary, txGroup(`Користувачі · ${list.length}`, list.length
    ? h('div.tx-rows', list.map(row))
    : h('p.xs.dim.adm-note', 'Ще немає зареєстрованих користувачів.'))];
}

export default async function adminPage(view, r = {}) {
  const sub = r.parts?.[0] || '';
  let showEmails = false, days = 7, data = null, udata = null;
  // Для всіх, крім адміністратора, сторінки «не існує» (власник 2026-11-14): без входу чи без прав — тихо на головну,
  // жодного заголовка чи згадки про адміністрування; заголовок з'являється лише після підтвердження сервером.
  const away = () => go('/home', { replace: true });
  if (!user() || cached()?.ok === false) return away();
  const body = h('div.stack-lg');
  const head = tx({ icon: 'key', wide: true, cls: 'adm-head', label: 'Адміністрування', sub: 'Лише агреговані показники' });
  head.hidden = true;
  view.replaceChildren(h('div.stack-lg', head, body));

  // Двофакторний вхід (js/mfa.js, docs/ops/admin-2fa.md): сервер відповідає 403 mfa_required, коли фактор є, а сесія — без коду (aal1).
  // Тоді — шторка з кодом і повтор того самого запиту; на сторінці (перше завантаження) — картка з кодом замість даних.
  let mfaMod = null, mfa = null;   // mfa: { verified: [...] } або null, доки не завантажено
  const mfaLib = async () => (mfaMod ||= await import('../mfa.js'));
  let asking = null;   // одна шторка на кілька паралельних запитів
  const askCode = () => asking ||= new Promise((resolve) => {
    Promise.all([import('../ui/sheet.js'), mfaLib()]).then(([{ sheet }, M]) => {
      let ok = false, s = null;
      const card = M.codeCard({ onCode: async (code) => { await M.verifyCode(code); ok = true; s.close(); }, onCancel: () => s.close() });
      s = sheet('Двофакторний вхід', card.el, { onClose: () => { asking = null; resolve(ok); } });
      setTimeout(card.focus, 300);
    }).catch(() => { asking = null; resolve(false); });
  });
  const call = async (action, payload) => {
    try { return await ai('admin', action, payload); }
    catch (e) { if (e.code === 'mfa_required' && await askCode()) return ai('admin', action, payload); throw e; }
  };
  const loadMfa = async () => { try { const M = await mfaLib(); mfa = await M.factors(); } catch { mfa = mfa || null; } };
  function codeGate() {
    head.hidden = false; setTitle('Адміністрування');
    mfaLib().then((M) => {
      const card = M.codeCard({ sub: 'Для адміністрування потрібен 6-значний код із застосунку-автентифікатора.',
        onCode: async (code) => { await M.verifyCode(code); await load(true); }, onCancel: () => go('/home', { replace: true }) });
      body.replaceChildren(card.el);
      card.focus();
    });
  }

  const load = async (force = false) => {
    // сесія без коду, а 2FA ввімкнено — спершу код (рівень читається із сесії, без запиту)
    if (await mfaLib().then(M => M.needsCode()).catch(() => false)) return codeGate();
    // переходи між розділами — без повторного завантаження (кеш на хвилину)
    if (!force && memo && Date.now() - memo.at < 60_000) { ({ data, udata, fdata } = memo); mfa = memo.mfa || mfa; head.hidden = false; render(); return; }
    body.replaceChildren(head.hidden ? '' : txRows([txRow({ icon: 'hourglass', label: 'Завантаження…', chevron: false })]));
    try {
      const [st, us] = await Promise.all([
        ai('admin', 'stats', { days: 14 }),
        ai('admin', 'users').catch(() => null),   // стара версія функції без дії `users` — показуємо решту
        ai('admin', 'feedback').catch(() => null),
        loadMfa(),
      ]).then(([a, b, c]) => { fdata = c; return [a, b]; });
      data = st; udata = us;
      memo = { data, udata, fdata, mfa, at: Date.now() };
      remember(true);
      head.hidden = false; setTitle('Адміністрування');
      render();
    } catch (e) {
      if (e.code === 'not_admin' || e.code === 'not_allowed') {
        remember(false);
        away();
      } else if (e.code === 'mfa_required') {
        remember(true);
        codeGate();
      } else {
        // збій мережі: адміністраторові (уже підтвердженому раніше) — «Повторити», решті — нічого не показуємо
        if (!cached()?.ok) return away();
        head.hidden = false;
        body.replaceChildren(txRows([txRow({ icon: 'warning', label: 'Не вдалося завантажити', sub: aiErrorText(e) || 'Торкніться, щоб повторити', onclick: load })]));
      }
    }
  };

  const stat = (v, label) => ({ value: v ?? 0, label });
  const email = (e) => showEmails ? (e || '—') : mask(e);
  const bars = (series, label) => {
    const max = Math.max(1, ...series.map(x => x.n));
    return [
      h('div.bars', { style: { height: '72px' }, role: 'img', 'aria-label': `${label}: ${series.map(x => x.n).join(', ')}` },
        series.map(x => h('i' + (x.n ? '' : '.zero'), { style: { height: `${Math.max(2, x.n / max * 100)}%` }, title: `${dShort(x.day)}: ${x.n}` }))),
      h('div.bars-labels', h('span', dShort(series[0]?.day)), h('span', 'сьогодні')),
    ];
  };
  const wrap = { overflowWrap: 'anywhere', minWidth: 0 };

  // ---------- Звернення користувачів (#/feedback, міграція 0036) ----------
  let fdata = null, fbAll = false;
  const KIND = { bug: 'Помилка', idea: 'Ідея', other: 'Інше', report: 'Скарга' };
  // скарга на повідомлення (міграція 0039): route = 'report:msg:<uuid>' → «Сховати повідомлення» (admin_hide_message)
  const reportMsg = (f) => f.kind === 'report' && /^report:msg:([0-9a-f-]{36})$/.exec(f.route || '')?.[1];
  const hideMsg = async (f, id) => {
    try { const { getSupa } = await import('../supa.js'); const c = await getSupa();
      let { error } = await c.rpc('admin_hide_message', { p_id: id });
      // 2FA (міграція 0057): сесія без коду — та сама шторка з кодом, що й для інших дій, і повтор
      if (error && /mfa_required/.test(error.message || '') && await askCode()) ({ error } = await c.rpc('admin_hide_message', { p_id: id }));
      if (error) throw error;
      f.hidden = true; await fbSet(f, { status: 'done' }); }
    catch (e) { alert('Не вдалося сховати: ' + (e?.message || e)); }
  };
  const fbSet = async (f, patch) => {
    try { await call('feedback_update', { id: f.id, ...patch }); Object.assign(f, patch, patch.reply ? { status: 'done', replied_at: new Date().toISOString() } : {}); render(); }
    catch (e) { alert(aiErrorText(e) || 'Не вдалося'); }
  };
  function replySheet(f) {
    import('../ui/sheet.js').then(({ sheet }) => {
      const inp = h('textarea.input', { rows: 5, maxlength: 2000, placeholder: 'Відповідь — прийде людині push-ем і в дзвіночок', 'aria-label': 'Відповідь' });
      inp.value = f.reply || '';
      let s = null;
      s = sheet(`Відповісти: ${f.name || 'Учень'}`, h('div.stack', h('p.small', { style: wrap }, f.body), inp,
        h('button.btn.primary', { type: 'button', onclick: async () => { const t = inp.value.trim(); if (!t) return inp.focus(); s.close(); await fbSet(f, { reply: t }); } }, 'Надіслати відповідь')));
      setTimeout(() => inp.focus(), 300);
    });
  }
  function feedbackSection(list) {
    const fresh = list.filter(f => f.status === 'new');
    // відкрили сторінку — нові стали «переглянуто» (цифра в дзвіночку зникає)
    for (const f of fresh) call('feedback_update', { id: f.id, status: 'seen' }).then(() => { f.status = 'seen'; }).catch(() => {});
    const shown = fbAll ? list : list.slice(0, 6);
    const row = (f) => h('div.tx-row.adm-fb' + (fresh.includes(f) ? '.on' : ''),
      h('span.tx-body', { style: wrap },
        h('span.tx-l', `${f.name || 'Учень'} · ${KIND[f.kind] || ''}`),
        h('span.tx-s', `${dtShort(f.created_at)}${f.route ? ` · ${f.route}` : ''} · ${f.build || ''}`),
        h('span.small', { style: { whiteSpace: 'pre-wrap', ...wrap } }, f.body),
        f.image ? h('a', { href: f.image, target: '_blank', rel: 'noopener' }, h('img.adm-fb-img', { src: f.image, alt: 'Скріншот', loading: 'lazy' })) : null,
        f.reply ? h('span.tx-s', { style: wrap }, `Ваша відповідь: ${f.reply}`) : null,
        h('span.row', { style: { gap: '6px', flexWrap: 'wrap' } },
          h('button.btn.sm.primary', { type: 'button', onclick: () => replySheet(f) }, f.reply ? 'Змінити відповідь' : 'Відповісти'),
          reportMsg(f) && !f.hidden ? h('button.btn.sm.danger', { type: 'button', onclick: () => hideMsg(f, reportMsg(f)) }, 'Сховати повідомлення') : null,
          f.status !== 'done' ? h('button.btn.sm.soft', { type: 'button', onclick: () => fbSet(f, { status: 'done' }) }, 'Зроблено') : null)),
      txPill(f.status === 'done' ? 'Зроблено' : f.status === 'seen' ? 'Переглянуто' : 'Нове', f.status === 'done' ? 'good' : f.status === 'new' ? 'accent' : ''));
    return txGroup(`Звернення${fresh.length ? ` · ${fresh.length} нових` : ` · ${list.length}`}`, list.length
      ? h('div.tx-rows', ...shown.map(row), shown.length < list.length ? txRow({ icon: 'caret-down', label: `Показати всі · ${list.length}`, chevron: false, cls: 'tx-showall', onclick: () => { fbAll = true; render(); } }) : '')
      : txRows([txRow({ icon: 'envelope-simple', label: 'Звернень поки немає', sub: 'Користувачі пишуть з меню «Я» → конверт', chevron: false })]));
  }

  // собівартість AI (міграція 0041): фактичні токени × ціни платного Gemini (docs/ops/gemini-cost.md); рахується за кнопкою
  let cost = null, costErr = '';
  async function loadCosts() {
    costErr = '';
    try { cost = await call('costs'); } catch (e) { costErr = aiErrorText(e); }
    render();
  }
  function costSection() {
    const usd = (x) => `$${x < 10 ? x.toFixed(2) : Math.round(x)}`;
    if (!cost) return txGroup('Собівартість AI', [costErr ? h('div.xs.adm-note', costErr) : null,
      txGrid([tx({ icon: 'chart-line-up', label: 'Порахувати за 30 днів', onclick: loadCosts })], 1)]);
    const byModel = {};
    let total = 0;
    for (const r of cost.rows) {
      const c = tokenCost(r.model, r);
      total += c;
      const k = `${r.kind} · ${r.model}`;
      byModel[k] ||= { calls: 0, usd: 0 };
      byModel[k].calls += r.calls; byModel[k].usd += c;
    }
    const days = new Set(cost.rows.map(r => r.day)).size || 1;
    const rows = Object.entries(byModel).sort((a, b) => b[1].usd - a[1].usd)
      .map(([k, v]) => txRow({ label: k, sub: `${v.calls} викл.`, end: h('b.small', usd(v.usd)) }));
    return txGroup(`Собівартість AI · ${days} дн. обліку`, [
      txKpis([stat(usd(total), 'усього за платним тарифом'), stat(usd(total / days * 30), '≈ за місяць'),
        stat(cost.people ? usd(total / days * 30 / cost.people) : '—', 'на учня за місяць')]),
      rows.length ? txRows(rows) : h('div.xs.dim.adm-note', 'Облік токенів почався 28.11 — дані з\'являться після перших занять.'),
      h('p.xs.dim.adm-note', `Ціни — попередні (docs/ops/gemini-cost.md). Учнів з AI за 30 днів: ${cost.people}, голосу: ${cost.voiceMin} хв.`),
    ]);
  }

  // «Підписки» (18.12): учні за рівнями, продажі App Store, останні зміни — без імен (дія admin `subs`)
  let subs = null, subsErr = '';
  async function loadSubs() {
    subsErr = '';
    try { subs = await call('subs'); } catch (e) { subsErr = aiErrorText(e); }
    render();
  }
  const TIER_LABEL = { trial: 'Пробний тиждень', plus: 'Plus', premium: 'Premium', max: 'Max', lifetime: 'Пожиттєвий Premium', ended: 'Завершені' };
  const SUB_STATUS = { active: 'активна', grace: 'пільговий період', expired: 'завершилась', revoked: 'відкликана', refunded: 'повернення' };
  function subsSection(total) {
    if (!subs) return txGroup('Підписки', [subsErr ? h('div.xs.adm-note', subsErr) : txRows([txRow({ icon: 'hourglass', label: 'Завантаження…', chevron: false })])]);
    const tr = subs.tiers || {};
    const free = total != null ? Math.max(0, total - (subs.withSub || 0)) : null;
    const plan = (id) => String(id).replace('com.speakavo.app.', '').replace('.', ' · ');
    const prods = Object.entries(subs.products || {}).sort((a, b) => b[1] - a[1]);
    const sb = Object.entries(subs.sandbox || {});
    return [
      txGroup('Зараз', txKpis([stat(subs.paying, 'платять'), stat(tr.trial, 'пробний тиждень'), stat(tr.lifetime, 'пожиттєвий'), stat(free, 'безкоштовно')])),
      txGroup('Платні за тарифами', txKpis([stat(tr.plus, 'Plus'), stat(tr.premium, 'Premium'), stat(tr.max, 'Max')], 3)),
      prods.length ? txGroup('Продукти App Store', txRows(prods.map(([k, v]) => txRow({ icon: 'shopping-cart', label: plan(k), chevron: false, end: h('b.small', String(v)) })))) : null,
      txGroup('Останні зміни', (subs.recent || []).length ? txRows(subs.recent.slice(0, 8).map(r => txRow({ icon: r.trial ? 'hourglass' : 'shopping-cart',
        label: `${plan(r.product)} · ${t(TIER_LABEL[r.tier] || r.tier)}`,
        sub: [dtShort(r.at), t(SUB_STATUS[r.status] || r.status), r.expires_at ? `до ${dShort(r.expires_at)}` : '', r.env === 'Sandbox' ? 'тест' : ''].filter(Boolean).join(' · '),
        chevron: false }))) : h('p.xs.dim.adm-note', 'Покупок у App Store ще не було.')),
      sb.length ? h('p.xs.dim.adm-note', `Тестові покупки (Sandbox) не враховано: ${sb.map(([k, v]) => `${t(TIER_LABEL[k] || k)} ${v}`).join(', ')}.`) : null,
      txGrid([tx({ icon: 'arrow-clockwise', label: 'Оновити', onclick: loadSubs })], 1),
    ];
  }

  // резервні копії (міграція 0040): щоденні зашифровані знімки бази в приватному бакеті; завантажити файл — копія поза Supabase
  let bk = null, bkBusy = false, bkErr = '';
  // Модерація (план юридичного захисту T15, R4): реєстрація нових людей, журнал дій адміністратора, запис звернення до поліції
  let mod = null, modErr = '';
  async function loadMod(change) {
    modErr = '';
    try {
      const [sg, lg] = await Promise.all([call('signup', typeof change?.open === 'boolean' ? change : {}), call('modlog', change?.note ? { id: change.police ? 'police' : 'note', reason: change.note } : {})]);
      mod = { open: sg.open, appOpen: sg.appOpen === true, log: lg.log || [] };
    } catch (e) { modErr = aiErrorText(e); }
    render();
  }
  const MOD_ACT = { hide_message: 'Сховано повідомлення', delete_account: 'Видалено акаунт', block: 'Заблоковано', report_reviewed: 'Скаргу розглянуто', report_police: 'Повідомлено поліцію', signup_open: 'Реєстрацію відкрито', signup_closed: 'Реєстрацію закрито', note: 'Нотатка' };
  function modSection() {
    if (!mod) return txGroup('Модерація', [modErr ? h('div.xs.adm-note', modErr) : null, txGrid([tx({ icon: 'warning-circle', label: 'Показати', onclick: () => loadMod() })], 1)]);
    const rows = mod.log.slice(0, 12).map(r => txRow({ icon: 'warning-circle', label: t(MOD_ACT[r.action] || r.action) + (r.target === 'app' ? ` · ${t('застосунок')}` : r.target === 'web' ? ` · ${t('сайт')}` : ''), sub: [dtShort(r.created_at), r.reason].filter(Boolean).join(' · '), chevron: false }));
    return txGroup('Модерація', [
      txGrid([
        // окремо застосунок і сайт (власник 13.12: реєстрація — лише там, де працює оплата; міграція 0068)
        tx({ icon: mod.appOpen ? 'user-plus' : 'x-circle', label: mod.appOpen ? 'Застосунок: реєстрація відкрита' : 'Застосунок: реєстрацію закрито', sub: mod.appOpen ? 'Дотик — закрити' : 'Дотик — відкрити',
          onclick: () => { if (confirm(mod.appOpen ? 'Закрити реєстрацію в застосунку?' : 'Відкрити реєстрацію в застосунку?')) loadMod({ target: 'app', open: !mod.appOpen }); } }),
        tx({ icon: mod.open ? 'user-plus' : 'x-circle', label: mod.open ? 'Сайт: реєстрація відкрита' : 'Сайт: реєстрацію закрито', sub: mod.open ? 'Дотик — закрити' : 'Дотик — відкрити',
          onclick: () => { if (confirm(mod.open ? 'Закрити реєстрацію на сайті?' : 'Відкрити реєстрацію на сайті?')) loadMod({ target: 'web', open: !mod.open }); } }),
        tx({ icon: 'pencil-line', label: 'Записати в журнал', sub: 'напр. звернення до поліції', onclick: () => {
          const note = prompt('Що сталося й що зроблено (для журналу модерації)?'); if (!note || note.trim().length < 3) return;
          loadMod({ note: note.trim(), police: confirm('Це звернення до поліції (Кіберполіція / INHOPE)?') });
        } })], 2),
      rows.length ? txRows(rows) : h('p.xs.dim.adm-note', 'Журнал порожній.'),
      h('p.xs.dim.adm-note', 'Незаконний вміст (зокрема матеріали насильства над дітьми): сховати, не пересилати й не завантажувати, зберегти дані, повідомити Кіберполіцію (cyberpolice.gov.ua, 102) і гарячу лінію INHOPE країни учня — docs/legal/illegal-content.md.'),
    ]);
  }

  async function loadBackups(now = false) {
    bkBusy = true; bkErr = ''; render();
    try { bk = await call(now ? 'backup_now' : 'backups'); } catch (e) { bkErr = aiErrorText(e); }
    bkBusy = false; render();
  }
  // Копії поза Supabase (GitHub Actions → Cloudflare R2, міграція 0043): стан трьох завдань або кроки налаштування
  function offsiteBlock(bk) {
    const o = bk.offsite || {}, ok = o.lastOk || {};
    const row = (k, label, icon) => {
      const e = o[k];
      const sub = e ? [dtShort(e.at), e.bytes ? `${Math.round(e.bytes / 1024)} КБ` : '', e.counts ? Object.entries(e.counts).map(([a, b]) => `${a} ${b}`).join(', ') : '', !e.ok && e.detail ? e.detail : ''].filter(Boolean).join(' · ') : 'ще не було';
      return txRow({ icon, label, sub, pill: e ? { text: e.ok ? 'так' : 'збій', tone: e.ok ? 'good' : 'bad' } : undefined });
    };
    if (!o.db) return h('details.adm-note', h('summary.xs', 'Поза Supabase: не налаштовано — як увімкнути'),
      h('div.xs.dim', { style: { ...wrap } }, 'GitHub → Settings → Secrets and variables → Actions → додати секрети (docs/ops/backup.md, крок за кроком): SUPABASE_DB_URL, R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, BACKUP_PASSPHRASE (= ключ нижче), OFFSITE_SECRET:'),
      bk.offsiteSecret ? h('pre.xs', { style: { whiteSpace: 'pre-wrap', ...wrap, margin: '4px 0 0' } }, bk.offsiteSecret) : null);
    return txRows([row('db', 'Повна копія бази (R2)', 'download-simple'), row('files', 'Файли: голосові, скріншоти (R2)', 'microphone'), row('restore', 'Перевірка відновлення', 'check-circle')]);
  }

  function backupSection() {
    const rows = (bk?.files || []).map(f => txRow({ icon: 'download-simple', label: f.path.replace(/^(daily|weekly)\//, '').replace('.meb', ''),
      sub: f.path.startsWith('weekly') ? 'Тижнева · 28 днів' : 'Щоденна · 7 днів', href: f.url || undefined, attrs: f.url ? { download: '', target: '_blank', rel: 'noopener' } : {} }));
    return txGroup('Резервні копії', [
      bk ? (rows.length ? txRows(rows) : h('div.xs.dim.adm-note', 'Копій ще немає — перша з\'явиться вночі.')) : null,
      bk?.made ? h('div.xs.dim.adm-note', `Копію зроблено · ${Math.round(bk.made.bytes / 1024)} КБ`) : null,
      bkErr ? h('div.xs.adm-note', bkErr) : null,
      txGrid([
        tx({ icon: 'arrow-clockwise', label: bk ? 'Оновити' : 'Показати копії', onclick: () => !bkBusy && loadBackups() }),
        tx({ icon: 'plus', label: bkBusy ? 'Зачекайте…' : 'Зробити копію зараз', onclick: () => !bkBusy && loadBackups(true) })], 2),
      bk?.key ? h('details', h('summary.xs.dim', 'Ключ розшифрування — збережіть у менеджері паролів'), h('pre.xs', { style: { whiteSpace: 'pre-wrap', ...wrap, margin: '4px 0 0' } }, bk.key)) : null,
      bk ? offsiteBlock(bk) : null,
      h('p.xs.dim.adm-note', 'Щоночі автоматично: копія в Supabase (7 днів + тижневі 28) і, після налаштування, повна копія поза Supabase. Відновлення — docs/ops/backup.md.'),
    ]);
  }

  // Адмінка — огляд із плитками, кожен розділ — окрема сторінка #/admin/<розділ> (власник 2026-11-29: «журнали окремими сторінками… компактно»)
  const PAGES = {
    feedback: 'Звернення', users: 'Користувачі', moderation: 'Модерація', errors: 'Помилки', ai: 'AI й собівартість', backups: 'Резервні копії', activity: 'Активність',
    mail: 'Розсилки', security: 'Безпека', subs: 'Підписки',
  };
  // Розсилки (функція mail, міграція 0062): той самий 2FA-повтор, що й для admin
  const callMail = async (action, payload) => {
    try { return await ai('mail', action, payload, { noConsent: true }); }
    catch (e) { if (e.code === 'mfa_required' && await askCode()) return ai('mail', action, payload, { noConsent: true }); throw e; }
  };
  const mailUi = mailAdmin(callMail, () => render());

  // ---------- Безпека: двофакторний вхід (TOTP) ----------
  let enr = null, secBusy = false, secMsg = '', secOff = null;   // enr: { id, qr, secret } — підключення в процесі; secOff — id фактора, що вимикаємо
  const secErr = (t) => t ? h('div.feedback.no', { role: 'alert' }, t) : null;
  async function startEnroll() {
    if (secBusy) return;
    secBusy = true; secMsg = ''; render();
    try { enr = await (await mfaLib()).enroll(); }
    catch (e) { secMsg = 'Не вдалося почати: ' + (e?.message || e); }
    secBusy = false; render();
  }
  function securitySection() {
    if (!mfa) { loadMfa().then(() => { if (mfa) render(); }); return txGroup('Двофакторний вхід', txRows([txRow({ icon: 'hourglass', label: 'Завантаження…', chevron: false })])); }
    const on = mfa.verified.length > 0;
    const status = txRows([txRow({ icon: on ? 'seal-check' : 'warning', cls: on ? '' : 'adm-alert', label: on ? 'Двофакторний вхід увімкнено' : 'Двофакторний вхід вимкнено',
      sub: on ? 'Після пароля — код із застосунку-автентифікатора' : 'Увімкніть: без коду ніхто не відкриє адміністрування навіть з вашим паролем',
      pill: on ? { text: 'увімкнено', tone: 'good' } : { text: 'вимкнено', tone: 'warn' }, chevron: false })]);
    if (enr) {
      const M = mfaMod;
      const secret = h('code.small', { style: { overflowWrap: 'anywhere', userSelect: 'all', fontVariantNumeric: 'tabular-nums' } }, enr.secret.replace(/(.{4})/g, '$1 ').trim());
      const copy = h('button.btn.sm.soft', { type: 'button', onclick: async (e) => {
        const b = e.currentTarget;
        try { await navigator.clipboard.writeText(enr.secret); b.textContent = 'Скопійовано'; } catch { b.textContent = 'Виділіть і скопіюйте вручну'; }
      } }, ic('copy', { size: 16 }), ' Копіювати ключ');
      const card = M.codeForm({ id: 'mfa-enroll', submitLabel: 'Увімкнути',
        onCode: async (code) => { await M.verifyCode(code, enr.id); enr = null; mfa = null; await loadMfa(); memo = null; render(); },
        onCancel: async () => { const id = enr.id; enr = null; render(); await M.cancelEnroll(id); } });
      const step = (n, t) => h('div.row', { style: { gap: '10px', alignItems: 'baseline' } }, h('b.small', `${n}.`), h('span.small', t));
      setTimeout(() => card.focus(), 0);
      return txGroup('Увімкнути двофакторний вхід', h('section.card.stack.adm-card',
        step(1, 'Відкрийте застосунок-автентифікатор (Google Authenticator, Microsoft Authenticator, 1Password тощо) і відскануйте QR-код.'),
        enr.qr ? h('img', { src: enr.qr, alt: 'QR-код для застосунку-автентифікатора', width: 180, height: 180,
          style: { width: '180px', height: '180px', alignSelf: 'center', background: '#fff', padding: '8px', borderRadius: '12px' } }) : null,
        step(2, 'Не вдається відсканувати? Додайте ключ вручну:'),
        h('div.row', { style: { gap: '8px', alignItems: 'center', flexWrap: 'wrap' } }, secret, copy),
        step(3, 'Введіть 6-значний код, який показує застосунок.'),
        card.el));
    }
    if (secOff) {
      const M = mfaMod;
      const card = M.codeCard({ title: 'Вимкнути двофакторний вхід?', sub: 'Для підтвердження введіть поточний код. Після вимкнення для входу знову достатньо пароля.',
        submitLabel: 'Вимкнути', onCode: async (code) => { await M.disable(secOff, code); secOff = null; mfa = null; await loadMfa(); memo = null; render(); },
        onCancel: () => { secOff = null; render(); } });
      setTimeout(() => card.focus(), 0);
      return [status, card.el];
    }
    const rows = mfa.verified.map(f => txRow({ icon: 'key', label: f.friendly_name || 'Застосунок-автентифікатор', sub: `додано ${dShort(f.created_at)}`, chevron: false,
      end: h('button.btn.sm.ghost', { type: 'button', style: { color: 'var(--bad)' }, onclick: () => {
        if (!confirm('Вимкнути двофакторний вхід? Адміністрування знову відкриватиметься лише паролем.')) return;
        secOff = f.id; render();
      } }, 'Вимкнути') }));
    return [status,
      on ? txGroup('Застосунки-автентифікатори', txRows(rows)) : txGrid([tx({ icon: 'key', wide: true, label: secBusy ? 'Зачекайте…' : 'Увімкнути двофакторний вхід',
        sub: 'QR-код → код із застосунку', onclick: startEnroll })], 1),
      secErr(secMsg),
      h('p.xs.dim.adm-note', 'Загубили телефон — відновлення: docs/ops/admin-2fa.md.')];
  }
  const back = () => txRows([txRow({ icon: 'arrow-left', label: 'Адміністрування', href: '#/admin', chevron: false })]);
  function render() {
    const s = data.stats || {}, u = s.users || {}, t = s.ai_totals || {}, lim = data.limits || {};
    const today = s.today;
    if (PAGES[sub]) setTitle(PAGES[sub]);
    head.style.display = 'none';   // заголовок дублював шапку — компактно (власник 2026-11-29)
    const page = (...parts) => body.replaceChildren(back(), ...parts.filter(Boolean));

    if (sub === 'security') { const sec = securitySection(); return page(...(Array.isArray(sec) ? sec : [sec])); }
    if (sub === 'feedback') return page(fdata?.feedback ? feedbackSection(fdata.feedback) : h('p.xs.dim.adm-note', 'Звернень немає.'));
    if (sub === 'moderation') { if (!mod && !modErr) loadMod(); return page(modSection()); }
    if (sub === 'mail') return page(...mailUi.render());
    if (sub === 'subs') { if (!subs && !subsErr) loadSubs(); return page(...subsSection(u.total)); }
    if (sub === 'backups') { if (!bk && !bkBusy && !bkErr) loadBackups(); return page(backupSection()); }
    if (sub === 'users') {
      const people = udata?.users ? usersSection(udata.users, udata.limits || lim, udata.budget) : [];
      return page(...people,
        udata?.chats ? txGroup('Переписка друзів · лише кількість', txKpis([
          stat(udata.chats.today, 'повідомлень за добу'), stat(udata.chats.week, 'за 7 днів'), stat(udata.chats.senders_week, 'пишуть'),
          stat(udata.chats.groups, 'груп'), stat(udata.chats.voice_week, 'голосових'), stat(udata.chats.fixes_week, 'виправлень'),
        ])) : null,
        txGrid([tx({ icon: showEmails ? 'eye-slash' : 'eye', label: showEmails ? 'Сховати email' : 'Показати email', attrs: { 'aria-pressed': String(showEmails) }, onclick: () => { showEmails = !showEmails; render(); } })], 1));
    }
    if (sub === 'errors') {
      const top = s.errors?.top || [];
      return page(txGroup(`За 7 днів · ${s.errors?.total7 ?? 0} · сьогодні ${s.errors?.today ?? 0}`, top.length
        ? h('div.list', top.map(e => h('div.list-row', { style: { display: 'block' } },
          h('div.small', { style: wrap }, e.msg),
          h('div.sub', `${e.n}× · ${e.users} ${e.users === 1 ? 'користувач' : 'користувачів'} · останнє ${dtShort(e.last_at)} · ${e.route || '—'} · ${e.ua || '—'} · збірка ${e.build || '—'}`),
          e.stack ? h('details', h('summary.xs.dim', 'Стек'), h('pre.xs', { style: { whiteSpace: 'pre-wrap', ...wrap, margin: '4px 0 0' } }, e.stack)) : null)))
        : h('div.xs.dim.adm-note', 'Помилок не зафіксовано.')));
    }
    if (sub === 'ai') {
      if (!cost && !costErr) loadCosts();
      const from = new Date(Date.parse(today) - (days - 1) * 864e5).toISOString().slice(0, 10);
      const byDay = {};
      for (const r of (s.ai_usage || []).filter(r => r.day >= from)) (byDay[r.day] ||= []).push(r);
      return page(
        txGroup('Сьогодні · за 7 днів', [
          txKpis([stat(`${t.text_today ?? 0} · ${t.text7 ?? 0}`, `текст (ліміт ${lim.textCalls ?? '—'}/день)`), stat(`${t.tts_today ?? 0} · ${t.tts7 ?? 0}`, `озвучення (ліміт ${lim.ttsCalls ?? '—'})`)], 2),
          txKpis([stat(`${t.live_today ?? 0} · ${t.live7 ?? 0}`, `токени Live (ліміт ${lim.liveTokens ?? '—'})`), stat(`${mins(t.voice_sec_today)} · ${mins(t.voice_sec7)}`, 'голос')], 2)]),
        costSection(),
        h('section.tx-group',
          h('div.tx-label-row', h('h2.tx-label', 'За користувачами й днями'),
            h('div.seg.adm-seg', { role: 'group', 'aria-label': 'Період' },
              [7, 14].map(n => h('button', { type: 'button', 'aria-pressed': String(days === n), onclick: () => { days = n; render(); } }, `${n} дн.`)))),
          Object.keys(byDay).length
            ? h('div.list', Object.entries(byDay).sort((a, b) => b[0].localeCompare(a[0])).flatMap(([day, rows]) => [
              h('div.list-row', h('b.small', day === today ? 'Сьогодні' : dShort(day))),
              ...rows.map(r => h('div.list-row', h('div.grow', { style: wrap }, h('div.small', email(r.email)),
                h('div.sub', `текст ${r.text_calls} · озвучення ${r.tts_calls} · Live ${r.live_tokens} · голос ${mins(r.voice_seconds)}`)))),
            ]))
            : h('div.xs.dim.adm-note', 'За цей період викликів AI не було.')));
    }
    if (sub === 'activity') {
      // «Активність» (власник 2026-11-29: «де вся інфа?»): цифри, графіки, чим займаються, хто займався, усі акаунти
      const people = (udata?.users?.users || []).filter(x => !isDemo(x));
      const sum = udata?.users?.summary || {};
      const byType = {};
      for (const x of people) for (const t of x.by_type || []) byType[t.type] = (byType[t.type] || 0) + (t.sec7 || 0);
      const types = Object.entries(byType).filter(([, v]) => v >= 60).sort((x, y) => y[1] - x[1]);
      const tmax = Math.max(1, ...types.map(([, v]) => v));
      const active = people.filter(x => (x.sec7 || 0) > 0).sort((x, y) => y.sec7 - x.sec7);
      const idle = people.filter(x => !(x.sec7 > 0));
      const acc = (s.user_list || []).filter(x => !/@myenglish\.(test|app)$/i.test(x.email || ''));
      return page(
        txGroup('Зараз', txKpis([
          stat(u.active_today, 'активні сьогодні'), stat(u.active7, 'за 7 днів'), stat(u.active30, 'за 30 днів'),
          stat(u.total, 'усього акаунтів'), stat(u.signups7, 'нових за 7 днів'), stat(Math.round((sum.sec7 || 0) / 3600), 'год занять за 7 днів')])),
        txGroup('Реєстрації й активність за 14 днів', h('section.card.stack.adm-card',
          h('div.xs.dim', 'Реєстрації'), ...bars(s.signups_by_day || [], 'Реєстрації по днях'),
          h('div.xs.dim', 'Активні користувачі'), ...bars(s.active_by_day || [], 'Активні по днях'))),
        types.length ? txGroup('Чим займаються · 7 днів', h('section.card.stack.adm-card', types.map(([k, v]) =>
          h('div.stack', { style: { gap: '4px' } },
            h('div.row', { style: { justifyContent: 'space-between' } }, h('span.small', typeName(k)), h('span.xs.dim', dur(v))),
            h('div.adm-meter', h('i', { style: { width: `${Math.max(3, v / tmax * 100)}%` } })))))) : null,
        txGroup(`Хто займався · 7 днів · ${active.length}`, active.length
          ? h('div.list', active.map(x => h('a.list-row', { href: '#/admin/users' },
            h('div.grow', { style: wrap },
              h('div.small', h('b', x.name || 'Учень'), x.level ? ` · ${lvLabel(x.level)}` : ''),
              h('div.sub', [`${dur(x.sec7)} за 7 дн.`, `останнє ${dShort(x.last_active)}`,
                (x.by_type || []).filter(t => (t.sec7 || 0) >= 60).sort((m, n) => n.sec7 - m.sec7).slice(0, 2).map(t => typeName(t.type)).join(', ')].filter(Boolean).join(' · '))),
            spark(x.days7))))
          : h('p.xs.dim.adm-note', 'За тиждень ніхто не займався.')),
        idle.length ? txGroup(`Не займались 7 днів · ${idle.length}`, h('div.list', idle.map(x => h('div.list-row', h('div.grow', { style: wrap },
          h('div.small', x.name || 'Учень'), h('div.sub', `востаннє ${dShort(x.last_active)} · усього ${dur(x.sec_total)} · з ${dShort(x.created_at)}`)))))) : null,
        txGroup(`Акаунти · ${acc.length}`, [
          h('div.list', acc.map(x => h('div.list-row', h('div.grow', { style: wrap },
            h('div.small', email(x.email)),
            h('div.sub', `реєстрація ${dShort(x.created_at)} · вхід ${dShort(x.last_sign_in_at)} · активність ${dShort(x.last_active)} · ${mins(x.sec7)} за 7 дн.`))))),
          txGrid([tx({ icon: showEmails ? 'eye-slash' : 'eye', label: showEmails ? 'Сховати email' : 'Показати email', attrs: { 'aria-pressed': String(showEmails) }, onclick: () => { showEmails = !showEmails; render(); } })], 1)]));
    }

    // ---------- Огляд: три цифри й плитки розділів ----------
    setTitle('Адміністрування');
    const fbNew = (fdata?.feedback || []).filter(f => f.status === 'new').length;
    const reports = (fdata?.feedback || []).filter(f => f.kind === 'report' && f.status !== 'done').length;
    const err7 = s.errors?.total7 ?? 0;
    const tile = (id, icon, sub2, tone) => tx({ icon, label: PAGES[id], sub: sub2, href: `#/admin/${id}`, ...(tone ? { cls: `adm-${tone}` } : {}) });
    const no2fa = mfa && !mfa.verified.length;
    body.replaceChildren(
      // поки адміністратор без 2FA — нагадування першим рядком (сервер без фактора пускає й без коду)
      // replaceChildren(null) малює текст «null» (13.12, після ввімкнення 2FA) — тому розгортаємо масив
      ...(no2fa ? [txRows([txRow({ icon: 'warning', cls: 'adm-alert', label: 'Увімкніть двофакторний вхід', sub: 'Захистить адміністрування, якщо пароль стане відомий іншим', href: '#/admin/security' })])] : []),
      txKpis([stat(u.active_today, 'активні сьогодні'), stat(u.active7, 'за 7 днів'), stat(u.signups7, 'нових за тиждень')]),
      txGrid([
        tile('feedback', 'envelope-simple', fbNew || reports ? [fbNew ? `${fbNew} нових` : '', reports ? `скарг ${reports}` : ''].filter(Boolean).join(' · ') : 'нових немає', fbNew || reports ? 'alert' : ''),
        tile('subs', 'star', 'тарифи й покупки'),
        tile('users', 'users-three', `акаунтів: ${(udata?.users?.users || []).filter(x => !isDemo(x)).length || u.total || 0}`),
        tile('moderation', 'warning-circle', 'реєстрація, журнал'),
        tile('errors', 'warning', err7 ? `${err7} за 7 днів` : 'немає', err7 ? 'alert' : ''),
        tile('ai', 'chart-line-up', `сьогодні ${t.text_today ?? 0} викл. · ${mins(t.voice_sec_today)}`),
        tile('backups', 'download-simple', 'копії й ключ'),
        tile('activity', 'chart-pie-slice', 'хто й чим займається'),
        tile('mail', 'paper-plane-right', 'листи учням'),
        tile('security', no2fa ? 'warning' : 'key', !mfa ? 'двофакторний вхід' : no2fa ? '2FA вимкнено' : '2FA увімкнено', no2fa ? 'alert' : ''),
        tx({ icon: 'arrow-clockwise', label: 'Оновити', sub: `дані ${dtShort(s.generated_at)}`, onclick: () => load(true) })], 2));
  }

  await load();
}
