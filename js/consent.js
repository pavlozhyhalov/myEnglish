// Журнал згод на сервері (міграція 0044, 2026-11-28): Умови, Політика, 18+, AI-вчитель, листи — що, яка редакція, коли, звідки.
// Доказ згоди (GDPR ст. 7(1)). Немає мережі чи входу — запис чекає в localStorage і йде після наступної синхронізації.
import { getSupa, user } from './supa.js';

const Q = 'me:consent-q';
const read = () => { try { return JSON.parse(localStorage.getItem(Q) || '[]'); } catch { return []; } };
const write = (a) => { try { localStorage.setItem(Q, JSON.stringify(a.slice(-40))); } catch { /* */ } };

/** kinds: ['terms','privacy','age18','ai','email','renew']; source: signup | renew | settings | app */
const SOURCES = ['signup', 'renew', 'settings', 'app'];   // = перевірка consent_log_source_check у базі (міграція 0045)
export function logConsent(kinds, granted, version, source = 'app') {
  const at = new Date().toISOString();
  if (!SOURCES.includes(source)) source = 'app';
  write([...read(), ...kinds.map(kind => ({ kind, granted: !!granted, version: String(version).slice(0, 20), source, at }))]);
  return flushConsents();
}

/** Згода на передачу даних за кордон (ринки поза ЄС/ЄЕЗ: Ізраїль, Грузія, Вірменія, ПАР, Індія тощо — docs/legal/markets.md, W2).
 *  Країну не питаємо: показуємо, якщо часовий пояс пристрою не європейський (для ЄС підстава — SCC/DPF, згода не потрібна). */
export const XFER_V = 'xfer-1';
const EU_ATLANTIC = ['Atlantic/Canary', 'Atlantic/Madeira', 'Atlantic/Azores', 'Atlantic/Reykjavik', 'Atlantic/Faroe'];
export function needsTransferConsent(tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })()) {
  if (!tz) return false;
  return !(tz.startsWith('Europe/') || EU_ATLANTIC.includes(tz));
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
    const row = ({ kind, granted, version, source }) => ({ user_id: u.id, kind, granted, version, source, ua });
    const { error } = await sb.from('consent_log').insert(q.map(row));
    if (!error) { write(read().slice(q.length)); return; }
    console.warn('consent log', error.message);
    // помилка даних (перевірка, формат — коди 22/23), а не мережі: поштучно, невалідний запис відкидається — інакше він назавжди блокує чергу
    if (!/^2[23]/.test(String(error.code || ''))) return;
    const keep = [];
    for (const r of q) {
      const { error: e } = await sb.from('consent_log').insert(row(r));
      if (e && !/^2[23]/.test(String(e.code || ''))) keep.push(r);
    }
    write([...keep, ...read().slice(q.length)]);
  })().catch(e => console.warn('consent log', e?.message || e)).finally(() => { busy = null; });
  return busy;
}
