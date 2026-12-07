// Скарга на відповідь AI-вчителя (App Store 1.2 — охоплює й AI-контент; 2026-12-07).
// Іде тим самим шляхом, що й скарги в чатах: feedback kind 'report' → push адміністратору → #/admin.
import { h, ic } from './dom.js';
import { sheet } from './sheet.js';
import { toast } from './toast.js';
import { user } from '../supa.js';
import * as chat from '../chat.js';

const REASONS = [['harmful', 'Образливе чи шкідливе'], ['sexual', 'Неприйнятний вміст'], ['wrong', 'Хибне пояснення'], ['other', 'Інше']];

export function reportAi({ text = '', target = 'ai', id = '' } = {}) {
  if (!user()) { toast('Скарги — після входу', { kind: 'bad' }); return; }
  let reason = 'harmful', s = null;
  const note = h('textarea.input', { rows: 3, maxlength: 600, placeholder: 'Що не так? (за бажанням)', 'aria-label': 'Коментар до скарги' });
  const opts = h('div.tx-rows', { role: 'radiogroup', 'aria-label': 'Причина' });
  const paint = () => opts.replaceChildren(...REASONS.map(([v, t]) => h('button.tx-row' + (v === reason ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': String(v === reason),
    onclick: () => { reason = v; paint(); } }, h('span.tx-body', h('span.tx-l', t)), v === reason ? ic('check', { size: 18 }) : null)));
  paint();
  const send = h('button.btn.primary.block', { type: 'button', onclick: async () => {
    send.disabled = true;
    try {
      await chat.report({ target, id, text, name: 'AI-вчитель', label: (REASONS.find(r => r[0] === reason) || REASONS[3])[1], note: note.value.trim() });
      s.close();
      toast('Скаргу надіслано — розглянемо протягом доби');
    } catch { send.disabled = false; toast('Не вдалося надіслати скаргу', { kind: 'bad' }); }
  } }, 'Надіслати скаргу');
  s = sheet('Поскаржитися на відповідь', h('div.stack.ch-sheet', h('p.small.dim', 'Скаргу бачить лише адміністратор. Відповіді вчителя генерує AI — ми перевіримо й виправимо правила.'), opts, note, send));
}
