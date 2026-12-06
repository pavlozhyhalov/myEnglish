// Переїзд на speakavo.com (2026-11-29). Власник того ж дня: «ми переїхали повністю на домен, роби як правильно» —
// стара адреса github.io одразу веде на ту саму сторінку speakavo.com (autoMove); якщо на пристрої є незбережене — спершу в хмару.
// Без мережі (незбережене не пішло) — шторка «Speakavo переїхав» (checkMove) з тією самою синхронізацією й переходом.
// Дані на пристрої прив'язані до адреси сайту: на новій адресі учень входить у свій акаунт — і все підтягується з хмари.
import { h, ic } from './ui/dom.js';
import * as store from './store.js';
import { user } from './supa.js';

export const NEW_SITE = 'https://speakavo.com/';
// Шторка — лише на час переїзду: з 2026-12-29 (CONTEXT, «Стара адреса github.io»; власник 2026-12-06) — тільки перенаправлення.
// Незбережене на пристрої все одно спершу пробуємо відправити в хмару; без мережі — нічого не робимо (перехід однаково не відкрився б).
export const CURTAIN_UNTIL = '2026-12-29T00:00:00';
const curtainOver = () => Date.now() >= new Date(CURTAIN_UNTIL).getTime();
const fallback = (go) => { if (!curtainOver()) { checkMove(); return; } if (navigator.onLine !== false) go(); };
export const onOldSite = () => /\.github\.io$/i.test(location.hostname);
let shown = false, moving = false;

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

/** Одразу на speakavo.com (та сама сторінка); незбережене на пристрої — спершу в хмару */
export async function autoMove() {
  if (!onOldSite() || moving || shown) return;
  moving = true;
  // учень — на вхід (на новій адресі він ще не ввійшов; без входу там приклад гостя — не його дані); гість — та сама сторінка
  const go = () => location.replace(NEW_SITE + (user() ? '#/auth' : (location.hash || '')));
  // гість старого локального режиму з прогресом лише на цьому пристрої — шторка з попередженням (інакше прогрес загубився б)
  if (!user()) { if (store.pendingCount() && !curtainOver()) { moving = false; checkMove(); } else go(); return; }
  if (!store.pendingCount()) { go(); return; }
  try {
    const { getSupa } = await import('./supa.js');
    await withTimeout(getSupa(), 10000);        // клієнт ще не підключено — sync() інакше одразу повертає «ні»
    for (let i = 0; i < 3 && store.pendingCount(); i++) await withTimeout(store.sync(), 10000);
  } catch { /* офлайн — шторка нижче */ }
  if (!store.pendingCount()) { go(); return; }
  moving = false;
  fallback(go);
}

export function checkMove() {
  if (shown || !onOldSite() || document.hidden || curtainOver()) return;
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
      h('a.btn.ghost.block', { href: NEW_SITE }, 'Перейти без перенесення'),
      h('button.btn.ghost.block', { type: 'button', onclick: () => s?.close() }, 'Пізніше')));
  }).catch(() => { shown = false; });
}
