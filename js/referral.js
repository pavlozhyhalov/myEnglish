// «Запроси друга — тиждень Premium обом» (власник 2026-12-19, міграція 0073).
// Код запрошення — код друга (js/invite.js, #/friends?code=…). Новий акаунт (≤ 7 днів) один раз отримує подарунок:
// за посиланням (після «Додати в друзі») або ввівши код на сторінці «Друзі». Обом +7 днів Premium; запрошувачу — до 10 разів.
import { getSupa, user } from './supa.js';
import { toast } from './ui/toast.js';
import { loc } from './i18n.js';

const SEEN = 'me:ref-seen';
let cache = null;

const day = (iso) => new Date(iso).toLocaleDateString(loc(), { day: 'numeric', month: 'long' });

/** { invited, bonus_until, can_claim, code } або null (без входу чи мережі); кеш 10 хв */
export async function referralStats({ force = false } = {}) {
  if (!user()) return null;
  if (cache && !force && Date.now() - cache.at < 600e3) return cache.v;
  try {
    const { data, error } = await (await getSupa()).rpc('referral_stats');
    if (error) throw error;
    const v = (Array.isArray(data) ? data[0] : data) || null;
    cache = { at: Date.now(), v };
    return v;
  } catch { return cache?.v || null; }
}

/** Дата кінця подарунка від друга (ISO) або null */
export async function bonusUntil() {
  const s = await referralStats();
  return s?.bonus_until && Date.parse(s.bonus_until) > Date.now() ? s.bonus_until : null;
}

/** Подарунок за кодом друга. quiet — без повідомлень, якщо подарунок не належить (старий акаунт, уже отримано) */
export async function claimReferral(code, { quiet = false } = {}) {
  if (!user() || !code) return null;
  let r = null;
  try {
    const { data, error } = await (await getSupa()).rpc('referral_claim', { p_code: code });
    if (error) throw error;
    r = (Array.isArray(data) ? data[0] : data) || null;
  } catch { if (!quiet) toast(navigator.onLine ? 'Не вдалося. Спробуйте ще раз.' : 'Немає мережі', { kind: 'bad' }); return null; }
  if (r?.status === 'ok') {
    cache = null;
    window.dispatchEvent(new Event('me:tier'));   // js/freeze.js — рівень заново: прогрес зберігається, вчитель відкрито
    toast(`Подарунок від друга: Premium до ${day(r.until)}`, { ms: 6000 });
  } else if (!quiet && r?.status === 'too_old') toast('Подарунок від друга — лише для нових акаунтів (перший тиждень)');
  else if (!quiet && r?.status === 'already') toast('Подарунок від друга ви вже отримали');
  return r?.status || null;
}

/** Запрошувачу: друг прийшов за посиланням — повідомлення один раз (порівняння з тим, що вже бачили) */
export async function noticeReward() {
  const s = await referralStats({ force: true });
  if (!s) return;
  let seen = 0;
  try { seen = Number(localStorage.getItem(SEEN) || 0); localStorage.setItem(SEEN, String(s.invited || 0)); } catch { return; }
  if ((s.invited || 0) > seen && s.bonus_until) {
    window.dispatchEvent(new Event('me:tier'));
    toast(`Друг приєднався за вашим запрошенням — Premium до ${day(s.bonus_until)}`, { ms: 6000 });
  }
}
