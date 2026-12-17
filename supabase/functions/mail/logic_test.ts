// deno test supabase/functions/mail/logic_test.ts — логіка розсилок, шаблони, токен відписки, тіло Brevo (без мережі)
import {
  decide, eligible, marketingAllowed, softBounceStop, vocativeUk, greetName, signToken, verifyToken, deriveKey, webhookStatus, nextStatus,
  liveReady, prevMonth, monthStats, weekStats, KINDS, SERVICE_EXTRA, replyDue, type Candidate, type LogRow, type Settings,
} from './logic.ts';
import { render, monthName, _TX, _C } from './templates.ts';
import { brevoBody, sendBrevo } from './brevo.ts';

function eq(a: unknown, b: unknown, msg = '') {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`);
}
const NOW = new Date('2026-12-08T10:00:00Z');            // Київ 12:00 — у межах 09–20
const iso = (h: number) => new Date(NOW.getTime() - h * 3600e3).toISOString();
const ST: Settings = { mode: 'dry_run', kinds: Object.fromEntries(KINDS.map(k => [k, true])), news: null, started_at: '2026-12-01T00:00:00Z' };
function cand(o: Partial<Candidate> = {}): Candidate {
  return {
    user_id: '11111111-2222-3333-4444-555555555555', email: 'x@example.com', created_at: iso(24 * 40), confirmed_at: iso(24 * 40),
    lang: 'uk', tz: 'Europe/Kyiv', consent: { on: true, at: iso(24 * 39) }, name: null, level: 'A2', level_ready: null, level_exam: null, topic_ids: [],
    days: {}, active_days: 10, last_day: '2026-12-07', last_ts: iso(30), chats: 3, words7: 0, fixed7: 0, due: 0, push_on: false, ...o,
  };
}
const log = (kind: string, h: number, o: Partial<LogRow> = {}): LogRow => ({ kind, ref: 'once', service: false, sent_at: iso(h), status: 'dry_run', dry_run: true, ...o });

Deno.test('welcome: службовий, без згоди, лише нові після старту', () => {
  const c = cand({ created_at: iso(2), confirmed_at: iso(1), consent: null, active_days: 0, last_day: null, chats: 0 });
  eq(decide(c, [], [], ST, NOW).pick, { kind: 'welcome', ref: 'once', service: true });
  eq(decide(c, [log('welcome', 0.5, { service: true })], [], ST, NOW).pick?.kind, undefined, 'once');
  eq(decide(cand({ confirmed_at: iso(1), created_at: iso(1) }), [], [], { ...ST, started_at: NOW.toISOString() }, NOW).pick, null, 'before start');
  eq(decide(c, [], [], { ...ST, kinds: { ...ST.kinds, welcome: false } }, NOW).pick, null, 'switched off');
});

Deno.test('сценарії перших днів', () => {
  const d1 = cand({ created_at: iso(30), confirmed_at: iso(30), chats: 0, active_days: 0, last_day: null, last_ts: null });
  eq(decide(d1, [log('welcome', 29, { service: true })], [], ST, NOW).pick?.kind, 'day1');
  eq(decide({ ...d1, chats: 1 }, [log('welcome', 29, { service: true })], [], ST, NOW).pick, null, 'already talked');
  eq(decide({ ...d1, consent: { on: false } }, [log('welcome', 29, { service: true })], [], ST, NOW).reason, 'no_consent');
  const d3 = cand({ created_at: iso(80), active_days: 1, last_day: '2026-12-06', last_ts: iso(40) });
  eq(eligible('day3', d3, NOW, '2026-12-08', ST), 'once');
  eq(eligible('day3', { ...d3, active_days: 2 }, NOW, '2026-12-08', ST), null);
  const w1 = cand({ created_at: iso(24 * 7 + 5), active_days: 3, last_day: '2026-12-08', last_ts: iso(2) });
  eq(decide(w1, [], [], ST, NOW).pick?.kind, 'week1');
});

Deno.test('повернення: 3, 7, 21 день; тиша після 30', () => {
  eq(decide(cand({ last_day: '2026-12-05', last_ts: iso(70) }), [], [], ST, NOW).pick, { kind: 'back3', ref: 'd:2026-12-05', service: false });
  eq(decide(cand({ last_day: '2026-12-05', active_days: 1 }), [], [], ST, NOW).pick, null, 'one day only');
  eq(decide(cand({ last_day: '2026-12-01' }), [], [], ST, NOW).pick?.kind, 'back7');
  eq(decide(cand({ last_day: '2026-11-15' }), [], [], ST, NOW).pick?.kind, 'back21');
  eq(decide(cand({ last_day: '2026-11-01' }), [], [], ST, NOW).reason, 'none', 'silence');
  // повтор після нового заняття — новий ref
  eq(decide(cand({ last_day: '2026-12-05' }), [log('back3', 30, { ref: 'd:2026-11-20' })], [], ST, NOW).pick?.kind, 'back3');
  eq(decide(cand({ last_day: '2026-12-05' }), [log('back3', 30, { ref: 'd:2026-12-05' })], [], ST, NOW).pick, null, 'same absence');
});

Deno.test('місячний звіт, іспит, новини', () => {
  const first = new Date('2026-12-01T10:00:00Z');
  const c = cand({ days: { '2026-11-03': 600, '2026-11-20': 1200, '2026-12-01': 60 }, last_day: '2026-12-01', last_ts: '2026-11-30T08:00:00Z' });
  eq(decide(c, [], [], ST, first).pick, { kind: 'monthly', ref: 'm:2026-11', service: false });
  eq(eligible('monthly', c, NOW, '2026-12-08', ST), null, 'not 1-3');
  eq(monthStats(c.days, '2026-11'), { minutes: 30, days: 2 });
  eq(weekStats({ '2026-12-02': 120, '2026-12-08': 60, '2026-12-01': 600 }, '2026-12-08'), { minutes: 3, days: 2 });
  eq(prevMonth('2026-01-02'), '2025-12');
  const ex = cand({ level: 'B1', level_ready: { level: 'B1' }, last_day: '2026-12-08', last_ts: iso(30) });
  eq(decide(ex, [], [], ST, NOW).pick?.kind, 'exam');
  eq(decide({ ...ex, level_exam: { B1: 'x' } }, [], [], ST, NOW).pick, null, 'passed');
  eq(decide({ ...ex, level: 'C1', level_ready: { level: 'C1' } }, [], [], ST, NOW).pick, null, 'top level');
  eq(decide({ ...ex, push_on: true, last_ts: iso(3) }, [], [], ST, NOW).reason, 'push', 'push first');
  const news = { ...ST, news: { id: 'dec', items: { uk: ['a'] } } };
  eq(decide(cand({ last_day: '2026-12-08' }), [], [], news, NOW).pick?.kind, 'news');
  eq(decide(cand({ last_day: '2026-12-08' }), [log('news', 24 * 10, { ref: 'n:nov' })], [], news, NOW).reason, 'news_month');
});

Deno.test('пріоритет: іспит раніше за повернення', () => {
  const c = cand({ level_ready: { level: 'A2' }, last_day: '2026-12-05' });
  eq(decide(c, [], [], ST, NOW).pick?.kind, 'exam');
});

Deno.test('ліміти 1/день і 3/тиждень, службові не рахуються; live рахує лише справжні', () => {
  const c = cand({ last_day: '2026-12-05' });
  eq(decide(c, [log('exam', 2, { ref: 'l:A1' })], [], ST, NOW).reason, 'day_limit');
  eq(decide(c, [log('welcome', 2, { service: true })], [], ST, NOW).pick?.kind, 'back3', 'service ignored');
  eq(decide(c, [log('a', 30), log('b', 60), log('c', 100)], [], ST, NOW).reason, 'week_limit');
  eq(decide(c, [log('a', 30), log('b', 60), log('c', 24 * 8)], [], ST, NOW).pick?.kind, 'back3', 'old one out of week');
  eq(decide(c, [log('a', 2)], [], { ...ST, mode: 'live' }, NOW).pick?.kind, 'back3', 'dry_run rows do not count in live');
  eq(decide(c, [log('a', 2, { status: 'failed' })], [], ST, NOW).pick?.kind, 'back3', 'failed does not count');
});

Deno.test('тихі години за поясом учня', () => {
  const c = cand({ last_day: '2026-12-05' });
  eq(decide(c, [], [], ST, new Date('2026-12-08T06:30:00Z')).reason, 'quiet', 'Kyiv 08:30');
  eq(decide(c, [], [], ST, new Date('2026-12-08T07:00:00Z')).pick?.kind, 'back3', 'Kyiv 09:00');
  eq(decide(c, [], [], ST, new Date('2026-12-08T18:00:00Z')).reason, 'quiet', 'Kyiv 20:00');
  eq(decide({ ...c, tz: 'America/New_York' }, [], [], ST, NOW).reason, 'quiet', 'NY 05:00');
  eq(decide({ ...c, tz: 'Bad/Zone' }, [], [], ST, NOW).pick?.kind, 'back3', 'bad tz → Kyiv');
});

Deno.test('стоп-правила: відписка, bounce, скарга, 2 м\'які відмови', () => {
  const c = cand({ last_day: '2026-12-05' });
  const unsub = [{ reason: 'unsubscribed', at: iso(5) }];
  eq(decide(c, [], unsub, ST, NOW).reason, 'no_consent');
  eq(marketingAllowed({ consent: { on: true, at: iso(1) } }, unsub), true, 'new consent after unsubscribe');
  eq(decide(c, [], [{ reason: 'complaint', at: iso(500) }], ST, NOW).reason, 'blocked');
  const welcome = cand({ created_at: iso(2), confirmed_at: iso(1), consent: null });
  eq(decide(welcome, [], [{ reason: 'hard_bounce', at: iso(5) }], ST, NOW).reason, 'blocked', 'service too');
  const sb = [log('a', 50, { status: 'soft_bounce', dry_run: false }), log('b', 100, { status: 'soft_bounce', dry_run: false })];
  eq(softBounceStop(sb), true);
  eq(softBounceStop([sb[0], log('b', 100, { status: 'delivered', dry_run: false })]), false);
  eq(decide(c, [], [], { ...ST, mode: 'off' }, NOW).reason, 'off');
});

Deno.test('кличний відмінок і звертання', () => {
  eq(['Олена', 'Тарас', 'Марія', 'Андрій', 'Ігор', 'Оксана', 'Олег', 'Ольга', 'Oliver', 'Дмитро', 'Федір'].map(vocativeUk),
    ['Олено', 'Тарасе', 'Маріє', 'Андрію', 'Ігоре', 'Оксано', null, null, 'Oliver', null, null]);
  eq(greetName('Олена', 'ru'), 'Олена'); eq(greetName('Олена', 'es'), null); eq(greetName('Lucía', 'es'), 'Lucía'); eq(greetName('', 'uk'), null);
});

Deno.test('токен відписки: підпис, підробка', async () => {
  const k = await deriveKey('test-secret-value'), k2 = await deriveKey('other');
  const uid = '11111111-2222-3333-4444-555555555555';
  const t = await signToken(uid, k);
  eq(await verifyToken(t, k), uid);
  eq(await verifyToken(t, k2), null, 'other key');
  eq(await verifyToken(t.replace(/.$/, t.endsWith('A') ? 'B' : 'A'), k), null, 'tampered');
  eq(await verifyToken('22222222-2222-3333-4444-555555555555' + t.slice(36), k), null, 'other user');
  eq(await verifyToken('preview', k), null);
});

Deno.test('вебхук: статуси не відкочуються', () => {
  eq(webhookStatus('hard_bounce'), { status: 'bounced', suppress: 'hard_bounce' });
  eq(webhookStatus('spam').suppress, 'complaint');
  eq(webhookStatus('unique_opened').status, 'opened');
  eq(webhookStatus('weird').status, null);
  eq(nextStatus('opened', 'delivered'), 'opened'); eq(nextStatus('sent', 'delivered'), 'delivered'); eq(nextStatus('opened', 'complained'), 'complained');
});

Deno.test('live лише разом: база + MAIL_MODE + ключ', () => {
  eq(liveReady({ mode: 'live' }, { MAIL_MODE: 'live', BREVO_API_KEY: 'k' }), true);
  eq(liveReady({ mode: 'live' }, { MAIL_MODE: 'live', BREVO_API_KEY: '' }), false);
  eq(liveReady({ mode: 'dry_run' }, { MAIL_MODE: 'live', BREVO_API_KEY: 'k' }), false);
  eq(liveReady({ mode: 'live' }, { MAIL_MODE: '', BREVO_API_KEY: 'k' }), false);
});

Deno.test('шаблони: усі види × 8 мов, без порожніх і незаповнених змінних', () => {
  const langs = ['uk', 'en', 'es', 'pt', 'tr', 'pl', 'ru', 'de'] as const;
  for (const k of KINDS) for (const l of langs) {
    const t = (_TX as any)[k][l];
    if (!t?.s || !t.h || !t.c || !t.b?.length) throw new Error(`missing ${k}/${l}`);
    const m = render(k, l, { name: 'Emma', level: 'A2', due: 5, topic: 'Travel', month: monthName('2026-11', l), stats: { min: 40, days: 3, words: 10, fixed: 0, level: 'A2' }, news: ['x'] },
      { service: k === 'welcome', unsubUrl: 'https://speakavo.com/unsubscribe.html?t=T&l=' + l });
    for (const s of [m.subject, m.html, m.text]) if (/\{(name|due|level|next|topic|month)\}/.test(s)) throw new Error(`unfilled ${k}/${l}`);
    if (!m.html.includes('max-width:600px') || !m.html.includes('prefers-color-scheme:dark')) throw new Error('layout');
    if (k !== 'welcome' && !m.text.includes('unsubscribe.html')) throw new Error(`no unsubscribe ${k}/${l}`);
    if (k === 'welcome' && m.html.includes('unsubscribe.html')) throw new Error('service mail must not have unsubscribe');
    if (/ліміт|limit|límite|limite|limit|лимит/i.test(m.text)) throw new Error(`limits mentioned ${k}/${l}`);
  }
  for (const l of langs) if (!(_C as any)[l]?.unsub) throw new Error('common ' + l);
  const w = render('week1', 'uk', { stats: { min: 40, days: 0, words: 10, fixed: 0 } }, { service: false, unsubUrl: 'u' });
  eq(w.text.includes('Дні занять'), false, 'no zeros');
  eq(w.text.includes('Хвилини занять: 40'), true);
  eq(render('exam', 'uk', { level: 'A0' }, { service: false, unsubUrl: 'u' }).subject, 'Готові до іспиту Pre-A1?');
  eq(render('back7', 'en', {}, { service: false, unsubUrl: 'u' }).subject, 'Shall we talk in English?');
  eq(monthName('2026-11', 'uk'), 'листопад');
  const x = render('back3', 'uk', { name: '<b>' }, { service: false, unsubUrl: 'u' });
  eq(x.html.includes('<b>!'), false, 'escaped');
});

Deno.test('Brevo: відправник, reply-to, відписка одним кліком; службові — без List-Unsubscribe', async () => {
  const mail = render('back3', 'en', {}, { service: false, unsubUrl: 'u' });
  const b = brevoBody({ to: 'a@b.c', mail, kind: 'back3', oneClick: 'https://fn/mail/unsubscribe?t=T' });
  eq(b.sender.email, 'hello@speakavo.com'); eq(b.replyTo.email, 'support@speakavo.com');
  eq(b.headers!['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  eq(b.headers!['List-Unsubscribe'].startsWith('<https://fn/mail/unsubscribe?t=T>'), true);
  eq('headers' in brevoBody({ to: 'a@b.c', mail, kind: 'welcome', oneClick: null }), false);
  let called = '';
  const fake = (async (url: string, init: RequestInit) => { called = `${url} ${(init.headers as any)['api-key']}`; return new Response(JSON.stringify({ messageId: '<m1>' }), { status: 201 }); }) as unknown as typeof fetch;
  eq(await sendBrevo('KEY', { to: 'a@b.c', mail, kind: 'back3', oneClick: null }, fake), { messageId: '<m1>' });
  eq(called, 'https://api.brevo.com/v3/smtp/email KEY');
  let threw = false; try { await sendBrevo('', { to: 'a', mail, kind: 'x', oneClick: null }, fake); } catch { threw = true; }
  eq(threw, true, 'no key → no send');
});

Deno.test('службові листи: відповідь розробника й видалення акаунта', () => {
  const at = (min: number) => new Date(NOW.getTime() - min * 60e3).toISOString();
  eq(replyDue({ replied_at: at(10), reply_seen_at: null }, NOW), false, '< 30 хв — чекаємо, раптом прочитає в застосунку');
  eq(replyDue({ replied_at: at(45), reply_seen_at: null }, NOW), true);
  eq(replyDue({ replied_at: at(45), reply_seen_at: at(40) }, NOW), false, 'побачено');
  eq(replyDue({ replied_at: at(45), reply_seen_at: at(600) }, NOW), true, 'побачено попередню відповідь');
  eq(replyDue({ replied_at: at(5 * 1440), reply_seen_at: null }, NOW), false, 'старша за 3 дні');
  for (const k of SERVICE_EXTRA) for (const l of ['uk', 'en', 'es', 'pt', 'tr', 'pl', 'ru', 'de'] as const) {
    const m = render(k, l, { name: null }, { service: true });
    eq(m.subject.length > 5 && !/\{\w+\}/.test(m.html + m.text), true, `${k}/${l}`);
    eq(m.text.includes('Unsubscribe') || m.html.includes('unsubscribe.html'), false, `${k}/${l} без відписки`);
  }
  const del = render('account_deleted', 'en', {}, { service: true });
  eq(del.html.includes('class="btn"'), false, 'без кнопки');
  eq(render('support_reply', 'pl', {}, { service: true }).html.includes('https://speakavo.com/#/feedback'), true);
});
