// #/admin/mail — «Розсилки» (docs/launch/email-plan.md, функція mail, міграція 0062): режим, сценарії, цифри за 30 днів, журнал без адрес.
// Поки провайдера пошти не підключено — лише пробний режим (dry_run): листи записуються в журнал, нікому не надсилаються.
import { h, seg, toggle } from '../ui/dom.js';
import { tx, txRow, txRows, txKpis, txGroup } from '../ui/tiles.js';
import { aiErrorText } from '../ai.js';
import { loc } from '../i18n.js';

const KINDS = ['welcome', 'exam', 'back3', 'back7', 'back21', 'day1', 'day3', 'week1', 'monthly', 'news'];
const KIND = {
  welcome: ['Вітання', 'службовий · одразу після підтвердження пошти', 'hand-waving'],
  day1: ['День 1: перша розмова', 'ще не говорив з вчителем', 'microphone'],
  day3: ['День 3: звичка', 'менше 2 днів занять', 'calendar-blank'],
  week1: ['Перший тиждень', 'підсумок тижня', 'chart-line-up'],
  back3: ['Повернення: 3 дні', 'коротке завдання', 'arrow-clockwise'],
  back7: ['Повернення: 7 днів', 'тема для розмови', 'chat-circle-dots'],
  back21: ['Повернення: 21 день', 'що нового й відписка', 'sparkle'],
  monthly: ['Місячний звіт', '1–3 числа', 'notebook'],
  exam: ['Іспит рівня', 'рівень опановано на 80%', 'graduation-cap'],
  news: ['Новини продукту', 'не частіше разу на місяць', 'rocket-launch'],
  support_reply: ['Відповідь розробника', 'службовий · відповідь не побачено за 30 хв', 'chat-centered-text'],
  account_deleted: ['Акаунт видалено', 'службовий · одразу після видалення', 'trash'],
};
const PREVIEW = [...KINDS, 'support_reply', 'account_deleted'];
const STATUS = {
  dry_run: ['пробний', ''], sent: ['надіслано', 'accent'], delivered: ['доставлено', 'good'], opened: ['відкрито', 'good'], clicked: ['перехід', 'good'],
  soft_bounce: ['тимчасова відмова', 'warn'], bounced: ['відмова', 'bad'], complained: ['скарга', 'bad'], unsubscribed: ['відписка', 'warn'], failed: ['збій', 'bad'],
};
const LANGS = [['uk', 'UK'], ['en', 'EN'], ['es', 'ES'], ['pt', 'PT'], ['tr', 'TR'], ['pl', 'PL'], ['ru', 'RU'], ['de', 'DE']];
const dt = (d) => d ? new Date(d).toLocaleString(loc(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

/** Стан розділу між перемальовуваннями сторінки адмінки. call(action, payload) — запит до функції mail з 2FA */
export function mailAdmin(call, rerender) {
  let d = null, err = '', busy = false, allKinds = false, allLog = false;
  const load = async (patch) => {
    if (busy) return;
    busy = true; err = '';
    try { d = await call(patch ? 'admin_settings' : 'admin_stats', patch || {}); }
    catch (e) { err = e.code === 'provider_not_ready' ? 'Спершу підключіть провайдера пошти' : aiErrorText(e); }
    busy = false; rerender();
  };

  function preview(kind0) {
    let kind = kind0, lang = 'uk';
    Promise.all([import('../ui/sheet.js')]).then(([{ sheet }]) => {
      const frame = h('iframe', { title: 'Лист', sandbox: '', style: { width: '100%', height: '62vh', border: '1px solid var(--line)', borderRadius: '14px', background: '#fff' } });
      const subj = h('div.small', { style: { overflowWrap: 'anywhere' } }, ' ');
      const show = async () => {
        subj.textContent = 'Завантаження…';
        try { const m = await call('admin_preview', { kind, lang }); subj.textContent = m.subject; frame.srcdoc = m.html; }
        catch (e) { subj.textContent = aiErrorText(e) || 'Не вдалося'; }
      };
      sheet(KIND[kind][0], h('div.stack', seg(LANGS, lang, (v) => { lang = v; show(); }), subj, frame));
      show();
    });
  }

  function render() {
    if (!d && !err) load();
    if (!d) return [err ? txRows([txRow({ icon: 'warning', label: 'Не вдалося завантажити', sub: err, onclick: () => load() })])
      : txRows([txRow({ icon: 'hourglass', label: 'Завантаження…', chevron: false })])];
    const tot = d.totals || {}, by = d.byKind || {}, prov = d.provider || {};
    const ready = prov.key && prov.envLive;
    const modes = [['off', 'Вимкнено'], ['dry_run', 'Пробний']].concat(ready ? [['live', 'Справжні']] : []);
    const mode = h('div.stack', { style: { gap: '8px' } },
      seg(modes, d.mode, (v) => {
        if (v === 'live' && !confirm('Увімкнути справжні листи учням?')) { rerender(); return; }
        load({ mode: v });
      }),
      txRows([txRow({ icon: ready ? 'check-circle' : 'envelope-simple', label: `Провайдер: ${prov.name || 'Brevo'}`,
        // три стани: немає ключа → «не підключено»; ключ є, секрет MAIL_MODE ще не live → «ключ додано»; обидва → «готово»
        sub: ready ? 'ключ додано, справжні листи доступні' : prov.key ? 'ключ додано · справжні листи — після секрету MAIL_MODE=live' : 'листи лише в журнал',
        pill: ready ? { text: 'готово', tone: 'good' } : prov.key ? { text: 'ключ додано', tone: 'good' } : { text: 'не підключено', tone: 'warn' }, chevron: false })]));

    const any = (tot.dry || 0) + (tot.sent || 0) + (tot.unsubscribed || 0) > 0;
    const nums = any
      ? [(() => { const k = [tot.dry && { value: tot.dry, label: 'відправлено б' }, tot.sent && { value: tot.sent, label: 'надіслано' }, tot.unsubscribed && { value: tot.unsubscribed, label: 'відписалось' }].filter(Boolean);
          return txKpis(k, k.length === 3 ? 3 : 2); })(),
        tot.sent ? txKpis([{ value: tot.delivered || 0, label: 'доставлено' }, { value: tot.opened || 0, label: 'відкрито' },
          { value: (tot.bounced || 0) + (tot.complained || 0), label: 'відмови й скарги', tone: tot.complained ? 'bad' : undefined }]) : null]
      : [txRows([txRow({ icon: 'clock', label: 'Листів ще не було', sub: 'перевірка щогодини, 09–20 за поясом учня', chevron: false })])];

    const kindRow = (k) => {
      const n = by[k] ? (by[k].sent || by[k].dry) : 0;
      const on = d.kinds?.[k] !== false;
      const sw = toggle(on, (v) => load({ kinds: { [k]: v } }), KIND[k][0]);
      return txRow({ icon: KIND[k][2], label: KIND[k][0], sub: [KIND[k][1], n ? `за 30 днів: ${n}` : ''].filter(Boolean).join(' · '), chevron: false, end: sw });
    };
    const kinds = allKinds ? KINDS : KINDS.slice(0, 6);

    const rec = d.recent || [];
    const logRows = (allLog ? rec : rec.slice(0, 6)).map(r => txRow({ icon: KIND[r.kind]?.[2] || 'envelope-simple', label: KIND[r.kind]?.[0] || r.kind,
      sub: [dt(r.at), String(r.lang || '').toUpperCase(), r.service ? 'службовий' : ''].filter(Boolean).join(' · '),
      pill: { text: STATUS[r.status]?.[0] || r.status, tone: STATUS[r.status]?.[1] || '' }, chevron: false }));

    return [
      txGroup('Режим', mode),
      txGroup('За 30 днів', [...nums, tot.consent ? h('p.xs.dim.adm-note', `Дозволили листи: ${tot.consent}`) : null]),
      txGroup('Сценарії', [txRows([...kinds.map(kindRow),
        !allKinds ? txRow({ icon: 'caret-down', label: `Показати всі · ${KINDS.length}`, chevron: false, cls: 'tx-showall', onclick: () => { allKinds = true; rerender(); } }) : null])]),
      txGroup('Перегляд листа', tx({ icon: 'eye', wide: true, label: 'Переглянути листи', sub: '10 листів · 7 мов', onclick: () => pick() })),
      rec.length ? txGroup('Журнал', txRows([...logRows,
        !allLog && rec.length > 6 ? txRow({ icon: 'caret-down', label: `Показати всі · ${rec.length}`, chevron: false, cls: 'tx-showall', onclick: () => { allLog = true; rerender(); } }) : null])) : null,
      err ? h('div.xs.adm-note', { role: 'alert' }, err) : null,
      h('p.xs.dim.adm-note', 'Не більше 1 листа на день і 3 на тиждень; службові — без згоди. Справжні листи — після підключення провайдера (docs/launch/email-plan.md).'),
    ];
  }

  function pick() {
    import('../ui/sheet.js').then(({ sheet }) => {
      let s = null;
      s = sheet('Переглянути листи', txRows(PREVIEW.map(k => txRow({ icon: KIND[k][2], label: KIND[k][0], sub: KIND[k][1], onclick: () => { s.close(); setTimeout(() => preview(k), 250); } }))));
    });
  }

  return { render, reset: () => { d = null; err = ''; } };
}
