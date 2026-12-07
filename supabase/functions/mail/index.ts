// Edge Function `mail`: розсилки (docs/launch/email-plan.md, міграція 0062). Поки провайдера не обрано — лише dry_run (журнал без відправки).
//   POST /mail                      — pg_cron щогодини (x-cron-secret, той самий, що для push): кандидати за сценаріями 1–10 → email_log
//   POST /mail {action:'admin_*'}   — адмінка «Розсилки» (#/admin/mail): лише адміністратори, з 2FA, як функція admin
//   GET  /mail/unsubscribe?t=…      — переадресація на сторінку-підтвердження speakavo.com/unsubscribe.html (7 мов)
//   POST /mail/unsubscribe?t=…      — відписка (кнопка на сторінці й List-Unsubscribe-Post одним кліком від поштових сервісів)
//   POST /mail/webhook?s=…          — статуси Brevo (доставлено, відкрито, bounce, скарга); без секрету MAIL_WEBHOOK_SECRET — не приймає
// Справжня відправка — лише коли разом: mail_settings.mode = 'live', секрет MAIL_MODE=live і BREVO_API_KEY (Brevo, сервери в ЄС).
// Ключ відписки — похідний від SUPABASE_SERVICE_ROLE_KEY (HMAC з міткою призначення), окремого секрету не потрібно.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.118.0';
import { cors, json as jsonRes, HttpError, errorResponse } from '../_shared/http.ts';
import { authenticate, isAdmin, requireAal2IfEnrolled } from '../_shared/auth.ts';
import { safeEqual } from '../push/logic.ts';
import {
  KINDS, SERVICE, decide, deriveKey, signToken, verifyToken, sha256hex, webhookStatus, nextStatus, liveReady, mailLang, greetName,
  weekStats, monthStats, prevMonth, localParts, type Candidate, type LogRow, type Suppress, type Settings, type Kind,
} from './logic.ts';
import { replyDue, SERVICE_EXTRA, type MailKind } from './logic.ts';
import { sendService } from './service.ts';
import { render, monthName, FROM, REPLY_TO, type Vars } from './templates.ts';
import { sendBrevo } from './brevo.ts';

const FN_URL = `${Deno.env.get('SUPABASE_URL')}/functions/v1/mail`;
const PAGE_URL = 'https://speakavo.com/unsubscribe.html';
const TOPICS_URL = 'https://raw.githubusercontent.com/pavlozhyhalov/myEnglish/main/data/topics.json';
const MAX_PER_RUN = 200;
const DEFAULT_KINDS = Object.fromEntries(KINDS.map(k => [k, k !== 'news'])) as Record<Kind, boolean>;
const json = (b: unknown, s = 200) => jsonRes(b, s, { 'Cache-Control': 'no-store' });
const service = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const env = () => ({ MAIL_MODE: Deno.env.get('MAIL_MODE') || '', BREVO_API_KEY: Deno.env.get('BREVO_API_KEY') || '' });

let keyP: Promise<Uint8Array> | null = null;
const unsubKey = () => (keyP ||= deriveKey(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''));
export const unsubLinks = async (uid: string, lang: string) => {
  const t = await signToken(uid, await unsubKey());
  return { page: `${PAGE_URL}?t=${t}&l=${lang}`, oneClick: `${FN_URL}/unsubscribe?t=${t}` };
};

async function readSettings(db: SupabaseClient): Promise<Settings> {
  const { data, error } = await db.from('mail_settings').select('mode, kinds, news, started_at').eq('id', 'main').maybeSingle();
  if (error) throw new Error('mail_settings: ' + error.message);
  return { mode: (data?.mode || 'dry_run') as Settings['mode'], kinds: { ...DEFAULT_KINDS, ...(data?.kinds || {}) }, news: data?.news || null, started_at: data?.started_at || new Date().toISOString() };
}

type Topic = { id: string; lv?: string[]; en: string };
const LV = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1'];
/** Тема для «Повернення 2»: за рівнем, ще не обговорювана, стабільна для людини (лише назва теми) */
export function pickTopic(topics: Topic[], level: string, used: string[], uid: string): Topic | null {
  const li = Math.max(0, LV.indexOf(level || 'A1'));
  const fit = topics.filter(t => { const [a, b] = (t.lv || ['A1', 'C1']).map(x => LV.indexOf(x)); return li >= a && li <= b; });
  const fresh = fit.filter(t => !used.includes(t.id));
  const pool = fresh.length ? fresh : fit;
  if (!pool.length) return null;
  let h = 0; for (const ch of uid) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return pool[h % pool.length];
}

