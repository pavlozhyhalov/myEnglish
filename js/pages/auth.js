// Вхід / реєстрація / відновлення пароля (Supabase Auth, email + пароль)
// Маршрути: #/auth (вкладки «Увійти» · «Зареєструватися»; ?tab=up — одразу реєстрація), #/auth/forgot (лист для зміни пароля),
// #/auth/reset (новий пароль після переходу з листа), для того, хто увійшов, — акаунт і «Змінити пароль».
import { h, ic } from '../ui/dom.js';
import { takePending } from '../invite.js';
import { S } from '../strings.js';
import { signIn, signUp, user, signOut, resetPassword, updatePassword, recoveryPending, clearRecovery } from '../supa.js';
import * as store from '../store.js';
import { toast } from '../ui/toast.js';
import { go } from '../router.js';
import { setTitle } from '../ui/shell.js';
import { txGroup, txRow, txRows, txPrimary, txResult } from '../ui/tiles.js';
import { DOCS_VERSION } from './about.js';
import { PREMIUM } from '../premium.js';
import { signupOpen } from '../guest.js';
import { exportMyData, deleteAccount } from '../account.js';
import { setAiConsent, AI_CONSENT_V } from '../aiconsent.js';
import { logConsent, needsTransferConsent, XFER_V } from '../consent.js';
import { appleAvailable, appleEnabled, appleSignIn, appleCredential, appleName, appleOnly, usesApple, lastAppleCode } from '../appleauth.js';

const MIN_LEN = 8;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RESEND_SEC = 60;
const LAST_EMAIL = 'me:last-email';
const MIN_AGE = 18;                      // умови Gemini API й Vertex AI (2026-11-28) — лише 18+
const AGE_BLOCK = 'me:age-block';        // невдала перевірка віку — повтор на цьому пристрої через добу
const ageBlocked = () => { try { return Date.now() - Number(localStorage.getItem(AGE_BLOCK) || 0) < 864e5; } catch { return false; } };
/** Повних років на сьогодні за датою 'YYYY-MM-DD' (null — некоректна дата) */
export function ageFrom(iso, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < mo || (now.getMonth() + 1 === mo && now.getDate() < d)) age--;
  return age;
}
// Поширені поштові домени — підказка, якщо в адресі опечатка (gmial.com → gmail.com)
const MAIL_DOMAINS = ['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'me.com', 'yahoo.com', 'proton.me', 'protonmail.com',
  'ukr.net', 'i.ua', 'meta.ua', 'wp.pl', 'o2.pl', 'onet.pl', 'interia.pl', 'gmx.de', 'gmx.com', 'web.de', 'yandex.com', 'mail.com', 'aol.com', 'hotmail.es', 'yahoo.es', 'uol.com.br', 'bol.com.br', 'terra.com.br'];
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/** Запропонувати виправлену адресу, якщо домен схожий на поширений (не збігається, відстань ≤ 2) */
export function emailSuggest(email) {
  const m = /^([^@\s]+)@([^@\s]+)$/.exec(String(email || '').trim().toLowerCase());
  if (!m || MAIL_DOMAINS.includes(m[2])) return '';
  let best = '', bd = 3;
  for (const d of MAIL_DOMAINS) { const x = lev(m[2], d); if (x < bd) { bd = x; best = d; } }
  return best && bd <= 2 ? `${m[1]}@${best}` : '';
}

const WEB_CLOSED = 'На сайті реєстрація відкриється згодом. Створіть акаунт у застосунку Speakavo для iPhone (App Store) — і входьте тут тим самим email.';
/** Зрозумілий текст помилки Supabase Auth */
function errText(err) {
  const m = String(err?.message || err || '');
  if (/invalid login/i.test(m)) return 'Неправильний email або пароль.';
  if (/not confirmed/i.test(m)) return 'Email ще не підтверджено — перевірте пошту.';
  // сайт: реєстрація відкриється з оплатою на сайті (рішення 2026-12-13); зараз акаунт створюють у застосунку iPhone — і входять тут тим самим email
  if (/signups are closed/i.test(m)) return globalThis.Capacitor?.isNativePlatform?.() ? 'Зараз нові акаунти — лише за запрошенням. Запросити: support@speakavo.com' : WEB_CLOSED;
  if (/too many signups|database error saving new user/i.test(m)) return 'Сьогодні вже зареєструвалось забагато людей — спробуйте завтра.';
  if (/already registered|already been registered|user already exists/i.test(m)) return 'Такий email уже зареєстровано — увійдіть або відновіть пароль.';
  if (/should be different|same.*password/i.test(m)) return 'Новий пароль має відрізнятися від старого.';
  if (/leaked password/i.test(m)) return LEAKED;
  if (/weak|pwned|leaked|compromised/i.test(m)) return 'Цей пароль занадто простий або вже траплявся у витоках — оберіть інший.';
  if (/password.*(at least|short|characters)/i.test(m)) return `Пароль має містити щонайменше ${MIN_LEN} символів.`;
  if (/rate limit|too many requests|security purposes|only request this after/i.test(m)) return 'Забагато спроб. Зачекайте хвилину й спробуйте ще раз.';
  if (/expired|invalid.*(token|link)|otp/i.test(m)) return 'Посилання застаріло або вже використане. Надішліть лист ще раз.';
  if (/session missing|not authenticated|jwt/i.test(m)) return 'Сесія відновлення завершилась. Надішліть лист ще раз.';
  if (/email_address_invalid|address.*invalid|not authorized|email.*not allowed/i.test(m) || err?.code === 'email_address_invalid') return 'На цю адресу не вдалося надіслати лист. Перевірте email або напишіть власнику застосунку.';
  if (/fetch|network|failed to load/i.test(m)) return 'Немає з\'єднання з сервером. Перевірте інтернет.';
  return `${S.err.generic} (${m})`;
}

