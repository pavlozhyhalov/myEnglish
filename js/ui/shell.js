// Спільні дії оболонки: заголовок, режим фокусу, тема
import * as store from '../store.js';
import { h, ic } from './dom.js';

export function setTitle(t) {
  const el = document.getElementById('page-title');
  // на головній — логотип «Speakavo» з акцентом на «Speak» (до 2026-11-29 — «myEnglish»)
  if (el) {
    if (t === 'Speakavo') el.replaceChildren(h('span.wordmark', h('b', 'Speak'), 'avo'));
    else el.textContent = t;
    el.classList.toggle('long', t !== 'Speakavo' && String(t).length > 14);
    // заголовок сторінки для читачів екрана (на головній свій h1 — привітання)
    if (t === 'Speakavo') { el.removeAttribute('role'); el.removeAttribute('aria-level'); }
    else { el.setAttribute('role', 'heading'); el.setAttribute('aria-level', '1'); }
  }
  document.title = t && t !== 'Speakavo' ? `${t} · Speakavo` : 'Speakavo';
}

/** Режим фокусу: ховає нижню панель (повтор карток, голосова сесія) */
export function setFocus(on) {
  document.body.classList.toggle('focus-mode', !!on);
  // схована панель не має потрапляти в Tab-порядок
  const qb = document.querySelector('.quickbar-wrap');
  if (qb) qb.inert = !!on;
}

export function isDark() {
  const t = document.documentElement.dataset.theme;
  return t === 'dark' || (!t && matchMedia('(prefers-color-scheme: dark)').matches);
}

export function applyTheme(theme = store.settings().theme) {
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else delete root.dataset.theme;
  const dark = isDark();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#070B15' : '#E1E6EF');
  // застосунок iOS: світлий/темний текст рядка стану під тему (плагін StatusBar; у браузері його немає)
  try { if (globalThis.Capacitor?.isNativePlatform?.()) globalThis.Capacitor.Plugins?.StatusBar?.setStyle({ style: dark ? 'DARK' : 'LIGHT' }); } catch { /* */ }
  // іконка показує тему, на яку перемкне кнопка
  const btn = document.querySelector('.btn-theme');
  if (btn) btn.replaceChildren(ic(dark ? 'sun' : 'moon'));
}
