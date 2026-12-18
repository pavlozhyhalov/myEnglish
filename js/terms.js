// Повторна згода з оновленими Умовами й Політикою (2026-11-28, власник: «треба себе застерігати»).
// Хто увійшов, а в профілі немає згоди з поточною редакцією (DOCS_VERSION) або підтвердження 18+ — один раз шторка:
// що змінилось, позначка «мені виповнилось 18 і я приймаю», запис profiles.data.terms { v, at, age18, renewed }.
// «Пізніше» — до кінця сеансу; з'являється знову при наступному відкритті. Не показується на сторінках входу й документів.
import { h, ic } from './ui/dom.js';
import * as store from './store.js';
import { user } from './supa.js';
import { DOCS_VERSION } from './pages/about.js';

let shown = false;
export const termsCurrent = () => { const t = store.prof().terms; return !!t && String(t.v || '') >= DOCS_VERSION && t.age18 === true; };

export function checkTerms(signedIn) {
  if (shown || !signedIn || document.hidden || termsCurrent()) return;
  if (/^#\/(auth|about|welcome)/.test(location.hash)) return;
  // новий акаунт через Apple, що не дописав дату народження й згоди (закрили застосунок на «Ще один крок») — туди ж, не шторка
  if (!store.prof().terms && (user()?.app_metadata?.providers || []).includes('apple')) { location.hash = '#/auth/finish'; return; }
  shown = true;
  import('./ui/sheet.js').then(({ sheet }) => {
    const inp = h('input', { type: 'checkbox', id: 'terms-renew' });
    const msg = h('div');
    let s = null;
    const li = (icon, t) => h('div.row', { style: { gap: '10px', alignItems: 'flex-start' } }, ic(icon, { size: 18 }), h('span.small', t));
    const accept = () => {
      if (!inp.checked) { msg.replaceChildren(h('div.feedback.no', { role: 'alert' }, 'Позначте, що вам виповнилось 18 років і ви приймаєте оновлені документи.')); inp.focus(); return; }
      store.setProf({ terms: { ...(store.prof().terms || {}), v: DOCS_VERSION, at: new Date().toISOString(), age18: true, renewed: true } });
      import('./consent.js').then(m => m.logConsent(['renew', 'terms', 'privacy', 'age18'], true, DOCS_VERSION, 'renew')).catch(() => {});
      s?.close();
    };
    s = sheet('Ми оновили Умови й Політику', h('div.stack',
      li('warning-circle', 'Застосунок тепер лише для повнолітніх — від 18 років: так вимагають умови AI-сервісу Google.'),
      li('seal-check', 'Політика приватності докладніше описує, які дані ми зберігаємо, скільки й хто їх обробляє.'),
      li('chat-circle-dots', 'В Умовах — правила скарг, припинення акаунта й ваші права споживача.'),
      h('div.row', { style: { gap: '14px' } }, h('a.small', { href: '#/about/terms' }, 'Умови користування'), h('a.small', { href: '#/about/privacy' }, 'Політика приватності')),
      h('label.row.auth-agree', { for: 'terms-renew', style: { gap: '10px', alignItems: 'flex-start' } }, inp,
        h('span.small', 'Мені виповнилось 18 років, я приймаю оновлені Умови користування й Політику приватності')),
      msg,
      h('button.btn.primary.block', { type: 'button', onclick: accept }, 'Приймаю'),
      h('button.btn.ghost.block', { type: 'button', onclick: () => s?.close() }, 'Пізніше')));
  }).catch(() => { shown = false; });
}