/** Пароль траплявся у витоках (Have I Been Pwned, k-анонімність: іде лише 5 символів SHA-1, не пароль). Збій мережі — null (не блокуємо).
 *  Supabase Advisors 2026-11-29: «Leaked password protection» на сервері — лише в платному плані, тож перевірка на пристрої */
export async function pwnedCount(pass) {
  try {
    const d = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(pass));
    const hex = [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch(`https://api.pwnedpasswords.com/range/${hex.slice(0, 5)}`, { signal: ctl.signal }).finally(() => clearTimeout(t));
    if (!r.ok) return null;
    const line = (await r.text()).split('\n').find(l => l.startsWith(hex.slice(5)));
    return line ? Number(line.split(':')[1]) || 0 : 0;
  } catch { return null; }
}
const LEAKED = 'Цей пароль траплявся у витоках даних інших сервісів — оберіть інший.';

/** Поле пароля з кнопкою «показати/сховати» і підказкою про Caps Lock */
function passField({ id, label, autocomplete, placeholder = '' }) {
  const input = h('input.input', { type: 'password', id, autocomplete, required: true, placeholder, autocapitalize: 'off', spellcheck: 'false', 'aria-describedby': `${id}-caps` });
  const eye = h('button.icon-btn.auth-eye', { type: 'button', 'aria-controls': id });
  const caps = h('div.xs.auth-caps', { id: `${id}-caps`, hidden: true }, 'Увімкнено Caps Lock');
  const paint = (shown) => {
    eye.setAttribute('aria-pressed', String(shown));
    eye.setAttribute('aria-label', shown ? 'Сховати пароль' : 'Показати пароль');
    eye.replaceChildren(ic(shown ? 'eye-slash' : 'eye', { size: 20 }));
  };
  eye.addEventListener('click', () => {
    const shown = input.type === 'password';
    input.type = shown ? 'text' : 'password';
    paint(shown);
    // курсор лишається в полі й у кінці тексту
    input.focus({ preventScroll: true });
    try { input.setSelectionRange(input.value.length, input.value.length); } catch { /* */ }
  });
  const onKey = (e) => { if (e.getModifierState) caps.hidden = !e.getModifierState('CapsLock'); };
  input.addEventListener('keydown', onKey);
  input.addEventListener('keyup', onKey);
  input.addEventListener('blur', () => { caps.hidden = true; });
  paint(false);
  const field = h('div.field', h('label', { for: id }, label), h('div.auth-pass', input, eye), caps);
  return { field, input, hide: () => { input.type = 'password'; paint(false); } };
}