/** Змінні листа (лише числа, рівень, назва теми — нічого з розмов) */
function varsFor(kind: Kind, c: Candidate, st: Settings, now: Date, topics: Topic[] | null): Vars {
  const lang = mailLang(c);
  const { day } = localParts(now, c.tz || 'Europe/Kyiv');
  const v: Vars = { name: greetName(c.name, lang), level: c.level || '', due: c.due };
  if (kind === 'week1') { const w = weekStats(c.days, day); v.stats = { min: w.minutes, days: w.days, words: c.words7, fixed: c.fixed7 }; }
  if (kind === 'monthly') { const m = prevMonth(day), s = monthStats(c.days, m); v.month = monthName(m, lang); v.stats = { min: s.minutes, days: s.days, level: c.level || '' }; }
  if (kind === 'back7' && topics) v.topic = pickTopic(topics, c.level || 'A1', c.topic_ids || [], c.user_id)?.en || '';
  if (kind === 'news') v.news = st.news?.items?.[lang] || st.news?.items?.en || st.news?.items?.uk || [];
  return v;
}

/** Щомісячний службовий лист на support@ через Brevo API (2026-12-07): Brevo вимикає ключі після 90 днів без успішного листа.
 *  Працює в будь-якому режимі, крім 'off' (лист — на нашу власну скриньку, не учням); раз на 25 днів, запис у email_log kind 'keepalive'. */
async function keepalive(db: SupabaseClient, now: Date) {
  const key = env().BREVO_API_KEY;
  if (!key) return 'no_key';
  const { data: last } = await db.from('email_log').select('sent_at').eq('kind', 'keepalive').eq('status', 'sent').gte('sent_at', new Date(now.getTime() - 25 * 864e5).toISOString()).limit(1);
  if (last?.length) return 'recent';
  const day = now.toISOString().slice(0, 10);
  const text = `Щомісячна перевірка пошти Speakavo (${day}): ключ Brevo API працює. Відповідати не треба.\nКлюч SMTP для листів акаунта Brevo теж вимикає після 90 днів без листів — якщо прийде попередження Brevo, натисніть «Reactivate» у Settings → SMTP & API.`;
  try {
    const { messageId } = await sendBrevo(key, { to: REPLY_TO.email, kind: 'keepalive', oneClick: null,
      mail: { subject: `Speakavo · перевірка пошти ${day}`, text, html: `<p>${text.replace(/\n/g, '<br>')}</p>` } });
    await db.from('email_log').insert({ user_id: null, kind: 'keepalive', ref: day, service: true, status: 'sent', dry_run: false, provider_id: messageId.slice(0, 200) });
    return 'sent';
  } catch (e) {
    console.error('mail keepalive', (e as Error).message?.slice(0, 200));
    await db.from('email_log').insert({ user_id: null, kind: 'keepalive', ref: day, service: true, status: 'failed', dry_run: false, provider_id: String((e as Error).message || 'error').slice(0, 200) });
    return 'failed';
  }
}

