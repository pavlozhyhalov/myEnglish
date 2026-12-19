import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2.118.0';
import { HttpError } from './http.ts';
import { LIMITS, PLANS, planOfRow, withBonus, type Plan } from './config.ts';
import { setRequestUser, VOICE_MICROS_PER_SEC } from './meter.ts';

export type Ctx = { user: User; db: SupabaseClient; admin: SupabaseClient };

/**
 * JWT Supabase. Доступ — будь-якому користувачу, що увійшов (реєстрація відкрита, ліміти — на кожного окремо).
 * Обмежити колом людей: секрет ACCESS_MODE=allowlist + ALLOWED_USERS (uuid або email через кому).
 */
export async function authenticate(req: Request): Promise<Ctx> {
  const auth = req.headers.get('Authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'need_login');
  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const db = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'need_login');
  const user = data.user;
  setRequestUser(user.id);
  if ((Deno.env.get('ACCESS_MODE') || '').toLowerCase() === 'allowlist') {
    const allowed = (Deno.env.get('ALLOWED_USERS') || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    if (!allowed.includes(user.id.toLowerCase()) && !(user.email && allowed.includes(user.email.toLowerCase()))) {
      throw new HttpError(403, 'not_allowed');
    }
  }
  const admin = createClient(url, service, { auth: { persistSession: false } });
  return { user, db, admin };
}

/** Адміністратори (ALLOWED_USERS): глибока діагностика та інші службові дії */
export function isAdmin(user: User) {
  const list = (Deno.env.get('ALLOWED_USERS') || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  return list.includes(user.id.toLowerCase()) || (!!user.email && list.includes(user.email.toLowerCase()));
}

function warsawDay() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date());
}

export async function usage(ctx: Ctx) {
  const { data } = await ctx.admin.from('ai_usage').select('*').eq('user_id', ctx.user.id).eq('day', warsawDay()).maybeSingle();
  return data || { text_calls: 0, voice_seconds: 0, tts_calls: 0 };
}

/** Частка сильних моделей на сьогодні (charge_strong, міграція 0019): true — можна сильну, false — лише lite. Збій обліку — lite, не відмова */
export async function chargeStrong(ctx: Ctx): Promise<boolean> {
  const { data, error } = await ctx.admin.rpc('charge_strong', { p_user: ctx.user.id, p_cap: LIMITS.strongCalls });
  if (error) { console.error('strong share', error.message); return false; }
  return data === true;
}

/** Місячний бюджет (міграція 0042): вартість текстів і озвучення за токенами + голос за часом (більше з повідомленого клієнтом і третини виданого сервером).
 *  Понад бюджет — 429 quota з message 'month' (клієнт показує «місячний ліміт»). Адміністратори — без бюджету. Збій обліку — не блокує */
export async function monthUsage(ctx: Ctx) {
  const { data, error } = await ctx.admin.rpc('ai_month', { p_user: ctx.user.id });
  if (error || !data) return null;
  const d = data as { cost_micros: number; voice_billed: number };
  const voice = Number(d.voice_billed) || 0;
  return { usd: ((Number(d.cost_micros) || 0) + voice * VOICE_MICROS_PER_SEC) / 1e6, voiceMin: voice / 60 };
}
/** Рівень учня за підпискою (міграції 0056, 0058, 0059, 0060; правило — planOfRow + withBonus, дзеркало SQL my_tier); один запит на виклик функції.
 *  Збій запиту — premium (зараз усі учні — перші, з пожиттєвим Premium; краще не замкнути людей через збій обліку) */
export async function planOf(ctx: Ctx): Promise<Plan> {
  const c = ctx as Ctx & { __plan?: Plan };
  if (c.__plan) return c.__plan;
  const [{ data, error }, bonus] = await Promise.all([
    ctx.admin.from('subscriptions').select('product_id,status,expires_at,lifetime,trial').eq('user_id', ctx.user.id).maybeSingle(),
    ctx.admin.from('bonus_premium').select('until').eq('user_id', ctx.user.id).maybeSingle(),   // тиждень від друга (0073); збій — без бонусу
  ]);
  if (error) { console.error('plan', error.message); return (c.__plan = 'premium'); }
  return (c.__plan = withBonus(planOfRow(data), bonus.data?.until));
}
/** Доплачені хвилини живої розмови цього місяця (разова покупка «+30 хв», таблиця ai_extra, міграція 0060). Збій — 0 */
export async function extraMinutes(ctx: Ctx): Promise<number> {
  const c = ctx as Ctx & { __extra?: number };
  if (c.__extra !== undefined) return c.__extra;
  const month = warsawDay().slice(0, 8) + '01';
  const { data, error } = await ctx.admin.from('ai_extra').select('voice_minutes').eq('user_id', ctx.user.id).eq('month', month).is('revoked_at', null);
  if (error) { console.error('extra', error.message); return (c.__extra = 0); }
  return (c.__extra = (data || []).reduce((s: number, r: { voice_minutes: number }) => s + (Number(r.voice_minutes) || 0), 0));
}
/** Місячні межі рівня + доплачені хвилини (бюджет зростає на їхню вартість за тарифом голосу meter.ts) */
export async function planLimits(ctx: Ctx) {
  const base = PLANS[await planOf(ctx)];
  const extra = await extraMinutes(ctx);
  if (!extra) return base;
  return { ...base, monthUsd: base.monthUsd + extra * 60 * VOICE_MICROS_PER_SEC / 1e6, voiceMonthMinutes: base.voiceMonthMinutes + extra,
    liveTokens: base.liveTokens === undefined ? undefined : Math.max(base.liveTokens, 6) };
}
/** Скільки секунд живої розмови лишилось у місяці (адміністратори й збій обліку — без обмеження) — щоб токен Live не був довшим */
export async function monthVoiceLeft(ctx: Ctx): Promise<number> {
  if (isAdmin(ctx.user)) return Infinity;
  const m = await monthUsage(ctx);
  if (!m) return Infinity;
  const lim = await planLimits(ctx);
  return Math.max(0, Math.round((lim.voiceMonthMinutes - m.voiceMin) * 60));
}