/** Оцінка надійності пароля: 0–4 і підказка */
function strength(p) {
  if (!p) return { score: 0, text: '' };
  let s = 0;
  if (p.length >= MIN_LEN) s++;
  if (p.length >= 12) s++;
  if (/[a-zа-яіїєґ]/.test(p) && /[A-ZА-ЯІЇЄҐ]/.test(p)) s++;
  if (/\d/.test(p)) s++;
  if (/[^\p{L}\p{N}]/u.test(p)) s++;
  if (/^(.)\1+$/.test(p) || /^(12345678|password|qwerty|11111111)/i.test(p)) s = 0;
  const score = p.length < MIN_LEN ? 0 : Math.min(4, s);
  const text = p.length < MIN_LEN ? `Ще ${MIN_LEN - p.length} — мінімум ${MIN_LEN} символів` : ['Слабкий', 'Слабкий', 'Нормальний', 'Добрий', 'Надійний'][score];
  return { score, text };
}
function strengthMeter(input) {
  const bar = h('div.auth-meter', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'));
  const label = h('span.xs.dim', { 'aria-live': 'polite' });
  const box = h('div.auth-strength', { hidden: true }, bar, label);
  const draw = () => {
    const { score, text } = strength(input.value);
    box.hidden = !input.value || box.dataset.off === '1';
    bar.dataset.score = String(score);
    label.textContent = text;
  };
  input.addEventListener('input', draw);
  return box;
}

const emailField = (value = '') => {
  const input = h('input.input', { type: 'email', id: 'email', autocomplete: 'email', inputmode: 'email', required: true, placeholder: 'you@example.com', autocapitalize: 'off', spellcheck: 'false', value });
  return { field: h('div.field', h('label', { for: 'email' }, 'Email'), input), input };
};
const lastEmail = () => { try { return localStorage.getItem(LAST_EMAIL) || ''; } catch { return ''; } };
const saveEmail = (e) => { try { localStorage.setItem(LAST_EMAIL, e); } catch { /* */ } };

/** Кнопка з індикатором виконання */
function busyBtn(label, cls = 'btn.primary.block.lg') {
  const b = h(`button.${cls}`, { type: 'submit' }, label);
  return {
    el: b,
    async run(fn, busyText) {
      if (b.disabled) return;
      b.disabled = true; b.setAttribute('aria-busy', 'true');
      const prev = [...b.childNodes];
      b.replaceChildren(h('span.auth-spin', { 'aria-hidden': 'true' }), busyText || 'Зачекайте…');
      try { await fn(); } finally { if (b.isConnected) { b.replaceChildren(...prev); b.disabled = false; b.removeAttribute('aria-busy'); } }
    },
  };
}
const feedback = (box, kind, text) => box.replaceChildren(text ? h(`div.feedback.${kind}`, { role: kind === 'no' ? 'alert' : 'status' }, text) : '');

/** Шапка екрана — спільна txResult: підпис, заголовок (h1 сторінки, не повторює назву в шапці застосунку), пояснення.
 * title — рядок або готовий вузол h1.auth-h1, sub — рядок або вузол */
function headTile(icon, label, title, sub, tone = '') {
  const t = typeof title === 'string' ? h('h1.auth-h1', title) : title;
  return h('div.auth-head', txResult({ icon, tone: tone || 'accent', label, title: t, sub }));
}

async function afterLogin(text) {
  toast(text);
  clearRecovery();
  await store.sync().catch(() => {});
  // запрошення в друзі чи групу, що чекало входу (js/invite.js)
  const pending = takePending();
  if (pending) { location.hash = pending; return; }
  go('/', { replace: true });
}

// ---------- Поля реєстрації: ім'я, дата народження, згоди — спільні для email і «Продовжити з Apple» (#/auth/finish) ----------
// App Store / GDPR (2026-11-26): вік і згода з Умовами й Політикою — обов'язково при реєстрації (profiles.data.terms).
// 2026-11-28 — лише 18+: умови Gemini API й Vertex AI забороняють сервіси, якими ймовірно користуються люди до 18 (власник: «ставимо необхідний вік»)
// Реєстрація «максимально правильно» (2026-11-28, власник): ім'я, дата народження (нейтральна перевірка віку — поріг не підказується біля поля),
// обов'язкова згода окремо від необов'язкових (AI-вчитель, листи) — GDPR ст. 7
function signupFields({ name = '' } = {}) {
  const nameInp = h('input.input', { type: 'text', id: 'reg-name', autocomplete: 'given-name', maxlength: 40, placeholder: 'Наприклад, Олена', value: name });
  const nameF = h('div.field', h('label', { for: 'reg-name' }, 'Як до вас звертатися ', h('span.dim', '(необов\'язково)')), nameInp);
  const today = new Date(); const iso = (d) => d.toISOString().slice(0, 10);
  const dobInp = h('input.input', { type: 'date', id: 'reg-dob', autocomplete: 'bday', required: true, min: '1900-01-01', max: iso(today), 'aria-describedby': 'reg-dob-hint' });
  const dobF = h('div.field', h('label', { for: 'reg-dob' }, 'Дата народження'), dobInp,
    h('div.xs.dim', { id: 'reg-dob-hint' }, 'Лише для перевірки віку: не зберігається й нікому не показується.'));
  const box = (id, req, ...txt) => {
    const inp = h('input', { type: 'checkbox', id, ...(req ? { required: true } : {}) });
    return { inp, el: h('label.row.auth-agree', { for: id, style: { gap: '10px', alignItems: 'flex-start' } }, inp, h('span.small', ...txt)) };
  };
  // обов'язкові — три окремі позначки (кожна записується в журнал згод, js/consent.js); «Позначити все» — для зручності
  const termsB = box('auth-agree', true, 'Приймаю ', h('a', { href: '#/about/terms', target: '_blank' }, 'Умови користування'));
  const privB = box('auth-priv', true, 'Ознайомився(-лась) з ', h('a', { href: '#/about/privacy', target: '_blank' }, 'Політикою приватності'), ' і згоден(-на) з обробкою даних, потрібних для роботи застосунку');
  const ageB = box('auth-age', true, `Мені виповнилось ${MIN_AGE} років, і дата народження вказана правдиво`);
  // поза Європою — окрема згода на передачу даних за кордон (ЄС і США), docs/legal/markets.md W2
  const xferB = needsTransferConsent() ? box('auth-xfer', true, 'Згоден(-на), що мої дані зберігаються й обробляються за межами моєї країни — в ЄС і США, як описано в Політиці приватності') : null;
  const aiB = box('auth-ai', false, 'Увімкнути AI-вчителя: мої повідомлення й мовлення в розмовах передаються Google Gemini (можна змінити в «Налаштуваннях»)');
  const mailB = box('auth-mail', false, 'Надсилати на пошту поради й нагадування про заняття (можна відписатися будь-коли)');
  const req = [termsB, privB, ageB, ...(xferB ? [xferB] : [])];
  const all = h('button.linkbtn.xs', { type: 'button', onclick: () => { const on = !req.every(b => b.inp.checked); req.forEach(b => { b.inp.checked = on; }); } }, 'Позначити все');
  const agree = h('div.stack.auth-consents',
    h('fieldset.auth-consents', h('legend.xs.dim', h('span', 'Обов\'язково'), ' ', all), termsB.el, privB.el, ageB.el, xferB ? xferB.el : null),
    h('fieldset.auth-consents', h('legend.xs.dim', 'За бажанням'), aiB.el, mailB.el));
  return { nameInp, nameF, dobInp, dobF, termsB, privB, ageB, xferB, aiB, mailB, req, agree };
}
/** Перевірка віку за датою народження: '' — гаразд, інакше текст помилки (до 18 — блок повтору на добу) */
function signupAgeError(dobInp) {
  if (ageBlocked()) return `Застосунок лише для повнолітніх (${MIN_AGE}+). Спробувати знову з цього пристрою можна через добу.`;
  const age = ageFrom(dobInp.value);
  if (age == null || age > 120) return 'Вкажіть дату народження.';
  if (age < MIN_AGE) {
    try { localStorage.setItem(AGE_BLOCK, String(Date.now())); } catch { /* */ }
    return `На жаль, застосунок лише для повнолітніх (${MIN_AGE}+): цього вимагають умови AI-сервісу Google, на якому працює вчитель.`;
  }
  return '';
}
function missingConsent({ req, ageB, privB, xferB }) {
  const miss = req.find(b => !b.inp.checked);
  if (!miss) return null;
  return { box: miss, text: miss === ageB ? `Підтвердьте, що вам виповнилось ${MIN_AGE} років.` : miss === privB ? 'Підтвердьте, що ознайомились з Політикою приватності.' : miss === xferB ? 'Підтвердьте згоду на зберігання даних за межами вашої країни.' : 'Прийміть Умови користування.' };
}
/** Записати згоди нового акаунта: профіль (terms, листи, передача за кордон, ім'я) і журнал згод.
 * Дата народження не зберігається — лише факт перевірки віку (мінімізація даних, GDPR ст. 5) */
function saveSignup({ name, mail, ai, xfer, source }) {
  const now = new Date().toISOString();
  const nm = String(name || '').trim().slice(0, 40);
  store.setProf({ terms: { v: DOCS_VERSION, at: now, age18: true, ageCheck: 'dob' },
    emailConsent: { v: 1, at: now, on: !!mail },
    ...(xfer ? { transferConsent: { v: XFER_V, at: now } } : {}),
    ...(nm ? { about: { ...(store.prof().about || {}), name: nm } } : {}) });
  if (ai) setAiConsent(true, source);
  logConsent(['terms', 'privacy', 'age18'], true, DOCS_VERSION, source);
  logConsent(['email'], !!mail, '1', source);
  if (xfer) logConsent(['privacy'], true, XFER_V, source);   // окремий запис: згода на передачу за кордон
}

export default function auth(view, r = { parts: [], query: {} }) {
  const sub = r.parts?.[0] || '';
  if (sub === 'reset') return resetView(view);
  if (sub === 'forgot') return forgotView(view, r.query?.email || '');
  if (sub === 'finish') return finishView(view);
  const u = user();
  if (u) return accountView(view, u);
  return loginView(view, r.query?.tab === 'up' ? 'up' : 'in');
}

// ---------- Вхід / реєстрація ----------
function loginView(view, initial) {
  setTitle('Вхід');
  let tab = initial;
  const em = emailField(lastEmail());
  const pass = passField({ id: 'pass', label: 'Пароль', autocomplete: 'current-password' });
  const pass2 = passField({ id: 'pass2', label: 'Повторіть пароль', autocomplete: 'new-password' });
  const meter = strengthMeter(pass.input);
  const match = h('div.xs.auth-match', { 'aria-live': 'polite' });
  const msg = h('div');
  const btn = busyBtn('Увійти');
  const forgot = h('a.small.auth-forgot', { href: '#/auth/forgot' }, 'Забули пароль?');
  forgot.addEventListener('click', (e) => { e.preventDefault(); go(`/auth/forgot${em.input.value.trim() ? `?email=${encodeURIComponent(em.input.value.trim())}` : ''}`); });
  const terms = h('p.xs.dim', { style: { margin: 0 } }, `Пароль — щонайменше ${MIN_LEN} символів. Краще — фраза з кількох слів або літери, цифри й знаки.`);
  // ім'я, дата народження й згоди — signupFields(); тут — перелік вимог пароля наживо й підказка опечатки в email
  const { nameInp, nameF, dobInp, dobF, privB, ageB, xferB, aiB, mailB, req, agree } = signupFields();
  const emailTip = h('div.xs.auth-tip', { hidden: true, 'aria-live': 'polite' });
  const showTip = () => {
    const sug = tab === 'up' ? emailSuggest(em.input.value) : '';
    emailTip.hidden = !sug;
    if (sug) emailTip.replaceChildren('Можливо, ви мали на увазі ', h('button.linkbtn', { type: 'button', onclick: () => { em.input.value = sug; emailTip.hidden = true; pass.input.focus(); } }, sug), '?');
  };
  em.input.addEventListener('blur', showTip);
  em.input.addEventListener('input', () => { if (!emailTip.hidden) showTip(); });
  em.field.append(emailTip);
  // вимоги до пароля — відмічаються наживо
  const rule = (t) => { const el = h('li', h('span.auth-ok', { 'aria-hidden': 'true' }), h('span', t)); return el; };
  const rLen = rule(`Щонайменше ${MIN_LEN} символів`), rMail = rule('Не схожий на email'), rSame = rule('Обидва паролі однакові');
  const rules = h('ul.auth-rules', { 'aria-label': 'Вимоги до пароля' }, rLen, rMail, rSame);
  const paintRules = () => {
    const p = pass.input.value, local = em.input.value.trim().toLowerCase().split('@')[0];
    const set = (li, ok) => li.classList.toggle('ok', !!ok);
    set(rLen, p.length >= MIN_LEN);
    set(rMail, p && !(local.length >= 3 && p.toLowerCase().includes(local)) && p.toLowerCase() !== em.input.value.trim().toLowerCase());
    set(rSame, p && p === pass2.input.value);
  };
  [pass.input, pass2.input, em.input].forEach(i => i.addEventListener('input', paintRules));
  const perks = h('ul.auth-perks', ...[['seal-check', PREMIUM.enabled ? 'Пробний період безкоштовно' : 'Безкоштовно'], ['chalkboard-teacher', 'AI-вчитель текстом і голосом'], ['arrow-clockwise', 'Прогрес на всіх пристроях']]
    .map(([i, t]) => h('li', ic(i, { size: 16 }), h('span', t))));

  const checkMatch = () => {
    if (tab !== 'up' || !pass2.input.value) { match.textContent = ''; match.className = 'xs auth-match'; pass2.input.removeAttribute('aria-invalid'); return true; }
    const ok = pass.input.value === pass2.input.value;
    match.textContent = ok ? 'Паролі збігаються' : 'Паролі не збігаються';
    match.className = `xs auth-match ${ok ? 'good' : 'bad'}`;
    if (ok) pass2.input.removeAttribute('aria-invalid'); else pass2.input.setAttribute('aria-invalid', 'true');
    return ok;
  };
  pass.input.addEventListener('input', checkMatch);
  pass2.input.addEventListener('input', checkMatch);

  const tabBtn = (id, label) => h('button', { type: 'button', role: 'tab', id: `tab-${id}`, 'aria-controls': 'auth-form', onclick: () => setTab(id) }, label);
  const tabs = h('div.seg.auth-tabs', { role: 'tablist', 'aria-label': 'Вхід або реєстрація' }, tabBtn('in', 'Увійти'), tabBtn('up', 'Зареєструватися'));
  const heading = h('h1.auth-h1');
  const lead = h('span');

  function setTab(t) {
    tab = t;
    tabs.querySelectorAll('[role=tab]').forEach(b => { const on = b.id === `tab-${t}`; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    form.setAttribute('aria-labelledby', `tab-${t}`);
    const up = t === 'up';
    heading.textContent = up ? (PREMIUM.enabled ? 'Новий акаунт' : 'Новий акаунт — безкоштовно') : 'Раді бачити знову';
    lead.textContent = up ? 'Акаунт потрібен для AI-вчителя й синхронізації між пристроями.' : 'Ваші слова, помилки й розмови — на всіх пристроях.';
    pass.input.autocomplete = up ? 'new-password' : 'current-password';
    pass.input.minLength = up ? MIN_LEN : 1;
    pass2.field.hidden = !up; pass2.input.required = up;
    meter.dataset.off = up ? '' : '1';
    meter.hidden = !up || !pass.input.value;
    terms.hidden = true; match.hidden = true; agree.hidden = !up;   // вимоги й збіг пароля — у переліку вимог (auth-rules)
    nameF.hidden = !up; dobF.hidden = !up; rules.hidden = !up; perks.hidden = !up; dobInp.required = up;
    if (!up) emailTip.hidden = true;
    forgot.hidden = up;
    btn.el.replaceChildren(up ? 'Створити акаунт' : 'Увійти');
    feedback(msg, '', '');
    pass2.input.value = ''; checkMatch(); paintRules();
    history.replaceState(null, '', `${location.pathname}${location.search}#/auth${up ? '?tab=up' : ''}`);
    // сайт із закритою реєстрацією — сказати одразу, а не після заповнення форми (запрошені адреси все одно пройдуть)
    if (up && !globalThis.Capacitor?.isNativePlatform?.()) signupOpen().then(open => { if (!open && tab === 'up') lead.textContent = WEB_CLOSED; });
  }
  // стрілки вліво/вправо між вкладками (як у ARIA tabs)
  tabs.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = tab === 'in' ? 'up' : 'in';
    setTab(next); tabs.querySelector(`#tab-${next}`).focus();
  });

  const form = h('form.stack', { id: 'auth-form', role: 'tabpanel', novalidate: true, onsubmit: (e) => {
    e.preventDefault();
    const email = em.input.value.trim().toLowerCase();
    const p1 = pass.input.value;
    if (!EMAIL_RE.test(email)) { feedback(msg, 'no', 'Перевірте email — схоже, в адресі помилка.'); em.input.focus(); return; }
    if (!p1) { feedback(msg, 'no', 'Введіть пароль.'); pass.input.focus(); return; }
    if (tab === 'up') {
      if (p1.length < MIN_LEN) { feedback(msg, 'no', `Пароль має містити щонайменше ${MIN_LEN} символів.`); pass.input.focus(); return; }
      if (!checkMatch() || !pass2.input.value) { feedback(msg, 'no', 'Паролі не збігаються — введіть однаковий пароль двічі.'); pass2.input.focus(); return; }
      const ageErr = signupAgeError(dobInp);
      if (ageErr) { feedback(msg, 'no', ageErr); dobInp.focus(); return; }
      const local = email.split('@')[0];
      if ((local.length >= 3 && p1.toLowerCase().includes(local)) || p1.toLowerCase() === email) { feedback(msg, 'no', 'Пароль схожий на email — оберіть інший.'); pass.input.focus(); return; }
      const miss = missingConsent({ req, ageB, privB, xferB });
      if (miss) { feedback(msg, 'no', miss.text); miss.box.inp.focus(); return; }
    }
    feedback(msg, '', '');
    btn.run(async () => {
      try {
        if (tab === 'in') {
          await signIn(email, p1);
          saveEmail(email);
          // двофакторний вхід (адміністратор, js/mfa.js): є підтверджений фактор — спершу код; рівень читається із сесії без запиту
          const mfa = await import('../mfa.js');
          if (await mfa.needsCode()) { mfaStep(view, mfa); return; }
          await afterLogin('Вітаю! Синхронізую дані…');
        } else {
          // реєстрацію могли тимчасово закрити (#/admin → «Модерація», R4) — питаємо до спроби; запрошені адреси (signup_invites, міграція 0064) проходять
          try { const { getSupa } = await import('../supa.js'); const c = await getSupa(); const { data: open } = await c.rpc(globalThis.Capacitor?.isNativePlatform?.() ? 'signup_allowed_app' : 'signup_allowed', { p_email: email }); if (open === false) throw new Error('Signups are closed'); }
          catch (e2) { if (/closed/.test(String(e2?.message))) throw e2; }
          if ((await pwnedCount(p1)) > 0) throw new Error('leaked password');
          const res = await signUp(email, p1);
          // email підтверджується автоматично (тригер у БД) — одразу входимо
          if (!res.session) await signIn(email, p1);
          saveEmail(email);
          saveSignup({ name: nameInp.value, mail: mailB.inp.checked, ai: aiB.inp.checked, xfer: !!xferB, source: 'signup' });
          await afterLogin('Акаунт створено. Ласкаво просимо!');
        }
      } catch (err) {
        feedback(msg, 'no', errText(err));
        if (/already registered|user already exists/i.test(String(err?.message))) setTimeout(() => setTab('in'), 0);
      }
    }, tab === 'in' ? 'Входимо…' : 'Створюємо акаунт…');
  } },
  perks, nameF, em.field, dobF, pass.field, meter, pass2.field, match, rules,
  h('div.row.between.auth-row', h('span'), forgot),
  terms, agree, btn.el, msg);

  view.replaceChildren(h('div.stack-lg.auth',
    headTile('key', 'Speakavo', heading, lead),
    h('section.card.stack.auth-card', appleBlock(view), tabs, form),
    txRows([txRow({ icon: 'eye', cls: 'auth-note', label: 'Без акаунта — лише перегляд', sub: 'Розділи й приклад учня; заняття й прогрес — після входу', href: '#/home' }),
      txRow({ icon: 'question', label: 'Не вдається увійти? Підтримка', href: '#/support' })])));
  setTab(tab);
  (em.input.value ? pass.input : em.input).focus({ preventScroll: true });
}

// ---------- Продовжити з Apple (лише застосунок iPhone, js/appleauth.js) ----------
// Apple HIG: чорна кнопка з логотипом Apple, вище за інші способи входу; новий акаунт → «Ще один крок» (#/auth/finish)
function appleBlock(view) {
  if (!appleAvailable()) return null;
  const msg = h('div');
  const b = h('button.btn.block.auth-apple', { type: 'button' }, ic('apple-logo', { size: 20, fill: true }), h('span', 'Продовжити з Apple'));
  b.onclick = async () => {
    if (b.disabled) return;
    b.disabled = true; b.setAttribute('aria-busy', 'true');
    feedback(msg, '', '');
    try {
      const { isNew } = await appleSignIn();
      if (isNew) { finishView(view); return; }
      const mfa = await import('../mfa.js');
      if (await mfa.needsCode()) { mfaStep(view, mfa); return; }
      await afterLogin('Вітаю! Синхронізую дані…');
    } catch (err) {
      if (String(err?.message) !== 'cancelled') feedback(msg, 'no', errText(err));
    } finally { if (b.isConnected) { b.disabled = false; b.removeAttribute('aria-busy'); } }
  };
  const box = h('div.stack.auth-apple-box', { hidden: true }, b, msg, h('div.auth-or.xs.dim', h('span', 'або через email')));
  appleEnabled().then(on => { if (on) box.hidden = false; });
  return box;
}

// Новий акаунт через Apple: дата народження й ті самі згоди, що й у звичайній реєстрації; без них акаунт не лишається
function finishView(view) {
  setTitle('Новий акаунт');
  const u = user();
  if (!u) { loginView(view, 'in'); return; }
  if (store.prof().terms) { go('/', { replace: true }); return; }
  const F = signupFields({ name: appleName() || store.prof().about?.name || '' });
  const msg = h('div');
  const btn = busyBtn('Почати навчання');
  const removeAccount = async (text) => {
    try { await deleteAccount({ appleCode: lastAppleCode() }); } catch { try { await signOut(); } catch { /* */ } }
    view.replaceChildren(h('div.stack-lg.auth', headTile('warning', 'Speakavo', 'Акаунт не створено', text, 'warn'),
      txRows([txRow({ icon: 'house', label: 'На головну', href: '#/home' })])));
  };
  const form = h('form.stack', { novalidate: true, onsubmit: (e) => {
    e.preventDefault();
    const ageErr = signupAgeError(F.dobInp);
    if (ageErr) {
      if (ageBlocked()) { btn.run(() => removeAccount(ageErr), 'Зачекайте…'); return; }
      feedback(msg, 'no', ageErr); F.dobInp.focus(); return;
    }
    const miss = missingConsent(F);
    if (miss) { feedback(msg, 'no', miss.text); miss.box.inp.focus(); return; }
    feedback(msg, '', '');
    btn.run(async () => {
      saveSignup({ name: F.nameInp.value, mail: F.mailB.inp.checked, ai: F.aiB.inp.checked, xfer: !!F.xferB, source: 'signup' });
      try { sessionStorage.removeItem('me:apple-name'); } catch { /* */ }
      await afterLogin('Акаунт створено. Ласкаво просимо!');
    }, 'Створюємо акаунт…');
  } }, F.nameF, F.dobF, F.agree, btn.el, msg);
  const cancel = h('button.btn.ghost.block', { type: 'button', onclick: () => btn.run(() => removeAccount('Без згоди з Умовами акаунт не створюється. Повернутися можна будь-коли.'), 'Зачекайте…') }, 'Скасувати');
  view.replaceChildren(h('div.stack-lg.auth',
    headTile('user-plus', 'Speakavo', 'Ще один крок', 'Дата народження й згоди — як для кожного нового акаунта.'),
    h('section.card.stack.auth-card', form, cancel)));
}

// ---------- Код двофакторного входу (після пароля, лише в кого ввімкнено 2FA) ----------
function mfaStep(view, mfa) {
  setTitle('Вхід');
  const card = mfa.codeCard({
    submitLabel: 'Увійти',
    onCode: async (code) => { await mfa.verifyCode(code); await afterLogin('Вітаю! Синхронізую дані…'); },
    onCancel: async () => { await signOut().catch(() => {}); loginView(view, 'in'); },
  });
  view.replaceChildren(h('div.stack-lg.auth',
    headTile('key', 'Speakavo', 'Ще один крок', 'Пароль правильний. Для цього акаунта ввімкнено двофакторний вхід.'),
    card.el));
  card.focus();
}

// ---------- Забули пароль ----------
function forgotView(view, presetEmail) {
  setTitle('Відновлення пароля');
  const em = emailField(presetEmail || lastEmail());
  const msg = h('div');
  const btn = busyBtn('Надіслати посилання');
  let left = 0, timer = null;
  const tickBtn = () => {
    if (left <= 0) { clearInterval(timer); timer = null; btn.el.disabled = false; btn.el.replaceChildren('Надіслати ще раз'); return; }
    btn.el.disabled = true; btn.el.replaceChildren(`Надіслати ще раз через ${left} с`); left--;
  };
  const form = h('form.stack', { novalidate: true, onsubmit: (e) => {
    e.preventDefault();
    const email = em.input.value.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) { feedback(msg, 'no', 'Перевірте email — схоже, в адресі помилка.'); em.input.focus(); return; }
    btn.run(async () => {
      try {
        await resetPassword(email);
        saveEmail(email);
        // не розкриваємо, чи є такий акаунт
        feedback(msg, 'ok', `Якщо акаунт ${email} існує, на нього надіслано лист із посиланням для зміни пароля. Перевірте також «Спам». Посилання діє 1 годину.`);
        left = RESEND_SEC;
      } catch (err) { feedback(msg, 'no', errText(err)); }
    }, 'Надсилаємо…').then(() => { if (left > 0 && !timer) { tickBtn(); timer = setInterval(tickBtn, 1000); } });
  } }, em.field, btn.el, msg);
  view.replaceChildren(h('div.stack-lg.auth',
    headTile('envelope-simple', 'Забули пароль?', 'Надішлемо лист із посиланням', 'Вкажіть email акаунта. Перейдіть за посиланням на цьому пристрої й задайте новий пароль.'),
    h('section.card.stack.auth-card', form),
    txRows([txRow({ icon: 'key', label: 'Згадали пароль? Увійти', href: '#/auth' }),
      txRow({ icon: 'question', label: 'Лист не прийшов? Підтримка', href: '#/support' })])));
  em.input.focus({ preventScroll: true });
  return () => clearInterval(timer);
}

