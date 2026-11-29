// Двофакторний вхід (TOTP, Supabase Auth MFA) — для адміністратора (2026-11-29, docs/ops/admin-2fa.md).
// Учень без фактора нічого з цього не бачить: aal() читає рівень із сесії локально, без запитів.
// Код — поле на 6 цифр (цифрова клавіатура, вставка, автопідтвердження) — codeForm(); сервер (функція admin) вимагає aal2,
// якщо фактор підтверджено, і відповідає 403 mfa_required — тоді адмінка показує той самий codeForm.
import { h, ic } from './ui/dom.js';
import { getSupa } from './supa.js';

/** { current, next } — 'aal1' | 'aal2'. Потрібен код, коли next = aal2, а current = aal1 */
export async function aal() {
  const c = await getSupa();
  const { data, error } = await c.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw error;
  return { current: data?.currentLevel || null, next: data?.nextLevel || null };
}
export async function needsCode() {
  try { const a = await aal(); return a.current === 'aal1' && a.next === 'aal2'; } catch { return false; }
}

/** Фактори TOTP: { verified: [...], pending: [...] } (запит до Auth /user) */
export async function factors() {
  const c = await getSupa();
  const { data, error } = await c.auth.mfa.listFactors();
  if (error) throw error;
  const all = data?.all?.filter(f => f.factor_type === 'totp') || data?.totp || [];
  return { verified: all.filter(f => f.status === 'verified'), pending: all.filter(f => f.status !== 'verified') };
}

/** Перевірити код першим підтвердженим фактором (або заданим) — сесія стає aal2 */
export async function verifyCode(code, factorId) {
  const c = await getSupa();
  let id = factorId;
  if (!id) id = (await factors()).verified[0]?.id;
  if (!id) throw new Error('no_factor');
  const { error } = await c.auth.mfa.challengeAndVerify({ factorId: id, code });
  if (error) throw error;
}

/** Почати підключення: прибирає незавершені спроби, повертає { id, qr (data:image/svg+xml), secret, uri } */
export async function enroll() {
  const c = await getSupa();
  const { pending } = await factors().catch(() => ({ pending: [] }));
  for (const f of pending) await c.auth.mfa.unenroll({ factorId: f.id }).catch(() => {});
  const { data, error } = await c.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Speakavo ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`, issuer: 'Speakavo' });
  if (error) throw error;
  return { id: data.id, qr: data.totp?.qr_code || '', secret: data.totp?.secret || '', uri: data.totp?.uri || '' };
}
/** Скасувати незавершене підключення (фактор ще не підтверджено) */
export async function cancelEnroll(id) {
  const c = await getSupa();
  await c.auth.mfa.unenroll({ factorId: id }).catch(() => {});
}
/** Вимкнути фактор: спершу код (сесія aal2 — цього вимагає Supabase), потім видалення */
export async function disable(id, code) {
  await verifyCode(code, id);
  const c = await getSupa();
  const { error } = await c.auth.mfa.unenroll({ factorId: id });
  if (error) throw error;
  await c.auth.refreshSession().catch(() => {});
}

/** Текст помилки коду для людини */
export function codeError(e) {
  const m = String(e?.message || e?.code || e || '');
  if (/invalid|expired|code/i.test(m) && !/network|fetch/i.test(m)) return 'Код не підходить. Введіть новий код із застосунку-автентифікатора.';
  if (/rate|too many/i.test(m)) return 'Забагато спроб. Зачекайте хвилину.';
  if (/network|fetch|offline/i.test(m)) return 'Немає зв\'язку. Перевірте інтернет і спробуйте ще раз.';
  return 'Не вдалося перевірити код. Спробуйте ще раз.';
}

/**
 * Поле коду на 6 цифр. onCode(code) — async; помилка → текст під полем, поле очищається.
 * Повертає { el, focus, reset }. Вставка «123 456» чи «123-456» — лише цифри; 6 цифр — підтвердження без кнопки.
 */
export function codeForm({ submitLabel = 'Підтвердити', onCode, cancelLabel = 'Скасувати', onCancel, id = 'mfa-code' } = {}) {
  const inp = h('input.input.mfa-code', {
    id, type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', pattern: '[0-9]*', maxlength: 12,
    placeholder: '000000', style: { fontSize: '1.5rem', letterSpacing: '.35em', textAlign: 'center', fontVariantNumeric: 'tabular-nums', fontWeight: '600' }, 'aria-describedby': `${id}-msg`, enterkeyhint: 'done', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off',
  });
  const msg = h('div', { id: `${id}-msg`, 'aria-live': 'polite' });
  const btn = h('button.btn.primary.block', { type: 'submit' }, submitLabel);
  let busy = false;
  const digits = () => inp.value.replace(/\D/g, '').slice(0, 6);
  const setErr = (t) => {
    msg.replaceChildren(t ? h('div.feedback.no', { role: 'alert' }, t) : '');
    if (t) inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid');
  };
  const submit = async () => {
    const code = digits();
    if (busy) return;
    if (code.length !== 6) { setErr('Введіть 6 цифр із застосунку-автентифікатора.'); inp.focus(); return; }
    busy = true; btn.disabled = true; inp.readOnly = true; btn.setAttribute('aria-busy', 'true');
    setErr('');
    try { await onCode(code); }
    catch (e) { setErr(codeError(e)); inp.value = ''; }
    finally { busy = false; if (btn.isConnected) { btn.disabled = false; inp.readOnly = false; btn.removeAttribute('aria-busy'); inp.focus(); } }
  };
  inp.addEventListener('input', () => {
    const d = digits();
    if (inp.value !== d) inp.value = d;
    if (inp.getAttribute('aria-invalid')) setErr('');
    if (d.length === 6) submit();
  });
  const form = h('form.stack.mfa-form', { novalidate: true, onsubmit: (e) => { e.preventDefault(); submit(); } },
    h('label.small', { for: id }, 'Код із застосунку-автентифікатора'), inp, msg, btn,
    onCancel ? h('button.btn.ghost.block', { type: 'button', onclick: onCancel }, cancelLabel) : null);
  return { el: form, focus: () => inp.focus({ preventScroll: false }), reset: () => { inp.value = ''; setErr(''); } };
}

/** Картка «Введіть код» (вхід і адмінка) */
export function codeCard({ title = 'Двофакторний вхід', sub = 'Відкрийте застосунок-автентифікатор і введіть 6-значний код для Speakavo.', ...opts } = {}) {
  const f = codeForm(opts);
  const el = h('section.card.stack.mfa-card',
    h('div.row', { style: { gap: '10px', alignItems: 'center' } }, ic('key', { size: 24 }), h('h2.tx-label', { style: { margin: 0 } }, title)),
    h('p.small.dim', { style: { margin: 0 } }, sub), f.el);
  return { el, focus: f.focus, reset: f.reset };
}
