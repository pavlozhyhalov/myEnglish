// Журнал згод на сервері (міграція 0044, 2026-11-28): Умови, Політика, 18+, AI-вчитель, листи — що, яка редакція, коли, звідки.
// Доказ згоди (GDPR ст. 7(1)). Немає мережі чи входу — запис чекає в localStorage і йде після наступної синхронізації.
import { getSupa, user } from './supa.js';

const Q = 'me:consent-q';
const read = () => { try { return JSON.parse(localStorage.getItem(Q) || '[]'); } catch { return []; } };
const write = (a) => { try { localStorage.setItem(Q, JSON.stringify(a.slice(-40))); } catch { /* */ } };

/** kinds: ['terms','privacy','age18','ai','email','renew']; source: signup | renew | settings | app */
export function logConsent(kinds, granted, version, source = 'app') {
  const at = new Date().toISOString();
  write([...read(), ...kinds.map(kind => ({ kind, granted: !!granted, version: String(version).slice(0, 20), source, at }))]);
  return flushConsents();
}

let busy = null;
export function flushConsents() {
  if (busy) return busy;
  busy = (async () => {
    const q = read(), u = user();
    if (!q.length || !u) return;
    const sb = await getSupa();
    if (!sb) return;
    const ua = navigator.userAgent.slice(0, 300);
    const { error } = await sb.from('consent_log').insert(q.map(({ kind, granted, version, source }) => ({ user_id: u.id, kind, granted, version, source, ua })));
    if (!error) write(read().slice(q.length));
    else console.warn('consent log', error.message);
  })().catch(e => console.warn('consent log', e?.message || e)).finally(() => { busy = null; });
  return busy;
}