// ---------- Новий пароль (після листа) і зміна пароля в акаунті ----------
function newPasswordForm({ onDone, submitLabel = 'Зберегти пароль' }) {
  const p1 = passField({ id: 'np1', label: 'Новий пароль', autocomplete: 'new-password' });
  const p2 = passField({ id: 'np2', label: 'Повторіть новий пароль', autocomplete: 'new-password' });
  const meter = strengthMeter(p1.input);
  const match = h('div.xs.auth-match', { 'aria-live': 'polite' });
  const msg = h('div');
  const btn = busyBtn(submitLabel);
  const check = () => {
    if (!p2.input.value) { match.textContent = ''; match.className = 'xs auth-match'; return false; }
    const ok = p1.input.value === p2.input.value;
    match.textContent = ok ? 'Паролі збігаються' : 'Паролі не збігаються';
    match.className = `xs auth-match ${ok ? 'good' : 'bad'}`;
    return ok;
  };
  p1.input.addEventListener('input', check); p2.input.addEventListener('input', check);
  // прихований email-рядок допомагає менеджерам паролів зберегти новий пароль до правильного акаунта
  const u = user();
  const form = h('form.stack', { novalidate: true, onsubmit: (e) => {
    e.preventDefault();
    if (p1.input.value.length < MIN_LEN) { feedback(msg, 'no', `Пароль має містити щонайменше ${MIN_LEN} символів.`); p1.input.focus(); return; }
    if (!check()) { feedback(msg, 'no', 'Паролі не збігаються — введіть однаковий пароль двічі.'); p2.input.focus(); return; }
    btn.run(async () => {
      try { if ((await pwnedCount(p1.input.value)) > 0) throw new Error('leaked password'); await updatePassword(p1.input.value); p1.hide(); p2.hide(); await onDone(); }
      catch (err) { feedback(msg, 'no', errText(err)); }
    }, 'Зберігаємо…');
  } },
  u?.email ? h('input', { type: 'email', name: 'username', autocomplete: 'username', value: u.email, hidden: true, readonly: true, tabindex: -1, 'aria-hidden': 'true' }) : null,
  p1.field, meter, p2.field, match, btn.el, msg);
  return { form, focus: () => p1.input.focus({ preventScroll: true }) };
}