export function monthOver(m: { usd: number; voiceMin: number } | null, kind: 'text' | 'tts' | 'live', lim = PLANS.premium) {
  if (!m) return false;
  if (kind === 'live' && lim.voiceMonthMinutes <= 0) return true;
  return m.usd >= lim.monthUsd || (kind === 'live' && m.voiceMin >= lim.voiceMonthMinutes);
}
/** Функції лише для Premium і Max (власник 2026-12-09): AI-аналіз і план на 14 днів. Пробний — як Premium; Plus і безкоштовний — ні */
export async function requirePremiumFeature(ctx: Ctx) {
  if (isAdmin(ctx.user)) return;
  const p = await planOf(ctx);
  if (p === 'free') throw new HttpError(403, 'premium', 'Premium required');
  if (p !== 'premium' && p !== 'max' && p !== 'trial') throw new HttpError(403, 'premium_feature', 'Premium feature');
}
export async function checkMonth(ctx: Ctx, kind: 'text' | 'tts' | 'live') {
  if (isAdmin(ctx.user)) return;
  // безкоштовний рівень — без AI (власник 2026-12-08: «AI нуль»); окремий код, щоб клієнт показав «з Premium», а підсумок не пройшов як виняток з quota
  if (await planOf(ctx) === 'free') throw new HttpError(403, 'premium', 'Premium required');
  if (monthOver(await monthUsage(ctx), kind, await planLimits(ctx))) throw new HttpError(429, 'quota', 'month');
}

/** Перевірити ліміт і зарахувати виклик атомарно (charge_ai_usage); збій обліку — відмова, а не безкоштовний виклик */
export async function charge(ctx: Ctx, kind: 'text' | 'tts' | 'live', amount = 1) {
  await checkMonth(ctx, kind);
  const { data, error } = await ctx.admin.rpc('charge_ai_usage', {
    p_user: ctx.user.id, p_text: kind === 'text' ? amount : 0, p_voice: 0, p_tts: kind === 'tts' ? amount : 0, p_live: kind === 'live' ? amount : 0,
    // денні запобіжники: платні рівні — спільні LIMITS; безкоштовний — свої, менші
    ...(await (async () => { const pl = isAdmin(ctx.user) ? PLANS.premium : await planLimits(ctx);
      return { p_lim_text: pl.textCalls ?? LIMITS.textCalls, p_lim_voice: LIMITS.voiceSeconds, p_lim_tts: pl.ttsCalls ?? LIMITS.ttsCalls, p_lim_live: pl.liveTokens ?? LIMITS.liveTokens }; })()),
  });
  if (error) { console.error('usage', error.message); throw new HttpError(503, 'server', 'Usage accounting failed'); }
  if (data !== true) throw new HttpError(429, 'quota');
}

/** Рівень входу з JWT (aal1 — пароль, aal2 — пароль + код). Токен уже перевірено сервером Auth у authenticate() (getUser),
 *  тож тут лише читаємо його вміст. Некоректний токен — aal1 (найнижчий рівень). */
export function tokenAal(req: Request): 'aal1' | 'aal2' {
  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const part = token.split('.')[1] || '';
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((part.length + 3) % 4);
    const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), c => c.charCodeAt(0))));
    return claims?.aal === 'aal2' ? 'aal2' : 'aal1';
  } catch { return 'aal1'; }
}

/** Чи має користувач підтверджений другий фактор (TOTP). Спершу — factors з відповіді getUser, інакше — запит службовим ключем.
 *  Збій запиту — помилка 503 (повторити), а не «фактора немає»: так збій не відкриває дію без коду. */
export async function hasVerifiedFactor(ctx: Ctx): Promise<boolean> {
  const own = (ctx.user as User & { factors?: { status?: string }[] }).factors;
  if (own?.some(f => f.status === 'verified')) return true;
  const { data, error } = await ctx.admin.auth.admin.mfa.listFactors({ userId: ctx.user.id });
  if (error) { console.error('mfa factors', error.message); throw new HttpError(503, 'server', 'MFA check failed'); }
  return (data?.factors || []).some((f: { status?: string }) => f.status === 'verified');
}

/** Двофакторний вхід (2026-11-29): хто має підтверджений фактор — дія лише з сесією aal2, інакше 403 mfa_required
 *  (клієнт питає 6-значний код і повторює). Без фактора — працює як раніше (не замикаємо власника; адмінка нагадує ввімкнути). */
export async function requireAal2IfEnrolled(req: Request, ctx: Ctx) {
  const aal = tokenAal(req);
  if (aal === 'aal2') return { enrolled: true, aal };
  const enrolled = await hasVerifiedFactor(ctx);
  if (enrolled) throw new HttpError(403, 'mfa_required', 'Two-factor code required');
  return { enrolled, aal };
}
