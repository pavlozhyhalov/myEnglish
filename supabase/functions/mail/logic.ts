// Чиста логіка розсилок (без мережі й бази) — покрита тестами в logic_test.ts. План — docs/launch/email-plan.md.
// Вхід — рядок mail_candidates() (міграція 0062) + журнал листів людини + стоп-список; вихід — який лист (або нічого) і чому.
import { localParts } from '../push/logic.ts';
import { readUiLang, type UiLang } from '../_shared/prompts.ts';
export { localParts };

export const KINDS = ['welcome', 'day1', 'day3', 'week1', 'back3', 'back7', 'back21', 'monthly', 'exam', 'news'] as const;
export type Kind = typeof KINDS[number];
/** Службові листи поза розкладом (2026-12-07): відповідь розробника на звернення, підтвердження видалення акаунта */
export const SERVICE_EXTRA = ['support_reply', 'account_deleted'] as const;
export type MailKind = Kind | typeof SERVICE_EXTRA[number];
/** Відповідь розробника — листом, лише якщо людина не побачила її в застосунку за 30 хв і відповідь не старша за 3 дні */
export function replyDue(r: { replied_at: string | null; reply_seen_at: string | null }, now: Date) {
  const at = Date.parse(r.replied_at || '');
  if (!at) return false;
  const seen = Date.parse(r.reply_seen_at || '') || 0;
  const age = now.getTime() - at;
  return seen < at && age >= 30 * 60e3 && age < 3 * 864e5;
}
/** Службові листи — без згоди, не рахуються в ліміти частоти (welcome — «як почати», надсилається всім новим) */
export const SERVICE: ReadonlySet<Kind> = new Set(['welcome']);
/** Пріоритет у день, коли спрацьовує кілька: службовий → іспит → повернення → перші дні → тижневий/місячний → новини */
export const PRIORITY: Kind[] = ['welcome', 'exam', 'back3', 'back7', 'back21', 'day1', 'day3', 'week1', 'monthly', 'news'];
/** Листи, зміст яких дублює push: людина відкривала застосунок за 24 год і має push — лише push */
export const PUSH_FIRST: ReadonlySet<Kind> = new Set(['day1', 'day3', 'exam', 'news']);

export const QUIET = { from: 9 * 60, to: 20 * 60 };      // відправка лише 09:00–20:00 за поясом учня
export const PER_DAY = 1, PER_WEEK = 3;                  // навчальні листи на людину
export const SILENCE_DAYS = 30;                          // > 30 днів без занять — лише службові
const H = 3600e3, D = 864e5;

export type Candidate = {
  user_id: string; email: string; created_at: string; confirmed_at: string | null;
  lang: string | null; tz: string | null; consent: { on?: boolean; at?: string } | null; name: string | null;
  level: string | null; level_ready: { level?: string; at?: string } | null; level_exam: Record<string, string> | null; topic_ids: string[] | null;
  days: Record<string, number> | null; active_days: number; last_day: string | null; last_ts: string | null;
  chats: number; words7: number; fixed7: number; due: number; push_on: boolean;
};
export type LogRow = { kind: string; ref: string | null; service: boolean; sent_at: string; status: string; dry_run: boolean };
export type Suppress = { reason: string; at: string };
export type Settings = { mode: 'off' | 'dry_run' | 'live'; kinds: Partial<Record<Kind, boolean>>; news?: { id?: string; items?: Record<string, string[]> } | null; started_at: string };
export type Pick = { kind: Kind; ref: string; service: boolean } | null;
export type Decision = { pick: Pick; reason: string };