function resetView(view) {
  setTitle('Новий пароль');
  const u = user();
  if (!u) {
    // посилання ще обробляється або застаріло
    view.replaceChildren(h('div.stack-lg.auth',
      headTile('warning', 'Відновлення пароля', 'Посилання недійсне',
        recoveryPending() ? 'Не вдалося підтвердити посилання. Можливо, воно застаріло або вже використане.' : 'Відкрийте посилання з листа на цьому пристрої або надішліть новий лист.', 'warn'),
      txPrimary({ icon: 'envelope-simple', label: 'Надіслати лист ще раз', sub: 'Посилання діє 1 годину', href: '#/auth/forgot' }),
      txRows([txRow({ icon: 'key', label: 'До входу', href: '#/auth' })])));
    return;
  }
  const f = newPasswordForm({ onDone: () => afterLogin('Пароль змінено. Ви увійшли.') });
  view.replaceChildren(h('div.stack-lg.auth',
    headTile('key', 'Акаунт', u.email, `Щонайменше ${MIN_LEN} символів — двічі однаково`),
    h('section.card.stack.auth-card', f.form)));
  f.focus();
}

function accountView(view, u) {
  setTitle('Акаунт');
  const pending = store.pendingCount();
  const changeBox = h('div');
  const changeBtn = txRow({ icon: 'key', label: 'Змінити пароль', sub: 'Для всіх пристроїв', onclick: () => {
    changeBtn.hidden = true;
    const f = newPasswordForm({ submitLabel: 'Змінити пароль', onDone: async () => {
      toast('Пароль змінено');
      changeBox.replaceChildren(h('div.feedback.ok', 'Пароль змінено. Використовуйте його для входу на інших пристроях.'));
    } });
    changeBox.replaceChildren(h('section.card.stack.auth-card', h('h2.tx-label', 'Новий пароль'), f.form,
      h('button.btn.ghost.block', { type: 'button', onclick: () => { changeBox.replaceChildren(); changeBtn.hidden = false; } }, S.cancel || 'Скасувати')));
    f.focus();
  } });
  // одна група: стан синхронізації, пароль, вихід («На головну» — у нижній панелі й меню)
  view.replaceChildren(h('div.stack-lg.auth',
    headTile('check-circle', 'Ви увійшли', u.email, null, 'good'),
    txGroup('Акаунт', [txRows([
      txRow({ icon: 'arrow-clockwise', label: pending ? 'Є несинхронізовані зміни' : 'Усе синхронізовано',
        sub: pending ? 'Надішлемо, щойно буде зв\'язок' : 'Дані однакові на всіх пристроях',
        pill: pending ? { text: `${pending}`, tone: 'warn' } : { text: 'OK', tone: 'good' } }),
      appleOnly(u) ? txRow({ icon: 'apple-logo', label: 'Вхід через Apple', sub: 'Без пароля — підтвердження Apple на iPhone', chevron: false }) : changeBtn,
      txRow({ icon: 'download-simple', label: 'Завантажити мої дані', sub: 'Файл JSON: профіль, навчання, розмови, повідомлення', onclick: async (e) => {
        const b = e.currentTarget; b.disabled = true;
        try { await exportMyData(); } catch { toast('Не вдалося підготувати файл', { kind: 'bad' }); }
        b.disabled = false;
      } }),
      txRow({ icon: 'sign-out', cls: 'auth-out', label: 'Вийти', sub: 'Дані залишаться в хмарі', chevron: false, onclick: async (e) => {
        e.currentTarget.disabled = true;
        await signOut();
        toast('Ви вийшли з акаунта');
        loginView(view, 'in');
      } })]), changeBox]),
    txGroup('Інше', txRows([
      txRow({ icon: 'question', label: 'Підтримка', sub: 'Пошта або повідомлення в застосунку', href: '#/support' }),
      txRow({ icon: 'info', label: 'Про застосунок', sub: 'Документи, ліцензії, AI', href: '#/about' }),
      txRow({ icon: 'trash', cls: 'ch-danger', label: 'Видалити акаунт', sub: 'Назавжди — усі дані й файли', onclick: () => deleteSheet(view, u) })]))));
}

