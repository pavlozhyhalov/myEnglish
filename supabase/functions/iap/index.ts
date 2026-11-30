// Edge Function `iap` (2026-11-30): покупки в App Store (StoreKit 2). Опис і що налаштувати — docs/ops/iap.md.
//  - POST { action: 'verify', jws }  (JWT учня) — підписана транзакція з пристрою після покупки / відновлення / Transaction.updates.
//    Перевіряється підпис Apple (apple.ts), пакет com.speakavo.app, власник (appAccountToken = uuid учня) → subscriptions / ai_extra.
//  - POST /iap/apple  { signedPayload }  (без JWT) — App Store Server Notifications V2 (продовження, збій оплати, повернення…).
//    Довіра — лише підпис Apple; на будь-яку помилку перевірки — 400 без запису.
//  - POST { action: 'plan' } (JWT) — рівень учня ('free' | 'trial' | 'plus' | 'premium' | 'max').
// Пісочниця Apple (Sandbox: TestFlight, перевірка App Review) приймається, доки секрет IAP_SANDBOX ≠ 'off'.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.118.0';
import { handler, json, HttpError } from '../_shared/http.ts';
import { authenticate, planOf } from '../_shared/auth.ts';
import { verifyPurchase, handleNotification, IapError, type Db, type SubRow, type ExtraRow } from './service.ts';

const SUB_COLS = 'user_id,product_id,original_transaction_id,status,expires_at,environment,trial,lifetime,signed_at,app_account_token';

function supaDb(admin: SupabaseClient): Db {
  const must = <T>(r: { data: T; error: { message: string; code?: string } | null }) => {
    if (r.error) {
      if (r.error.code === '23503') throw new IapError(404, 'no_user');        // учня вже немає (акаунт видалено)
      if (r.error.code === '23505') throw new IapError(409, 'other_account');  // транзакцію вже прив'язано до іншого учня
      console.error('iap db', r.error.code, r.error.message);
      throw new HttpError(500, 'server', 'db');
    }
    return r.data;
  };
  return {
    subByUser: async (uid) => must(await admin.from('subscriptions').select(SUB_COLS).eq('user_id', uid).maybeSingle()) as unknown as SubRow | null,
    subByOtid: async (otid) => must(await admin.from('subscriptions').select(SUB_COLS).eq('original_transaction_id', otid).maybeSingle()) as unknown as SubRow | null,
    // без колонки lifetime: пожиттєвий Premium перших учнів і службових акаунтів лишається, коли платна підписка скінчиться
    upsertSub: async (row) => { must(await admin.from('subscriptions').upsert(row, { onConflict: 'user_id' })); },
    extraByTx: async (txid) => must(await admin.from('ai_extra').select('*').eq('transaction_id', txid).maybeSingle()) as unknown as ExtraRow | null,
    insertExtra: async (row) => { must(await admin.from('ai_extra').upsert(row, { onConflict: 'transaction_id', ignoreDuplicates: true })); },
    setExtraRevoked: async (txid, at) => { must(await admin.from('ai_extra').update({ revoked_at: at }).eq('transaction_id', txid)); },
  };
}
const opts = () => ({ allowSandbox: (Deno.env.get('IAP_SANDBOX') || '').toLowerCase() !== 'off' });
const toHttp = (e: unknown) => (e instanceof IapError ? new HttpError(e.status, e.code) : e);

Deno.serve(handler(async (req) => {
  const path = new URL(req.url).pathname;
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') throw new HttpError(400, 'bad_request');

  // сповіщення Apple: окремий шлях …/iap/apple (або тіло з signedPayload без JWT)
  if (/\/apple\/?$/.test(path) || (typeof body.signedPayload === 'string' && !req.headers.get('Authorization'))) {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    try {
      const r = await handleNotification(supaDb(admin), body.signedPayload, opts());
      console.log('iap notification', r);
      return json({ ok: true, result: r });
    } catch (e) { throw toHttp(e); }
  }

  const ctx = await authenticate(req);
  if (body.action === 'plan') return json({ ok: true, plan: await planOf(ctx) }, 200, { 'Cache-Control': 'no-store' });
  if (body.action === 'verify') {
    try {
      const r = await verifyPurchase(supaDb(ctx.admin), ctx.user.id, body.jws, opts());
      return json({ ok: true, result: r.result, productId: r.productId, plan: await planOf(ctx) }, 200, { 'Cache-Control': 'no-store' });
    } catch (e) { throw toHttp(e); }
  }
  throw new HttpError(400, 'bad_action');
}));