/** Щогодинний прохід: рішення для кожної людини → запис у журнал (dry_run) або відправка (live) */
async function run(db: SupabaseClient, now = new Date()) {
  const st = await readSettings(db);
  const out = { mode: st.mode, live: false, candidates: 0, picked: 0, logged: 0, sent: 0, failed: 0, reasons: {} as Record<string, number> };
  if (st.mode === 'off') return out;
  (out as Record<string, unknown>).keepalive = await keepalive(db, now);
  const live = liveReady(st, env());
  out.live = live;
  const [{ data: cands, error: ce }, logs, logs2, { data: sups, error: se }] = await Promise.all([
    db.rpc('mail_candidates'),
    db.from('email_log').select('user_id, kind, ref, service, sent_at, status, dry_run').gte('sent_at', new Date(now.getTime() - 40 * 864e5).toISOString()).limit(50000),
    db.from('email_log').select('user_id, kind, ref, service, sent_at, status, dry_run').in('kind', ['exam', 'news']).limit(50000),
    db.from('email_suppress').select('user_id, email_hash, reason, at').limit(50000),
  ]);
  if (ce) throw new Error('mail_candidates: ' + ce.message);
  if (se) throw new Error('email_suppress: ' + se.message);
  const byUser = new Map<string, LogRow[]>();
  const seen = new Set<string>();
  for (const r of [...(logs.data || []), ...(logs2.data || [])] as (LogRow & { user_id: string })[]) {
    const k = `${r.user_id}|${r.kind}|${r.ref}|${r.sent_at}`;
    if (seen.has(k)) continue; seen.add(k);
    (byUser.get(r.user_id) || byUser.set(r.user_id, []).get(r.user_id)!).push(r);
  }
  const list = (cands || []) as Candidate[];
  out.candidates = list.length;
  let topics: Topic[] | null = null;
  for (const c of list) {
    if (out.picked >= MAX_PER_RUN) break;
    const hash = await sha256hex(String(c.email || '').trim().toLowerCase());
    const sup = ((sups || []) as (Suppress & { user_id: string | null; email_hash: string | null })[]).filter(s => s.user_id === c.user_id || s.email_hash === hash);
    const d = decide(c, byUser.get(c.user_id) || [], sup, st, now);
    out.reasons[d.reason] = (out.reasons[d.reason] || 0) + 1;
    if (!d.pick) continue;
    out.picked++;
    const { kind, ref } = d.pick;
    const lang = mailLang(c);
    if (kind === 'back7' && !topics) topics = ((await fetch(TOPICS_URL).then(r => r.json()).catch(() => null))?.topics || []) as Topic[];
    // захоплюємо «один раз» записом: паралельний виклик отримає конфлікт унікального індексу й пропустить
    const { data: row, error: ie } = await db.from('email_log').insert({ user_id: c.user_id, kind, ref, service: d.pick.service, status: live ? 'sent' : 'dry_run', dry_run: !live, lang })
      .select('id').single();
    if (ie) { if (ie.code !== '23505') console.error('email_log insert', ie.message); continue; }
    if (!live) { out.logged++; continue; }
    try {
      const links = await unsubLinks(c.user_id, lang);
      const mail = render(kind, lang, varsFor(kind, c, st, now, topics), { service: d.pick.service, unsubUrl: links.page });
      const r = await sendBrevo(env().BREVO_API_KEY, { to: c.email, mail, kind, oneClick: d.pick.service ? null : links.oneClick });
      await db.from('email_log').update({ provider_id: r.messageId, updated_at: new Date().toISOString() }).eq('id', row.id);
      out.sent++;
    } catch (e) {
      out.failed++;
      console.error('send', kind, (e as Error).message?.slice(0, 200));
      await db.from('email_log').update({ status: 'failed', updated_at: new Date().toISOString() }).eq('id', row.id);
    }
  }
  // «Розробник відповів» — службовий, якщо відповідь не побачено в застосунку за 30 хв (один лист на звернення)
  const { data: fbs } = await db.from('feedback').select('id, user_id, replied_at, reply_seen_at').not('reply', 'is', null)
    .gte('replied_at', new Date(now.getTime() - 3 * 864e5).toISOString()).limit(500);
  const replies: Record<string, number> = {};
  for (const f of (fbs || []).filter(r => replyDue(r, now))) {
    const c = list.find(x => x.user_id === f.user_id);
    if (!c) continue;
    const r = await sendService(db, { kind: 'support_reply', ref: f.id, email: c.email, lang: c.lang, name: c.name, userId: c.user_id, logUser: c.user_id });
    replies[r] = (replies[r] || 0) + 1;
  }
  (out as Record<string, unknown>).replies = replies;
  console.info('mail run', JSON.stringify(out));
  return out;
}

/** Службові листи (без згоди, не рахуються в ліміти): скелет для майбутніх — безпека входу, зміна пароля, видалення акаунта,
 *  суттєві зміни Умов/Політики, відповідь розробника. Листи пароля й підтвердження шле Supabase Auth (scripts/email-templates.py). */
export const SERVICE_KINDS = ['security_signin', 'password_changed', 'terms_changed'] as const;   // support_reply, account_deleted — готові (service.ts)

