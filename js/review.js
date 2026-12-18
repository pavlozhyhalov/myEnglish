// Запит оцінки в App Store (2026-12-19; план маркетингу: перші 20+ оцінок піднімають застосунок у пошуку).
// Лише системне вікно Apple (правило 5.6.1): без власних «Подобається?»; Apple сама вирішує, чи показати його (≤ 3 разів на рік).
// Коли: щойно зараховано план дня (позитивний момент), учень займається вже ≥ 5 різних днів і серія ≥ 3,
// від першого заняття минуло ≥ 7 днів, попередній запит — ≥ 120 днів тому. Лише в застосунку зі збіркою, що має модуль.
import { secondsByDay, streak, ACTIVE_DAY_SEC } from './stats.js';
import { user } from './supa.js';

const KEY = 'me:review-asked';
const plugin = () => globalThis.Capacitor?.isNativePlatform?.() ? globalThis.Capacitor?.Plugins?.SpeakavoReview : null;

/** Чи час попросити оцінку (чиста перевірка — для тестів) */
export function reviewDue({ days, firstDay, streakDays, lastAsked, now = Date.now() }) {
  if (days < 5 || streakDays < 3) return false;
  if (!firstDay || now - Date.parse(firstDay) < 7 * 864e5) return false;
  if (lastAsked && now - lastAsked < 120 * 864e5) return false;
  return true;
}

/** Після зарахованого плану дня: якщо час — системне вікно оцінки (через 1,5 с, коли стихне свято) */
export function maybeAskReview() {
  const p = plugin();
  if (!p || !user()) return;
  try {
    const m = secondsByDay();
    const active = [...m].filter(([, s]) => s >= ACTIVE_DAY_SEC).map(([d]) => d).sort();
    const lastAsked = Number(localStorage.getItem(KEY)) || 0;
    if (!reviewDue({ days: active.length, firstDay: active[0], streakDays: streak(), lastAsked })) return;
    localStorage.setItem(KEY, String(Date.now()));
    setTimeout(() => { p.request().catch(() => {}); }, 1500);
  } catch { /* без сховища — не питаємо */ }
}