// Видалення акаунта (App Store 5.1.1(v)): підтвердження паролем або, для входу через Apple, вікном Apple
// (свіжий код Apple → сервер відкликає токен) → функція account → вихід і очищення пристрою
function deleteSheet(view, u) {
  import('../ui/sheet.js').then(({ sheet }) => {
    const viaApple = usesApple(u) && (appleOnly(u) || appleAvailable());
    const pass = viaApple ? null : passField({ id: 'del-pass', label: 'Пароль', autocomplete: 'current-password' });
    const msg = h('div');
    const label = viaApple ? 'Підтвердити через Apple і видалити' : 'Видалити назавжди';
    const btn = h('button.btn.danger.block', { type: 'button' }, label);
    let s = null;
    btn.onclick = async () => {
      let appleCode = '';
      if (viaApple) {
        if (!appleAvailable()) { feedback(msg, 'no', 'Видалити акаунт, створений через Apple, можна в застосунку Speakavo на iPhone або через підтримку: support@speakavo.com.'); return; }
        btn.disabled = true; btn.textContent = 'Видаляємо…';
        try { appleCode = (await appleCredential()).code; }
        catch (err) { if (String(err?.message) !== 'cancelled') feedback(msg, 'no', errText(err)); btn.disabled = false; btn.textContent = label; return; }
      } else {
        if (!pass.input.value) { feedback(msg, 'no', 'Введіть пароль.'); pass.input.focus(); return; }
        btn.disabled = true; btn.textContent = 'Видаляємо…';
        try {
          await signIn(u.email, pass.input.value);
        } catch { feedback(msg, 'no', 'Неправильний пароль.'); btn.disabled = false; btn.textContent = label; return; }
      }
      try {
        await deleteAccount({ appleCode });
        s.close();
        toast('Акаунт видалено');
        loginView(view, 'up');
      } catch (err) { feedback(msg, 'no', errText(err)); btn.disabled = false; btn.textContent = label; }
    };
    s = sheet('Видалити акаунт?', h('div.stack',
      h('p', 'Буде видалено назавжди й без відновлення: профіль, картки й прогрес, розмови з вчителем, помилки, повідомлення в чатах, голосові записи й звернення. Друзі більше не бачитимуть вас.'),
      h('p.small.dim', 'Спершу можна завантажити копію даних — «Завантажити мої дані».'),
      // Apple 5.1.1(v): підписка App Store не скасовується разом з акаунтом — сказати прямо, і як скасувати
      PREMIUM.enabled ? h('p.small', 'Підписку App Store видалення акаунта не скасовує: Параметри iPhone → ваше ім\'я → Підписки → Speakavo.') : null,
      pass ? pass.field : null, btn, msg));
    if (pass) setTimeout(() => pass.input.focus(), 300);
  });
}