// ---------- Відписка ----------
async function unsubscribe(req: Request, db: SupabaseClient) {
  const url = new URL(req.url);
  const lang = /^(uk|en|es|pt|tr|pl|ru)$/.test(url.searchParams.get('l') || '') ? url.searchParams.get('l')! : 'uk';
  let t = url.searchParams.get('t') || '';
  if (req.method === 'GET') {
    // Supabase не віддає HTML з функцій (переписує на text/plain) — сторінка-підтвердження живе на сайті
    return new Response(null, { status: 302, headers: { ...cors, Location: `${PAGE_URL}?t=${encodeURIComponent(t)}&l=${lang}` } });
  }
  if (!t) {
    const body = await req.text().catch(() => '');
    try { t = String(JSON.parse(body)?.t || ''); } catch { t = new URLSearchParams(body).get('t') || ''; }
  }
  const uid = await verifyToken(t, await unsubKey());
  if (!uid) return json({ ok: false, error: 'bad_token' }, 400);
  const { error } = await db.rpc('mail_unsubscribe', { p_uid: uid });
  if (error) { console.error('unsubscribe', error.message); return json({ ok: false, error: 'server' }, 503); }
  console.info('unsubscribed');
  return json({ ok: true });
}

// ---------- Вебхук Brevo ----------
async function webhook(req: Request, db: SupabaseClient) {
  const secret = Deno.env.get('MAIL_WEBHOOK_SECRET') || '';
  if (secret.length < 24) return json({ error: 'not_configured' }, 503);
  const url = new URL(req.url);
  const got = url.searchParams.get('s') || (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!safeEqual(got, secret)) return json({ error: 'unauthorized' }, 401);
  const raw = await req.json().catch(() => null);
  const events = (Array.isArray(raw) ? raw : [raw]).filter(Boolean).slice(0, 500) as Record<string, unknown>[];
  let done = 0;
  for (const ev of events) {
    const { status, suppress } = webhookStatus(String(ev.event || ''));
    const mid = String(ev['message-id'] || ev.messageId || '').slice(0, 200);
    if (!status || !mid) continue;
    const { data: row } = await db.from('email_log').select('id, user_id, status').eq('provider_id', mid).maybeSingle();
    if (row) {
      const ns = nextStatus(row.status, status);
      if (ns !== row.status) await db.from('email_log').update({ status: ns, updated_at: new Date().toISOString() }).eq('id', row.id);
    }
    if (suppress) {
      const email = String(ev.email || '').trim().toLowerCase();
      await db.from('email_suppress').insert({ user_id: row?.user_id || null, email_hash: email ? await sha256hex(email) : null, reason: suppress });
    }
    done++;
  }
  return json({ ok: true, done });
}