/** Різниця в днях між двома датами YYYY-MM-DD */
export function dayDiff(a: string, b: string) { return Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / D); }
function shiftDay(day: string, n: number) { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
/** Попередній місяць відносно локального дня: '2026-12-02' → '2026-11' */
export function prevMonth(day: string) { const [y, m] = day.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; }

/** Згода на навчальні листи: on === true і після неї не було відписки (відписка пізніше — сильніша; нова згода — знову можна) */
export function marketingAllowed(c: Pick0<Candidate, 'consent'>, sup: Suppress[]) {
  if (c.consent?.on !== true) return false;
  const at = Date.parse(c.consent.at || '') || 0;
  return !sup.some(s => s.reason === 'unsubscribed' && Date.parse(s.at) >= at);
}
type Pick0<T, K extends keyof T> = { [P in K]: T[P] };
/** Адресу вимкнено (bounce, скарга, недійсна) — жодних листів, навіть службових */
export function addressBlocked(sup: Suppress[]) { return sup.some(s => s.reason !== 'unsubscribed'); }
/** Дві «м'які» відмови поспіль (останні два листи) — адресу вимкнути */
export function softBounceStop(log: LogRow[]) {
  const last = log.filter(l => !l.dry_run && l.status !== 'dry_run').sort((a, b) => b.sent_at.localeCompare(a.sent_at)).slice(0, 2);
  return last.length === 2 && last.every(l => l.status === 'soft_bounce');
}

/** Хвилини занять за місяць 'YYYY-MM' і кількість днів */
export function monthStats(days: Record<string, number> | null, month: string) {
  let sec = 0, n = 0;
  for (const [d, s] of Object.entries(days || {})) if (d.startsWith(month) && s > 0) { sec += s; n++; }
  return { minutes: Math.round(sec / 60), days: n };
}
/** Хвилини й дні за останні 7 днів до локального дня включно */
export function weekStats(days: Record<string, number> | null, today: string) {
  const from = shiftDay(today, -6);
  let sec = 0, n = 0;
  for (const [d, s] of Object.entries(days || {})) if (d >= from && d <= today && s > 0) { sec += s; n++; }
  return { minutes: Math.round(sec / 60), days: n };
}

/** Чи підходить сценарій людині зараз (без лімітів, тихих годин і «вже було»): ref — ключ «один раз» */
export function eligible(kind: Kind, c: Candidate, now: Date, today: string, st: Settings): string | null {
  const age = now.getTime() - Date.parse(c.created_at);
  const since = c.last_day ? dayDiff(today, c.last_day) : null;
  switch (kind) {
    case 'welcome': {
      const conf = Date.parse(c.confirmed_at || '');
      return conf && now.getTime() - conf < 72 * H && conf >= Date.parse(st.started_at) ? 'once' : null;
    }
    case 'day1': return age >= 24 * H && age < 72 * H && !c.chats ? 'once' : null;
    case 'day3': return age >= 72 * H && age < 6 * D && c.active_days < 2 ? 'once' : null;
    case 'week1': return age >= 7 * D && age < 10 * D && c.active_days >= 1 ? 'once' : null;
    case 'back3': return since !== null && since >= 3 && since <= 6 && c.active_days >= 2 ? `d:${c.last_day}` : null;
    case 'back7': return since !== null && since >= 7 && since <= 13 ? `d:${c.last_day}` : null;
    case 'back21': return since !== null && since >= 21 && since <= 29 ? `d:${c.last_day}` : null;
    case 'monthly': {
      if (Number(today.slice(8, 10)) > 3) return null;
      const m = prevMonth(today);
      return monthStats(c.days, m).days >= 1 ? `m:${m}` : null;
    }
    case 'exam': {
      const lv = c.level || '';
      return lv && lv !== 'C1' && c.level_ready?.level === lv && !c.level_exam?.[lv] ? `l:${lv}` : null;
    }
    case 'news': return st.news?.id && st.news.items ? `n:${st.news.id}` : null;
  }
}

/**
 * Головне рішення для однієї людини: найважливіший лист, що дозволений зараз, або нічого (reason — чому).
 * live: рахуються лише справжні листи; dry_run — записи dry_run (так тиждень пробного режиму показує реальну картину).
 */
export function decide(c: Candidate, log: LogRow[], sup: Suppress[], st: Settings, now = new Date()): Decision {
  if (st.mode === 'off') return { pick: null, reason: 'off' };
  if (addressBlocked(sup) || softBounceStop(log)) return { pick: null, reason: 'blocked' };
  const tz = c.tz || 'Europe/Kyiv';
  const { day: today, minutes } = localParts(now, tz);
  if (minutes < QUIET.from || minutes >= QUIET.to) return { pick: null, reason: 'quiet' };
  const dry = st.mode !== 'live';
  const mine = log.filter(l => l.dry_run === dry && l.status !== 'failed');
  const done = (k: Kind, ref: string) => mine.some(l => l.kind === k && (ref === 'once' || l.ref === ref));
  const mkt = mine.filter(l => !l.service);
  const todayCount = mkt.filter(l => localParts(new Date(l.sent_at), tz).day === today).length;
  const weekCount = mkt.filter(l => now.getTime() - Date.parse(l.sent_at) < 7 * D).length;
  const consent = marketingAllowed(c, sup);
  const silent = c.last_day ? dayDiff(today, c.last_day) > SILENCE_DAYS : false;
  const recent = c.last_ts ? now.getTime() - Date.parse(c.last_ts) < 24 * H : false;
  let why = 'none';
  for (const k of PRIORITY) {
    if (st.kinds[k] === false) continue;
    const ref = eligible(k, c, now, today, st);
    if (!ref) continue;
    if (done(k, ref)) { why = 'done'; continue; }
    if (k === 'news' && mine.some(l => l.kind === 'news' && now.getTime() - Date.parse(l.sent_at) < 28 * D)) { why = 'news_month'; continue; }
    if (SERVICE.has(k)) return { pick: { kind: k, ref, service: true }, reason: 'ok' };
    if (!consent) { why = 'no_consent'; continue; }
    if (silent) { why = 'silence'; continue; }
    if (PUSH_FIRST.has(k) && c.push_on && recent) { why = 'push'; continue; }
    if (todayCount >= PER_DAY) return { pick: null, reason: 'day_limit' };
    if (weekCount >= PER_WEEK) return { pick: null, reason: 'week_limit' };
    return { pick: { kind: k, ref, service: false }, reason: 'ok' };
  }
  return { pick: null, reason: why };
}

/** Мова листа — мова інтерфейсу учня */
export const mailLang = (c: Pick0<Candidate, 'lang'>): UiLang => readUiLang(c.lang);

// ---------- Кличний відмінок (лише прості й надійні випадки; інакше — без імені) ----------
const CYR = /^[А-ЯІЇЄҐ][а-яіїєґ'ʼ’]+$/;
/** Олена → Олено, Марія → Маріє, Андрій → Андрію, Тарас → Тарасе; латиниця — без змін; невпевнено — null (лист без імені) */
export function vocativeUk(name: string | null): string | null {
  const n = String(name || '').trim().split(/\s+/)[0] || '';
  if (!n) return null;
  if (/^[A-Z][a-z'-]{1,30}$/.test(n)) return n;
  if (!CYR.test(n) || n.length < 3) return null;
  if (/ія$/.test(n)) return n.slice(0, -1) + 'є';
  if (/[бвдзлмнпрстф]а$/.test(n)) return n.slice(0, -1) + 'о';
  if (/[ая]й$|ій$/.test(n)) return n.slice(0, -1) + 'ю';
  if (/[аеиоу][бвдзлмнпрстф]$/.test(n) && !/[ео]р$|ець$/.test(n)) return n + 'е';
  if (/о[р]$/.test(n)) return n + 'е';                        // Ігор → Ігоре
  return null;
}
/** Ім'я для звертання мовою листа: українська — кличний відмінок, інші — як записано (латиниця чи кирилиця для ru) */
export function greetName(name: string | null, lang: UiLang): string | null {
  const n = String(name || '').trim().split(/\s+/)[0] || '';
  if (!n || n.length > 30) return null;
  if (lang === 'uk') return vocativeUk(n);
  if (lang === 'ru') return /^[A-Za-zА-Яа-яЁёІіЇїЄєҐґ'ʼ’-]+$/.test(n) ? n : null;
  return /^[\p{Script=Latin}'-]+$/u.test(n) ? n : null;
}

// ---------- Підписаний токен відписки ----------
const enc = new TextEncoder();
export function b64u(b: Uint8Array) { return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
async function hmac(key: string | Uint8Array, msg: string) {
  const k = await crypto.subtle.importKey('raw', (typeof key === 'string' ? enc.encode(key) : key) as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
/** Ключ відписки — похідний від серверного секрету (не зберігається окремо): HMAC(secret, мітка призначення) */
export function deriveKey(secret: string) { return hmac(secret, 'speakavo-mail-unsubscribe-v1'); }
/** Токен: <uuid>.<16 байт підпису> — без строку дії (посилання з листа має працювати й через місяці) */
export async function signToken(uid: string, key: Uint8Array) { return `${uid}.${b64u((await hmac(key, `u:${uid}`)).slice(0, 16))}`; }
export async function verifyToken(t: string, key: Uint8Array): Promise<string | null> {
  const m = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{22})$/.exec(String(t || ''));
  if (!m) return null;
  const want = await signToken(m[1], key);
  let diff = want.length ^ t.length;
  for (let i = 0; i < Math.max(want.length, t.length); i++) diff |= (want.charCodeAt(i) || 0) ^ (t.charCodeAt(i) || 0);
  return diff === 0 ? m[1] : null;
}
export async function sha256hex(s: string) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
}

// ---------- Вебхук Brevo → статус журналу й стоп-список ----------
// Події Brevo (transactional webhooks): delivered, opened/unique_opened, click, soft_bounce, hard_bounce, blocked, invalid_email, spam, unsubscribed, error
export function webhookStatus(event: string): { status: string | null; suppress: string | null } {
  switch (String(event || '').toLowerCase()) {
    case 'delivered': return { status: 'delivered', suppress: null };
    case 'opened': case 'unique_opened': case 'proxy_open': return { status: 'opened', suppress: null };
    case 'click': return { status: 'clicked', suppress: null };
    case 'soft_bounce': case 'deferred': return { status: 'soft_bounce', suppress: null };
    case 'hard_bounce': return { status: 'bounced', suppress: 'hard_bounce' };
    case 'blocked': case 'invalid_email': return { status: 'bounced', suppress: 'invalid' };
    case 'spam': case 'complaint': return { status: 'complained', suppress: 'complaint' };
    case 'unsubscribed': return { status: 'unsubscribed', suppress: 'unsubscribed' };
    case 'error': return { status: 'failed', suppress: null };
    default: return { status: null, suppress: null };
  }
}
/** Статус не «відкочується»: opened не стає delivered, якщо події прийшли не по черзі */
const RANK: Record<string, number> = { dry_run: 0, failed: 1, sent: 2, soft_bounce: 3, delivered: 4, opened: 5, clicked: 6, unsubscribed: 7, bounced: 8, complained: 9 };
export function nextStatus(cur: string, ev: string) { return (RANK[ev] ?? -1) > (RANK[cur] ?? -1) ? ev : cur; }

/** Готовність до справжньої відправки: режим у базі live + секрет MAIL_MODE=live + ключ провайдера */
export function liveReady(st: Pick0<Settings, 'mode'>, env: { MAIL_MODE?: string; BREVO_API_KEY?: string }) {
  return st.mode === 'live' && env.MAIL_MODE === 'live' && !!env.BREVO_API_KEY;
}
