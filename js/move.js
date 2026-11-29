// Переїзд на speakavo.com (2026-11-29, власник купив домен; стара адреса github.io працює паралельно на час переїзду).
// На старій адресі — шторка «Speakavo переїхав»: спершу синхронізація з хмарою, потім перехід на ту саму сторінку нової адреси.
// Дані на пристрої прив'язані до адреси сайту: на новій адресі учень входить у свій акаунт — і все підтягується з хмари.
import { h, ic } from './ui/dom.js';
import * as store from './store.js';
import { user } from './supa.js';

export const NEW_SITE = 'https://speakavo.com/';
export const onOldSite = () => /\.github\.io$/i.test(location.hostname);
let shown = false;

export function checkMove() {
  if (shown || !onOldSite() || document.hidden) return;
  if (/^#\/(auth|about)/.test(location.hash)) return;
  shown = true;
  import('./ui/sheet.js').then(({ sheet }) => {
    const signed = !!user();
    const msg = h('div');
    let s = null;
    const li = (icon, t) => h('div.row', { style: { gap: '10px', alignItems: 'flex-start' } }, ic(icon, { size: 18 }), h('span.small', t));
    const btn = h('button.btn.primary.block', { type: 'button' }, 'Перейти на speakavo.com');
    btn.onclick = async () => {
      btn.disabled = true; btn.textContent = 'Зберігаю прогрес…';
      try { for (let i = 0; i < 3 && store.pendingCount(); i++) await store.sync(); } catch { /* перейти все одно — хмара доотримає пізніше */ }
      if (store.pendingCount()) {
        btn.disabled = false; btn.textContent = 'Перейти на speakavo.com';
        msg.replaceChildren(h('div.feedback.no', { role: 'alert' }, 'Не вдалося зберегти все в хмару — перевірте інтернет і спробуйте ще раз.'));
        return;
      }
      // одразу на вхід: на новій адресі пристрій «новий» — без входу головна відкрила б «Знайомство» й «Старт» поверх даних акаунта
      location.href = NEW_SITE + '#/auth';
    };
    s = sheet('Speakavo переїхав на speakavo.com', h('div.stack',
      li('sparkle', 'Нова назва й нова адреса — той самий застосунок і ваш прогрес.'),
      signed
        ? li('check-circle', 'Увійдіть там у свій акаунт — уроки, слова, помилки й розмови підтягнуться з хмари.')
        : li('warning-circle', 'Ви не ввійшли в акаунт: прогрес на цьому пристрої не перенесеться. Спершу увійдіть або зареєструйтесь тут — і все збережеться.'),
      li('phone', 'На iPhone: відкрийте speakavo.com у Safari → «Поділитися» → «На екран Додому», а стару іконку видаліть. Сповіщення увімкніть знову.'),
      msg,
      signed ? btn : h('a.btn.primary.block', { href: '#/auth' }, 'Увійти, щоб зберегти прогрес'),
      signed ? null : h('a.btn.ghost.block', { href: NEW_SITE }, 'Перейти без перенесення'),
      h('button.btn.ghost.block', { type: 'button', onclick: () => s?.close() }, 'Пізніше')));
  }).catch(() => { shown = false; });
}