// ---------- Адмінка ----------
async function adminAction(req: Request, p: Record<string, unknown>) {
  const ctx = await authenticate(req);
  if (!isAdmin(ctx.user)) throw new HttpError(403, 'not_admin');
  await requireAal2IfEnrolled(req, ctx);
  const db = ctx.admin;
  if (p.action === 'admin_settings') {
    const patch: Record<string, unknown> = {};
    if (typeof p.mode === 'string') {
      if (!['off', 'dry_run', 'live'].includes(p.mode)) throw new HttpError(400, 'bad_request');
      if (p.mode === 'live' && !(env().MAIL_MODE === 'live' && env().BREVO_API_KEY)) throw new HttpError(409, 'provider_not_ready', 'Mail provider is not configured');
      patch.mode = p.mode;
    }
    if (p.kinds && typeof p.kinds === 'object') {
      const st = await readSettings(db);
      const k = { ...st.kinds };
      for (const [n, on] of Object.entries(p.kinds as Record<string, unknown>)) if ((KINDS as readonly string[]).includes(n) && typeof on === 'boolean') k[n as Kind] = on;
      patch.kinds = k;
    }
    if (!Object.keys(patch).length) throw new HttpError(400, 'bad_request');
    const { error } = await db.from('mail_settings').update({ ...patch, updated_at: new Date().toISOString(), updated_by: ctx.user.id }).eq('id', 'main');
    if (error) throw new HttpError(503, 'server', 'Update failed');
    await db.from('moderation_log').insert({ admin_id: ctx.user.id, action: 'note', target: 'mail', reason: `Розсилки: ${JSON.stringify(patch).slice(0, 300)}` });
  }
  if (p.action === 'admin_preview') {
    const kind = String(p.kind) as MailKind, lang = mailLang({ lang: String(p.lang || 'uk') });
    if (![...KINDS, ...SERVICE_EXTRA].includes(kind)) throw new HttpError(400, 'bad_request');
    const v: Vars = { name: lang === 'uk' ? 'Олено' : 'Emma', level: 'A2', due: 12, topic: 'Morning routines', month: monthName(prevMonth(new Date().toISOString().slice(0, 10)), lang),
      stats: { min: 74, days: 5, words: 18, fixed: 3, level: kind === 'monthly' ? 'A2' : undefined }, news: ['Course for beginners (Pre-A1)', 'Listen on the go', 'Monthly PDF report'] };
    const m = render(kind, lang, v, { service: SERVICE.has(kind as Kind) || (SERVICE_EXTRA as readonly string[]).includes(kind), unsubUrl: `${PAGE_URL}?t=preview&l=${lang}` });
    return json({ subject: m.subject, html: m.html, text: m.text });
  }
  if (p.action !== 'admin_stats' && p.action !== 'admin_settings') throw new HttpError(400, 'bad_action');
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const [st, { data: rows }, { data: sup }, { count: consent }] = await Promise.all([
    readSettings(db),
    db.from('email_log').select('kind, status, dry_run, service, lang, sent_at').gte('sent_at', since).order('sent_at', { ascending: false }).limit(5000),
    db.from('email_suppress').select('reason, at').gte('at', since).limit(5000),
    db.from('profiles').select('user_id', { count: 'exact', head: true }).eq('data->emailConsent->>on', 'true'),
  ]);
  const byKind: Record<string, { dry: number; sent: number; opened: number }> = {};
  const total = { dry: 0, sent: 0, delivered: 0, opened: 0, bounced: 0, complained: 0, failed: 0 };
  for (const r of rows || []) {
    const k = (byKind[r.kind] ||= { dry: 0, sent: 0, opened: 0 });
    if (r.dry_run) { k.dry++; total.dry++; continue; }
    if (r.status === 'failed') { total.failed++; continue; }
    k.sent++; total.sent++;
    if (['delivered', 'opened', 'clicked'].includes(r.status)) total.delivered++;
    if (['opened', 'clicked'].includes(r.status)) { total.opened++; k.opened++; }
    if (r.status === 'bounced' || r.status === 'soft_bounce') total.bounced++;
    if (r.status === 'complained') total.complained++;
  }
  const unsub = (sup || []).filter(s => s.reason === 'unsubscribed').length;
  // останні записи — без адрес і без людини: вид, статус, мова, час
  const recent = (rows || []).slice(0, 20).map(r => ({ kind: r.kind, status: r.status, dry_run: r.dry_run, service: r.service, lang: r.lang, at: r.sent_at }));
  const e = env();
  return json({
    admin: true, mode: st.mode, kinds: st.kinds, started_at: st.started_at,
    provider: { name: 'Brevo', key: !!e.BREVO_API_KEY, envLive: e.MAIL_MODE === 'live', webhook: (Deno.env.get('MAIL_WEBHOOK_SECRET') || '').length >= 24 },
    totals: { ...total, unsubscribed: unsub, consent: consent || 0 }, byKind, recent, since,
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const path = new URL(req.url).pathname.replace(/\/+$/, '');
  try {
    if (path.endsWith('/unsubscribe')) {
      if (!['GET', 'POST'].includes(req.method)) return json({ error: 'method' }, 405);
      return await unsubscribe(req, service());
    }
    if (req.method !== 'POST') return json({ error: 'method' }, 405);
    if (path.endsWith('/webhook')) return await webhook(req, service());
    const cron = req.headers.get('x-cron-secret');
    if (cron !== null) {
      const db = service();
      const { data: secret } = await db.rpc('push_cron_secret');
      if (typeof secret !== 'string' || secret.length < 32 || !safeEqual(cron, secret)) return json({ error: 'unauthorized' }, 401);
      return json(await run(db));
    }
    const p = await req.json().catch(() => ({})) as Record<string, unknown>;
    if (typeof p.action === 'string' && p.action.startsWith('admin_')) return await adminAction(req, p);
    return json({ error: 'bad_request' }, 400);
  } catch (e) {
    if (e instanceof HttpError) return errorResponse(e);
    console.error('mail', (e as Error).message?.slice(0, 200));
    return json({ error: 'server' }, 500);
  }
});

export { run as _run, FROM, REPLY_TO };
